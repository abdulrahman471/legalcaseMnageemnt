import type { CookieOptions, Request, Response } from 'express';
import { config } from '../../config/env';
import { CSRF_COOKIE } from '../../middleware/security';
import { authUserOf, requestMeta } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { authService } from './auth.service';
import type { AuthSession, IssuedSession } from './auth.types';
import type {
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

export const REFRESH_COOKIE = 'lf_rt';

const baseCookie: CookieOptions = {
  secure: config.isProduction,
  sameSite: 'lax',
};

/** The refresh token is HttpOnly and only sent to /api/v1/auth — scripts can never read it. */
function setSessionCookies(res: Response, session: IssuedSession): AuthSession {
  res.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...baseCookie,
    httpOnly: true,
    path: '/api/v1/auth',
    expires: session.refreshTokenExpiresAt,
  });
  res.cookie(CSRF_COOKIE, session.csrfToken, {
    ...baseCookie,
    httpOnly: false,
    path: '/',
    expires: session.refreshTokenExpiresAt,
  });
  const { refreshToken: _rt, refreshTokenExpiresAt: _rte, ...publicSession } = session;
  return publicSession;
}

function clearSessionCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie, httpOnly: true, path: '/api/v1/auth' });
  res.clearCookie(CSRF_COOKIE, { ...baseCookie, path: '/' });
}

const refreshCookie = (req: Request): string | undefined =>
  (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;

export const authController = {
  register: (async ({ body }, req, res) => {
    const session = await authService.register(body, requestMeta(req));
    sendCreated(res, setSessionCookies(res, session));
  }) satisfies H<typeof registerBody>,

  login: (async ({ body }, req, res) => {
    const session = await authService.login(body, requestMeta(req));
    sendOk(res, setSessionCookies(res, session));
  }) satisfies H<typeof loginBody>,

  refresh: (async (_i, req, res) => {
    try {
      const session = await authService.refresh(refreshCookie(req), requestMeta(req));
      sendOk(res, setSessionCookies(res, session));
    } catch (err) {
      clearSessionCookies(res);
      throw err;
    }
  }) satisfies H,

  logout: (async (_i, req, res) => {
    const result = await authService.logout(refreshCookie(req), req.authUser, requestMeta(req));
    clearSessionCookies(res);
    sendOk(res, result);
  }) satisfies H,

  me: (async (_i, req, res) => sendOk(res, await authService.me(authUserOf(req)))) satisfies H,

  updateProfile: (async ({ body }, req, res) =>
    sendOk(res, await authService.updateProfile(authUserOf(req), body, requestMeta(req)))) satisfies H<typeof updateProfileBody>,

  changePassword: (async ({ body }, req, res) =>
    sendOk(
      res,
      await authService.changePassword(authUserOf(req), body.currentPassword, body.newPassword, requestMeta(req)),
    )) satisfies H<typeof changePasswordBody>,

  verifyEmail: (async ({ body }, req, res) =>
    sendOk(res, await authService.verifyEmail(body.token, requestMeta(req)))) satisfies H<typeof tokenBody>,

  resendVerification: (async (_i, req, res) => sendOk(res, await authService.resendVerification(authUserOf(req)))) satisfies H,

  forgotPassword: (async ({ body }, req, res) =>
    sendOk(res, await authService.forgotPassword(body.email, requestMeta(req)))) satisfies H<typeof forgotPasswordBody>,

  resetPassword: (async ({ body }, req, res) =>
    sendOk(res, await authService.resetPassword(body.token, body.password, requestMeta(req)))) satisfies H<typeof resetPasswordBody>,

  sessions: (async (_i, req, res) => sendOk(res, await authService.listSessions(authUserOf(req)))) satisfies H,

  revokeSession: (async ({ params }, req, res) => {
    const result = await authService.revokeSession(authUserOf(req), params.id, requestMeta(req));
    if (result.current) clearSessionCookies(res);
    sendOk(res, result);
  }) satisfies H<undefined, undefined, typeof idParams>,

  switchOrganization: (async ({ body }, req, res) =>
    sendOk(res, await authService.switchOrganization(authUserOf(req), body.organizationId))) satisfies H<typeof switchOrganizationBody>,

  previewInvite: (async ({ params }, _req, res) => sendOk(res, await authService.previewInvite(params.token))) satisfies H<
    undefined,
    undefined,
    typeof inviteTokenParams
  >,

  acceptInvite: (async ({ body }, req, res) => {
    const session = await authService.acceptInvite(body, requestMeta(req));
    sendOk(res, setSessionCookies(res, session));
  }) satisfies H<typeof acceptInviteBody>,
};
