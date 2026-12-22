import type { RequestHandler } from 'express';
import { accountRateLimit, authRateLimit, refreshRateLimit, requireCsrf } from '../../middleware/security';
import { verifyAccessToken } from '../../shared/security/crypto';
import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { authController } from './auth.controller';
import {
  acceptInviteBody,
  changePasswordBody,
  forgotPasswordBody,
  inviteTokenParams,
  loginBody,
  registerBody,
  resetPasswordBody,
  switchOrganizationBody,
  tokenBody,
  updateProfileBody,
} from './auth.validation';

const r = createModuleRouter('/auth', 'Authentication');

/** Logout accepts an optional (possibly expired-soon) bearer token to identify the session family. */
const optionalBearer: RequestHandler = (req, _res, next) => {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) {
    const claims = verifyAccessToken(header.slice(7).trim());
    if (claims) req.authUser = { userId: claims.sub, tokenFamilyId: claims.fam };
  }
  next();
};

// ---- Public, rate-limited credential endpoints
r.post(
  '/register',
  {
    summary: 'Register a firm and its owner account',
    auth: 'public',
    before: [authRateLimit],
    body: registerBody,
  },
  authController.register,
);
r.post(
  '/login',
  { summary: 'Sign in', auth: 'public', before: [authRateLimit], body: loginBody, successStatus: 200 },
  authController.login,
);
r.post(
  '/verify-email',
  {
    summary: 'Verify email with a single-use token',
    auth: 'public',
    before: [authRateLimit],
    body: tokenBody,
    successStatus: 200,
  },
  authController.verifyEmail,
);
r.post(
  '/forgot-password',
  {
    summary: 'Request a password reset link (no account enumeration)',
    auth: 'public',
    before: [authRateLimit],
    body: forgotPasswordBody,
    successStatus: 200,
  },
  authController.forgotPassword,
);
r.post(
  '/reset-password',
  {
    summary: 'Reset password; revokes all sessions',
    auth: 'public',
    before: [authRateLimit],
    body: resetPasswordBody,
    successStatus: 200,
  },
  authController.resetPassword,
);
r.get(
  '/invitations/:token',
  {
    summary: 'Preview an organization invitation',
    auth: 'public',
    before: [authRateLimit],
    params: inviteTokenParams,
  },
  authController.previewInvite,
);
r.post(
  '/accept-invite',
  {
    summary: 'Accept an invitation and sign in',
    auth: 'public',
    before: [authRateLimit],
    body: acceptInviteBody,
    successStatus: 200,
  },
  authController.acceptInvite,
);

// ---- Cookie-authenticated (refresh token) — Origin + double-submit CSRF protected
r.post(
  '/refresh',
  {
    summary: 'Rotate the refresh token (cookie) and issue a new access token',
    auth: 'public',
    before: [refreshRateLimit, requireCsrf],
    successStatus: 200,
  },
  authController.refresh,
);
r.post(
  '/logout',
  {
    summary: 'Sign out: revoke this session family',
    auth: 'public',
    before: [requireCsrf, optionalBearer],
    successStatus: 200,
  },
  authController.logout,
);

// ---- Signed-in user (no organization context needed)
r.get('/me', { summary: 'Current user and organization memberships', auth: 'user' }, authController.me);
r.patch(
  '/me',
  { summary: 'Update own profile', auth: 'user', body: updateProfileBody },
  authController.updateProfile,
);
r.post(
  '/change-password',
  {
    summary: 'Change password; signs out other devices',
    auth: 'user',
    before: [accountRateLimit],
    body: changePasswordBody,
    successStatus: 200,
  },
  authController.changePassword,
);
r.post(
  '/resend-verification',
  { summary: 'Resend the email verification link', auth: 'user', before: [accountRateLimit], successStatus: 200 },
  authController.resendVerification,
);
r.get('/sessions', { summary: 'List my active sessions', auth: 'user' }, authController.sessions);
r.delete(
  '/sessions/:id',
  { summary: 'Revoke a session (device)', auth: 'user', params: idParams },
  authController.revokeSession,
);
r.post(
  '/switch-organization',
  {
    summary: 'Switch the active organization',
    auth: 'user',
    body: switchOrganizationBody,
    successStatus: 200,
  },
  authController.switchOrganization,
);

export const authRouter = r.router;
