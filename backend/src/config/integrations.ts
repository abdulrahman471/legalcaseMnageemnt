import { config, missingVars, requiredIntegrationVars, type Env } from './env';

/**
 * Central, typed view of every external integration, derived from the validated environment.
 * `missing` lists environment variable NAMES only — never values, hosts, buckets or keys — so this
 * object is safe to log and to summarise in API responses.
 *
 * Feature-flag style: an integration is `enabled` only when a real provider is configured.
 */
export type IntegrationName = 'email' | 'storage' | 'malwareScan' | 'monitoring' | 'ai';

export interface IntegrationConfig {
  enabled: boolean;
  provider: string;
  /** Variable names still needed to enable (or complete) the integration. */
  missing: string[];
  /** Short human explanation; never contains configuration values. */
  note?: string;
}

export function resolveIntegrations(e: Env): Record<IntegrationName, IntegrationConfig> {
  const required = requiredIntegrationVars(e);

  const email: IntegrationConfig =
    e.EMAIL_PROVIDER === 'smtp' || e.EMAIL_PROVIDER === 'resend'
      ? { enabled: true, provider: e.EMAIL_PROVIDER, missing: missingVars(e, required.email) }
      : {
          enabled: false,
          provider: e.EMAIL_PROVIDER,
          missing: [],
          note:
            e.EMAIL_PROVIDER === 'console'
              ? 'Development: emails are printed to the API log, not sent'
              : 'Tests: emails are kept in memory, not sent',
        };

  const storage: IntegrationConfig =
    e.STORAGE_PROVIDER === 's3'
      ? { enabled: true, provider: 's3', missing: missingVars(e, required.storage) }
      : { enabled: true, provider: 'local', missing: [], note: 'Private directory on the API host' };

  const malwareScan: IntegrationConfig =
    e.MALWARE_SCAN === 'clamav'
      ? {
          enabled: true,
          provider: 'clamav',
          missing: missingVars(e, required.malwareScan),
          note: e.MALWARE_SCAN_FAIL_CLOSED
            ? 'Uploads are refused while the scanner is unavailable'
            : 'Uploads are accepted unscanned while the scanner is unavailable',
        }
      : {
          enabled: false,
          provider: 'none',
          missing: ['MALWARE_SCAN', 'CLAMAV_HOST'],
          note: 'Uploaded documents are not scanned',
        };

  const monitoring: IntegrationConfig = e.SENTRY_DSN
    ? { enabled: true, provider: 'sentry', missing: [] }
    : {
        enabled: false,
        provider: 'none',
        missing: ['SENTRY_DSN'],
        note: 'Server errors are only written to the log',
      };

  const ai: IntegrationConfig =
    e.AI_PROVIDER === 'anthropic'
      ? {
          enabled: true,
          provider: 'anthropic',
          missing: missingVars(e, required.ai),
          note: `Model ${e.AI_MODEL}. Each firm owner must still switch the assistant on.`,
        }
      : { enabled: false, provider: 'none', missing: ['AI_PROVIDER', 'ANTHROPIC_API_KEY'], note: 'The AI matter assistant is off' };

  return { email, storage, malwareScan, monitoring, ai };
}

export const integrations: Readonly<Record<IntegrationName, IntegrationConfig>> = resolveIntegrations(config);
