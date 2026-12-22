import type { DocumentCategory, ExtractionStatus, ObligationKind } from '@prisma/client';
import type { DirectionProposal, OrderDateFinding } from '../../shared/extraction/directions';
import type { ObligationDto } from '../obligations/obligations.types';

export interface OrderProposalDto extends DirectionProposal {
  /** The register kind the proposal would be recorded as (editable before creating). */
  obligationKind: ObligationKind;
  /** An open duty with the same title and due date is already on the matter. */
  alreadyRecorded: boolean;
}

export interface OrderProposalsDto {
  document: { id: string; title: string; category: DocumentCategory; caseId: string; versionNumber: number };
  extraction: { status: ExtractionStatus; pageCount: number | null };
  orderDate: OrderDateFinding;
  proposals: OrderProposalDto[];
  disclaimer: string;
}

export interface CreatedFromProposalsDto {
  created: ObligationDto[];
  skipped: { title: string; dueDate: string | null; reason: 'ALREADY_RECORDED' | 'REPEATED_IN_REQUEST' }[];
}
