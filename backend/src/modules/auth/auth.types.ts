export interface MembershipSummary {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roleKey: string;
  roleName: string;
  joinedAt: Date | null;
}

export interface CurrentUserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  emailVerified: boolean;
  /** When an unverified account loses access to firm data; null once verified. */
  emailVerificationDeadline: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  memberships: MembershipSummary[];
  activeOrganizationId: string | null;
}

/** Returned by register / login / refresh / accept-invite. The refresh token itself only ever
 *  travels in the HttpOnly cookie, never in the JSON body. */
export interface AuthSession {
  accessToken: string;
  accessTokenExpiresAt: Date;
  csrfToken: string;
  user: CurrentUserDto;
}

export interface IssuedSession extends AuthSession {
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}
