import type { HearingStatus, Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListHearingsQuery } from './hearings.validation';

export const hearingInclude = {
  case: { select: { id: true, caseRef: true, title: true } },
  court: { select: { id: true, name: true, shortName: true } },
  courtLocation: { select: { id: true, benchName: true } },
  courtroom: { select: { id: true, roomNumber: true } },
  assignedLawyer: { select: { id: true, userId: true, membership: { select: { user: { select: { fullName: true } } } } } },
} satisfies Prisma.HearingInclude;

export const hearingsRepository = {
  /**
   * Serialises scheduling for one advocate until the transaction ends, so two requests cannot both
   * pass the overlap check and book the same slot (QA round 6: concurrency.test.ts).
   */
  lockAdvocateCalendar: async (scope: TenantScope, lawyerProfileId: string | null | undefined): Promise<void> => {
    if (!lawyerProfileId) return;
    await scope.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'lexflow:hearing-advocate:' + lawyerProfileId}, 0))`;
  },
  async list(scope: TenantScope, where: Prisma.HearingWhereInput, q: ListHearingsQuery) {
    const fullWhere = { ...where, organizationId: scope.organizationId, deletedAt: null };
    const [items, total] = await Promise.all([
      scope.db.hearing.findMany({ where: fullWhere, include: hearingInclude, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q) }),
      scope.db.hearing.count({ where: fullWhere }),
    ]);
    return { items, total };
  },

  range: (scope: TenantScope, where: Prisma.HearingWhereInput) =>
    scope.db.hearing.findMany({
      where: { ...where, organizationId: scope.organizationId, deletedAt: null },
      include: hearingInclude,
      orderBy: { startAt: 'asc' },
      take: 1000,
    }),

  findById: (scope: TenantScope, id: string) =>
    scope.db.hearing.findFirst({
      where: { id, organizationId: scope.organizationId, deletedAt: null },
      include: {
        ...hearingInclude,
        participants: {
          include: { user: { select: { id: true, fullName: true } }, caseParty: { select: { id: true, name: true, partyRole: true } } },
          orderBy: { createdAt: 'asc' },
        },
        rescheduledFrom: { select: { id: true, startAt: true, status: true } },
        followUps: { where: { deletedAt: null }, select: { id: true, startAt: true, status: true } },
      },
    }),

  /** Active (SCHEDULED) hearings in this organization overlapping [start, end). */
  overlapping: (
    scope: TenantScope,
    start: Date,
    end: Date,
    filters: { assignedLawyerId?: string | null; courtroomId?: string | null; excludeId?: string | null },
  ) => {
    const or: Prisma.HearingWhereInput[] = [];
    if (filters.assignedLawyerId) or.push({ assignedLawyerId: filters.assignedLawyerId });
    if (filters.courtroomId) or.push({ courtroomId: filters.courtroomId });
    if (or.length === 0) return Promise.resolve([]);
    return scope.db.hearing.findMany({
      where: {
        organizationId: scope.organizationId,
        deletedAt: null,
        status: 'SCHEDULED',
        startAt: { lt: end },
        endAt: { gt: start },
        ...(filters.excludeId ? { id: { not: filters.excludeId } } : {}),
        OR: or,
      },
      select: { id: true, startAt: true, endAt: true, assignedLawyerId: true, courtroomId: true, caseId: true, case: { select: { caseRef: true, title: true } } },
      orderBy: { startAt: 'asc' },
    });
  },

  create: (scope: TenantScope, data: Omit<Prisma.HearingUncheckedCreateInput, 'organizationId'>) =>
    scope.db.hearing.create({ data: { ...data, organizationId: scope.organizationId }, include: hearingInclude }),

  update: (scope: TenantScope, id: string, data: Prisma.HearingUncheckedUpdateInput) =>
    scope.db.hearing.update({ where: { id, organizationId: scope.organizationId }, data, include: hearingInclude }),

  setStatus: (scope: TenantScope, id: string, status: HearingStatus, data: Prisma.HearingUncheckedUpdateInput = {}) =>
    scope.db.hearing.update({ where: { id, organizationId: scope.organizationId }, data: { ...data, status }, include: hearingInclude }),

  nextScheduledStart: async (scope: TenantScope, caseId: string) =>
    (
      await scope.db.hearing.findFirst({
        where: { organizationId: scope.organizationId, caseId, status: 'SCHEDULED', deletedAt: null, startAt: { gte: new Date() } },
        orderBy: { startAt: 'asc' },
        select: { startAt: true },
      })
    )?.startAt ?? null,

  // ---- participants
  addParticipant: (scope: TenantScope, data: Omit<Prisma.HearingParticipantUncheckedCreateInput, 'organizationId'>) =>
    scope.db.hearingParticipant.create({
      data: { ...data, organizationId: scope.organizationId },
      include: { user: { select: { id: true, fullName: true } }, caseParty: { select: { id: true, name: true, partyRole: true } } },
    }),
  findParticipant: (scope: TenantScope, hearingId: string, id: string) =>
    scope.db.hearingParticipant.findFirst({ where: { id, hearingId, organizationId: scope.organizationId } }),
  updateParticipant: (scope: TenantScope, id: string, data: Prisma.HearingParticipantUncheckedUpdateInput) =>
    scope.db.hearingParticipant.update({ where: { id, organizationId: scope.organizationId }, data }),
  deleteParticipant: (scope: TenantScope, id: string) =>
    scope.db.hearingParticipant.delete({ where: { id, organizationId: scope.organizationId } }),
  markAttendance: (scope: TenantScope, hearingId: string, userIds: string[]) =>
    scope.db.hearingParticipant.updateMany({
      where: { hearingId, organizationId: scope.organizationId, userId: { in: userIds } },
      data: { attended: true },
    }),
  /** Which of the given cases satisfy the member's case-access filter. */
  visibleCaseIds: async (scope: TenantScope, caseIds: string[], access: Prisma.CaseWhereInput) =>
    new Set(
      (
        await scope.db.case.findMany({
          where: { AND: [{ organizationId: scope.organizationId, id: { in: caseIds } }, access] },
          select: { id: true },
        })
      ).map((c) => c.id),
    ),
  /** BL-R1-03: open tasks on a case due on or before `dueBy`, limited to those the member may see. */
  openTasksDueBy: (scope: TenantScope, caseId: string, dueBy: Date, access: Prisma.TaskWhereInput, take: number) =>
    scope.db.task.findMany({
      where: {
        AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null, status: { not: 'DONE' }, dueDate: { not: null, lte: dueBy } }, access],
      },
      select: { id: true, title: true, dueDate: true, status: true, assignee: { select: { id: true, fullName: true } } },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      take,
    }),
  findCaseParty: (scope: TenantScope, caseId: string, partyId: string) =>
    scope.db.caseParty.findFirst({ where: { id: partyId, caseId, organizationId: scope.organizationId }, select: { id: true } }),
};
