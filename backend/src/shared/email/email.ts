import nodemailer from 'nodemailer';
import { config } from '../../config/env';
import { logger } from '../../config/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailAdapter {
  send(message: EmailMessage): Promise<void>;
}

/** Development: prints the message (including action links) to the API log. Never used in production. */
class ConsoleEmailAdapter implements EmailAdapter {
  async send(message: EmailMessage): Promise<void> {
    logger.info({ email: { to: message.to, subject: message.subject } }, `\n----- EMAIL (dev console) -----\n${message.text}\n-------------------------------`);
  }
}

/** Tests: keeps messages in memory so suites can read verification/reset/invite links. */
export class MemoryEmailAdapter implements EmailAdapter {
  readonly outbox: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.outbox.push(message);
  }
  lastTo(to: string): EmailMessage | undefined {
    return [...this.outbox].reverse().find((m) => m.to === to);
  }
}

class SmtpEmailAdapter implements EmailAdapter {
  private readonly transport = nodemailer.createTransport({
    host: config.EMAIL_HOST,
    port: config.EMAIL_PORT ?? 587,
    secure: (config.EMAIL_PORT ?? 587) === 465,
    auth: config.EMAIL_USER ? { user: config.EMAIL_USER, pass: config.EMAIL_PASSWORD } : undefined,
  });
  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({ from: config.EMAIL_FROM, ...message });
  }
}

function createAdapter(): EmailAdapter {
  if (config.EMAIL_PROVIDER === 'memory') return new MemoryEmailAdapter();
  if (config.EMAIL_PROVIDER === 'smtp') {
    if (!config.EMAIL_HOST) throw new Error('EMAIL_PROVIDER=smtp requires EMAIL_HOST');
    return new SmtpEmailAdapter();
  }
  if (config.isProduction) throw new Error('EMAIL_PROVIDER=console is not allowed in production');
  return new ConsoleEmailAdapter();
}

export const email: EmailAdapter = createAdapter();

/** Email delivery must never break the API flow that triggered it (e.g. registration). */
export async function sendEmailSafely(message: EmailMessage): Promise<void> {
  try {
    await email.send(message);
  } catch (err) {
    logger.error({ err, to: message.to, subject: message.subject }, 'Email delivery failed');
  }
}

export const appLink = (pathAndQuery: string): string => `${config.allowedOrigins[0]}${pathAndQuery}`;
