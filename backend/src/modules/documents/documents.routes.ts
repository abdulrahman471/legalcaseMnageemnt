import { downloadRateLimit } from '../../middleware/security';
import { createModuleRouter } from '../../shared/http/router';
import { documentsController as c } from './documents.controller';
import {
  documentIdParams,
  documentVersionParams,
  listDeletedDocumentsQuery,
  listDocumentsQuery,
  updateDocumentBody,
  uploadDocumentBody,
  uploadVersionBody,
  verifyCopyBody,
} from './documents.validation';

const r = createModuleRouter('/documents', 'Documents');

r.get('/', { summary: 'List documents visible to you (case access + private visibility rules)', permission: 'documents:read', query: listDocumentsQuery }, c.list);
r.post(
  '/',
  {
    summary: 'Upload a document (multipart, field "file"; pdf/docx/doc/png/jpg/txt; size, type & signature checked)',
    permission: ['documents:read', 'documents:write'],
    upload: true,
    body: uploadDocumentBody,
  },
  c.upload,
);
r.post(
  '/verify-copy',
  {
    summary: 'Check whether a file is identical (SHA-256) to a version on record; the file is hashed, never stored',
    permission: 'documents:read',
    upload: true,
    body: verifyCopyBody,
    successStatus: 200,
  },
  c.verifyCopy,
);
// Registered before '/:id' so "deleted" is never parsed as a document id.
r.get(
  '/deleted',
  {
    summary: 'Recently deleted documents you could see (restorable within DOCUMENT_RESTORE_WINDOW_DAYS)',
    permission: ['documents:read', 'documents:delete'],
    query: listDeletedDocumentsQuery,
  },
  c.listDeleted,
);
r.get(
  '/:id/integrity',
  {
    summary: 'Re-read every stored version and compare its SHA-256 with the value recorded at upload (audited)',
    permission: 'documents:read',
    params: documentIdParams,
    before: [downloadRateLimit],
  },
  c.integrity,
);
r.get('/:id', { summary: 'Document metadata (+ access log for uploader / auditors)', permission: 'documents:read', params: documentIdParams }, c.get);
r.get(
  '/:id/download',
  {
    summary: 'Download the file (authorized, access-logged, attachment only)',
    permission: ['documents:read', 'documents:download'],
    params: documentIdParams,
    before: [downloadRateLimit],
  },
  c.download,
);
r.get('/:id/versions', { summary: 'Version history, newest first', permission: 'documents:read', params: documentIdParams }, c.listVersions);
r.post(
  '/:id/versions',
  {
    summary: 'Upload a new version (multipart, field "file"; same size, type & signature checks as upload)',
    permission: ['documents:read', 'documents:write'],
    upload: true,
    params: documentIdParams,
    body: uploadVersionBody,
  },
  c.uploadVersion,
);
r.get(
  '/:id/versions/:versionId/download',
  {
    summary: 'Download one specific version (authorized, access-logged, attachment only)',
    permission: ['documents:read', 'documents:download'],
    params: documentVersionParams,
    before: [downloadRateLimit],
  },
  c.downloadVersion,
);
r.post(
  '/:id/restore',
  {
    summary: 'Restore a soft-deleted document within the restore window (422 once it has passed)',
    permission: ['documents:read', 'documents:delete'],
    params: documentIdParams,
    successStatus: 200,
  },
  c.restore,
);
r.patch('/:id', { summary: 'Edit title, category or visibility', permission: ['documents:read', 'documents:write'], params: documentIdParams, body: updateDocumentBody }, c.update);
r.delete('/:id', { summary: 'Remove a document (soft delete; file retained)', permission: ['documents:read', 'documents:delete'], params: documentIdParams }, c.remove);

export const documentsRouter = r.router;
