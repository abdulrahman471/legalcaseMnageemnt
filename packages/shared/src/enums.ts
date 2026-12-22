/**
 * Domain enumerations shared by the API (Prisma enums mirror these exactly) and the web app.
 * Each enum is exported as a readonly tuple plus a human-readable label map.
 */

const labels = <T extends string>(map: Record<T, string>): Record<T, string> => map;

export const CLIENT_TYPES = ['INDIVIDUAL', 'CORPORATE'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];
export const CLIENT_TYPE_LABELS = labels<ClientType>({ INDIVIDUAL: 'Individual', CORPORATE: 'Corporate' });

export const CLIENT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const CASE_CATEGORIES = [
  'CIVIL',
  'CRIMINAL',
  'FAMILY',
  'CONSUMER',
  'CORPORATE',
  'ARBITRATION',
  'CONSTITUTIONAL',
  'LABOUR',
  'PROPERTY',
  'TAX',
  'OTHER',
] as const;
export type CaseCategory = (typeof CASE_CATEGORIES)[number];
export const CASE_CATEGORY_LABELS = labels<CaseCategory>({
  CIVIL: 'Civil',
  CRIMINAL: 'Criminal',
  FAMILY: 'Family / Matrimonial',
  CONSUMER: 'Consumer',
  CORPORATE: 'Corporate / Commercial',
  ARBITRATION: 'Arbitration',
  CONSTITUTIONAL: 'Constitutional / Writ',
  LABOUR: 'Labour & Service',
  PROPERTY: 'Property / Land',
  TAX: 'Tax',
  OTHER: 'Other',
});

