import { integrations, type IntegrationName } from '../../config/integrations';
import { logger } from '../../config/logger';
import { email } from '../email/email';
import { malwareScanner } from '../security/malware-scan';
import { storage } from '../storage/storage';

/**
 * Live integration status for administrators. Deliberately coarse: no hosts, endpoints, bucket
 * names, keys, DSNs or raw provider error messages ever leave the server (details go to the log).
 */
export interface IntegrationHealth {
  enabled: boolean;
  provider: string;
  /** true/false from a cheap live check; null when there is nothing to check. */
  healthy: boolean | null;
  detail: string;
}

const CHECK_TIMEOUT_MS = 5_000;

async function probe(name: IntegrationName, check: () => Promise<boolean>): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      check(),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), CHECK_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    logger.warn({ err, integration: name }, 'Integration health check failed');
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkIntegrations(): Promise<Record<IntegrationName, IntegrationHealth>> {
  const { email: emailCfg, storage: storageCfg, malwareScan: scanCfg, monitoring: monCfg, ai: aiCfg } = integrations;
  const verifyEmail = email.verify?.bind(email);
  const scanner = malwareScanner;

  const [emailOk, storageOk, scanOk] = await Promise.all([
    verifyEmail ? probe('email', verifyEmail) : Promise.resolve(null),
    probe('storage', () => storage.check()),
    scanner ? probe('malwareScan', () => scanner.ping()) : Promise.resolve(null),
  ]);

  return {
    email: {
      enabled: emailCfg.enabled,
      provider: emailCfg.provider,
      healthy: emailOk,
      detail:
        emailOk === null
          ? (emailCfg.note ?? 'Not checked')
          : emailOk
            ? 'Mail server connection and sign-in verified'
            : 'Mail server could not be reached or rejected the sign-in',
    },
    storage: {
      enabled: storageCfg.enabled,
      provider: storageCfg.provider,
      healthy: storageOk,
      detail: storageOk ? 'Document storage reachable' : 'Document storage is not reachable',
    },
    malwareScan: {
      enabled: scanCfg.enabled,
      provider: scanCfg.provider,
      healthy: scanOk,
      detail:
        scanOk === null
          ? (scanCfg.note ?? 'Not configured')
          : scanOk
            ? 'Scanner answered PING'
            : 'Scanner did not answer PING',
    },
    monitoring: {
      enabled: monCfg.enabled,
      provider: monCfg.provider,
      // Sentry has no cheap, side-effect-free check: sending a test event would create noise.
      healthy: null,
      detail: monCfg.enabled
        ? 'Error reporting is configured (not live-checked)'
        : (monCfg.note ?? 'Not configured'),
    },
    ai: {
      enabled: aiCfg.enabled,
      provider: aiCfg.provider,
      // A live check would send a billable request; the first real draft is the check.
      healthy: null,
      detail: aiCfg.enabled ? 'AI provider is configured (not live-checked; firms must still opt in)' : (aiCfg.note ?? 'Not configured'),
    },
  };
}
