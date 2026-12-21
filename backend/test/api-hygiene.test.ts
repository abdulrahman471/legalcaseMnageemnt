import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLimiter, requestId } from '../src/middleware/security';
import { API, app, as, createClient, registerFirm } from './helpers';

describe('API hygiene', () => {
  it('health reports the database as up', async () => {
    const res = await request(app).get(`${API}/health`);
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
  });

  it('publishes an OpenAPI 3.1 document covering the R1 modules', async () => {
    const res = await request(app).get(`${API}/openapi.json`);
    expect(res.body.openapi).toBe('3.1.0');
    const paths = Object.keys(res.body.paths);
    for (const p of ['/auth/login', '/cases', '/hearings', '/documents/{id}/download', '/tasks/board', '/dashboard', '/search', '/audit-logs']) {
      expect(paths).toContain(p);
    }
  });

  it('unknown routes and validation errors use the uniform error envelope', async () => {
    const owner = await registerFirm('Hygiene');
    const missing = await as(owner).get('/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ success: false, error: { code: 'ROUTE_NOT_FOUND' } });
    expect(missing.body.error.requestId).toBeTruthy();

    const bad = await as(owner).post('/clients', { clientType: 'ALIEN', name: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['clientType', 'name']));
  });

  it('rejects unknown sort columns and oversized pages; never echoes internals', async () => {
    const owner = await registerFirm('Paging');
    expect((await as(owner).get('/clients?sortBy=passwordHash')).status).toBe(400);
    expect((await as(owner).get('/clients?limit=1000')).status).toBe(400);
    const malformed = await request(app).post(`${API}/auth/login`).set('Content-Type', 'application/json').send('{"email":');
    expect(malformed.status).toBe(400);
    expect(JSON.stringify(malformed.body)).not.toMatch(/at .*\.ts|stack/i);
  });

  it('validates Indian client identifiers and masks PAN unless revealed', async () => {
    const owner = await registerFirm('Pan');
    expect((await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: 'Bad PAN', pan: '12345' })).status).toBe(400);
    expect((await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: 'Bad PIN', pincode: '012345' })).status).toBe(400);
    expect((await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: 'Bad phone', phone: '12345' })).status).toBe(400);
    const ok = await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: 'Good IDs', pan: 'abcpe1234f', pincode: '110001', phone: '+91 9000000001' });
    expect(ok.status).toBe(201);
    const detail = await as(owner).get(`/clients/${ok.body.data.id}`);
    expect(JSON.stringify(detail.body)).not.toContain('ABCPE1234F');
    const reveal = await as(owner).post(`/clients/${ok.body.data.id}/pii-reveal`);
    expect(JSON.stringify(reveal.body)).toContain('ABCPE1234F');
  });

  it('search requires at least two characters', async () => {
    const owner = await registerFirm('Search');
    await createClient(owner, 'Searchable Person');
    expect((await as(owner).get('/search?q=a')).status).toBe(400);
    const res = await as(owner).get('/search?q=Searchable');
    expect(res.body.data.clients).toHaveLength(1);
  });

  it('security headers are present', async () => {
    const res = await request(app).get(`${API}/health`);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('rate limiter answers 429 in the standard envelope', async () => {
    const mini = express();
    mini.use(requestId);
    mini.get('/x', createLimiter(2, 60_000), (_req, res) => {
      res.json({ ok: true });
    });
    expect((await request(mini).get('/x')).status).toBe(200);
    expect((await request(mini).get('/x')).status).toBe(200);
    const limited = await request(mini).get('/x');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
