import type { Prisma } from '@prisma/client';
import { ASSIGNMENT_ROLE_LABELS } from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { conflict, notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
// Circular with cases.service (which imports this module); only used inside functions, so safe.
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { notificationsService } from '../notifications/notifications.service';
import { lawyersRepository } from './lawyers.repository';
import type { HandoverPreviewDto, HandoverResultDto, LawyerDto, StaffDto } from './lawyers.types';
import type { CreateLawyerBody, CreateStaffBody, HandoverBody, ListLawyersQuery, UpdateLawyerBody, UpdateStaffBody } from './lawyers.validation';

type LawyerRow = NonNullable<Awaited<ReturnType<typeof lawyersRepository.findById>>>;
type StaffRow = NonNullable<Awaited<ReturnType<typeof lawyersRepository.findStaff>>>;

const PREVIEW_LIMIT = 10;

/**
 * For the preview with a chosen recipient: hearings and tasks that would stay with the outgoing
 * advocate because the recipient could not open their matter even after receiving the advocate's
 * matters. Lets the dialog warn before anything moves.
 */
async function staysBehind(
  scope: TenantScope,
  toLawyerId: string,
  caseWhere: Prisma.CaseLawyerWhereInput,
  hearingWhere: Prisma.HearingWhereInput,
  taskWhere: Prisma.TaskWhereInput,
): Promise<{ hearings: number; tasks: number }> {
  const to = await lawyersService.assertActiveLawyer(scope, toLawyerId);
  const [reader, assignments, hearings, tasks] = await Promise.all([
    casesService.memberCaseReader(scope, to.userId),
    lawyersRepository.handoverAssignments(scope, caseWhere),
    lawyersRepository.handoverHearings(scope, hearingWhere),
    lawyersRepository.handoverTasks(scope, taskWhere),
  ]);
  const handed = new Set(assignments.map((a) => a.caseId));
  const blocked = (caseId: string) => !handed.has(caseId) && !reader(caseId);
  return { hearings: hearings.filter((h) => blocked(h.case.id)).length, tasks: tasks.filter((t) => t.case && blocked(t.case.id)).length };
}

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
  /** Same rule as `assertActiveLawyer`, as a yes/no answer (no error swallowing at the call site). */
  async isActiveLawyer(scope: TenantScope, lawyerId: string): Promise<boolean> {
    const lawyer = await lawyersRepository.findById(scope, lawyerId);
    return !!lawyer && lawyer.isActive && lawyer.membership.status !== 'SUSPENDED';
  },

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
      // Workload stays a firm-wide count (it is how work is balanced), but the matters and hearings
      // listed by name are only those the caller can open.
      const callerCases = caseAccessWhere(actor.auth);
      const [workload, assignments, hearings] = await Promise.all([
        lawyersRepository.workload(scope, [id]),
        lawyersRepository.activeAssignments(scope, id, callerCases),
        lawyersRepository.upcomingHearings(scope, id, callerCases),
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

  // ---- BL-R1-07 advocate handover

  /** What a handover would move: counts plus the first few items of each kind. */
  handoverPreview: (actor: Actor, id: string, toLawyerId?: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<HandoverPreviewDto> => {
      const lawyer = await lawyersRepository.findById(scope, id);
      if (!lawyer) throw notFound('Advocate');
      const now = new Date();
      const callerCases = caseAccessWhere(actor.auth);
      const caseWhere = lawyersRepository.handoverCaseWhere(scope, id, callerCases);
      const hearingWhere = lawyersRepository.handoverHearingWhere(scope, id, now, callerCases);
      const taskWhere = lawyersRepository.handoverTaskWhere(scope, lawyer.userId, callerCases, taskAccessWhere(actor.auth));
      const [caseCount, hearingCount, taskCount, cases, hearings, tasks] = await Promise.all([
        lawyersRepository.countAssignments(scope, caseWhere),
        lawyersRepository.countHearings(scope, hearingWhere),
        lawyersRepository.countTasks(scope, taskWhere),
        lawyersRepository.handoverAssignments(scope, caseWhere, PREVIEW_LIMIT),
        lawyersRepository.handoverHearings(scope, hearingWhere, PREVIEW_LIMIT),
        lawyersRepository.handoverTasks(scope, taskWhere, PREVIEW_LIMIT),
      ]);
      return {
        lawyer: { id: lawyer.id, fullName: lawyer.membership.user.fullName, isActive: lawyer.isActive },
        counts: { cases: caseCount, hearings: hearingCount, tasks: taskCount },
        cases: cases.map((a) => ({ assignmentId: a.id, assignmentRole: a.assignmentRole, case: a.case })),
        hearings: hearings.map((h) => ({ id: h.id, startAt: h.startAt, hearingType: h.hearingType, case: h.case })),
        tasks,
        staysBehind: toLawyerId ? await staysBehind(scope, toLawyerId, caseWhere, hearingWhere, taskWhere) : null,
      };
    }),

  /**
   * Moves an advocate's active matters, future hearings and open tasks to another advocate in ONE
   * tenant transaction: an audit entry per moved record, a timeline event per matter and one
   * summary notification to the new assignee.
   */
  handover: (actor: Actor, id: string, body: HandoverBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<HandoverResultDto> => {
      const from = await lawyersRepository.findById(scope, id);
      if (!from) throw notFound('Advocate');
      if (body.toLawyerId === id) throw unprocessable('Choose a different advocate to hand the work over to', [{ path: 'toLawyerId', message: 'Cannot hand over to the same advocate' }]);
      const to = await lawyersService.assertActiveLawyer(scope, body.toLawyerId);
      const fromName = from.membership.user.fullName;
      const toName = to.membership.user.fullName;
      const note = body.note ?? null;
      const now = new Date();
      const moved = { cases: 0, hearings: 0, tasks: 0 };
      // Hearings and tasks on matters the new advocate cannot open stay where they are (moving them
      // would expose the matter's reference and title). Hand the matters over too, or assign first.
      const skipped = { hearings: 0, tasks: 0 };
      // HAND-03: the recipient's access is loaded once, after the matters have moved.
      let reader: ((caseId: string) => boolean) | null = null;
      const recipientCanRead = async (caseId: string) => {
        reader ??= await casesService.memberCaseReader(scope, to.userId);
        return reader(caseId);
      };
      const callerCases = caseAccessWhere(actor.auth);
      const hearingClashes: HandoverResultDto['hearingClashes'] = [];

      if (body.cases) {
        const assignments = await lawyersRepository.handoverAssignments(scope, lawyersRepository.handoverCaseWhere(scope, id, callerCases));
        const existing = new Map(
          (await lawyersRepository.activeAssignmentsOn(scope, to.id, assignments.map((a) => a.caseId))).map((a) => [a.caseId, a]),
        );
        for (const a of assignments) {
          await lawyersRepository.updateAssignment(scope, a.id, { unassignedAt: now });
          // Same rules as casesService.assignLawyer: one LEAD per matter. The outgoing advocate's role
          // carries over; if the target is already on the matter we keep their row (no duplicate) and
          // only promote it when the outgoing advocate was the lead.
          const current = existing.get(a.caseId);
          let targetAssignmentId: string;
          let role = a.assignmentRole;
          if (current) {
            targetAssignmentId = current.id;
            if (a.assignmentRole === 'LEAD' && current.assignmentRole !== 'LEAD') {
              await lawyersRepository.updateAssignment(scope, current.id, { assignmentRole: 'LEAD' });
            } else {
              role = current.assignmentRole;
            }
          } else {
            const created = await lawyersRepository.createAssignment(scope, {
              caseId: a.caseId,
              lawyerId: to.id,
              assignmentRole: a.assignmentRole,
              assignedById: actor.auth.userId,
            });
            targetAssignmentId = created.id;
          }
          await casesService.recordEvent(
            scope,
            actor.auth.userId,
            a.caseId,
            'ADVOCATE_HANDOVER',
            `Handed over from ${fromName} to ${toName} (${ASSIGNMENT_ROLE_LABELS[role]})`,
            { fromLawyerId: from.id, toLawyerId: to.id, previousRole: a.assignmentRole, role, note },
          );
          await auditService.record(scope, actor, {
            action: 'case.lawyer_handover',
            resourceType: 'CaseLawyer',
            resourceId: targetAssignmentId,
            before: { caseId: a.caseId, assignmentId: a.id, lawyerId: from.id, assignmentRole: a.assignmentRole },
            after: { caseId: a.caseId, assignmentId: targetAssignmentId, lawyerId: to.id, assignmentRole: role },
            metadata: { note },
          });
          moved.cases++;
        }
      }

      if (body.hearings) {
        const hearings = await lawyersRepository.handoverHearings(scope, lawyersRepository.handoverHearingWhere(scope, id, now, callerCases));
        for (const h of hearings) {
          if (!(await recipientCanRead(h.case.id))) {
            skipped.hearings++;
            continue;
          }
          const clash = await lawyersRepository.overlappingHearing(scope, to.id, h.startAt, h.endAt, [h.id]);
          if (clash) hearingClashes.push({ hearingId: h.id, caseRef: h.case.caseRef, startAt: h.startAt });
          await lawyersRepository.setHearingLawyer(scope, h.id, to.id);
          // The "Appearing advocate" participant follows the hearing to the new advocate.
          const participants = await lawyersRepository.participantsOf(scope, h.id, [from.userId, to.userId]);
          const targetPresent = participants.some((p) => p.userId === to.userId);
          for (const p of participants.filter((x) => x.userId === from.userId && x.role === 'Appearing advocate')) {
            if (targetPresent) await lawyersRepository.deleteParticipant(scope, p.id);
            else await lawyersRepository.updateParticipantUser(scope, p.id, to.userId);
          }
          await auditService.record(scope, actor, {
            action: 'hearing.handover',
            resourceType: 'Hearing',
            resourceId: h.id,
            before: { assignedLawyerId: from.id },
            after: { assignedLawyerId: to.id },
            metadata: { note, clash: !!clash },
          });
          moved.hearings++;
        }
      }

      if (body.tasks) {
        const tasks = await lawyersRepository.handoverTasks(scope, lawyersRepository.handoverTaskWhere(scope, from.userId, callerCases, taskAccessWhere(actor.auth)));
        for (const t of tasks) {
          if (t.case && !(await recipientCanRead(t.case.id))) {
            skipped.tasks++;
            continue;
          }
          await lawyersRepository.setTaskAssignee(scope, t.id, to.userId);
          await auditService.record(scope, actor, {
            action: 'task.handover',
            resourceType: 'Task',
            resourceId: t.id,
            before: { assigneeId: from.userId },
            after: { assigneeId: to.userId },
            metadata: { note },
          });
          moved.tasks++;
        }
      }

      await auditService.record(scope, actor, {
        action: 'lawyer.handover',
        resourceType: 'LawyerProfile',
        resourceId: from.id,
        after: { toLawyerId: to.id, moved, skipped },
        metadata: { note, requested: { cases: body.cases, hearings: body.hearings, tasks: body.tasks } },
      });

      const total = moved.cases + moved.hearings + moved.tasks;
      if (total > 0) {
        const parts = [
          moved.cases ? `${moved.cases} matter${moved.cases === 1 ? '' : 's'}` : null,
          moved.hearings ? `${moved.hearings} hearing${moved.hearings === 1 ? '' : 's'}` : null,
          moved.tasks ? `${moved.tasks} task${moved.tasks === 1 ? '' : 's'}` : null,
        ].filter(Boolean);
        await notificationsService.notify(scope, actor.auth.userId, {
          userId: to.userId,
          type: 'WORK_HANDOVER',
          title: `Work handed over to you from ${fromName}`.slice(0, 200),
          body: `${parts.join(', ')}${note ? ` — ${note}` : ''}`.slice(0, 1000),
          link: `/team/${to.id}`,
        });
      }

      return { from: { id: from.id, fullName: fromName }, to: { id: to.id, fullName: toName }, moved, skipped, hearingClashes };
    }),
};
