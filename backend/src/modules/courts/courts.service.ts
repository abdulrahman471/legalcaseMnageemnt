import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { conflict, forbidden, notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { courtsRepository } from './courts.repository';
import type { CourtDto } from './courts.types';
import type { CreateCourtBody, CreateCourtroomBody, CreateLocationBody, ListCourtsQuery, UpdateCourtBody } from './courts.validation';

type CourtRow = Awaited<ReturnType<typeof courtsRepository.list>>['items'][number];

const toDto = (c: CourtRow, organizationId: string): CourtDto => ({
  id: c.id,
  name: c.name,
  shortName: c.shortName,
  courtType: { id: c.courtType.id, code: c.courtType.code, name: c.courtType.name },
  state: c.state,
  district: c.district,
  city: c.city,
  jurisdiction: c.jurisdiction,
  isGlobal: c.organizationId === null,
  isOwn: c.organizationId === organizationId,
  locationCount: c._count.locations,
});

async function courtDetail(scope: TenantScope, id: string) {
  const court = await courtsRepository.findById(scope, id);
  if (!court) throw notFound('Court');
  return {
    ...toDto(court, scope.organizationId),
    locations: court.locations.map((l) => ({
      id: l.id,
      benchName: l.benchName,
      city: l.city,
      complexName: l.complexName,
      address: l.address,
      isOwn: l.organizationId === scope.organizationId,
      courtrooms: l.courtrooms.map((r) => ({
        id: r.id,
        roomNumber: r.roomNumber,
        floor: r.floor,
        presidingJudge: r.presidingJudge,
        notes: r.notes,
        isOwn: r.organizationId === scope.organizationId,
      })),
    })),
  };
}

export const courtsService = {
  /**
   * For cases/hearings: validates that the court (and optional bench/courtroom) are visible to this
   * firm and consistent with each other.
   */
  async validatePlacement(scope: TenantScope, ids: { courtId?: string | null; courtLocationId?: string | null; courtroomId?: string | null }) {
    if (ids.courtId && !(await courtsRepository.findById(scope, ids.courtId))) throw notFound('Court');
    if (ids.courtLocationId) {
      const loc = await courtsRepository.findLocation(scope, ids.courtLocationId);
      if (!loc) throw notFound('Court bench / location');
      if (ids.courtId && loc.courtId !== ids.courtId) throw unprocessable('The bench does not belong to the selected court');
    }
    if (ids.courtroomId) {
      const room = await courtsRepository.findCourtroom(scope, ids.courtroomId);
      if (!room) throw notFound('Courtroom');
      if (ids.courtLocationId && room.courtLocationId !== ids.courtLocationId) {
        throw unprocessable('The courtroom does not belong to the selected bench');
      }
      if (ids.courtId && room.courtLocation.courtId !== ids.courtId) throw unprocessable('The courtroom does not belong to the selected court');
    }
  },

  types: (actor: Actor) => withTenant(actor.auth.organizationId, (scope) => courtsRepository.types(scope)),

  list: (actor: Actor, q: ListCourtsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await courtsRepository.list(scope, q);
      return { items: items.map((c) => toDto(c, scope.organizationId)), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) => withTenant(actor.auth.organizationId, (scope) => courtDetail(scope, id)),

  create: (actor: Actor, body: CreateCourtBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      if (!(await courtsRepository.findType(scope, body.courtTypeId))) throw notFound('Court type');
      const court = await courtsRepository.create(scope, body);
      await auditService.record(scope, actor, { action: 'court.create', resourceType: 'Court', resourceId: court.id, after: court });
      return courtDetail(scope, court.id);
    }),

  update: (actor: Actor, id: string, body: UpdateCourtBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const court = await courtsRepository.findById(scope, id);
      if (!court) throw notFound('Court');
      if (court.organizationId !== scope.organizationId) throw forbidden('Global court directory entries are read-only');
      if (body.courtTypeId && !(await courtsRepository.findType(scope, body.courtTypeId))) throw notFound('Court type');
      const updated = await courtsRepository.update(scope, id, body);
      await auditService.record(scope, actor, { action: 'court.update', resourceType: 'Court', resourceId: id, before: court, after: updated });
      return courtDetail(scope, id);
    }),

  addLocation: (actor: Actor, courtId: string, body: CreateLocationBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      if (!(await courtsRepository.findById(scope, courtId))) throw notFound('Court');
      const loc = await courtsRepository.createLocation(scope, courtId, body);
      await auditService.record(scope, actor, { action: 'court.location_add', resourceType: 'CourtLocation', resourceId: loc.id, after: loc });
      return loc;
    }),

  addCourtroom: (actor: Actor, locationId: string, body: CreateCourtroomBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      if (!(await courtsRepository.findLocation(scope, locationId))) throw notFound('Court bench / location');
      if (await courtsRepository.courtroomExists(scope, locationId, body.roomNumber)) {
        throw conflict('This courtroom already exists for the bench');
      }
      const room = await courtsRepository.createCourtroom(scope, locationId, body);
      await auditService.record(scope, actor, { action: 'court.courtroom_add', resourceType: 'Courtroom', resourceId: room.id, after: room });
      return room;
    }),
};
