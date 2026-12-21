import { pipeline } from 'node:stream/promises';
import { logger } from '../../config/logger';
import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { attachmentDisposition } from '../../shared/security/file-validation';
import { documentsService as s } from './documents.service';
import type { documentIdParams, listDocumentsQuery, updateDocumentBody, uploadDocumentBody } from './documents.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof documentIdParams;

export const documentsController = {
  list: (async ({ query }, req, res) => {
    const r = await s.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listDocumentsQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await s.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  upload: (async ({ body }, req, res) => sendCreated(res, await s.upload(actorOf(req), body, req.file))) satisfies H<typeof uploadDocumentBody>,
  update: (async ({ params, body }, req, res) => sendOk(res, await s.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateDocumentBody,
    undefined,
    Id
  >,
  remove: (async ({ params }, req, res) => sendOk(res, await s.remove(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,

  /** Streams the file as an attachment; never inline, never cached, never sniffed. */
  download: (async ({ params }, req, res) => {
    const { handle, stream } = await s.download(actorOf(req), params.id);
    res.status(200);
    res.setHeader('Content-Type', handle.mimeType);
    res.setHeader('Content-Length', String(handle.sizeBytes));
    res.setHeader('Content-Disposition', attachmentDisposition(handle.filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    try {
      await pipeline(stream, res);
    } catch (err) {
      // Headers are already sent; abort the connection rather than emit a corrupt file.
      logger.warn({ err, documentId: params.id, requestId: req.requestId }, 'Document stream aborted');
      res.destroy();
    }
  }) satisfies H<undefined, undefined, Id>,
};
