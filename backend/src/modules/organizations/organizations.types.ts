/** The caller's effective access in the active organization (drives what the UI shows). */
export interface MyAccessDto {
  organizationId: string;
  membershipId: string;
  roleKey: string;
  roleName: string;
  permissions: string[];
  lawyerProfileId: string | null;
}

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

/** BL-R1-10: one JSON document with every tenant table of the firm (secrets removed). */
export interface OrganizationExportDto {
  format: 'lexflow-export';
  version: 1;
  exportedAt: string;
  organization: Record<string, unknown>;
  /** Firm members with their names and emails (from memberships; the global users table is not exported). */
  members: Record<string, unknown>[];
  /** Table name → rows of this firm only. */
  tables: Record<string, Record<string, unknown>[]>;
  counts: Record<string, number>;
  notes: string[];
}

/** Admin view of external integrations: status only — no hosts, buckets, keys or DSNs. */
export interface IntegrationStatusDto {
  enabled: boolean;
  provider: string;
  healthy: boolean | null;
  detail: string;
}

export type IntegrationsDto = Record<
  'email' | 'storage' | 'malwareScan' | 'monitoring',
  IntegrationStatusDto
>;
