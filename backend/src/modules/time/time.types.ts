import type { ExpenseCategory } from '@lexflow/shared';

export interface CaseBrief {
  id: string;
  caseRef: string;
  title: string;
}

export interface PersonBrief {
  id: string;
  fullName: string;
}

export interface BilledOn {
  id: string;
  number: string | null;
  status: string;
}

export interface TimeEntryDto {
  id: string;
  caseId: string;
  case: CaseBrief;
  user: PersonBrief;
  /** Calendar day, YYYY-MM-DD. */
  workDate: string;
  minutes: number;
  description: string;
  billable: boolean;
  /** Rate set on this entry ("2500.00"), or null to use the firm default. */
  hourlyRate: string | null;
  /** The rate this entry bills at: its own, else the firm default, else null (no rate set anywhere). */
  effectiveRate: string | null;
  /** minutes × effective rate, rounded to the paisa; null without a rate. */
  amount: string | null;
  invoice: BilledOn | null;
  /** The caller may edit or delete it: its author (or a billing manager), and it is not on an invoice. */
  canEdit: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseDto {
  id: string;
  caseId: string;
  case: CaseBrief;
  incurredBy: PersonBrief;
  incurredOn: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  billable: boolean;
  invoice: BilledOn | null;
  canEdit: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Totals over every row matching the filter (not just the page). */
export interface TimeTotals {
  minutes: number;
  billableMinutes: number;
  /** Value of billable time at effective rates. */
  billableAmount: string;
  unbilledAmount: string;
}

export interface ExpenseTotals {
  amount: string;
  billableAmount: string;
  unbilledAmount: string;
}
