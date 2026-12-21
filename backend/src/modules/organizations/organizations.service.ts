import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { notFound } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { organizationsRepository } from './organizations.repository';
import type { OrganizationDto } from './organizations.types';
import type { UpdateOrganizationBody } from './organizations.validation';

type OrgRow = NonNullable<Awaited<ReturnType<typeof organizationsRepository.findCurrent>>>;

const toDto = (o: OrgRow): OrganizationDto => ({
  id: o.id,
  name: o.name,
  slug: o.slug,
  email: o.email,
  phone: o.phone,
  address: o.address,
  city: o.city,
  state: o.state,
  jurisdictionDefault: o.jurisdictionDefault,
  timezone: o.timezone,
  caseRefPrefix: o.caseRefPrefix,
  subscriptionTier: o.subscriptionTier,
  createdAt: o.createdAt,
  memberCount: o._count.memberships,
});

export const organizationsService = {
  current: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const org = await organizationsRepository.findCurrent(scope);
      if (!org) throw notFound('Organization');
      return toDto(org);
    }),

  update: (actor: Actor, body: UpdateOrganizationBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await organizationsRepository.findCurrent(scope);
      if (!before) throw notFound('Organization');
      const updated = await organizationsRepository.update(scope, body);
      await auditService.record(scope, actor, {
        action: 'organization.update',
        resourceType: 'Organization',
        resourceId: scope.organizationId,
        before: toDto(before),
        after: toDto(updated),
      });
      return toDto(updated);
    }),

  /** Generates the next human-readable case reference, e.g. LF/2026/0007. */
  async nextCaseRef(scope: TenantScope): Promise<string> {
    const { prefix, seq } = await organizationsRepository.nextCaseSequence(scope);
    return `${prefix}/${new Date().getFullYear()}/${String(seq).padStart(4, '0')}`;
  },
};
