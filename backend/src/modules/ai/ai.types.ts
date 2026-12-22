/** DTOs for the matter assistant (AI drafting). Drafts are returned, never stored. */

export type DraftKind = 'case_brief' | 'hearing_prep' | 'client_update' | 'next_steps';
export const DRAFT_KINDS = ['case_brief', 'hearing_prep', 'client_update', 'next_steps'] as const satisfies readonly DraftKind[];

export type DraftSourceType = 'case' | 'party' | 'hearing' | 'task' | 'note' | 'document' | 'event' | 'excerpt';

/** One LEXFLOW record the draft may cite. `key` is the short handle the model saw (e.g. "H3"). */
export interface DraftSource {
  key: string;
  type: DraftSourceType;
  id: string;
  label: string;
  /** ISO date of the record (hearing date, task due date, note date…), when it has one. */
  date: string | null;
  /** Excerpts only: the page (or section, see pageIsSection) of the document the text came from. */
  page?: number;
  pageIsSection?: boolean;
  /** Excerpts only: the document version the text was read from. */
  versionNumber?: number;
}

export interface DraftPoint {
  text: string;
  sources: DraftSource[];
  /** The model marked this point as uncertain. */
  uncertain: boolean;
  /** No valid record supports this point. Shown with a warning; check it before use. */
  unsupported: boolean;
}

export interface DraftSection {
  heading: string;
  points: DraftPoint[];
}

export interface AiDraftDto {
  status: 'DRAFT';
  kind: DraftKind;
  caseId: string;
  caseRef: string;
  hearingId: string | null;
  generatedAt: string;
  provider: string;
  model: string;
  summary: string;
  sections: DraftSection[];
  openQuestions: string[];
  /** Problems found while checking the draft (unsupported points, unknown citations, truncation). */
  warnings: string[];
  /** Every record that was sent, so the reader can see what the draft is based on. */
  sources: DraftSource[];
  /** What left LEXFLOW for this draft. */
  dataSent: {
    records: number;
    notesIncluded: boolean;
    partyNamesMasked: boolean;
    documentContents: false;
  };
  disclaimer: string;
}

export interface AiStatusDto {
  /** The server has an AI provider configured. */
  serverConfigured: boolean;
  /** The firm owner has switched the assistant on. */
  firmEnabled: boolean;
  includePartyNames: boolean;
  documentTextEnabled: boolean;
  /** This user can request drafts now. */
  canUse: boolean;
  /** This user can change the firm's AI settings. */
  canManage: boolean;
  provider: string;
  model: string | null;
  /** Why `canUse` is false, in plain words. */
  reason: string | null;
  settingsUpdatedAt: string | null;
}

export interface AiSettingsDto {
  enabled: boolean;
  includePartyNames: boolean;
  /** Excerpts of extracted document text may be sent (matter intelligence questions). */
  documentTextEnabled: boolean;
  updatedAt: string | null;
}
