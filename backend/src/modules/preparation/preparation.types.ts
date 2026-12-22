export type CheckStatus = 'pass' | 'warn' | 'fail';
export type ReadinessLevel = 'READY' | 'NEEDS_WORK' | 'AT_RISK';

export interface ReadinessCheckDto {
  key:
    | 'advocate'
    | 'clash'
    | 'directions'
    | 'tasks'
    | 'previousOutcome'
    | 'courtroom'
    | 'parties'
    | 'documents'
    | 'purpose'
    | 'clientContact';
  label: string;
  status: CheckStatus;
  /** Points this check is worth out of 100. */
  weight: number;
  /** A failed critical check makes the hearing AT_RISK whatever the score. */
  critical: boolean;
  detail: string;
}

export interface HearingReadinessDto {
  hearing: {
    id: string;
    startAt: string;
    endAt: string;
    hearingType: string;
    purpose: string | null;
    case: { id: string; caseRef: string; title: string };
    advocate: string | null;
    courtroom: string | null;
  };
  /** 0–100: passes count in full, warnings for half. */
  score: number;
  level: ReadinessLevel;
  checks: ReadinessCheckDto[];
}