export const CASE_STATUSES = ['OPEN', 'ON_HOLD', 'CLOSED'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export const CASE_STATUS_LABELS = labels<CaseStatus>({ OPEN: 'Open', ON_HOLD: 'On hold', CLOSED: 'Closed' });

/** Allowed status transitions. CLOSED requires an outcome; reopening clears it. */
export const CASE_STATUS_TRANSITIONS: Record<CaseStatus, readonly CaseStatus[]> = {
  OPEN: ['ON_HOLD', 'CLOSED'],
  ON_HOLD: ['OPEN', 'CLOSED'],
  CLOSED: ['OPEN'],
};

export const CASE_OUTCOMES = ['ALLOWED', 'PARTLY_ALLOWED', 'DISMISSED', 'SETTLED', 'WITHDRAWN', 'DISPOSED'] as const;
export type CaseOutcome = (typeof CASE_OUTCOMES)[number];
export const CASE_OUTCOME_LABELS = labels<CaseOutcome>({
  ALLOWED: 'Allowed',
  PARTLY_ALLOWED: 'Partly allowed',
  DISMISSED: 'Dismissed',
  SETTLED: 'Settled / Compromised',
  WITHDRAWN: 'Withdrawn',
  DISPOSED: 'Disposed of',
});

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS = labels<Priority>({ LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' });

export const PARTY_ROLES = [
  'PETITIONER',
  'RESPONDENT',
  'PLAINTIFF',
  'DEFENDANT',
  'APPELLANT',
  'COMPLAINANT',
  'ACCUSED',
  'INTERVENOR',
  'OPPOSING_COUNSEL',
  'WITNESS',
  'OTHER',
] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];
export const PARTY_ROLE_LABELS = labels<PartyRole>({
  PETITIONER: 'Petitioner',
  RESPONDENT: 'Respondent',
  PLAINTIFF: 'Plaintiff',
  DEFENDANT: 'Defendant',
  APPELLANT: 'Appellant',
  COMPLAINANT: 'Complainant',
  ACCUSED: 'Accused',
  INTERVENOR: 'Intervenor',
  OPPOSING_COUNSEL: 'Opposing counsel',
  WITNESS: 'Witness',
  OTHER: 'Other',
});

export const ASSIGNMENT_ROLES = ['LEAD', 'ASSISTING', 'SENIOR_COUNSEL'] as const;
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];
export const ASSIGNMENT_ROLE_LABELS = labels<AssignmentRole>({
  LEAD: 'Lead advocate',
  ASSISTING: 'Assisting advocate',
  SENIOR_COUNSEL: 'Senior counsel',
});

export const HEARING_TYPES = [
  'ADMISSION',
  'FIRST_HEARING',
  'INTERIM_APPLICATION',
  'BAIL',
  'EVIDENCE',
  'CROSS_EXAMINATION',
  'ARGUMENTS',
  'FINAL_HEARING',
  'JUDGMENT',
  'MENTION',
  'OTHER',
] as const;
export type HearingType = (typeof HEARING_TYPES)[number];
export const HEARING_TYPE_LABELS = labels<HearingType>({
  ADMISSION: 'Admission',
  FIRST_HEARING: 'First hearing',
  INTERIM_APPLICATION: 'Interim application',
  BAIL: 'Bail',
  EVIDENCE: 'Evidence',
  CROSS_EXAMINATION: 'Cross-examination',
  ARGUMENTS: 'Arguments',
  FINAL_HEARING: 'Final hearing',
  JUDGMENT: 'Judgment / Pronouncement',
  MENTION: 'Mention',
  OTHER: 'Other',
});

export const HEARING_STATUSES = ['SCHEDULED', 'COMPLETED', 'ADJOURNED', 'CANCELLED'] as const;
export type HearingStatus = (typeof HEARING_STATUSES)[number];
export const HEARING_STATUS_LABELS = labels<HearingStatus>({
  SCHEDULED: 'Scheduled',
  COMPLETED: 'Completed',
  ADJOURNED: 'Adjourned',
  CANCELLED: 'Cancelled',
});

export const DOCUMENT_CATEGORIES = [
  'PLEADING',
  'PETITION',
  'VAKALATNAMA',
  'AFFIDAVIT',
  'EVIDENCE',
  'ORDER',
  'JUDGMENT',
  'NOTICE',
  'CORRESPONDENCE',
  'CONTRACT',
  'OTHER',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const DOCUMENT_CATEGORY_LABELS = labels<DocumentCategory>({
  PLEADING: 'Pleading',
  PETITION: 'Petition / Application',
  VAKALATNAMA: 'Vakalatnama',
  AFFIDAVIT: 'Affidavit',
  EVIDENCE: 'Evidence / Exhibit',
  ORDER: 'Court order',
  JUDGMENT: 'Judgment',
  NOTICE: 'Notice',
  CORRESPONDENCE: 'Correspondence',
  CONTRACT: 'Contract / Agreement',
  OTHER: 'Other',
});

export const DOCUMENT_VISIBILITIES = ['TEAM', 'PRIVATE', 'CLIENT_VISIBLE'] as const;
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];
export const DOCUMENT_VISIBILITY_LABELS = labels<DocumentVisibility>({
  TEAM: 'Firm team',
  PRIVATE: 'Private (uploader & partners)',
  CLIENT_VISIBLE: 'Shareable with client',
});

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS = labels<TaskStatus>({
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
});

export const MEMBERSHIP_STATUSES = ['INVITED', 'ACTIVE', 'SUSPENDED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const COURT_REFERENCE_TYPES = ['CNR', 'FILING', 'REGISTRATION', 'DIARY', 'APPEAL', 'OTHER'] as const;
export type CourtReferenceType = (typeof COURT_REFERENCE_TYPES)[number];
export const COURT_REFERENCE_TYPE_LABELS = labels<CourtReferenceType>({
  CNR: 'CNR number',
  FILING: 'Filing number',
  REGISTRATION: 'Registration number',
  DIARY: 'Diary number',
  APPEAL: 'Appeal number',
  OTHER: 'Other',
});

export const LAWYER_AVAILABILITY = ['AVAILABLE', 'IN_COURT', 'ON_LEAVE'] as const;
export type LawyerAvailability = (typeof LAWYER_AVAILABILITY)[number];
export const LAWYER_AVAILABILITY_LABELS = labels<LawyerAvailability>({
  AVAILABLE: 'Available',
  IN_COURT: 'In court',
  ON_LEAVE: 'On leave',
});

/** Indian States & Union Territories (for court, client and bar council fields). */
export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

/** Obligations register (roadmap 53/54/55/57/60). Mirrors the Prisma enums. */
export const OBLIGATION_KINDS = ['COURT_DIRECTION', 'REGISTRY_OBJECTION', 'SERVICE_OF_PROCESS', 'CERTIFIED_COPY', 'FILING', 'OTHER'] as const;
export type ObligationKind = (typeof OBLIGATION_KINDS)[number];
export const OBLIGATION_KIND_LABELS = labels<ObligationKind>({
  COURT_DIRECTION: 'Court direction',
  REGISTRY_OBJECTION: 'Registry objection',
  SERVICE_OF_PROCESS: 'Service of process',
  CERTIFIED_COPY: 'Certified copy',
  FILING: 'Filing',
  OTHER: 'Other',
});

export const OBLIGATION_STATUSES = ['OPEN', 'IN_PROGRESS', 'COMPLIED', 'WAIVED'] as const;
export type ObligationStatus = (typeof OBLIGATION_STATUSES)[number];
export const OBLIGATION_STATUS_LABELS = labels<ObligationStatus>({
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  COMPLIED: 'Complied',
  WAIVED: 'Waived',
});

/** How one matter relates to another (case relationship graph). Read "this matter is <kind> the other". */
export const CASE_LINK_KINDS = [
  'APPEAL_OF',
  'REVISION_OF',
  'CONNECTED',
  'TRANSFERRED_FROM',
  'INTERIM_APPLICATION_IN',
  'REMANDED_FROM',
  'SAME_PARTIES',
  'OTHER',
] as const;
export type CaseLinkKind = (typeof CASE_LINK_KINDS)[number];
export const CASE_LINK_KIND_LABELS = labels<CaseLinkKind>({
  APPEAL_OF: 'Appeal of',
  REVISION_OF: 'Revision of',
  CONNECTED: 'Connected with',
  TRANSFERRED_FROM: 'Transferred from',
  INTERIM_APPLICATION_IN: 'Interim application in',
  REMANDED_FROM: 'Remanded from',
  SAME_PARTIES: 'Same parties as',
  OTHER: 'Related to',
});
/** The same relation read from the other matter's side. */
export const CASE_LINK_INVERSE_LABELS = labels<CaseLinkKind>({
  APPEAL_OF: 'Appealed in',
  REVISION_OF: 'Revised in',
  CONNECTED: 'Connected with',
  TRANSFERRED_FROM: 'Transferred to',
  INTERIM_APPLICATION_IN: 'Has interim application',
  REMANDED_FROM: 'Remanded to',
  SAME_PARTIES: 'Same parties as',
  OTHER: 'Related to',
});

/** Kind of court direction found in an order (order-to-deadline proposals). */
export const ORDER_PROPOSAL_KINDS = ['COURT_DIRECTION', 'FILING', 'DEPOSIT', 'SERVICE', 'HEARING_DATE'] as const;
export type OrderProposalKind = (typeof ORDER_PROPOSAL_KINDS)[number];
export const ORDER_PROPOSAL_KIND_LABELS = labels<OrderProposalKind>({
  COURT_DIRECTION: 'Court direction',
  FILING: 'Filing',
  DEPOSIT: 'Deposit',
  SERVICE: 'Service',
  HEARING_DATE: 'Next date',
});

/** Workload band of an advocate (thresholds in the API: insights.service WORKLOAD_RULES). */
export const WORKLOAD_BANDS = ['LIGHT', 'BALANCED', 'HEAVY', 'OVERLOADED'] as const;
export type WorkloadBand = (typeof WORKLOAD_BANDS)[number];
export const WORKLOAD_BAND_LABELS = labels<WorkloadBand>({
  LIGHT: 'Light',
  BALANCED: 'Balanced',
  HEAVY: 'Heavy',
  OVERLOADED: 'Overloaded',
});
