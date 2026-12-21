import type { MembershipStatus } from '@prisma/client';

export interface MemberDto {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  status: MembershipStatus;
  role: { id: string; key: string; name: string };
  joinedAt: Date | null;
  invitedAt: Date;
  inviteExpiresAt: Date | null;
  lastLoginAt: Date | null;
  lawyerProfileId: string | null;
  staffProfileId: string | null;
}
