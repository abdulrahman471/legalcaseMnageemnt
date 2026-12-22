import type { DocumentCategory, DocumentVisibility } from '@prisma/client';

export interface DocumentVersionDto {
  versionNumber: number;
  originalFilename: string;
  mimeType: string;
  /** Bytes. Uploads are capped well below Number.MAX_SAFE_INTEGER. */
  sizeBytes: number;
  sha256Checksum: string;
  createdAt: Date;
}

export interface DocumentDto {
  id: string;
  title: string;
  description: string | null;
  category: DocumentCategory;
  visibility: DocumentVisibility;
  currentVersion: number;
  case: { id: string; caseRef: string; title: string } | null;
  client: { id: string; name: string } | null;
  uploadedBy: { id: string; fullName: string };
  version: DocumentVersionDto | null;
  createdAt: Date;
  updatedAt: Date;
  /** Computed for the requesting member. */
  canEdit: boolean;
  canDelete: boolean;
  canDownload: boolean;
}

/** One entry of a document's version history (newest first). */
export interface DocumentVersionHistoryDto extends DocumentVersionDto {
  id: string;
  uploadedBy: { id: string; fullName: string };
  /** True for the version served by the plain download endpoint. */
  isCurrent: boolean;
}

/** A soft-deleted document, as listed in "Recently deleted". */
export interface DeletedDocumentDto extends DocumentDto {
  deletedAt: Date;
  deletedBy: { id: string; fullName: string } | null;
  /** Last moment the document can be restored (deletedAt + restore window). */
  restorableUntil: Date;
  /** False once the restore window has passed. */
  canRestore: boolean;
}

export interface DocumentAccessDto {
  id: string;
  action: string;
  versionNumber: number;
  user: { id: string; fullName: string };
  ipAddress: string | null;
  createdAt: Date;
}

export interface DocumentDetailDto extends DocumentDto {
  /** Present only for the uploader and members holding audit:read. */
  accessLog: DocumentAccessDto[] | null;
}

/** An uploaded file after it passed size, extension, MIME and content-signature checks. */
export interface VerifiedUpload {
  buffer: Buffer;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface DownloadHandle {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}
