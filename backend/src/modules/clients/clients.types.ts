import type { ClientStatus, ClientType } from '@prisma/client';

export interface ClientContactDto {
  id: string;
  name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
}

export interface ClientDto {
  id: string;
  clientType: ClientType;
  name: string;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  /** Always masked (e.g. XXXXXX234F). Use the audited reveal endpoint for the full value. */
  panMasked: string | null;
  gstin: string | null;
  occupation: string | null;
  notes: string | null;
  status: ClientStatus;
  consentRecordedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  caseCount: number;
  openCaseCount?: number;
}

export interface ClientDetailDto extends ClientDto {
  contacts: ClientContactDto[];
  createdBy: { id: string; fullName: string } | null;
}

export type ClientDuplicateField = 'name' | 'email' | 'phone' | 'pan';

/** A possible duplicate inside the same firm. Never carries the PAN or other client details. */
export interface ClientDuplicateDto {
  id: string;
  name: string;
  clientType: ClientType;
  status: ClientStatus;
  archived: boolean;
  matched: ClientDuplicateField[];
}
