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
