import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { Prisma } from '@prisma/client';
import { DOCUMENT_CATEGORY_LABELS } from '@lexflow/shared';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { AppError, forbidden, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { verifyUpload } from '../../shared/security/file-validation';
import { buildStorageKey, storage } from '../../shared/storage/storage';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { clientsService } from '../clients/clients.service';
import { notificationsService } from '../notifications/notifications.service';
import { documentsRepository } from './documents.repository';
import type { DocumentDetailDto, DocumentDto, DownloadHandle } from './documents.types';
import type { ListDocumentsQuery, UpdateDocumentBody, UploadDocumentBody } from './documents.validation';

type DocumentRow = NonNullable<Awaited<ReturnType<typeof documentsRepository.findAccessible>>>;

/**
 * Who may see a document:
 *  - case documents follow case access (assigned-only advocates see only their matters);
 *  - client-only documents need clients:read;
 *  - PRIVATE documents are visible only to the uploader and holders of documents:read_private.
 * Foreign-tenant, unknown and invisible documents are all indistinguishable (404).
 */
export function documentAccessWhere(auth: MemberAuth): Prisma.DocumentWhereInput {
  const caseWhere = caseAccessWhere(auth);
  const linked: Prisma.DocumentWhereInput[] = [
    Object.keys(caseWhere).length ? { caseId: { not: null }, case: { is: caseWhere } } : { caseId: { not: null } },
  ];
  if (can(auth, 'clients:read')) linked.push({ caseId: null, clientId: { not: null } });
  const and: Prisma.DocumentWhereInput[] = [{ OR: linked }];
  if (!can(auth, 'documents:read_private')) {
    and.push({ OR: [{ visibility: { not: 'PRIVATE' } }, { uploadedById: auth.userId }] });
  }
  return { AND: and };
}

function toDto(d: DocumentRow, auth: MemberAuth): DocumentDto {
  const v = d.versions[0];
  return {
    id: d.id,
    title: d.title,
    description: d.description,
    category: d.category,
    visibility: d.visibility,
    currentVersion: d.currentVersion,
    case: d.case,
    client: d.client,
    uploadedBy: d.uploadedBy,
    version: v
      ? {
          versionNumber: v.versionNumber,
          originalFilename: v.originalFilename,
          mimeType: v.mimeType,
          sizeBytes: Number(v.sizeBytes),
          sha256Checksum: v.sha256Checksum,
          createdAt: v.createdAt,
        }
      : null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    canEdit: can(auth, 'documents:write'),
    canDelete: can(auth, 'documents:delete'),
    canDownload: can(auth, 'documents:download') && !!v,
  };
}

async function loadAccessible(scope: TenantScope, auth: MemberAuth, id: string): Promise<DocumentRow> {
  const d = await documentsRepository.findAccessible(scope, id, documentAccessWhere(auth));
  if (!d) throw notFound('Document');
  return d;
}

function assertVisibilityAllowed(auth: MemberAuth, visibility: string | undefined, uploadedById: string) {
  if (visibility === 'CLIENT_VISIBLE' && !can(auth, 'documents:publish_client')) {
    throw forbidden('You are not allowed to make documents shareable with the client');
  }
  if (visibility === 'PRIVATE' && uploadedById !== auth.userId && !can(auth, 'documents:read_private')) {
    throw forbidden("Only the uploader or a partner can make someone else's document private");
  }
}

/** Timeline titles never reveal the title of a PRIVATE document to the wider case team. */
const timelineLabel = (title: string, visibility: string) => (visibility === 'PRIVATE' ? 'A private document' : `"${title.slice(0, 150)}"`);

export const documentsService = {
  list: (actor: Actor, q: ListDocumentsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const where: Prisma.DocumentWhereInput = {
        AND: [
          documentAccessWhere(actor.auth),
          q.caseId ? { caseId: q.caseId } : {},
          q.clientId ? { clientId: q.clientId } : {},
          q.category ? { category: q.category } : {},
          q.visibility ? { visibility: q.visibility } : {},
          q.mine ? { uploadedById: actor.auth.userId } : {},
          q.q
            ? {
                OR: [
                  { title: { contains: q.q, mode: 'insensitive' } },
                  { description: { contains: q.q, mode: 'insensitive' } },
                  { versions: { some: { originalFilename: { contains: q.q, mode: 'insensitive' } } } },
                ],
              }
            : {},
        ],
      };
      const { items, total } = await documentsRepository.list(scope, where, q);
      return { items: items.map((d) => toDto(d, actor.auth)), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<DocumentDetailDto> => {
      const d = await loadAccessible(scope, actor.auth, id);
      const showLog = d.uploadedById === actor.auth.userId || can(actor.auth, 'audit:read');
      const log = showLog ? await documentsRepository.recentAccess(scope, id) : null;
      return {
        ...toDto(d, actor.auth),
        accessLog: log
          ? log.map((l) => ({ id: l.id, action: l.action, versionNumber: l.versionNumber, user: l.user, ipAddress: l.ipAddress, createdAt: l.createdAt }))
          : null,
      };
    }),

  /**
   * Upload: validate the bytes, authorize, write the object to the private vault, then record
   * Document + DocumentVersion(1) + audit + timeline in one transaction. If anything after the
   * write fails (including the commit), the stored object is removed so no orphan remains.
   */
  async upload(actor: Actor, body: UploadDocumentBody, file: Express.Multer.File | undefined): Promise<DocumentDto> {
    const verified = verifyUpload(file, config.maxUploadBytes);
    const documentId = randomUUID();
    const storageKey = buildStorageKey(actor.auth.organizationId, documentId, 1, randomUUID());
    let written = false;
    try {
      return await withTenant(actor.auth.organizationId, async (scope) => {
        assertVisibilityAllowed(actor.auth, body.visibility, actor.auth.userId);
        let caseId: string | null = null;
        let clientId: string | null = body.clientId ?? null;
        let caseRef: Awaited<ReturnType<typeof casesService.assertCaseAccess>> | null = null;
        if (body.caseId) {
          caseRef = await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
          if (clientId && clientId !== caseRef.primaryClientId) throw unprocessable('The client does not match the case');
          caseId = caseRef.id;
          clientId = caseRef.primaryClientId;
        } else if (clientId) {
          if (!can(actor.auth, 'clients:read')) throw notFound('Client');
          await clientsService.assertExists(scope, clientId);
        }

        const title = body.title ?? verified.originalFilename.replace(/\.[^.]+$/, '');
        await storage.put(storageKey, verified.buffer);
        written = true;

        await documentsRepository.create(scope, {
          id: documentId,
          caseId,
          clientId,
          uploadedById: actor.auth.userId,
          title,
          description: body.description ?? null,
          category: body.category,
          visibility: body.visibility,
          currentVersion: 1,
        });
        await documentsRepository.createVersion(scope, {
          documentId,
          uploadedById: actor.auth.userId,
          versionNumber: 1,
          storageProvider: storage.provider,
          storageKey,
          originalFilename: verified.originalFilename,
          mimeType: verified.mimeType,
          sizeBytes: BigInt(verified.sizeBytes),
          sha256Checksum: verified.sha256,
        });
        await auditService.record(scope, actor, {
          action: 'document.upload',
          resourceType: 'Document',
          resourceId: documentId,
          after: {
            title,
            category: body.category,
            visibility: body.visibility,
            caseId,
            clientId,
            originalFilename: verified.originalFilename,
            mimeType: verified.mimeType,
            sizeBytes: verified.sizeBytes,
            sha256: verified.sha256,
          },
        });
        if (caseRef) {
          await casesService.recordEvent(
            scope,
            actor.auth.userId,
            caseRef.id,
            'DOCUMENT_UPLOADED',
            `${DOCUMENT_CATEGORY_LABELS[body.category]} uploaded: ${timelineLabel(title, body.visibility)}`,
            { documentId },
          );
          if (body.visibility !== 'PRIVATE') {
            for (const userId of await casesService.assignedUserIds(scope, caseRef.id)) {
              await notificationsService.notify(scope, actor.auth.userId, {
                userId,
                type: 'DOCUMENT_UPLOADED',
                title: 'New document on your matter',
                body: `${caseRef.caseRef} — ${title.slice(0, 150)}`,
                link: `/documents/${documentId}`,
              });
            }
          }
        }
        return toDto(await loadAccessible(scope, actor.auth, documentId), actor.auth);
      });
    } catch (err) {
      if (written) {
        await storage.remove(storageKey).catch((e: unknown) => logger.error({ err: e, storageKey }, 'Failed to remove orphaned upload'));
      }
      throw err;
    }
  },

  update: (actor: Actor, id: string, body: UpdateDocumentBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadAccessible(scope, actor.auth, id);
      if (before.caseId) await casesService.assertCaseAccess(scope, actor.auth, before.caseId, { write: true });
      if (body.visibility && body.visibility !== before.visibility) assertVisibilityAllowed(actor.auth, body.visibility, before.uploadedById);
      const updated = await documentsRepository.update(scope, id, {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.category ? { category: body.category } : {}),
        ...(body.visibility ? { visibility: body.visibility } : {}),
      });
      await auditService.record(scope, actor, {
        action: body.visibility && body.visibility !== before.visibility ? 'document.visibility_change' : 'document.update',
        resourceType: 'Document',
        resourceId: id,
        before: { title: before.title, description: before.description, category: before.category, visibility: before.visibility },
        after: { title: updated.title, description: updated.description, category: updated.category, visibility: updated.visibility },
      });
      return toDto(updated, actor.auth);
    }),

  /** Soft delete: the record disappears from the app but the stored file is retained (legal retention). */
  remove: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const d = await loadAccessible(scope, actor.auth, id);
      if (d.caseId) await casesService.assertCaseAccess(scope, actor.auth, d.caseId, { write: true });
      await documentsRepository.update(scope, id, { deletedAt: new Date(), deletedById: actor.auth.userId });
      await auditService.record(scope, actor, {
        action: 'document.delete',
        resourceType: 'Document',
        resourceId: id,
        before: { title: d.title, category: d.category, visibility: d.visibility, caseId: d.caseId, clientId: d.clientId },
      });
      if (d.caseId) {
        await casesService.recordEvent(scope, actor.auth.userId, d.caseId, 'DOCUMENT_DELETED', `Document removed: ${timelineLabel(d.title, d.visibility)}`, {
          documentId: id,
        });
      }
      return { id };
    }),

  /**
   * Authorized download. The access-log row and audit entry are committed BEFORE any byte is
   * streamed, so every successful download is accounted for.
   */
  async download(actor: Actor, id: string): Promise<{ handle: DownloadHandle; stream: Readable }> {
    const handle = await withTenant(actor.auth.organizationId, async (scope): Promise<DownloadHandle> => {
      const d = await loadAccessible(scope, actor.auth, id);
      const v = d.versions[0];
      if (!v || !(await storage.exists(v.storageKey))) {
        logger.error({ documentId: id }, 'Document file missing from storage');
        throw new AppError(404, 'FILE_UNAVAILABLE', 'The file for this document is unavailable');
      }
      await documentsRepository.logAccess(scope, {
        documentId: id,
        versionNumber: v.versionNumber,
        userId: actor.auth.userId,
        action: 'DOWNLOAD',
        ipAddress: actor.meta.ip,
        userAgent: actor.meta.userAgent?.slice(0, 400) ?? null,
      });
      await auditService.record(scope, actor, {
        action: 'document.download',
        resourceType: 'Document',
        resourceId: id,
        metadata: { versionNumber: v.versionNumber, visibility: d.visibility },
      });
      return { filename: v.originalFilename, mimeType: v.mimeType, sizeBytes: Number(v.sizeBytes), storageKey: v.storageKey };
    });
    return { handle, stream: await storage.createReadStream(handle.storageKey) };
  },
};
