import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { config, type AppConfig } from '../../config/env';
import { logger } from '../../config/logger';
import { assertNoOpenTransaction, runAfterCommit } from '../db/prisma';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailAdapter {
  readonly provider: string;
  send(message: EmailMessage): Promise<void>;
  /** Cheap connectivity/auth check for health reporting; undefined when the adapter sends nothing. */
  verify?(): Promise<boolean>;
}

/** Development: prints the message (including action links) to the API log. Never used in production. */
class ConsoleEmailAdapter implements EmailAdapter {
  readonly provider = 'console';
  async send(message: EmailMessage): Promise<void> {
    logger.info({ email: { to: message.to, subject: message.subject } }, `\n----- EMAIL (dev console) -----\n${message.text}\n-------------------------------`);
  }
}

/** Tests: keeps messages in memory so suites can read verification/reset/invite links. */
export class MemoryEmailAdapter implements EmailAdapter {
  readonly provider = 'memory';
  readonly outbox: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.outbox.push(message);
  }
  lastTo(to: string): EmailMessage | undefined {
    return [...this.outbox].reverse().find((m) => m.to === to);
  }
}

/** Resend's SMTP relay (https://resend.com/docs/send-with-smtp, checked 2026-12-22). */
export const RESEND_SMTP = { host: 'smtp.resend.com', port: 465, user: 'resend' } as const;

type MailSettings = Pick<
  AppConfig,
  'EMAIL_PROVIDER' | 'EMAIL_HOST' | 'EMAIL_PORT' | 'EMAIL_USER' | 'EMAIL_PASSWORD' | 'RESEND_API_KEY' | 'NODE_ENV'
>;

/**
 * Transport options for the SMTP-based providers. `resend` is SMTP with fixed host/port/user and the
 * API key as password, over implicit TLS. Pure function: unit-tested without sending mail.
 */
/** A slow or silent mail server must not hold a request (or an after-commit task) open for minutes. */
const SMTP_TIMEOUTS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 } as const;

export function smtpTransportOptions(c: MailSettings): SMTPTransport.Options {
  if (c.EMAIL_PROVIDER === 'resend') {
    if (!c.RESEND_API_KEY) throw new Error('EMAIL_PROVIDER=resend requires RESEND_API_KEY');
    return {
      host: RESEND_SMTP.host,
      port: RESEND_SMTP.port,
      secure: true,
      requireTLS: true,
      auth: { user: RESEND_SMTP.user, pass: c.RESEND_API_KEY },
      ...SMTP_TIMEOUTS,
    };
  }
  if (!c.EMAIL_HOST) throw new Error('EMAIL_PROVIDER=smtp requires EMAIL_HOST');
  const port = c.EMAIL_PORT ?? 587;
  return {
    host: c.EMAIL_HOST,
    port,
    // Implicit TLS ports (465, and 2465 used by e.g. Resend); other ports upgrade with STARTTLS.
    secure: [465, 2465].includes(port),
    // Never fall back to plaintext in production (local Mailpit has no TLS, so only enforced there).
    requireTLS: c.NODE_ENV === 'production',
    auth: c.EMAIL_USER ? { user: c.EMAIL_USER, pass: c.EMAIL_PASSWORD } : undefined,
    ...SMTP_TIMEOUTS,
  };
}

class SmtpEmailAdapter implements EmailAdapter {
  private readonly transport: ReturnType<typeof nodemailer.createTransport>;
  constructor(
    readonly provider: 'smtp' | 'resend',
    options: SMTPTransport.Options,
  ) {
    this.transport = nodemailer.createTransport(options);
  }
  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({ from: config.EMAIL_FROM, ...message });
  }
  /** Opens a connection and authenticates (no message is sent). */
  async verify(): Promise<boolean> {
    return this.transport.verify();
  }
}

function createAdapter(): EmailAdapter {
  if (config.EMAIL_PROVIDER === 'memory') return new MemoryEmailAdapter();
  if (config.EMAIL_PROVIDER === 'smtp' || config.EMAIL_PROVIDER === 'resend') {
    return new SmtpEmailAdapter(config.EMAIL_PROVIDER, smtpTransportOptions(config));
  }
  if (config.isProduction) throw new Error('EMAIL_PROVIDER=console is not allowed in production');
  return new ConsoleEmailAdapter();
}

export const email: EmailAdapter = createAdapter();

/** `priya.sharma@firm.test` -> `p***@firm.test`: enough to spot a domain problem, not to identify the person. */
export const maskEmailAddress = (address: string): string => {
  const at = address.lastIndexOf('@');
  return at > 0 ? `${address[0]}***${address.slice(at)}` : '***';
};

/** Email delivery must never break the API flow that triggered it (e.g. registration). */
export async function sendEmailSafely(message: EmailMessage): Promise<void> {
  // Never talk to a mail server while a database transaction is open: wait for the commit, and
  // send nothing if the transaction rolls back.
  await runAfterCommit(async () => {
    assertNoOpenTransaction('email.send');
    try {
      await email.send(message);
    } catch (err) {
      logger.error({ err, to: maskEmailAddress(message.to), subject: message.subject }, 'Email delivery failed');
    }
  });
}

export const appLink = (pathAndQuery: string): string => `${config.allowedOrigins[0]}${pathAndQuery}`;
