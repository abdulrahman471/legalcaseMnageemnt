import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** Most items of each kind drawn on a graph. */
export const GRAPH_LIMITS = {
  hearings: 10,
  obligations: 15,
  relatedMatters: 15,
  links: 50,
  partyCandidates: 400,
} as const;

const caseBrief = { id: true, caseRef: true, title: true, status: true } satisfies Prisma.CaseSelect;
const linkSelect = {
  id: true,
  fromCaseId: true,
  toCaseId: true,
  kind: true,
  note: true,
  createdAt: true,
  createdBy: { select: { id: true, fullName: true } },
  fromCase: { select: caseBrief },
  toCase: { select: caseBrief },
} satisfies Prisma.CaseLinkSelect;
export type LinkRow = Prisma.CaseLinkGetPayload<{ select: typeof linkSelect }>;

export const relationsRepository = {
  /** Links touching a matter, in either direction. */
  linksOf: (scope: TenantScope, caseId: string) =>
    scope.db.caseLink.findMany({
      where: { organizationId: scope.organizationId, OR: [{ fromCaseId: caseId }, { toCaseId: caseId }] },
      select: linkSelect,
      orderBy: { createdAt: 'asc' },
      take: GRAPH_LIMITS.links,
    }),

  findLink: (scope: TenantScope, caseId: string, linkId: string) =>
    scope.db.caseLink.findFirst({
      where: {
        id: linkId,
        organizationId: scope.organizationId,
        OR: [{ fromCaseId: caseId }, { toCaseId: caseId }],
      },
      select: linkSelect,
    }),

  /** A link of this kind between the two matters, either way round. */
  findPair: (scope: TenantScope, a: string, b: string, kind: Prisma.CaseLinkWhereInput['kind']) =>
    scope.db.caseLink.findFirst({
      where: {
        organizationId: scope.organizationId,
        kind,
        OR: [
          { fromCaseId: a, toCaseId: b },
          { fromCaseId: b, toCaseId: a },
        ],
      },
      select: { id: true },
    }),

  countLinks: (scope: TenantScope, caseId: string) =>
    scope.db.caseLink.count({
      where: { organizationId: scope.organizationId, OR: [{ fromCaseId: caseId }, { toCaseId: caseId }] },
    }),

  create: (
    scope: TenantScope,
    data: {
      fromCaseId: string;
      toCaseId: string;
      kind: LinkRow['kind'];
      note: string | null;
      createdById: string;
    },
  ) =>
    scope.db.caseLink.create({ data: { ...data, organizationId: scope.organizationId }, select: linkSelect }),

  remove: (scope: TenantScope, id: string) =>
    scope.db.caseLink.deleteMany({ where: { id, organizationId: scope.organizationId } }),

  accessibleCaseIds: async (scope: TenantScope, ids: string[], where: Prisma.CaseWhereInput) =>
    ids.length
      ? new Set(
          (
            await scope.db.case.findMany({
              where: { AND: [{ organizationId: scope.organizationId, id: { in: ids } }, where] },
              select: { id: true },
            })
          ).map((c) => c.id),
        )
      : new Set<string>(),

  // ---- graph facts
  matter: (scope: TenantScope, caseId: string) =>
    scope.db.case.findFirst({
      where: { id: caseId, organizationId: scope.organizationId },
      select: {
        ...caseBrief,
        parties: {
          select: { id: true, name: true, partyRole: true, isOurClient: true },
          orderBy: { createdAt: 'asc' },
        },
        lawyers: {
          where: { unassignedAt: null },
          select: {
            lawyerId: true,
            assignmentRole: true,
            lawyer: { select: { membership: { select: { user: { select: { fullName: true } } } } } },
          },
        },
      },
    }),

  latestHearings: (scope: TenantScope, caseId: string) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, caseId, deletedAt: null },
      select: { id: true, startAt: true, hearingType: true, status: true, purpose: true },
      orderBy: { startAt: 'desc' },
      take: GRAPH_LIMITS.hearings,
    }),

  documentCounts: (scope: TenantScope, caseId: string, access: Prisma.DocumentWhereInput) =>
    scope.db.document.groupBy({
      by: ['category'],
      where: { AND: [access, { organizationId: scope.organizationId, caseId, deletedAt: null }] },
      _count: { _all: true },
    }),

  openObligations: (scope: TenantScope, caseId: string) =>
    scope.db.obligation.findMany({
      where: { organizationId: scope.organizationId, caseId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      select: { id: true, title: true, kind: true, status: true, dueDate: true },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: GRAPH_LIMITS.obligations,
    }),

  /** Parties of OTHER matters the caller may open whose name contains one of the tokens. */
  partyCandidates: (
    scope: TenantScope,
    tokens: string[],
    excludeCaseId: string,
    access: Prisma.CaseWhereInput,
  ) =>
    scope.db.caseParty.findMany({
      where: {
        organizationId: scope.organizationId,
        caseId: { not: excludeCaseId },
        partyRole: { not: 'OPPOSING_COUNSEL' },
        OR: tokens.map((t) => ({ name: { contains: t, mode: 'insensitive' as const } })),
        case: { is: access },
      },
      select: { name: true, partyRole: true, isOurClient: true, case: { select: caseBrief } },
      take: GRAPH_LIMITS.partyCandidates,
    }),
};
