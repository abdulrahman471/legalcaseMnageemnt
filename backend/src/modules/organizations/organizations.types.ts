export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  jurisdictionDefault: string;
  timezone: string;
  caseRefPrefix: string;
  subscriptionTier: string;
  createdAt: Date;
  memberCount: number;
}
