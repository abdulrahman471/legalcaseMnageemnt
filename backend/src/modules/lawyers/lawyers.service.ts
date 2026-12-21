import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { conflict, notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { lawyersRepository } from './lawyers.repository';
import type { LawyerDto, StaffDto } from './lawyers.types';
import type { CreateLawyerBody, CreateStaffBody, ListLawyersQuery, UpdateLawyerBody, UpdateStaffBody } from './lawyers.validation';

type LawyerRow = NonNullable<Awaited<ReturnType<typeof lawyersRepository.findById>>>;
type StaffRow = NonNullable<Awaited<ReturnType<typeof lawyersRepository.findStaff>>>;

const EMPTY_WORKLOAD = { activeCases: 0, upcomingHearings: 0, openTasks: 0 };

const toDto = (l: LawyerRow, workload = EMPTY_WORKLOAD): LawyerDto => ({
  id: l.id,
  userId: l.userId,
  fullName: l.membership.user.fullName,
  email: l.membership.user.email,
  phone: l.membership.user.phone,
  roleName: l.membership.role.name,
  membershipStatus: l.membership.status,
  designation: l.designation,
  barEnrollmentNo: l.barEnrollmentNo,
  barCouncilState: l.barCouncilState,
  enrollmentYear: l.enrollmentYear,
  qualifications: l.qualifications,
  practiceAreas: l.practiceAreas,
  availabilityStatus: l.availabilityStatus,
  maxActiveCases: l.maxActiveCases,
  isActive: l.isActive,
  createdAt: l.createdAt,
  workload,
});

const toStaffDto = (s: StaffRow): StaffDto => ({
  id: s.id,
  userId: s.userId,
  fullName: s.membership.user.fullName,
  email: s.membership.user.email,
  roleName: s.membership.role.name,
  designation: s.designation,
  department: s.department,
  isActive: s.isActive,
  createdAt: s.createdAt,
});

async function requireMember(scope: TenantScope, userId: string) {
  const membership = await lawyersRepository.membershipFor(scope, userId);
  if (!membership) throw notFound('Team member');
  if (membership.status === 'SUSPENDED') throw unprocessable('This member is suspended');
  return membership;
}

export const lawyersService = {
  /** For other modules: an ACTIVE advocate profile in this organization, else 404/422. */
  async assertActiveLawyer(scope: TenantScope, lawyerId: string) {
    const lawyer = await lawyersRepository.findById(scope, lawyerId);
    if (!lawyer) throw notFound('Advocate');
    if (!lawyer.isActive || lawyer.membership.status === 'SUSPENDED') throw unprocessable('This advocate is inactive');
    return lawyer;
  },

  list: (actor: Actor, q: ListLawyersQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const rows = await lawyersRepository.list(scope, q);
      const workload = await lawyersRepository.workload(scope, rows.map((r) => r.id));
      return rows.map((r) => toDto(r, workload.get(r.id)));
    }),

  get: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const lawyer = await lawyersRepository.findById(scope, id);
      if (!lawyer) throw notFound('Advocate');
      const [workload, assignments, hearings] = await Promise.all([
        lawyersRepository.workload(scope, [id]),
        lawyersRepository.activeAssignments(scope, id),
        lawyersRepository.upcomingHearings(scope, id),
      ]);
      return {
        ...toDto(lawyer, workload.get(id)),
        assignments: assignments.map((a) => ({ id: a.id, assignmentRole: a.assignmentRole, assignedAt: a.assignedAt, case: a.case })),
        upcomingHearings: hearings.map((h) => ({
          id: h.id,
          startAt: h.startAt,
          hearingType: h.hearingType,
          case: h.case,
          courtName: h.court?.name ?? null,
        })),
      };
    }),

  create: (actor: Actor, body: CreateLawyerBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const membership = await requireMember(scope, body.userId);
      if (membership.lawyerProfile) throw conflict('This member already has an advocate profile');
      const lawyer = await lawyersRepository.create(scope, { ...body, practiceAreas: body.practiceAreas ?? [] });
      await auditService.record(scope, actor, { action: 'lawyer.create', resourceType: 'LawyerProfile', resourceId: lawyer.id, after: lawyer });
      return toDto(lawyer);
    }),

  update: (actor: Actor, id: string, body: UpdateLawyerBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await lawyersRepository.findById(scope, id);
      if (!before) throw notFound('Advocate');
      const updated = await lawyersRepository.update(scope, id, body);
      await auditService.record(scope, actor, { action: 'lawyer.update', resourceType: 'LawyerProfile', resourceId: id, before, after: updated });
      const workload = await lawyersRepository.workload(scope, [id]);
      return toDto(updated, workload.get(id));
    }),

  listStaff: (actor: Actor, includeInactive: boolean) =>
    withTenant(actor.auth.organizationId, async (scope) => (await lawyersRepository.listStaff(scope, includeInactive)).map(toStaffDto)),

  createStaff: (actor: Actor, body: CreateStaffBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const membership = await requireMember(scope, body.userId);
      if (membership.staffProfile) throw conflict('This member already has a staff profile');
      const staff = await lawyersRepository.createStaff(scope, body);
      await auditService.record(scope, actor, { action: 'staff.create', resourceType: 'StaffProfile', resourceId: staff.id, after: staff });
      return toStaffDto(staff);
    }),

  updateStaff: (actor: Actor, id: string, body: UpdateStaffBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await lawyersRepository.findStaff(scope, id);
      if (!before) throw notFound('Staff profile');
      const updated = await lawyersRepository.updateStaff(scope, id, body);
      await auditService.record(scope, actor, { action: 'staff.update', resourceType: 'StaffProfile', resourceId: id, before, after: updated });
      return toStaffDto(updated);
    }),
};
