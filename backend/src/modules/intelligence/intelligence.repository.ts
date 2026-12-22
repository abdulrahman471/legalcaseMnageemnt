import type { AiOutputStatus, ExtractionMethod, ExtractionStatus, Prisma } from '@prisma/client';
import type { Db, TenantScope } from '../../shared/db/prisma';

export interface ClaimedJob {
  id: string;
  organizationId: string;
  documentId: string;
  versionId: string;
  versionNumber: number;
  attempts: number;
  claimToken: string;
}

export interface ChunkInput {
  pageNumber: number;
  chunkIndex: number;
  text: string;
}

export interface SearchRow {
  id: string;
  documentId: string;
  versionNumber: number;
  pageNumber: number;
  pageIsSection: boolean;
  snippet: string;
  rank: number;
}

export interface ChunkRow {
  id: string;
  documentId: string;
  versionNumber: number;
  pageNumber: number;
  pageIsSection: boolean;
  chunkIndex: number;
  text: string;
}

/** Failures that tied up a reader for a long time; a manual or restore re-read waits this long after one. */
export const HEAVY_FAILURES = ['TIMEOUT', 'OUT_OF_MEMORY', 'WORKER_CRASHED'] as const;
export const REQUEUE_COOLDOWN_MS = 60 * 60 * 1000;

/** A job put back at the start of the queue, with nothing left from an earlier run. */
const RESET_JOB = {
  status: 'QUEUED',
  attempts: 0,
  method: null,
  pageCount: null,
  ocrPageCount: null,
  charCount: null,
  errorCode: null,
  startedAt: null,
  completedAt: null,
  lockedUntil: null,
  claimToken: null,
} satisfies Prisma.DocumentExtractionUpdateManyMutationInput;

