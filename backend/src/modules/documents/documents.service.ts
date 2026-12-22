import { createHash, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { Prisma } from '@prisma/client';
import { DOCUMENT_CATEGORY_LABELS } from '@lexflow/shared';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { AppError, conflict, forbidden, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { verifyUpload, type VerifiedFile } from '../../shared/security/file-validation';
import { scanUpload } from '../../shared/security/malware-scan';
import { buildStorageKey, storage } from '../../shared/storage/storage';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { clientsService } from '../clients/clients.service';
import { intelligenceRepository } from '../intelligence/intelligence.repository';
import { notificationsService } from '../notifications/notifications.service';
import { documentsRepository } from './documents.repository';
import type {
  CopyVerificationDto,
  DeletedDocumentDto,
  DocumentDetailDto,
  DocumentDto,
  DocumentVersionHistoryDto,
  DownloadHandle,
  IntegrityReportDto,
} from './documents.types';
import type { ListDeletedDocumentsQuery, ListDocumentsQuery, UpdateDocumentBody, UploadDocumentBody } from './documents.validation';

type DocumentRow = NonNullable<Awaited<ReturnType<typeof documentsRepository.findAccessible>>>;

/** SHA-256 of a stream, hex (the format stored at upload). */
async function sha256Of(stream: Readable): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
type DeletedDocumentRow = Awaited<ReturnType<typeof documentsRepository.listDeleted>>['items'][number];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Last moment a document soft-deleted at `deletedAt` can be restored (DOCUMENT_RESTORE_WINDOW_DAYS). */
export function restoreDeadline(deletedAt: Date, windowDays: number = config.DOCUMENT_RESTORE_WINDOW_DAYS): Date {
  return new Date(deletedAt.getTime() + windowDays * DAY_MS);
}

/** True while `now` is still inside the restore window that started at `deletedAt`. */
export function isWithinRestoreWindow(deletedAt: Date, now: Date = new Date(), windowDays: number = config.DOCUMENT_RESTORE_WINDOW_DAYS): boolean {
  return now.getTime() <= restoreDeadline(deletedAt, windowDays).getTime();
}

/**
 * Who may see a document:
 *  - case documents follow case access (assigned-only advocates see only their matters);
 *  - client-only documents need clients:read and, for assigned-only members, a matter for that client;
 *  - PRIVATE documents are visible only to the uploader and holders of documents:read_private.
 * Foreign-tenant, unknown and invisible documents are all indistinguishable (404).
 */
export function documentAccessWhere(auth: MemberAuth): Prisma.DocumentWhereInput {
  const caseWhere = caseAccessWhere(auth);
  const linked: Prisma.DocumentWhereInput[] = [
    Object.keys(caseWhere).length ? { caseId: { not: null }, case: { is: caseWhere } } : { caseId: { not: null } },
  ];
  if (can(auth, 'clients:read')) {
    // Client-only documents (KYC, identity proofs) follow matter access too: a member limited to
    // assigned matters sees them only for clients of a matter they are assigned to.
    linked.push(
      Object.keys(caseWhere).length
        ? { caseId: null, clientId: { not: null }, client: { is: { cases: { some: caseWhere } } } }
        : { caseId: null, clientId: { not: null } },
    );
  }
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

function toDeletedDto(d: DeletedDocumentRow, auth: MemberAuth, now: Date): DeletedDocumentDto {
  const deletedAt = d.deletedAt ?? now;
  return {
    ...toDto(d, auth),
    deletedAt,
    deletedBy: d.deletedBy,
    restorableUntil: restoreDeadline(deletedAt),
    canRestore: can(auth, 'documents:delete') && isWithinRestoreWindow(deletedAt, now),
  };
}

async function loadAccessible(scope: TenantScope, auth: MemberAuth, id: string): Promise<DocumentRow> {
  const d = await documentsRepository.findAccessible(scope, id, documentAccessWhere(auth));
  if (!d) throw notFound('Document');
  return d;
}

type DownloadVersion = { versionNumber: number; storageKey: string; originalFilename: string; mimeType: string; sizeBytes: bigint };

/**
 * DOC-TX: authorise in one transaction, check the file in storage with no transaction open, then log
 * the access in a second transaction that re-checks access. The version chosen first is the one served.
 */
async function authorizedDownload(
  actor: Actor,
  pick: (scope: TenantScope) => Promise<{ d: DocumentRow; v: DownloadVersion | undefined }>,
): Promise<{ handle: DownloadHandle; stream: Readable }> {
  const first = await withTenant(actor.auth.organizationId, pick);
  const v = first.v;
  if (!v || !(await storage.exists(v.storageKey))) {
    logger.error({ documentId: first.d.id, versionNumber: v?.versionNumber }, 'Document file missing from storage');
    throw new AppError(404, 'FILE_UNAVAILABLE', 'The file for this document is unavailable');
  }
  const handle = await withTenant(actor.auth.organizationId, async (scope) => recordDownload(scope, actor, (await pick(scope)).d, v));
  return { handle, stream: await storage.createReadStream(handle.storageKey) };
}

/** Writes the access-log row + audit entry for a download, then returns what the controller streams. */
async function recordDownload(scope: TenantScope, actor: Actor, d: DocumentRow, v: DownloadVersion): Promise<DownloadHandle> {
  await documentsRepository.logAccess(scope, {
    documentId: d.id,
    versionNumber: v.versionNumber,
    userId: actor.auth.userId,
    action: 'DOWNLOAD',
    ipAddress: actor.meta.ip,
    userAgent: actor.meta.userAgent?.slice(0, 400) ?? null,
  });
  await auditService.record(scope, actor, {
    action: 'document.download',
    resourceType: 'Document',
    resourceId: d.id,
    metadata: { versionNumber: v.versionNumber, currentVersion: d.currentVersion, visibility: d.visibility },
  });
  return { filename: v.originalFilename, mimeType: v.mimeType, sizeBytes: Number(v.sizeBytes), storageKey: v.storageKey };
}

function assertVisibilityAllowed(auth: MemberAuth, visibility: string | undefined, uploadedById: string) {
  if (visibility === 'CLIENT_VISIBLE' && !can(auth, 'documents:publish_client')) {
    throw forbidden('You are not allowed to make documents shareable with the client');
  }
  if (visibility === 'PRIVATE' && uploadedById !== auth.userId && !can(auth, 'documents:read_private')) {
    throw forbidden("Only the uploader or a partner can make someone else's document private");
  }
}

/**
 * Malware gate, run after the type checks and BEFORE anything is stored or any transaction opens.
 * Infected → 422 MALWARE_DETECTED + audit `document.malware_blocked` (filename + signature only).
 * Scanner unavailable → 503 MALWARE_SCAN_UNAVAILABLE when MALWARE_SCAN_FAIL_CLOSED, else allowed with a warning.
 */
async function assertMalwareFree(actor: Actor, verified: VerifiedFile, documentId: string | null): Promise<void> {
  const outcome = await scanUpload(verified.buffer);
  if (outcome.status === 'infected') {
    await withTenant(actor.auth.organizationId, (scope) =>
      auditService.record(scope, actor, {
        action: 'document.malware_blocked',
        resourceType: 'Document',
        resourceId: documentId,
        metadata: { originalFilename: verified.originalFilename, signature: outcome.signature },
      }),
    );
    logger.warn({ requestId: actor.meta.requestId, signature: outcome.signature }, 'Upload blocked: malware detected');
    throw new AppError(422, 'MALWARE_DETECTED', 'The file was rejected because the malware scanner flagged it');
  }
  if (outcome.status === 'unavailable') {
    if (config.MALWARE_SCAN_FAIL_CLOSED) {
      logger.error({ requestId: actor.meta.requestId, reason: outcome.reason }, 'Upload refused: malware scanner unavailable');
      throw new AppError(503, 'MALWARE_SCAN_UNAVAILABLE', 'Uploads are temporarily unavailable because the file scanner cannot be reached. Try again shortly.');
    }
    logger.warn({ requestId: actor.meta.requestId, reason: outcome.reason }, 'Malware scanner unavailable: upload accepted UNSCANNED (MALWARE_SCAN_FAIL_CLOSED=false)');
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
    await assertMalwareFree(actor, verified, null);
    const documentId = randomUUID();
    const storageKey = buildStorageKey(actor.auth.organizationId, documentId, 1, randomUUID());
    // DOC-TX: the access checks run in a short transaction, the file is written with no transaction
    // open (storage may be a network call), then the checks are repeated inside the transaction that
    // records it, so access removed in between still refuses the upload.
    const resolveTarget = async (scope: TenantScope) => {
      assertVisibilityAllowed(actor.auth, body.visibility, actor.auth.userId);
      let clientId: string | null = body.clientId ?? null;
      if (body.caseId) {
        const caseRef = await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
        if (clientId && clientId !== caseRef.primaryClientId) throw unprocessable('The client does not match the case');
        return { caseRef, caseId: caseRef.id, clientId: caseRef.primaryClientId };
      }
      if (clientId) {
        if (!can(actor.auth, 'clients:read')) throw notFound('Client');
        await clientsService.assertExists(scope, clientId);
        // Members limited to assigned matters can file client documents only for their own matters' clients.
        const caseWhere = caseAccessWhere(actor.auth);
        if (Object.keys(caseWhere).length && !(await documentsRepository.clientHasCase(scope, clientId, caseWhere))) {
          throw notFound('Client');
        }
      } else {
        clientId = null;
      }
      return { caseRef: null, caseId: null, clientId };
    };
    await withTenant(actor.auth.organizationId, resolveTarget);
    await storage.put(storageKey, verified.buffer);
    try {
      return await withTenant(actor.auth.organizationId, async (scope) => {
        const { caseRef, caseId, clientId } = await resolveTarget(scope);
        const title = body.title ?? verified.originalFilename.replace(/\.[^.]+$/, '');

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
        const version = await documentsRepository.createVersion(scope, {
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
        // Matter intelligence: the text is read later by the extraction worker, never in this request.
        await intelligenceRepository.enqueue(scope, { documentId, versionId: version.id, versionNumber: 1 });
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
      await storage.remove(storageKey).catch((e: unknown) => logger.error({ err: e, storageKey }, 'Failed to remove orphaned upload'));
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
      // Its extracted text goes with it (the stored file is retained; restoring reads it again).
      await intelligenceRepository.purgeDocumentText(scope, id);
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
   * Authorized download of the CURRENT version. The access-log row and audit entry are committed
   * BEFORE any byte is streamed, so every successful download is accounted for.
   */
  download(actor: Actor, id: string): Promise<{ handle: DownloadHandle; stream: Readable }> {
    return authorizedDownload(actor, async (scope) => {
      const d = await loadAccessible(scope, actor.auth, id);
      return { d, v: d.versions[0] };
    });
  },

  /** Authorized, access-logged download of one specific (possibly superseded) version. */
  downloadVersion(actor: Actor, id: string, versionId: string): Promise<{ handle: DownloadHandle; stream: Readable }> {
    return authorizedDownload(actor, async (scope) => {
      const d = await loadAccessible(scope, actor.auth, id);
      const v = await documentsRepository.findVersion(scope, d.id, versionId);
      if (!v) throw notFound('Document version');
      return { d, v };
    });
  },

  /** Version history, newest first. Same visibility rules as the document itself. */
  /**
   * Chain of custody: re-reads every stored version and recomputes its SHA-256 against the value
   * recorded at upload. Access is checked in a short transaction; hashing runs with none open.
   */
  async integrity(actor: Actor, id: string): Promise<IntegrityReportDto> {
    const { d, versions } = await withTenant(actor.auth.organizationId, async (scope) => {
      const doc = await loadAccessible(scope, actor.auth, id);
      return { d: doc, versions: await documentsRepository.allVersions(scope, doc.id) };
    });
    const results: IntegrityReportDto['versions'] = [];
    for (const v of versions) {
      let status: 'INTACT' | 'ALTERED' | 'MISSING';
      if (!(await storage.exists(v.storageKey))) status = 'MISSING';
      else status = (await sha256Of(await storage.createReadStream(v.storageKey))) === v.sha256Checksum ? 'INTACT' : 'ALTERED';
      results.push({
        versionNumber: v.versionNumber,
        filename: v.originalFilename,
        sizeBytes: Number(v.sizeBytes),
        uploadedAt: v.createdAt.toISOString(),
        sha256: v.sha256Checksum,
        status,
      });
    }
    const intact = results.every((r) => r.status === 'INTACT');
    if (!intact) logger.error({ documentId: d.id, bad: results.filter((r) => r.status !== 'INTACT').map((r) => [r.versionNumber, r.status]) }, 'Document integrity check failed');
    await withTenant(actor.auth.organizationId, (scope) =>
      auditService.record(scope, actor, {
        action: 'document.integrity_check',
        resourceType: 'Document',
        resourceId: d.id,
        metadata: { versions: results.length, intact, altered: results.filter((r) => r.status === 'ALTERED').length, missing: results.filter((r) => r.status === 'MISSING').length },
      }),
    );
    return { documentId: d.id, title: d.title, checkedAt: new Date().toISOString(), intact, versions: results };
  },

  /** Is this file identical to a version on record? Hashes it in memory; nothing is stored. */
  async verifyCopy(actor: Actor, file: Express.Multer.File | undefined): Promise<CopyVerificationDto> {
    const verified = verifyUpload(file, config.maxUploadBytes);
    return withTenant(actor.auth.organizationId, async (scope) => {
      const rows = await documentsRepository.versionsByChecksum(scope, verified.sha256, documentAccessWhere(actor.auth));
      await auditService.record(scope, actor, {
        action: 'document.copy_verify',
        resourceType: 'Document',
        resourceId: rows[0]?.document.id ?? null,
        metadata: { sha256: verified.sha256, matches: rows.length },
      });
      return {
        sha256: verified.sha256,
        sizeBytes: verified.sizeBytes,
        filename: verified.originalFilename,
        matches: rows.map((r) => ({
          documentId: r.document.id,
          title: r.document.title,
          versionNumber: r.versionNumber,
          isCurrent: r.versionNumber === r.document.currentVersion,
          uploadedAt: r.createdAt.toISOString(),
          uploadedBy: r.uploadedBy.fullName,
          case: r.document.case,
        })),
      };
    });
  },

  listVersions: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<DocumentVersionHistoryDto[]> => {
      const d = await loadAccessible(scope, actor.auth, id);
      const versions = await documentsRepository.listVersions(scope, d.id);
      const latest = versions[0]?.versionNumber;
      return versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        originalFilename: v.originalFilename,
        mimeType: v.mimeType,
        sizeBytes: Number(v.sizeBytes),
        sha256Checksum: v.sha256Checksum,
        createdAt: v.createdAt,
        uploadedBy: v.uploadedBy,
        isCurrent: v.versionNumber === latest,
      }));
    }),

  /**
   * Upload a new version: same byte checks as the first upload (size, extension, MIME, content
   * signature), then Version n+1 + currentVersion bump + audit + timeline in one transaction. The
   * earlier versions and their files are kept untouched. Deleted documents cannot take versions (404).
   */
  async uploadVersion(actor: Actor, id: string, file: Express.Multer.File | undefined): Promise<DocumentDto> {
    const verified = verifyUpload(file, config.maxUploadBytes);
    await assertMalwareFree(actor, verified, id);
    // DOC-TX: check, write the file outside any transaction, then record it in a transaction that
    // re-checks access; the optimistic version bump catches a concurrent upload.
    const loadTarget = async (scope: TenantScope) => {
      const d = await loadAccessible(scope, actor.auth, id);
      if (d.caseId) await casesService.assertCaseAccess(scope, actor.auth, d.caseId, { write: true });
      return d;
    };
    const first = await withTenant(actor.auth.organizationId, loadTarget);
    const expectedCurrent = first.currentVersion;
    const previous = Math.max(first.currentVersion, first.versions[0]?.versionNumber ?? 0);
    const next = previous + 1;
    const storageKey = buildStorageKey(actor.auth.organizationId, first.id, next, randomUUID());
    await storage.put(storageKey, verified.buffer);
    try {
      return await withTenant(actor.auth.organizationId, async (scope) => {
        const d = await loadTarget(scope);
        if (!(await documentsRepository.bumpCurrentVersion(scope, d.id, expectedCurrent, next))) {
          throw conflict('Another version was uploaded at the same time. Reload the document and try again.');
        }
        const version = await documentsRepository.createVersion(scope, {
          documentId: d.id,
          uploadedById: actor.auth.userId,
          versionNumber: next,
          storageProvider: storage.provider,
          storageKey,
          originalFilename: verified.originalFilename,
          mimeType: verified.mimeType,
          sizeBytes: BigInt(verified.sizeBytes),
          sha256Checksum: verified.sha256,
        });
        await intelligenceRepository.enqueue(scope, { documentId: d.id, versionId: version.id, versionNumber: next });
        await auditService.record(scope, actor, {
          action: 'document.version_upload',
          resourceType: 'Document',
          resourceId: d.id,
          before: { currentVersion: previous, sha256: d.versions[0]?.sha256Checksum ?? null },
          after: {
            currentVersion: next,
            originalFilename: verified.originalFilename,
            mimeType: verified.mimeType,
            sizeBytes: verified.sizeBytes,
            sha256: verified.sha256,
          },
        });
        if (d.caseId) {
          await casesService.recordEvent(
            scope,
            actor.auth.userId,
            d.caseId,
            'DOCUMENT_VERSION_UPLOADED',
            `New version (v${next}) uploaded: ${timelineLabel(d.title, d.visibility)}`,
            { documentId: d.id, versionNumber: next },
          );
        }
        return toDto(await loadAccessible(scope, actor.auth, d.id), actor.auth);
      });
    } catch (err) {
      await storage.remove(storageKey).catch((e: unknown) => logger.error({ err: e, storageKey }, 'Failed to remove orphaned version upload'));
      throw err;
    }
  },

  /** "Recently deleted": soft-deleted documents the caller could see before they were removed. */
  listDeleted: (actor: Actor, q: ListDeletedDocumentsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const where: Prisma.DocumentWhereInput = {
        AND: [
          documentAccessWhere(actor.auth),
          q.caseId ? { caseId: q.caseId } : {},
          q.clientId ? { clientId: q.clientId } : {},
          q.q
            ? {
                OR: [
                  { title: { contains: q.q, mode: 'insensitive' } },
                  { versions: { some: { originalFilename: { contains: q.q, mode: 'insensitive' } } } },
                ],
              }
            : {},
        ],
      };
      const { items, total } = await documentsRepository.listDeleted(scope, where, q);
      const now = new Date();
      return {
        items: items.map((d) => toDeletedDto(d, actor.auth, now)),
        meta: { ...pageMeta(q, total), restoreWindowDays: config.DOCUMENT_RESTORE_WINDOW_DAYS },
      };
    }),

  /**
   * Undo a soft delete within DOCUMENT_RESTORE_WINDOW_DAYS. Same access rules as delete (case write
   * access; archived cases are read-only). Outside the window → 422; the file stays retained.
   */
  restore: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const d = await documentsRepository.findAccessibleDeleted(scope, id, documentAccessWhere(actor.auth));
      if (!d?.deletedAt) throw notFound('Deleted document');
      if (d.caseId) await casesService.assertCaseAccess(scope, actor.auth, d.caseId, { write: true });
      if (!isWithinRestoreWindow(d.deletedAt)) {
        const days = config.DOCUMENT_RESTORE_WINDOW_DAYS;
        throw unprocessable(
          `This document was deleted more than ${days} day${days === 1 ? '' : 's'} ago and can no longer be restored. The file is still retained for the firm's records.`,
          { deletedAt: d.deletedAt.toISOString(), restorableUntil: restoreDeadline(d.deletedAt).toISOString(), restoreWindowDays: days },
        );
      }
      await documentsRepository.update(scope, id, { deletedAt: null, deletedById: null });
      const current = await intelligenceRepository.currentVersionOf(scope, id);
      // Read it again, under the same cool-down as a manual re-read (delete + restore is no way round it).
      if (current) await intelligenceRepository.requeueVersion(scope, { documentId: id, versionId: current.id, versionNumber: current.versionNumber });
      await auditService.record(scope, actor, {
        action: 'document.restore',
        resourceType: 'Document',
        resourceId: id,
        before: { deletedAt: d.deletedAt.toISOString(), deletedById: d.deletedById },
        after: { title: d.title, category: d.category, visibility: d.visibility, caseId: d.caseId, clientId: d.clientId },
      });
      if (d.caseId) {
        await casesService.recordEvent(scope, actor.auth.userId, d.caseId, 'DOCUMENT_RESTORED', `Document restored: ${timelineLabel(d.title, d.visibility)}`, {
          documentId: id,
        });
      }
      return toDto(await loadAccessible(scope, actor.auth, id), actor.auth);
    }),
};
