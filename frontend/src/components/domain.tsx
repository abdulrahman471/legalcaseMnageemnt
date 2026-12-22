import {
  CASE_STATUS_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
  HEARING_STATUS_LABELS,
  LAWYER_AVAILABILITY_LABELS,
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type CaseStatus,
  type DocumentVisibility,
  type HearingStatus,
  type LawyerAvailability,
  type Priority,
  type TaskStatus,
} from '@lexflow/shared';
import { CalendarClock, Lock, Users, Eye } from 'lucide-react';
import { daysFromToday, formatDateTime } from '@/lib/utils';
import { Badge } from './ui/surfaces';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'gold' | 'outline';

const CASE_TONE: Record<CaseStatus, Tone> = { OPEN: 'primary', ON_HOLD: 'warning', CLOSED: 'neutral' };
const PRIORITY_TONE: Record<Priority, Tone> = { LOW: 'neutral', MEDIUM: 'outline', HIGH: 'warning', URGENT: 'danger' };
const HEARING_TONE: Record<HearingStatus, Tone> = { SCHEDULED: 'primary', COMPLETED: 'success', ADJOURNED: 'gold', CANCELLED: 'neutral' };
const TASK_TONE: Record<TaskStatus, Tone> = { TODO: 'neutral', IN_PROGRESS: 'primary', IN_REVIEW: 'gold', DONE: 'success' };
const AVAIL_TONE: Record<LawyerAvailability, Tone> = { AVAILABLE: 'success', IN_COURT: 'primary', ON_LEAVE: 'neutral' };

export const CaseStatusBadge = ({ status, archived }: { status: CaseStatus; archived?: boolean }) =>
  archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone={CASE_TONE[status]}>{CASE_STATUS_LABELS[status]}</Badge>;
export const PriorityBadge = ({ priority }: { priority: Priority }) => <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
export const HearingStatusBadge = ({ status }: { status: HearingStatus }) => <Badge tone={HEARING_TONE[status]}>{HEARING_STATUS_LABELS[status]}</Badge>;
export const TaskStatusBadge = ({ status }: { status: TaskStatus }) => <Badge tone={TASK_TONE[status]}>{TASK_STATUS_LABELS[status]}</Badge>;
export const AvailabilityBadge = ({ status }: { status: LawyerAvailability }) => <Badge tone={AVAIL_TONE[status]}>{LAWYER_AVAILABILITY_LABELS[status]}</Badge>;

export function VisibilityBadge({ visibility }: { visibility: DocumentVisibility }) {
  const Icon = visibility === 'PRIVATE' ? Lock : visibility === 'CLIENT_VISIBLE' ? Eye : Users;
  return (
    <Badge tone={visibility === 'PRIVATE' ? 'danger' : visibility === 'CLIENT_VISIBLE' ? 'gold' : 'neutral'}>
      <Icon className="size-3" aria-hidden />
      {DOCUMENT_VISIBILITY_LABELS[visibility]}
    </Badge>
  );
}

/** "Next hearing" chip: today / tomorrow / in N days, coloured by urgency. */
export function NextHearing({ date }: { date: string | null }) {
  if (!date) return <span className="text-muted-foreground">—</span>;
  const d = daysFromToday(date) ?? 0;
  const label = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? `In ${d} days` : `${-d} days ago`;
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="inline-flex items-center gap-1 text-sm">
        <CalendarClock className="size-3.5 text-muted-foreground" aria-hidden />
        {formatDateTime(date)}
      </span>
      <span className={d <= 1 && d >= 0 ? 'text-xs font-medium text-destructive' : 'text-xs text-muted-foreground'}>{label}</span>
    </span>
  );
}

/** Builds <option>s from a shared label map. */
export function EnumOptions<K extends string>({ labels, placeholder }: { labels: Record<K, string>; placeholder?: string }) {
  return (
    <>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {(Object.entries(labels) as [K, string][]).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </>
  );
}
