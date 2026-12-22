/**
 * "Needs attention": deterministic practice checks over the firm's own data. No AI is involved, so
 * every item is reproducible and explainable from the records it links to.
 */

export type InsightCode =
  | 'HEARING_OUTCOME_MISSING'
  | 'HEARING_CLASH'
  | 'HEARING_UNASSIGNED'
  | 'NEXT_DATE_MISSING'
  | 'TASK_OVERDUE'
  | 'OBLIGATION_OVERDUE'
  | 'MATTER_STALE'
  | 'CLOSED_NOT_ARCHIVED';

export type InsightSeverity = 'high' | 'medium' | 'low';

export interface InsightLink {
  kind: 'case' | 'hearing' | 'task';
  id: string;
  /** Case for every link, so the UI can always show which matter it is. */
  caseId: string | null;
  caseRef: string | null;
  label: string;
  /** ISO date that makes the item relevant (hearing date, due date, last activity…). */
  date: string | null;
}

export interface InsightDto {
  code: InsightCode;
  severity: InsightSeverity;
  title: string;
  /** What the rule checks and what to do about it, in plain words. */
  detail: string;
  /** Total matching records (links are capped). */
  count: number;
  links: InsightLink[];
}

export interface InsightsDto {
  generatedAt: string;
  caseId: string | null;
  items: InsightDto[];
}

// ----------------------------------------------------------------------------- Case journey

export type JourneyStageStatus = 'done' | 'current' | 'upcoming';

export type JourneyActionCode =
  | 'NO_ADVOCATE'
  | 'HEARING_OUTCOME_MISSING'
  | 'NO_HEARING_SCHEDULED'
  | 'OBLIGATIONS_OVERDUE'
  | 'OBLIGATIONS_OPEN'
  | 'NO_PLEADING'
  | 'MATTER_ON_HOLD'
  | 'DISPOSAL_OUTCOME_MISSING'
  | 'CLOSURE_FUTURE_HEARINGS'
  | 'CLOSURE_OPEN_TASKS'
  | 'READY_TO_ARCHIVE';

export interface JourneyActionDto {
  code: JourneyActionCode;
  severity: InsightSeverity;
  title: string;
  detail: string;
  /** Web-app path that opens the place to act. */
  href: string;
}

export interface CaseJourneyDto {
  caseId: string;
  status: 'OPEN' | 'ON_HOLD' | 'CLOSED';
  archived: boolean;
  lifecycle: { key: string; name: string };
  stages: { key: string; label: string; status: JourneyStageStatus }[];
  currentIndex: number;
  nextActions: JourneyActionDto[];
  generatedAt: string;
  disclaimer: string;
}

// ----------------------------------------------------------------------------- Workload

export type WorkloadBand = 'LIGHT' | 'BALANCED' | 'HEAVY' | 'OVERLOADED';

export interface WorkloadMetrics {
  /** Open or on-hold, unarchived matters where the advocate is actively assigned. */
  activeMatters: number;
  leadMatters: number;
  assistingMatters: number;
  hearings: number;
  /** IST days in the window with at least `busyDayHearings` hearings. */
  busyDays: number;
  /** null when the caller may not read tasks. */
  openTasks: number | null;
  overdueTasks: number | null;
  openObligations: number;
}

export interface AdvocateWorkloadDto extends WorkloadMetrics {
  lawyerId: string;
  userId: string;
  fullName: string;
  designation: string | null;
  maxActiveCases: number | null;
  band: WorkloadBand;
  /** Why the band was given, rule by rule. */
  reasons: string[];
}

export interface WorkloadDto {
  days: number;
  from: string;
  to: string;
  generatedAt: string;
  /** Members limited to their assigned matters see only those matters' load. */
  scope: 'FIRM' | 'ASSIGNED_MATTERS';
  advocates: AdvocateWorkloadDto[];
  totals: Omit<WorkloadMetrics, 'leadMatters' | 'assistingMatters' | 'activeMatters'> & {
    activeMatters: number;
    unassignedHearings: number;
    bands: Record<WorkloadBand, number>;
  };
  rules: Record<string, number>;
}
