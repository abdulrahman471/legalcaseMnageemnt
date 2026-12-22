import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** Candidate rows per source; scoring happens in the service. */
export const CANDIDATE_LIMIT = 400;

const anyToken = (tokens: string[]) => tokens.map((t) => ({ name: { contains: t, mode: 'insensitive' as const } }));

export const conflictsRepository = {
  clients: (scope: TenantScope, tokens: string[], excludeId?: string) =>
    scope.db.client.findMany({
      where: { organizationId: scope.organizationId, OR: anyToken(tokens), ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true, name: true, status: true },
      take: CANDIDATE_LIMIT,
    }),

  contacts: (scope: TenantScope, tokens: string[], excludeClientId?: string) =>
    scope.db.clientContact.findMany({
      where: {
        organizationId: scope.organizationId,
        OR: anyToken(tokens),
        ...(excludeClientId ? { clientId: { not: excludeClientId } } : {}),
      },
      select: { id: true, name: true, client: { select: { id: true, name: true, status: true } } },
      take: CANDIDATE_LIMIT,
    }),

  parties: (scope: TenantScope, tokens: string[], excludeCaseId?: string) =>
    scope.db.caseParty.findMany({
      where: {
        organizationId: scope.organizationId,
        OR: anyToken(tokens),
        ...(excludeCaseId ? { caseId: { not: excludeCaseId } } : {}),
      },
      select: {
        id: true,
        name: true,
        partyRole: true,
        isOurClient: true,
        case: { select: { id: true, caseRef: true, title: true, status: true, primaryClient: { select: { id: true, name: true, status: true } } } },
      },
      take: CANDIDATE_LIMIT,
    }),

  /** Which of these matters may the caller open? */
  accessibleCaseIds: async (scope: TenantScope, ids: string[], where: Prisma.CaseWhereInput) =>
    new Set(
      (
        await scope.db.case.findMany({
          where: { organizationId: scope.organizationId, id: { in: ids }, ...where },
          select: { id: true },
        })
      ).map((c) => c.id),
    ),
};
