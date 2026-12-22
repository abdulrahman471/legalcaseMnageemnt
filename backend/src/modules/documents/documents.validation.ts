import { z } from 'zod';
import { DOCUMENT_CATEGORIES, DOCUMENT_VISIBILITIES } from '@lexflow/shared';
import { booleanQuery, optionalText, optionalUuid, paginationQuery, searchQuery, text, uuid } from '../../shared/validation';

/** Multipart form fields (all arrive as strings). The file itself is in field "file". */
export const uploadDocumentBody = z
  .object({
    caseId: optionalUuid(),
    clientId: optionalUuid(),
    title: optionalText(200),
    description: optionalText(1000),
    category: z.enum(DOCUMENT_CATEGORIES),
    visibility: z.enum(DOCUMENT_VISIBILITIES).default('TEAM'),
  })
  .refine((b) => !!b.caseId || !!b.clientId, {
    message: 'Link the document to a case or a client',
    path: ['caseId'],
  });
export type UploadDocumentBody = z.infer<typeof uploadDocumentBody>;

export const updateDocumentBody = z.object({
  title: text(200).optional(),
  description: optionalText(1000),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
});
export type UpdateDocumentBody = z.infer<typeof updateDocumentBody>;

export const listDocumentsQuery = paginationQuery(['createdAt', 'title', 'category'], 'createdAt').extend({
  q: searchQuery(),
  caseId: optionalUuid(),
  clientId: optionalUuid(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
  mine: booleanQuery(),
});
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuery>;

export const listDeletedDocumentsQuery = paginationQuery(['deletedAt', 'title'], 'deletedAt').extend({
  q: searchQuery(),
  caseId: optionalUuid(),
  clientId: optionalUuid(),
});
export type ListDeletedDocumentsQuery = z.infer<typeof listDeletedDocumentsQuery>;

/** A new version carries only the file (field "file"); no other multipart fields are accepted. */
export const uploadVersionBody = z.object({}).strict();

export const documentIdParams = z.object({ id: uuid() });
export const documentVersionParams = z.object({ id: uuid(), versionId: uuid() });

/** Verify-a-copy takes only the file (field "file"); no other fields. */
export const verifyCopyBody = z.object({}).strict();
