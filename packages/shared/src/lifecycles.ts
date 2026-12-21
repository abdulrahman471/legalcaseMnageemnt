import type { CaseCategory } from './enums';

/**
 * Configurable case lifecycles (stage pipelines) keyed by `Case.lifecycleConfigKey`.
 * Stages describe procedural progress and are independent from `Case.status`.
 * These reflect common Indian court procedure (CPC / CrPC-BNSS / Family Courts Act) and are
 * informational — LEXFLOW never infers legal deadlines from them.
 */
export interface LifecycleStage {
  key: string;
  label: string;
}

export interface Lifecycle {
  key: string;
  name: string;
  stages: readonly LifecycleStage[];
}

const s = (key: string, label: string): LifecycleStage => ({ key, label });

export const LIFECYCLES: Record<string, Lifecycle> = {
  CIVIL_SUIT: {
    key: 'CIVIL_SUIT',
    name: 'Civil suit',
    stages: [
      s('PRE_FILING', 'Pre-filing / Notice'),
      s('FILING', 'Filing & scrutiny'),
      s('SUMMONS', 'Summons & appearance'),
      s('WRITTEN_STATEMENT', 'Written statement'),
      s('ISSUES', 'Framing of issues'),
      s('EVIDENCE', 'Evidence'),
      s('ARGUMENTS', 'Final arguments'),
      s('JUDGMENT', 'Judgment'),
      s('EXECUTION', 'Decree / Execution'),
    ],
  },
  CRIMINAL_TRIAL: {
    key: 'CRIMINAL_TRIAL',
    name: 'Criminal trial',
    stages: [
      s('COMPLAINT', 'FIR / Complaint'),
      s('BAIL', 'Bail'),
      s('INVESTIGATION', 'Investigation'),
      s('CHARGESHEET', 'Charge-sheet / Cognizance'),
      s('CHARGES', 'Framing of charges'),
      s('PROSECUTION_EVIDENCE', 'Prosecution evidence'),
      s('DEFENCE_EVIDENCE', 'Statement & defence evidence'),
      s('ARGUMENTS', 'Final arguments'),
      s('JUDGMENT', 'Judgment'),
    ],
  },
  WRIT_PETITION: {
    key: 'WRIT_PETITION',
    name: 'Writ / constitutional petition',
    stages: [
      s('DRAFTING', 'Drafting'),
      s('FILING', 'Filing & listing'),
      s('ADMISSION', 'Admission / Notice'),
      s('COUNTER', 'Counter & rejoinder'),
      s('FINAL_HEARING', 'Final hearing'),
      s('JUDGMENT', 'Judgment'),
    ],
  },
  FAMILY: {
    key: 'FAMILY',
    name: 'Family / matrimonial',
    stages: [
      s('FILING', 'Petition filed'),
      s('NOTICE', 'Notice & appearance'),
      s('MEDIATION', 'Counselling / Mediation'),
      s('PLEADINGS', 'Reply & pleadings'),
      s('EVIDENCE', 'Evidence'),
      s('ARGUMENTS', 'Arguments'),
      s('DECREE', 'Decree / Order'),
    ],
  },
  CONSUMER: {
    key: 'CONSUMER',
    name: 'Consumer complaint',
    stages: [
      s('FILING', 'Complaint filed'),
      s('ADMISSION', 'Admission'),
      s('REPLY', 'Version / Reply'),
      s('EVIDENCE', 'Evidence by affidavit'),
      s('ARGUMENTS', 'Arguments'),
      s('ORDER', 'Final order'),
    ],
  },
  ARBITRATION: {
    key: 'ARBITRATION',
    name: 'Arbitration',
    stages: [
      s('NOTICE', 'Notice invoking arbitration'),
      s('CONSTITUTION', 'Tribunal constituted'),
      s('PLEADINGS', 'Statement of claim & defence'),
      s('EVIDENCE', 'Evidence'),
      s('HEARING', 'Hearings'),
      s('AWARD', 'Award'),
      s('CHALLENGE', 'Challenge / Enforcement'),
    ],
  },
  GENERAL: {
    key: 'GENERAL',
    name: 'General matter',
    stages: [
      s('OPENED', 'Opened'),
      s('IN_PROGRESS', 'In progress'),
      s('HEARING', 'Hearing'),
      s('DECIDED', 'Decided'),
    ],
  },
};

export const DEFAULT_LIFECYCLE_BY_CATEGORY: Record<CaseCategory, string> = {
  CIVIL: 'CIVIL_SUIT',
  PROPERTY: 'CIVIL_SUIT',
  CORPORATE: 'CIVIL_SUIT',
  CRIMINAL: 'CRIMINAL_TRIAL',
  CONSTITUTIONAL: 'WRIT_PETITION',
  LABOUR: 'WRIT_PETITION',
  TAX: 'WRIT_PETITION',
  FAMILY: 'FAMILY',
  CONSUMER: 'CONSUMER',
  ARBITRATION: 'ARBITRATION',
  OTHER: 'GENERAL',
};

export const getLifecycle = (key: string): Lifecycle => LIFECYCLES[key] ?? LIFECYCLES.GENERAL!;
