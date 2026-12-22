/** DTOs for matter intelligence: document text extraction, search, chronology, gaps and stored AI answers. */
import type { DraftSection, DraftSource } from '../ai/ai.types';

export type ExtractionStatusName = 'NOT_QUEUED' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'UNSUPPORTED';

export interface DocumentExtractionDto {
  documentId: string;
  title: string;
  category: string;
  versionNumber: number;
  status: ExtractionStatusName;
  method: string | null;
  /** Pages (PDF, images) or sections (DOCX, TXT). */
  pageCount: number | null;
  pagesAreSections: boolean;
  charCount: number | null;
  errorCode: string | null;
  /** Plain-language reason when status is FAILED or UNSUPPORTED. */
  message: string | null;
  completedAt: string | null;
}

export interface ExtractionSummaryDto {
  documents: DocumentExtractionDto[];
  counts: Record<ExtractionStatusName, number>;
  /** Formats this server can read now. */
  readableFormats: string[];
  /** Formats that need a reader that is not installed on this server yet. */
  pendingFormats: string[];
}

export interface SearchHitDto {
  chunkId: string;
  document: { id: string; title: string };
  versionNumber: number;
  page: number;
  pageIsSection: boolean;
  /** Text around the match. Matched words are wrapped in ⟦ and ⟧. */
  snippet: string;
}

export interface SearchResultDto {
  query: string;
  hits: SearchHitDto[];
  /** Documents searched (current versions the caller can open whose text has been read). */
  documentsSearched: number;
}

export type ChronologySourceType = 'case' | 'hearing' | 'document';

export interface ChronologyEntryDto {
  /** YYYY-MM-DD */
  date: string;
  /** What happened, or the sentence of the document that mentions the date. */
  text: string;
  /** "record" = from LEXFLOW fields; "document" = a date found in a document's text. */
  origin: 'record' | 'document';
  source: {
    type: ChronologySourceType;
    id: string;
    label: string;
    page?: number;
    pageIsSection?: boolean;
  };
  /** A numeric date such as 03.04.2024 was read day-first (Indian convention). Check it. */
  dayFirstAssumed: boolean;
}

export interface ChronologyDto {
  caseId: string;
  entries: ChronologyEntryDto[];
  documentsRead: number;
  /** Document dates were capped; the oldest and newest are kept. */
  truncated: boolean;
}

export type GapSeverity = 'high' | 'medium' | 'low';
export type GapArea = 'overview' | 'parties' | 'lawyers' | 'hearings' | 'tasks' | 'documents';

export interface GapItemDto {
  key: string;
  severity: GapSeverity;
  area: GapArea;
  title: string;
  detail: string;
}

export interface GapsDto {
  caseId: string;
  items: GapItemDto[];
  checkedAt: string;
}

export type AiOutputKind = 'question' | 'hearing_brief';

export interface AiOutputContent {
  summary: string;
  sections: DraftSection[];
  openQuestions: string[];
  warnings: string[];
  sources: DraftSource[];
  dataSent: { excerpts: number; partyNamesMasked: boolean; documentContents: true };
}

export interface AiOutputDto {
  id: string;
  caseId: string;
  kind: AiOutputKind;
  status: 'DRAFT' | 'APPROVED' | 'REJECTED';
  question: string | null;
  title: string;
  content: AiOutputContent;
  provider: string;
  model: string;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  reviewedBy: { id: string; fullName: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  /** A cited document has a newer version than the one this answer was built from. */
  stale: boolean;
  disclaimer: string;
}
