import type { ObligationKind } from '@prisma/client';
import { withTenant } from '../../shared/db/prisma';
import { notFound, unprocessable } from '../../shared/errors';
import { extractDirections, type DirectionKind, type PageText } from '../../shared/extraction/directions';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { casesService } from '../cases/cases.service';
import { documentAccessWhere } from '../documents/documents.service';
import { createObligationInScope } from '../obligations/obligations.service';
import { ordersRepository } from './orders.repository';
import type { CreatedFromProposalsDto, OrderProposalsDto } from './orders.types';
import type { FromProposalsBody, ProposalsQuery } from './orders.validation';

/**
 * Order-to-deadline proposals: reads the text already extracted from an order and proposes the duties
 * it sets, each with the sentence and page it came from. Nothing is recorded until the advocate picks
 * the proposals, checks the dates and clicks "Create"; the register's own rules then apply.
 */

export const ORDER_DISCLAIMER =
  'Proposals found by fixed text rules in the extracted text of this order. They can miss or misread a direction ' +
  '(poor scans, unusual wording, dates counted from events). Read the order and check every title and date before creating.';

export const OBLIGATION_KIND_FOR: Record<DirectionKind, ObligationKind> = {
  COURT_DIRECTION: 'COURT_DIRECTION',
  FILING: 'FILING',
  DEPOSIT: 'COURT_DIRECTION',
  SERVICE: 'SERVICE_OF_PROCESS',
  HEARING_DATE: 'OTHER',
};

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const sameKey = (title: string, due: string | null) =>
  `${title.trim().toLowerCase().replace(/\s+/g, ' ')}|${due ?? ''}`;

/** Joins the chunks of each page back into one text, in order. */
export function pagesOf(chunks: { pageNumber: number; pageIsSection: boolean; text: string }[]): PageText[] {
  const pages = new Map<number, PageText>();
  for (const c of chunks) {
    const p = pages.get(c.pageNumber);
    if (p) p.text += `\n${c.text}`;
    else pages.set(c.pageNumber, { pageNumber: c.pageNumber, pageIsSection: c.pageIsSection, text: c.text });
  }
  return [...pages.values()];
}

export const ordersService = {
  proposals: async (actor: Actor, documentId: string, q: ProposalsQuery): Promise<OrderProposalsDto> => {
    const loaded = await withTenant(actor.auth.organizationId, async (scope) => {
      const doc = await ordersRepository.document(scope, documentId, documentAccessWhere(actor.auth));
      if (!doc) throw notFound('Document');
      if (!doc.caseId)
        throw unprocessable('Directions can be extracted only from a document filed on a matter.');
      await casesService.assertCaseAccess(scope, actor.auth, doc.caseId);
      const job = await ordersRepository.extraction(scope, doc.id, doc.currentVersion);
      if (!job || job.status !== 'COMPLETED') {
        throw unprocessable(
          'The text of this document has not been extracted yet. Try again once text extraction has finished.',
          {
            extractionStatus: job?.status ?? 'NOT_QUEUED',
          },
        );
      }
      const [chunks, open] = await Promise.all([
        ordersRepository.chunks(scope, job.id),
        ordersRepository.openObligations(scope, doc.caseId),
      ]);
      const result = extractDirections(pagesOf(chunks), { orderDate: q.orderDate ?? null });
      await auditService.record(scope, actor, {
        action: 'document.directions_extracted',
        resourceType: 'Document',
        resourceId: doc.id,
        metadata: {
          caseId: doc.caseId,
          versionNumber: doc.currentVersion,
          proposals: result.proposals.length,
          orderDateSource: result.orderDate.source,
        },
      });
      return {
        doc: { ...doc, caseId: doc.caseId },
        job,
        result,
        recorded: new Set(open.map((o) => sameKey(o.title, day(o.dueDate)))),
      };
    });
    const { doc, job, result, recorded } = loaded;
    return {
      document: {
        id: doc.id,
        title: doc.title,
        category: doc.category,
        caseId: doc.caseId,
        versionNumber: doc.currentVersion,
      },
      extraction: { status: job.status, pageCount: job.pageCount },
      orderDate: result.orderDate,
      proposals: result.proposals.map((p) => ({
        ...p,
        obligationKind: OBLIGATION_KIND_FOR[p.kind],
        alreadyRecorded: recorded.has(sameKey(p.title, p.dueDate)),
      })),
      disclaimer: ORDER_DISCLAIMER,
    };
  },

  createFromProposals: (actor: Actor, caseId: string, body: FromProposalsBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CreatedFromProposalsDto> => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const doc = await ordersRepository.document(scope, body.documentId, documentAccessWhere(actor.auth));
      // The order must be a document of this matter that the caller may open.
      if (!doc || doc.caseId !== caseId) throw notFound('Document');
      const recorded = new Set(
        (await ordersRepository.openObligations(scope, caseId)).map((o) => sameKey(o.title, day(o.dueDate))),
      );
      const inRequest = new Set<string>();
      const out: CreatedFromProposalsDto = { created: [], skipped: [] };
      for (const item of body.items) {
        const due = day(item.dueDate);
        const key = sameKey(item.title, due);
        if (recorded.has(key) || inRequest.has(key)) {
          out.skipped.push({
            title: item.title,
            dueDate: due,
            reason: recorded.has(key) ? 'ALREADY_RECORDED' : 'REPEATED_IN_REQUEST',
          });
          continue;
        }
        inRequest.add(key);
        const where = `From “${doc.title}”, page ${item.pageNumber}`;
        const details = item.sourceSentence ? `${where}: “${item.sourceSentence}”` : `${where}.`;
        out.created.push(
          await createObligationInScope(scope, actor, caseId, {
            kind: item.kind,
            title: item.title,
            details: details.slice(0, 4000),
            reference: null,
            hearingId: null,
            directedOn: body.orderDate ?? null,
            dueDate: item.dueDate,
            ownerId: null,
          }),
        );
      }
      await auditService.record(scope, actor, {
        action: 'obligation.create_from_order',
        resourceType: 'Document',
        resourceId: doc.id,
        metadata: { caseId, created: out.created.map((o) => o.id), skipped: out.skipped.length },
      });
      return out;
    }),
};
