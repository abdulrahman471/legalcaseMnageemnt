import { config } from '../../config/env';
import { AppError } from '../errors';

/**
 * AUTH-10. An unverified account may work for `EMAIL_VERIFICATION_GRACE_HOURS` after it was created;
 * after that, firm data is closed to it until the address is verified. The clock starts at the later
 * of the account's creation and `EMAIL_VERIFICATION_ENFORCED_FROM`, so switching enforcement on does
 * not shut out accounts that were already unverified. Accounts claimed from an old invitation keep
 * the invitation's date, so they verify promptly; registration sends them the link.
 */
export function verificationDeadline(user: { emailVerifiedAt: Date | null; createdAt: Date }): Date | null {
  if (user.emailVerifiedAt) return null;
  const enforcedFrom = config.EMAIL_VERIFICATION_ENFORCED_FROM?.getTime() ?? 0;
  const start = Math.max(user.createdAt.getTime(), enforcedFrom);
  return new Date(start + config.EMAIL_VERIFICATION_GRACE_HOURS * 3_600_000);
}

export function assertVerifiedOrInGrace(user: { emailVerifiedAt: Date | null; createdAt: Date }, now = new Date()): void {
  const deadline = verificationDeadline(user);
  if (deadline && deadline <= now) {
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Verify your email address to keep using LEXFLOW. Use the link we sent, or ask for a new one.',
    );
  }
}
