import { z } from 'zod';
import { LAWYER_AVAILABILITY } from '@lexflow/shared';
import { booleanQuery, optionalText, optionalUuid, searchQuery, text, uuid } from '../../shared/validation';

const barEnrollment = () =>
  optionalText(40)
    .transform((v) => (v ? v.toUpperCase() : v))
    .refine((v) => !v || /^[A-Z0-9][A-Z0-9/ .-]{2,39}$/.test(v), 'Use the enrolment number as issued, e.g. D/1234/2015');

const lawyerFields = {
  designation: optionalText(120),
  barEnrollmentNo: barEnrollment(),
  barCouncilState: optionalText(80),
  enrollmentYear: z.coerce.number().int().min(1950).max(new Date().getFullYear()).nullish(),
  qualifications: optionalText(300),
  practiceAreas: z.array(text(60)).max(15).optional(),
  availabilityStatus: z.enum(LAWYER_AVAILABILITY).optional(),
  maxActiveCases: z.coerce.number().int().min(1).max(500).nullish(),
};

export const createLawyerBody = z.object({ userId: uuid(), ...lawyerFields });
export type CreateLawyerBody = z.infer<typeof createLawyerBody>;

export const updateLawyerBody = z.object({ ...lawyerFields, isActive: z.boolean().optional() });
export type UpdateLawyerBody = z.infer<typeof updateLawyerBody>;

export const listLawyersQuery = z.object({
  search: searchQuery(),
  availabilityStatus: z.enum(LAWYER_AVAILABILITY).optional(),
  practiceArea: z.string().trim().max(60).optional(),
  includeInactive: booleanQuery(),
});
export type ListLawyersQuery = z.infer<typeof listLawyersQuery>;

export const createStaffBody = z.object({ userId: uuid(), designation: text(120, 2), department: optionalText(120) });
export type CreateStaffBody = z.infer<typeof createStaffBody>;

export const updateStaffBody = z.object({
  designation: text(120, 2).optional(),
  department: optionalText(120),
  isActive: z.boolean().optional(),
});
export type UpdateStaffBody = z.infer<typeof updateStaffBody>;

export const listStaffQuery = z.object({ includeInactive: booleanQuery() });

/** BL-R1-07: bulk reassignment of an advocate's open work to another advocate. */
export const handoverPreviewQuery = z.object({ toLawyerId: optionalUuid() });
export type HandoverPreviewQuery = z.infer<typeof handoverPreviewQuery>;

export const handoverBody = z
  .object({
    toLawyerId: uuid(),
    cases: z.boolean(),
    hearings: z.boolean(),
    tasks: z.boolean(),
    note: optionalText(500),
  })
  .refine((b) => b.cases || b.hearings || b.tasks, { message: 'Choose at least one kind of work to hand over', path: ['cases'] });
export type HandoverBody = z.infer<typeof handoverBody>;
