import { downloadRateLimit } from '../../middleware/security';
import { createModuleRouter } from '../../shared/http/router';
import { documentsController as c } from './documents.controller';
import { documentIdParams, listDocumentsQuery, updateDocumentBody, uploadDocumentBody } from './documents.validation';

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
r.patch('/:id', { summary: 'Edit title, category or visibility', permission: ['documents:read', 'documents:write'], params: documentIdParams, body: updateDocumentBody }, c.update);
r.delete('/:id', { summary: 'Remove a document (soft delete; file retained)', permission: ['documents:read', 'documents:delete'], params: documentIdParams }, c.remove);

export const documentsRouter = r.router;
