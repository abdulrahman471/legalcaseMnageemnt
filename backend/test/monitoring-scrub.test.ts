import { describe, expect, it } from 'vitest';
import { redactText, scrubMonitoringEvent, stripUrl } from '@lexflow/shared';
import { captureServerError, hashOrganizationId, monitoringEnabled } from '../src/shared/monitoring/sentry';

/**
 * Sentry privacy scrubber (shared by API and web app). All values are synthetic: a made-up PAN in
 * the valid format, a structurally valid but unsigned JWT, a fictional email and a fictional case.
 */
const PAN = 'ABCPE1234F';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.c2lnbmF0dXJlLXBsYWNlaG9sZGVy';
const EMAIL = 'asha.verma@client-firm.test';
const CASE_TITLE = 'Ramesh Kumar v. State of Maharashtra (fictional)';
const ORG_ID = '7f8e3b9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

function sampleEvent() {
  return {
    event_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    level: 'error',
    message: `Failed for ${EMAIL} with PAN ${PAN}`,
    exception: {
      values: [
        {
          type: 'Error',
          value: `Token ${JWT} rejected for ${EMAIL}`,
          stacktrace: {
            frames: [
              {
                filename: 'cases.service.ts',
                function: 'update',
                lineno: 42,
                vars: { title: CASE_TITLE, pan: PAN },
              },
            ],
          },
        },
      ],
    },
    request: {
      method: 'POST',
      url: `https://app.example.test/api/v1/cases/123?search=${encodeURIComponent(CASE_TITLE)}&email=${EMAIL}`,
      query_string: `search=${CASE_TITLE}`,
      data: { title: CASE_TITLE, pan: PAN, clientEmail: EMAIL },
      cookies: { lexflow_refresh: 'cookie-value-placeholder' },
      headers: {
        Authorization: `Bearer ${JWT}`,
        Cookie: 'lexflow_refresh=cookie-value-placeholder',
        'X-Organization-Id': ORG_ID,
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
        'X-Request-Id': 'req-1',
      },
    },
    user: { id: 'user-1', email: EMAIL, ip_address: '203.0.113.5' },
    extra: { caseTitle: CASE_TITLE, body: { pan: PAN } },
    tags: {
      requestId: 'req-1',
      route: '/api/v1/cases/:id',
      status: '500',
      orgHash: 'abc',
      caseTitle: CASE_TITLE,
      email: EMAIL,
    },
    contexts: {
      runtime: { name: 'node', version: 'v24' },
      trace: {
        trace_id: 't',
        span_id: 's',
        data: { 'http.url': `https://x.test/cases?title=${CASE_TITLE}` },
      },
      case: { title: CASE_TITLE },
    },
    breadcrumbs: [
      { category: 'console', level: 'log', message: `Loaded case ${CASE_TITLE} for ${EMAIL}`, timestamp: 1 },
      {
        category: 'http',
        type: 'http',
        data: { method: 'GET', status_code: 200, url: `/api/v1/clients?q=${EMAIL}`, body: CASE_TITLE },
        timestamp: 2,
      },
    ],
    server_name: 'api-host-01',
  };
}

describe('monitoring scrubber', () => {
  it('removes PAN, JWT, email and the case title from every part of an event', () => {
    const out = scrubMonitoringEvent(sampleEvent());
    const json = JSON.stringify(out);
    for (const secret of [
      PAN,
      JWT,
      EMAIL,
      CASE_TITLE,
      'Ramesh',
      'cookie-value-placeholder',
      ORG_ID,
      '203.0.113.5',
      'api-host-01',
    ]) {
      expect(json).not.toContain(secret);
    }
    expect(json).not.toContain(encodeURIComponent(CASE_TITLE));
  });

  it('keeps what is needed to debug: exception type, frames, method, path, safe headers and tags', () => {
    const out = scrubMonitoringEvent(sampleEvent()) as ReturnType<typeof sampleEvent>;
    expect(out.exception.values[0]!.type).toBe('Error');
    expect(out.exception.values[0]!.value).toBe('Token [jwt] rejected for [email]');
    expect(out.exception.values[0]!.stacktrace.frames[0]).toEqual({
      filename: 'cases.service.ts',
      function: 'update',
      lineno: 42,
    });
    expect(out.message).toBe('Failed for [email] with PAN [pan]');
    expect(out.request).toEqual({
      method: 'POST',
      url: 'https://app.example.test/api/v1/cases/123',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'X-Request-Id': 'req-1' },
    });
    expect(out.tags).toEqual({
      requestId: 'req-1',
      route: '/api/v1/cases/:id',
      status: '500',
      orgHash: 'abc',
    });
    expect(out.user).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(Object.keys(out.contexts).sort()).toEqual(['runtime', 'trace']);
    expect(out.breadcrumbs).toEqual([
      { category: 'console', level: 'log', timestamp: 1 },
      {
        category: 'http',
        type: 'http',
        data: { method: 'GET', status_code: 200, url: '/api/v1/clients' },
        timestamp: 2,
      },
    ]);
  });

  it('does not mutate the original event', () => {
    const e = sampleEvent();
    scrubMonitoringEvent(e);
    expect(e.request.data.pan).toBe(PAN);
  });

  it('redactText / stripUrl helpers', () => {
    expect(redactText('PAN abcpe1234f, call +91 98765 43210? no: 9876543210')).toBe(
      'PAN [pan], call [phone]? no: [phone]',
    );
    expect(redactText('Aadhaar 1234 5678 9012')).toBe('Aadhaar [number]');
    expect(stripUrl('/invite/abc?token=xyz#frag')).toBe('/invite/abc');
  });
});

describe('backend monitoring wiring', () => {
  it('is disabled without SENTRY_DSN and capture is then a no-op', () => {
    expect(monitoringEnabled()).toBe(false);
    expect(() =>
      captureServerError(new Error('boom'), { requestId: 'r', route: '/x', status: 500 }),
    ).not.toThrow();
  });

  it('organization ids are reported only as a stable one-way hash', () => {
    const h = hashOrganizationId(ORG_ID);
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(h).toBe(hashOrganizationId(ORG_ID));
    expect(h).not.toContain(ORG_ID.slice(0, 8));
  });
});
