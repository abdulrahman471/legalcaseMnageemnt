import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DocumentCategory, DocumentVisibility } from '@lexflow/shared';
import { api, type PageMeta } from '@/lib/api';

/** Mirrors backend documents.types.ts (dates as ISO strings). */
export interface DocumentVersion {
  versionNumber: number;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  createdAt: string;
}

export interface LegalDocument {
  id: string;
  title: string;
  description: string | null;
  category: DocumentCategory;
  visibility: DocumentVisibility;
  currentVersion: number;
  case: { id: string; caseRef: string; title: string } | null;
  client: { id: string; name: string } | null;
  uploadedBy: { id: string; fullName: string };
  version: DocumentVersion | null;
  createdAt: string;
  updatedAt: string;
  /** Computed by the server for the requesting member. */
  canEdit: boolean;
  canDelete: boolean;
  canDownload: boolean;
}

export interface DocumentAccessEntry {
  id: string;
  action: string;
  versionNumber: number;
  user: { id: string; fullName: string };
  ipAddress: string | null;
  createdAt: string;
}

export interface DocumentDetail extends LegalDocument {
  /** Present only for the uploader and members holding audit:read. */
  accessLog: DocumentAccessEntry[] | null;
}

/** One entry of GET /documents/:id/versions (newest first). */
export interface DocumentVersionEntry extends DocumentVersion {
  id: string;
  uploadedBy: { id: string; fullName: string };
  isCurrent: boolean;
}

/** One entry of GET /documents/deleted ("Recently deleted"). */
export interface DeletedDocument extends LegalDocument {
  deletedAt: string;
  deletedBy: { id: string; fullName: string } | null;
  restorableUntil: string;
  /** False once the restore window has passed. */
  canRestore: boolean;
}

export interface DeletedDocumentsMeta extends PageMeta {
  restoreWindowDays: number;
}

export interface DeletedDocumentListParams {
  page?: number;
  limit?: number;
  q?: string;
  caseId?: string;
  clientId?: string;
}

export interface DocumentListParams {
  page?: number;
  limit?: number;
  q?: string;
  caseId?: string;
  clientId?: string;
  category?: DocumentCategory | '';
  visibility?: DocumentVisibility | '';
  mine?: boolean;
  sortBy?: 'createdAt' | 'title' | 'category';
  sortOrder?: 'asc' | 'desc';
}

export const documentKeys = { all: ['documents'] as const };

export function useDocuments(params: DocumentListParams, enabled = true) {
  return useQuery({
    queryKey: ['documents', 'list', params],
    queryFn: ({ signal }) => api.list<LegalDocument>('/documents', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useDocument(id: string | undefined) {
  return useQuery({
    queryKey: ['documents', id],
    queryFn: ({ signal }) => api.get<DocumentDetail>(`/documents/${id}`, undefined, signal),
    enabled: !!id,
  });
}

export function useDocumentVersions(id: string | undefined) {
  return useQuery({
    queryKey: ['documents', id, 'versions'],
    queryFn: ({ signal }) => api.get<DocumentVersionEntry[]>(`/documents/${id}/versions`, undefined, signal),
    enabled: !!id,
  });
}

export function useDeletedDocuments(params: DeletedDocumentListParams, enabled = true) {
  return useQuery({
    queryKey: ['documents', 'deleted', params],
    queryFn: ({ signal }) => api.list<DeletedDocument, DeletedDocumentsMeta>('/documents/deleted', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}
