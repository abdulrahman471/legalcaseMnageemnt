import { z } from 'zod';
import {
  ASSIGNMENT_ROLES,
  CASE_CATEGORIES,
  CASE_OUTCOMES,
  CASE_STATUSES,
  COURT_REFERENCE_TYPES,
  LIFECYCLES,
  PARTY_ROLES,
  PRIORITIES,
} from '@lexflow/shared';
import {
  booleanQuery,
  optionalText,
  optionalUuid,
  paginationQuery,
  searchQuery,
  text,
  uuid,
} from '../../shared/validation';

/** eCourts CNR: 16 characters — 4-letter state/court code, 2-char establishment, 6-digit serial, 4-digit year. */
const cnr = () =>
  // Accept CNRs pasted with spaces or dashes (e.g. "DLCT01-001234-2025"); store the canonical 16 characters.
  optionalText(24)
    .transform((v) => (v ? v.toUpperCase().replace(/\s|-/g, '') : v))
    .refine((v) => !v || /^[A-Z]{4}[A-Z0-9]{2}\d{10}$/.test(v), 'CNR must be 16 characters, e.g. DLHC010012342026');

const filingDate = () =>
  z
    .union([z.coerce.date(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === null ? null : v))
    .refine((v) => !v || v.getTime() <= Date.now() + 24 * 60 * 60 * 1000, 'Filing date cannot be in the future');

export const partyBody = z.object({
  partyRole: z.enum(PARTY_ROLES),
  name: text(200, 2),
  isOurClient: z.boolean().default(false),
  counselName: optionalText(160),
  contactInfo: optionalText(300),
  address: optionalText(400),
});
export type PartyBody = z.infer<typeof partyBody>;

const caseFields = {
  title: text(300, 3),
  primaryClientId: uuid(),
  category: z.enum(CASE_CATEGORIES),
  caseType: text(120, 2),
  description: optionalText(5000),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  courtId: optionalUuid(),
  courtLocationId: optionalUuid(),
  courtCaseNumber: optionalText(80),
  filingNumber: optionalText(80),
  cnrNumber: cnr(),
  filingDate: filingDate(),
  jurisdiction: optionalText(160),
  judgeName: optionalText(160),
  lifecycleConfigKey: z
    .string()
    .refine((k) => k in LIFECYCLES, 'Unknown lifecycle')
    .optional(),
  stage: z.string().trim().max(40).optional(),
};

export const createCaseBody = z.object({
  ...caseFields,
  caseRef: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9/ .-]{2,39}$/, 'Use 3-40 letters, digits, / . or -')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  parties: z.array(partyBody).max(30).default([]),
  leadLawyerId: optionalUuid(),
});
export type CreateCaseBody = z.infer<typeof createCaseBody>;

export const updateCaseBody = z.object({
  title: caseFields.title.optional(),
  primaryClientId: caseFields.primaryClientId.optional(),
  category: caseFields.category.optional(),
  caseType: caseFields.caseType.optional(),
  description: caseFields.description,
  priority: z.enum(PRIORITIES).optional(),
  courtId: caseFields.courtId,
  courtLocationId: caseFields.courtLocationId,
  courtCaseNumber: caseFields.courtCaseNumber,
  filingNumber: caseFields.filingNumber,
  cnrNumber: caseFields.cnrNumber,
  filingDate: caseFields.filingDate,
  jurisdiction: caseFields.jurisdiction,
  judgeName: caseFields.judgeName,
  lifecycleConfigKey: caseFields.lifecycleConfigKey,
});
export type UpdateCaseBody = z.infer<typeof updateCaseBody>;

export const changeStatusBody = z.object({
  status: z.enum(CASE_STATUSES),
  outcome: z.enum(CASE_OUTCOMES).optional(),
  reason: optionalText(500),
});
export type ChangeStatusBody = z.infer<typeof changeStatusBody>;

export const changeStageBody = z.object({ stage: z.string().trim().min(1).max(40) });

export const listCasesQuery = paginationQuery(
  ['createdAt', 'updatedAt', 'nextHearingDate', 'title', 'caseRef', 'priority'],
  'updatedAt',
).extend({
  search: searchQuery(),
  status: z.enum(CASE_STATUSES).optional(),
  category: z.enum(CASE_CATEGORIES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  clientId: optionalUuid(),
  lawyerId: optionalUuid(),
  courtId: optionalUuid(),
  archived: booleanQuery(),
  mine: booleanQuery(),
});
export type ListCasesQuery = z.infer<typeof listCasesQuery>;

export const assignLawyerBody = z.object({ lawyerId: uuid(), assignmentRole: z.enum(ASSIGNMENT_ROLES).default('ASSISTING') });
export type AssignLawyerBody = z.infer<typeof assignLawyerBody>;

export const referenceBody = z.object({
  referenceType: z.enum(COURT_REFERENCE_TYPES),
  referenceNumber: text(80),
  courtId: optionalUuid(),
  notes: optionalText(300),
});
export type ReferenceBody = z.infer<typeof referenceBody>;

export const partyParams = z.object({ id: uuid(), partyId: uuid() });
export const assignmentParams = z.object({ id: uuid(), assignmentId: uuid() });
export const referenceParams = z.object({ id: uuid(), referenceId: uuid() });

export const eventsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type EventsQuery = z.infer<typeof eventsQuery>;
