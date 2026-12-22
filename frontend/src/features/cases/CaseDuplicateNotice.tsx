import { CASE_STATUS_LABELS } from '@lexflow/shared';
import { DuplicateNotice } from '@/components/DuplicateNotice';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useCaseDuplicates } from './api';

const REASON = { cnrNumber: 'CNR', courtCaseNumber: 'court case number' } as const;

/** BL-R1-01: warns while a CNR / court case number is typed that the firm already has this matter. */
export function CaseDuplicateNotice({
  cnrNumber,
  courtCaseNumber,
  courtId,
  excludeId,
}: {
  cnrNumber?: string;
  courtCaseNumber?: string;
  courtId?: string;
  excludeId?: string;
}) {
  const input = useDebouncedValue({ cnrNumber, courtCaseNumber, courtId }, 500);
  const q = useCaseDuplicates(input, excludeId);
  const d = q.data;
  if (!d || (!d.matches.length && !d.restrictedCount)) return null;
  const total = d.matches.length + d.restrictedCount;
  return (
    <DuplicateNotice
      title={
        total === 1
          ? 'Your firm may already have this matter'
          : `Your firm may already have this matter (${total} matches)`
      }
      items={d.matches.map((m) => ({
        id: m.id,
        href: `/cases/${m.id}`,
        label: `${m.caseRef} · ${m.title}`,
        sub: [CASE_STATUS_LABELS[m.status], m.archived ? 'Archived' : null].filter(Boolean).join(' · '),
        reason: `Same ${m.matched.map((f) => REASON[f]).join(' and ')}`,
      }))}
      footer={
        d.restrictedCount
          ? `${d.restrictedCount} matching matter${d.restrictedCount === 1 ? ' is' : 's are'} not assigned to you. Ask a partner or the case manager before registering it again.`
          : undefined
      }
    />
  );
}