const outputInclude = {
  createdBy: { select: { id: true, fullName: true } },
  reviewedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AiOutputInclude;

/**
 * Matter intelligence persistence. Every tenant query filters by organizationId (RLS is the second
 * layer). Chunk queries take the list of document ids the caller may open, already worked out by the
 * service with documentAccessWhere(), and only ever read the CURRENT version of each document.
 */
export const intelligenceRepository = {
  // ---- extraction queue -----------------------------------------------------------------------

  /** Queues (or re-queues) one document version. Called in the same transaction that records the upload. */
  enqueue: (scope: TenantScope, v: { documentId: string; versionId: string; versionNumber: number }) =>
    scope.db.documentExtraction.upsert({
      where: { organizationId_versionId: { organizationId: scope.organizationId, versionId: v.versionId } },
      create: { organizationId: scope.organizationId, documentId: v.documentId, versionId: v.versionId, versionNumber: v.versionNumber },
      update: { ...RESET_JOB, queuedAt: new Date() },
    }),

  /**
   * Claims a waiting job (system connection). Fair across firms: the firm whose last job started
   * longest ago goes first (then each firm's oldest job), so one firm uploading a thousand files
   * does not hold up the rest. SKIP LOCKED lets several workers run side by side; a job whose lock
   * expired (crashed worker) is picked up again until it runs out of attempts. Every claim gets a new
   * claimToken, and results are written only by the holder of the current token.
   * "isPending" (a boolean, so leakproof) is what lets the index serve this under row-level security.
   * `organizationIds` limits the claim to some firms (tests, one-off back-fills); null means all.
   */
  claimNext: async (db: Db, lockMs: number, maxAttempts: number, organizationIds: string[] | null = null): Promise<ClaimedJob | null> => {
    const rows = await db.$queryRaw<ClaimedJob[]>`
      WITH waiting AS (
        SELECT id, "organizationId", "queuedAt",
               row_number() OVER (PARTITION BY "organizationId" ORDER BY "queuedAt") AS turn
          FROM document_extractions
         WHERE "isPending" = true
           AND (status = 'QUEUED' OR (status = 'PROCESSING' AND "lockedUntil" < now()))
           AND attempts < ${maxAttempts}::int
           AND (${organizationIds}::uuid[] IS NULL OR "organizationId" = ANY(${organizationIds}::uuid[]))
      ), served AS (
        SELECT f."organizationId",
               (SELECT max(s."startedAt") FROM document_extractions s WHERE s."organizationId" = f."organizationId") AS "lastStart"
          FROM (SELECT DISTINCT "organizationId" FROM waiting) f
      ), candidates AS (
        SELECT w.id, w.turn, v."lastStart", w."queuedAt"
          FROM waiting w JOIN served v ON v."organizationId" = w."organizationId"
         ORDER BY w.turn, v."lastStart" NULLS FIRST, w."queuedAt"
         LIMIT 32
      )
      UPDATE document_extractions AS e
         SET status = 'PROCESSING', attempts = e.attempts + 1, "claimToken" = gen_random_uuid(), "startedAt" = clock_timestamp(),
             "lockedUntil" = now() + (${lockMs}::int * interval '1 millisecond'), "updatedAt" = now()
       WHERE e.id = (
         SELECT x.id FROM document_extractions x JOIN candidates c ON c.id = x.id
          WHERE x."isPending" = true
            AND (x.status = 'QUEUED' OR (x.status = 'PROCESSING' AND x."lockedUntil" < now()))
            AND x.attempts < ${maxAttempts}::int
          ORDER BY c.turn, c."lastStart" NULLS FIRST, c."queuedAt"
          FOR UPDATE OF x SKIP LOCKED
          LIMIT 1)
      RETURNING e.id, e."organizationId", e."documentId", e."versionId", e."versionNumber", e.attempts, e."claimToken"`;
    return rows[0] ?? null;
  },

  /** Jobs whose worker died on every attempt are closed as failed instead of waiting forever. */
  failAbandoned: (db: Db, maxAttempts: number) =>
    db.documentExtraction.updateMany({
      where: { isPending: true, status: 'PROCESSING', lockedUntil: { lt: new Date() }, attempts: { gte: maxAttempts } },
      data: { status: 'FAILED', errorCode: 'WORKER_CRASHED', lockedUntil: null, claimToken: null, completedAt: new Date() },
    }),

  /**
   * Puts a claimed job back in the queue after a retryable failure. Fenced by the claim token.
   * `refundAttempt`: the run was interrupted by a shutdown, not by the file, so it does not count.
   */
  requeue: (scope: TenantScope, jobId: string, claimToken: string, errorCode: string | null, refundAttempt = false) =>
    scope.db.documentExtraction.updateMany({
      where: { id: jobId, organizationId: scope.organizationId, status: 'PROCESSING', claimToken },
      data: { status: 'QUEUED', errorCode, lockedUntil: null, claimToken: null, queuedAt: new Date(), ...(refundAttempt ? { attempts: { decrement: 1 } } : {}) },
    }),

  findExtraction: (scope: TenantScope, versionId: string) =>
    scope.db.documentExtraction.findUnique({
      where: { organizationId_versionId: { organizationId: scope.organizationId, versionId } },
      select: { id: true, status: true, errorCode: true, completedAt: true, versionNumber: true },
    }),

  /**
   * Re-queues a version on request, in one statement so two requests (or a request and a worker)
   * cannot both act on a stale read: not while it is queued or being read, and not within the
   * cool-down after a failure that tied up the reader (timeout, memory, crash).
   */
  requeueIfIdle: (scope: TenantScope, versionId: string, heavyCodes: readonly string[], cooldownSince: Date) =>
    scope.db.documentExtraction.updateMany({
      where: {
        organizationId: scope.organizationId,
        versionId,
        status: { notIn: ['QUEUED', 'PROCESSING'] },
        NOT: { status: 'FAILED', errorCode: { in: [...heavyCodes] }, completedAt: { gt: cooldownSince } },
      },
      data: { ...RESET_JOB, queuedAt: new Date() },
    }),

  /**
   * Removes a deleted document's extracted text. Waiting or running jobs are closed first: the row
   * lock orders this against a worker's final write, whose claim no longer matches afterwards, so no
   * text can be written back after the purge. Restoring the document queues it to be read again.
   */
  purgeDocumentText: async (scope: TenantScope, documentId: string) => {
    await scope.db.documentExtraction.updateMany({
      where: { organizationId: scope.organizationId, documentId, status: { in: ['QUEUED', 'PROCESSING'] } },
      data: { status: 'FAILED', errorCode: 'FILE_MISSING', claimToken: null, lockedUntil: null, completedAt: new Date() },
    });
    await scope.db.documentChunk.deleteMany({ where: { organizationId: scope.organizationId, documentId } });
  },

  /**
   * Queues a version to be read (again): created if it has no job yet, otherwise re-queued in one
   * conditional statement. Returns why nothing changed when it did not.
   */
  requeueVersion: async (
    scope: TenantScope,
    v: { documentId: string; versionId: string; versionNumber: number },
  ): Promise<{ outcome: 'queued' | 'waiting' | 'running' | 'cooldown'; errorCode?: string | null; retryAt?: Date }> => {
    const existing = await intelligenceRepository.findExtraction(scope, v.versionId);
    if (!existing) {
      await intelligenceRepository.enqueue(scope, v);
      return { outcome: 'queued' };
    }
    const { count } = await intelligenceRepository.requeueIfIdle(scope, v.versionId, HEAVY_FAILURES, new Date(Date.now() - REQUEUE_COOLDOWN_MS));
    if (count === 1) return { outcome: 'queued' };
    const now = await intelligenceRepository.findExtraction(scope, v.versionId);
    if (now?.status === 'PROCESSING') return { outcome: 'running' };
    if (now?.status === 'FAILED' && now.completedAt) {
      return { outcome: 'cooldown', errorCode: now.errorCode, retryAt: new Date(now.completedAt.getTime() + REQUEUE_COOLDOWN_MS) };
    }
    return { outcome: 'waiting' };
  },

  currentVersionOf: async (scope: TenantScope, documentId: string) => {
    const d = await scope.db.document.findFirst({ where: { id: documentId, organizationId: scope.organizationId }, select: { currentVersion: true } });
    if (!d) return null;
    return scope.db.documentVersion.findFirst({
      where: { organizationId: scope.organizationId, documentId, versionNumber: d.currentVersion },
      select: { id: true, versionNumber: true },
    });
  },

  findJobVersion: (scope: TenantScope, versionId: string) =>
    scope.db.documentVersion.findFirst({
      where: { id: versionId, organizationId: scope.organizationId },
      select: {
        id: true,
        storageKey: true,
        sizeBytes: true,
        versionNumber: true,
        document: { select: { id: true, deletedAt: true, currentVersion: true } },
      },
    }),

  /** Writes a finished result, only if this worker still holds the job (its claim token is current). */
  finish: (
    scope: TenantScope,
    jobId: string,
    claimToken: string,
    data: { status: ExtractionStatus; method?: ExtractionMethod | null; pageCount?: number | null; ocrPageCount?: number | null; charCount?: number | null; errorCode?: string | null },
  ) =>
    scope.db.documentExtraction.updateMany({
      where: { id: jobId, organizationId: scope.organizationId, status: 'PROCESSING', claimToken },
      data: { ...data, lockedUntil: null, claimToken: null, completedAt: new Date() },
    }),

  replaceChunks: async (
    scope: TenantScope,
    job: { id: string; documentId: string; versionNumber: number },
    pageIsSection: boolean,
    chunks: ChunkInput[],
  ) => {
    await scope.db.documentChunk.deleteMany({ where: { organizationId: scope.organizationId, extractionId: job.id } });
    for (let i = 0; i < chunks.length; i += 500) {
      await scope.db.documentChunk.createMany({
        data: chunks.slice(i, i + 500).map((c) => ({
          organizationId: scope.organizationId,
          documentId: job.documentId,
          extractionId: job.id,
          versionNumber: job.versionNumber,
          pageNumber: c.pageNumber,
          pageIsSection,
          chunkIndex: c.chunkIndex,
          text: c.text,
          charCount: c.text.length,
        })),
      });
    }
  },

  // ---- matter views ---------------------------------------------------------------------------

  /** The caller's documents on one matter, with the extraction of each current version. */
  caseDocuments: (scope: TenantScope, caseId: string, documentWhere: Prisma.DocumentWhereInput) =>
    scope.db.document.findMany({
      where: { AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null }, documentWhere] },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        title: true,
        category: true,
        currentVersion: true,
        createdAt: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, versionNumber: true } },
        extractions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          select: { versionNumber: true, status: true, method: true, pageCount: true, charCount: true, errorCode: true, completedAt: true },
        },
      },
    }),

  /** One document in the same shape as caseDocuments (access already checked by the caller). */
  caseDocumentsById: (scope: TenantScope, documentId: string) =>
    scope.db.document.findFirst({
      where: { id: documentId, organizationId: scope.organizationId, deletedAt: null },
      select: {
        id: true,
        title: true,
        category: true,
        currentVersion: true,
        createdAt: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, versionNumber: true } },
        extractions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          select: { versionNumber: true, status: true, method: true, pageCount: true, charCount: true, errorCode: true, completedAt: true },
        },
      },
    }),

  findDocument: (scope: TenantScope, documentId: string, documentWhere: Prisma.DocumentWhereInput) =>
    scope.db.document.findFirst({
      where: { AND: [{ id: documentId, organizationId: scope.organizationId, deletedAt: null }, documentWhere] },
      select: {
        id: true,
        caseId: true,
        title: true,
        currentVersion: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, versionNumber: true } },
      },
    }),

  /**
   * Full-text search over the current versions of the given documents. `tsquery` is built by the
   * service from letters and digits only, so it cannot carry tsquery operators from the user.
   * The 'simple' configuration does no stemming, which keeps Hindi and other Indic text searchable.
   */
  search: (scope: TenantScope, documentIds: string[], tsquery: string, limit: number) =>
    documentIds.length === 0
      ? Promise.resolve([] as SearchRow[])
      : scope.db.$queryRaw<SearchRow[]>`
      SELECT c.id, c."documentId", c."versionNumber", c."pageNumber", c."pageIsSection",
             ts_headline('simple', c.text, q, 'MaxFragments=2, MinWords=12, MaxWords=32, FragmentDelimiter=" … ", StartSel=⟦, StopSel=⟧') AS snippet,
             ts_rank(to_tsvector('simple', c.text), q)::float8 AS rank
        FROM document_chunks c
        JOIN documents d ON d.id = c."documentId" AND d."organizationId" = c."organizationId"
             AND c."versionNumber" = d."currentVersion" AND d."deletedAt" IS NULL,
             to_tsquery('simple', ${tsquery}) q
       WHERE c."organizationId" = ${scope.organizationId}::uuid
         AND c."documentId" = ANY(${documentIds}::uuid[])
         AND to_tsvector('simple', c.text) @@ q
       ORDER BY rank DESC, c."documentId", c."pageNumber", c."chunkIndex"
       LIMIT ${limit}::int`,

  /** Full text of chunks already found by search (ids come from a search scoped to the caller). */
  chunksByIds: (scope: TenantScope, ids: string[]) =>
    scope.db.documentChunk.findMany({
      where: { organizationId: scope.organizationId, id: { in: ids } },
      select: { id: true, documentId: true, versionNumber: true, pageNumber: true, pageIsSection: true, chunkIndex: true, text: true },
    }),

  /** Which of these documents the caller may open now. */
  accessibleDocumentIds: async (scope: TenantScope, ids: string[], documentWhere: Prisma.DocumentWhereInput) =>
    new Set(
      (
        await scope.db.document.findMany({
          where: { AND: [{ id: { in: ids }, organizationId: scope.organizationId, deletedAt: null }, documentWhere] },
          select: { id: true },
        })
      ).map((d) => d.id),
    ),

  currentVersions: async (scope: TenantScope, ids: string[]) =>
    new Map(
      (await scope.db.document.findMany({ where: { id: { in: ids }, organizationId: scope.organizationId }, select: { id: true, currentVersion: true } })).map((d) => [
        d.id,
        d.currentVersion,
      ]),
    ),

  /** Every chunk of the current versions (chronology). Capped; the newest documents first. */
  currentChunks: (scope: TenantScope, documentIds: string[], limit: number) =>
    documentIds.length === 0
      ? Promise.resolve([] as ChunkRow[])
      : scope.db.$queryRaw<ChunkRow[]>`
      SELECT c.id, c."documentId", c."versionNumber", c."pageNumber", c."pageIsSection", c."chunkIndex", c.text
        FROM document_chunks c
        JOIN documents d ON d.id = c."documentId" AND d."organizationId" = c."organizationId"
             AND c."versionNumber" = d."currentVersion" AND d."deletedAt" IS NULL
       WHERE c."organizationId" = ${scope.organizationId}::uuid
         AND c."documentId" = ANY(${documentIds}::uuid[])
       ORDER BY d."createdAt" DESC, c."pageNumber", c."chunkIndex"
       LIMIT ${limit}::int`,

  // ---- gaps -----------------------------------------------------------------------------------

  caseForGaps: (scope: TenantScope, caseId: string, caseWhere: Prisma.CaseWhereInput) =>
    scope.db.case.findFirst({
      where: { AND: [{ id: caseId, organizationId: scope.organizationId }, caseWhere] },
      select: {
        id: true,
        caseRef: true,
        title: true,
        status: true,
        courtId: true,
        cnrNumber: true,
        courtCaseNumber: true,
        filingNumber: true,
        filingDate: true,
        archivedAt: true,
        createdAt: true,
        lawyers: { where: { unassignedAt: null }, select: { assignmentRole: true } },
        parties: { select: { isOurClient: true } },
      },
    }),

  caseHearings: (scope: TenantScope, caseId: string) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, caseId, deletedAt: null },
      orderBy: { startAt: 'asc' },
      take: 300,
      select: { id: true, startAt: true, hearingType: true, status: true, purpose: true, outcomeSummary: true, orderSummary: true },
    }),

  hearingStats: async (scope: TenantScope, caseId: string, now: Date) => {
    const [pastUnrecorded, upcoming] = await Promise.all([
      scope.db.hearing.count({ where: { organizationId: scope.organizationId, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { lt: now } } }),
      scope.db.hearing.count({ where: { organizationId: scope.organizationId, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: now } } }),
    ]);
    return { pastUnrecorded, upcoming };
  },

  overdueTasks: (scope: TenantScope, caseId: string, taskWhere: Prisma.TaskWhereInput, now: Date) =>
    scope.db.task.count({
      where: { AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null, status: { not: 'DONE' }, dueDate: { lt: now } }, taskWhere] },
    }),

  // ---- stored AI outputs ----------------------------------------------------------------------

  createOutput: (
    scope: TenantScope,
    data: { caseId: string; kind: string; question: string | null; title: string; contentJson: Prisma.InputJsonValue; provider: string; model: string; createdById: string },
  ) => scope.db.aiOutput.create({ data: { organizationId: scope.organizationId, ...data }, include: outputInclude }),

  listOutputs: (scope: TenantScope, caseId: string, status?: AiOutputStatus) =>
    scope.db.aiOutput.findMany({
      where: { organizationId: scope.organizationId, caseId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: outputInclude,
    }),

  findOutput: (scope: TenantScope, id: string) =>
    scope.db.aiOutput.findFirst({ where: { id, organizationId: scope.organizationId }, include: outputInclude }),

  /** Review is a one-time transition out of DRAFT; a concurrent review loses (count 0). */
  reviewOutput: (scope: TenantScope, id: string, data: { status: AiOutputStatus; reviewedById: string; reviewNote: string | null }) =>
    scope.db.aiOutput.updateMany({
      where: { id, organizationId: scope.organizationId, status: 'DRAFT' },
      data: { ...data, reviewedAt: new Date() },
    }),
};

export type AiOutputRow = NonNullable<Awaited<ReturnType<typeof intelligenceRepository.findOutput>>>;
export type CaseDocumentRow = Awaited<ReturnType<typeof intelligenceRepository.caseDocuments>>[number];
