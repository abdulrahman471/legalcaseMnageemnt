import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** How much of a matter one draft may use. Newest records win when a matter is larger. */
export const CONTEXT_LIMITS = {
  hearings: 25,
  tasks: 40,
  notes: 25,
  documents: 40,
  events: 40,
} as const;

const settingsSelect = {
  aiAssistantEnabled: true,
  aiIncludePartyNames: true,
  aiDocumentTextEnabled: true,
  aiSettingsUpdatedAt: true,
} satisfies Prisma.OrganizationSelect;

const hearingSelect = {
  id: true,
  startAt: true,
  hearingType: true,
  purpose: true,
  status: true,
  causeListItemNo: true,
  judgeName: true,
  outcomeSummary: true,
  adjournmentReason: true,
  orderSummary: true,
  nextHearingDate: true,
  court: { select: { name: true } },
  courtroom: { select: { roomNumber: true } },
} satisfies Prisma.HearingSelect;

export const aiRepository = {
  getSettings: (scope: TenantScope) =>
    scope.db.organization.findFirst({ where: { id: scope.organizationId, deletedAt: null }, select: settingsSelect }),

  updateSettings: (
    scope: TenantScope,
    data: { aiAssistantEnabled: boolean; aiIncludePartyNames: boolean; aiDocumentTextEnabled: boolean; updatedById: string },
  ) =>
    scope.db.organization.update({
      where: { id: scope.organizationId },
      data: {
        aiAssistantEnabled: data.aiAssistantEnabled,
        aiIncludePartyNames: data.aiIncludePartyNames,
        aiDocumentTextEnabled: data.aiDocumentTextEnabled,
        aiSettingsUpdatedAt: new Date(),
        aiSettingsUpdatedById: data.updatedById,
      },
      select: settingsSelect,
    }),

  /** The matter itself, with the client name and parties (used for masking, never sent raw by default). */
  findCase: (scope: TenantScope, caseId: string, accessWhere: Prisma.CaseWhereInput) =>
    scope.db.case.findFirst({
      where: { AND: [{ id: caseId, organizationId: scope.organizationId }, accessWhere] },
      select: {
        id: true,
        caseRef: true,
        title: true,
        description: true,
        category: true,
        caseType: true,
        jurisdiction: true,
        stage: true,
        status: true,
        priority: true,
        outcome: true,
        judgeName: true,
        courtCaseNumber: true,
        filingNumber: true,
        cnrNumber: true,
        filingDate: true,
        nextHearingDate: true,
        closedAt: true,
        archivedAt: true,
        court: { select: { name: true } },
        primaryClient: { select: { name: true } },
        parties: {
          orderBy: [{ partyRole: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, partyRole: true, name: true, isOurClient: true, counselName: true },
        },
      },
    }),

  findHearings: (scope: TenantScope, caseId: string) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, caseId, deletedAt: null },
      orderBy: { startAt: 'desc' },
      take: CONTEXT_LIMITS.hearings,
      select: hearingSelect,
    }),

  /** One hearing of this case (used when the hearing to prepare for is older than the window above). */
  findHearing: (scope: TenantScope, caseId: string, hearingId: string) =>
    scope.db.hearing.findFirst({
      where: { id: hearingId, organizationId: scope.organizationId, caseId, deletedAt: null },
      select: hearingSelect,
    }),

  findTasks: (scope: TenantScope, caseId: string, accessWhere: Prisma.TaskWhereInput) =>
    scope.db.task.findMany({
      where: { AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null }, accessWhere] },
      // Open work first, then the most recently changed.
      orderBy: [{ completedAt: { sort: 'desc', nulls: 'first' } }, { dueDate: { sort: 'asc', nulls: 'last' } }],
      take: CONTEXT_LIMITS.tasks,
      select: { id: true, title: true, description: true, status: true, priority: true, dueDate: true, completedAt: true },
    }),

  findNotes: (scope: TenantScope, caseId: string) =>
    scope.db.caseNote.findMany({
      where: { organizationId: scope.organizationId, caseId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: CONTEXT_LIMITS.notes,
      select: { id: true, body: true, isPinned: true, isClientVisible: true, createdAt: true },
    }),

  /** Metadata only: titles, categories and dates. File contents are never read for AI drafts. */
  findDocuments: (scope: TenantScope, caseId: string, accessWhere: Prisma.DocumentWhereInput) =>
    scope.db.document.findMany({
      where: { AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null }, accessWhere] },
      orderBy: { createdAt: 'desc' },
      take: CONTEXT_LIMITS.documents,
      select: { id: true, title: true, category: true, currentVersion: true, visibility: true, createdAt: true },
    }),

  findEvents: (scope: TenantScope, caseId: string) =>
    scope.db.caseEvent.findMany({
      where: { organizationId: scope.organizationId, caseId },
      orderBy: { occurredAt: 'desc' },
      take: CONTEXT_LIMITS.events,
      select: { id: true, eventType: true, title: true, occurredAt: true },
    }),
};

export type AiCaseRow = NonNullable<Awaited<ReturnType<typeof aiRepository.findCase>>>;
export type AiHearingRow = Awaited<ReturnType<typeof aiRepository.findHearings>>[number];
export type AiTaskRow = Awaited<ReturnType<typeof aiRepository.findTasks>>[number];
export type AiNoteRow = Awaited<ReturnType<typeof aiRepository.findNotes>>[number];
export type AiDocumentRow = Awaited<ReturnType<typeof aiRepository.findDocuments>>[number];
export type AiEventRow = Awaited<ReturnType<typeof aiRepository.findEvents>>[number];
