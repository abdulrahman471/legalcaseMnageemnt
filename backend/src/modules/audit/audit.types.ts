export interface AuditEntry {
  /** Dotted verb, e.g. `case.create`, `document.download`, `auth.login_failed`. */
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}

export interface AuditLogDto {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actor: { id: string; fullName: string; email: string } | null;
  beforeJson: unknown;
  afterJson: unknown;
  metadataJson: unknown;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}
