import {
  ASSIGNMENT_ROLE_LABELS,
  CASE_LINK_INVERSE_LABELS,
  CASE_LINK_KIND_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  HEARING_TYPE_LABELS,
  PARTY_ROLE_LABELS,
} from '@lexflow/shared';
import { withTenant } from '../../shared/db/prisma';
import { conflict, notFound, unprocessable } from '../../shared/errors';
import { formatIstDateTime } from '../../shared/format';
import { can, type Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { compareNames, nameParts, searchTokens } from '../conflicts/conflicts.service';
import { documentAccessWhere } from '../documents/documents.service';
import { GRAPH_LIMITS, relationsRepository, type LinkRow } from './relations.repository';
import type { CaseGraphDto, CaseLinkDto, GraphEdgeDto, GraphNodeDto } from './relations.types';
import type { CreateLinkBody } from './relations.validation';

/**
 * Case relationship graph: links an advocate records between matters (appeal of, connected…) and a
 * picture of one matter — parties, advocates, hearings, papers, open duties, linked matters and other
 * matters of the firm where the same party appears. Built only from the firm's own records and only
 * from what the caller may open; it draws, it does not conclude anything.
 */

/** Two parties are "the same" only on a close match (conflicts.service EXACT/STRONG): never on a similar name. */
const SAME_PARTY = new Set(['EXACT', 'STRONG']);

/** Normalised key of a party name, so "M/s. Kaveri Infra Pvt. Ltd." and "Kaveri Infra" fold together. */
export function partyKey(name: string): string {
  const core = nameParts(name).core;
  return core.length ? [...core].sort().join(' ') : name.trim().toLowerCase();
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function toLinkDto(l: LinkRow, caseId: string, visible: Set<string>): CaseLinkDto {
  const outgoing = l.fromCaseId === caseId;
  const other = outgoing ? l.toCase : l.fromCase;
  const open = visible.has(other.id);
  return {
    id: l.id,
    kind: l.kind,
    direction: outgoing ? 'OUTGOING' : 'INCOMING',
    label: outgoing ? CASE_LINK_KIND_LABELS[l.kind] : CASE_LINK_INVERSE_LABELS[l.kind],
    note: open ? l.note : null,
    createdAt: l.createdAt,
    createdBy: l.createdBy,
    case: open ? { id: other.id, caseRef: other.caseRef, title: other.title, status: other.status } : null,
    restricted: !open,
  };
}

export const relationsService = {
  listLinks: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CaseLinkDto[]> => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const links = await relationsRepository.linksOf(scope, caseId);
      const others = links.map((l) => (l.fromCaseId === caseId ? l.toCaseId : l.fromCaseId));
      const visible = await relationsRepository.accessibleCaseIds(scope, others, caseAccessWhere(actor.auth));
      return links.map((l) => toLinkDto(l, caseId, visible));
    }),

  addLink: (actor: Actor, caseId: string, body: CreateLinkBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CaseLinkDto> => {
      if (body.toCaseId === caseId)
        throw unprocessable('A matter cannot be linked to itself', [
          { path: 'toCaseId', message: 'Choose another matter' },
        ]);
      const from = await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      // The other matter must be one the caller can open (an archived one is fine: appeals follow disposal).
      const to = await casesService.assertCaseAccess(scope, actor.auth, body.toCaseId);
      if (await relationsRepository.findPair(scope, caseId, body.toCaseId, body.kind)) {
        throw conflict(`These matters are already linked as “${CASE_LINK_KIND_LABELS[body.kind]}”.`);
      }
      if ((await relationsRepository.countLinks(scope, caseId)) >= GRAPH_LIMITS.links) {
        throw unprocessable(`A matter can have at most ${GRAPH_LIMITS.links} links.`);
      }
      const link = await relationsRepository.create(scope, {
        fromCaseId: caseId,
        toCaseId: body.toCaseId,
        kind: body.kind,
        note: body.note ?? null,
        createdById: actor.auth.userId,
      });
      const meta = { linkId: link.id, kind: link.kind, fromCaseId: caseId, toCaseId: body.toCaseId };
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        caseId,
        'CASE_LINKED',
        `${CASE_LINK_KIND_LABELS[link.kind]} ${to.caseRef}`.slice(0, 300),
        meta,
      );
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        body.toCaseId,
        'CASE_LINKED',
        `${CASE_LINK_INVERSE_LABELS[link.kind]} ${from.caseRef}`.slice(0, 300),
        meta,
      );
      await auditService.record(scope, actor, {
        action: 'case.link_add',
        resourceType: 'CaseLink',
        resourceId: link.id,
        after: { ...meta, note: link.note },
      });
      return toLinkDto(link, caseId, new Set([body.toCaseId]));
    }),

  removeLink: (actor: Actor, caseId: string, linkId: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<{ id: string }> => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const link = await relationsRepository.findLink(scope, caseId, linkId);
      if (!link) throw notFound('Link');
      await relationsRepository.remove(scope, link.id);
      const meta = { linkId: link.id, kind: link.kind, fromCaseId: link.fromCaseId, toCaseId: link.toCaseId };
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        link.fromCaseId,
        'CASE_UNLINKED',
        `Link removed: ${CASE_LINK_KIND_LABELS[link.kind]} ${link.toCase.caseRef}`.slice(0, 300),
        meta,
      );
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        link.toCaseId,
        'CASE_UNLINKED',
        `Link removed: ${CASE_LINK_INVERSE_LABELS[link.kind]} ${link.fromCase.caseRef}`.slice(0, 300),
        meta,
      );
      await auditService.record(scope, actor, {
        action: 'case.link_remove',
        resourceType: 'CaseLink',
        resourceId: link.id,
        before: { ...meta, note: link.note },
      });
      return { id: link.id };
    }),

  graph: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CaseGraphDto> => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const access = caseAccessWhere(actor.auth);
      const matter = await relationsRepository.matter(scope, caseId);
      if (!matter) throw notFound('Case');
      const showHearings = can(actor.auth, 'hearings:read');
      const showDocuments = can(actor.auth, 'documents:read');
      const [links, hearings, documents, obligations] = await Promise.all([
        relationsRepository.linksOf(scope, caseId),
        showHearings ? relationsRepository.latestHearings(scope, caseId) : Promise.resolve([]),
        showDocuments
          ? relationsRepository.documentCounts(scope, caseId, documentAccessWhere(actor.auth))
          : Promise.resolve([]),
        relationsRepository.openObligations(scope, caseId),
      ]);

      const nodes = new Map<string, GraphNodeDto>();
      const edges: GraphEdgeDto[] = [];
      const center = `case:${caseId}`;
      const caseHref = (id: string) => `/cases/${id}`;
      nodes.set(center, {
        key: center,
        type: 'MATTER',
        label: matter.caseRef,
        detail: matter.title,
        href: caseHref(caseId),
        restricted: false,
        status: matter.status,
      });

      // Linked matters: restricted ones are shown, but only as "restricted".
      const others = links.map((l) => (l.fromCaseId === caseId ? l.toCaseId : l.fromCaseId));
      const visible = await relationsRepository.accessibleCaseIds(scope, others, access);
      for (const l of links) {
        const dto = toLinkDto(l, caseId, visible);
        const otherId = l.fromCaseId === caseId ? l.toCaseId : l.fromCaseId;
        const key = dto.restricted ? `restricted:${l.id}` : `case:${otherId}`;
        if (!nodes.has(key)) {
          nodes.set(
            key,
            dto.case
              ? {
                  key,
                  type: 'LINKED_MATTER',
                  label: dto.case.caseRef,
                  detail: dto.case.title,
                  href: caseHref(dto.case.id),
                  restricted: false,
                  status: dto.case.status,
                }
              : {
                  key,
                  type: 'LINKED_MATTER',
                  label: 'Restricted matter',
                  detail: 'You are not assigned to this matter.',
                  href: null,
                  restricted: true,
                },
          );
        }
        edges.push({ from: center, to: key, kind: 'LINK', label: dto.label });
      }

      // Parties, folded by normalised name; "ours" if any entry is on our client's side.
      const parties = new Map<string, { name: string; roles: Set<string>; ours: boolean }>();
      for (const p of matter.parties) {
        const key = partyKey(p.name);
        const e = parties.get(key) ?? { name: p.name, roles: new Set<string>(), ours: false };
        e.roles.add(PARTY_ROLE_LABELS[p.partyRole]);
        e.ours ||= p.isOurClient;
        parties.set(key, e);
      }
      for (const [k, p] of parties) {
        const key = `party:${k}`;
        const roles = [...p.roles].join(', ');
        nodes.set(key, {
          key,
          type: 'PARTY',
          label: p.name,
          detail: p.ours ? `${roles} · our client` : roles,
          href: null,
          restricted: false,
          ourSide: p.ours,
        });
        edges.push({ from: center, to: key, kind: 'PARTY', label: roles });
      }

      for (const a of matter.lawyers) {
        const key = `advocate:${a.lawyerId}`;
        const role = ASSIGNMENT_ROLE_LABELS[a.assignmentRole];
        if (!nodes.has(key)) {
          nodes.set(key, {
            key,
            type: 'ADVOCATE',
            label: a.lawyer.membership.user.fullName,
            detail: role,
            href: `/team/${a.lawyerId}`,
            restricted: false,
          });
        }
        edges.push({ from: center, to: key, kind: 'ADVOCATE', label: role });
      }

      for (const h of hearings) {
        const key = `hearing:${h.id}`;
        nodes.set(key, {
          key,
          type: 'HEARING',
          label: formatIstDateTime(h.startAt),
          detail: h.purpose || HEARING_TYPE_LABELS[h.hearingType],
          href: `/hearings/${h.id}`,
          restricted: false,
          status: h.status,
        });
        edges.push({ from: center, to: key, kind: 'HEARING', label: HEARING_TYPE_LABELS[h.hearingType] });
      }

      for (const d of documents) {
        const key = `documents:${d.category}`;
        const n = d._count._all;
        nodes.set(key, {
          key,
          type: 'DOCUMENTS',
          label: `${DOCUMENT_CATEGORY_LABELS[d.category]} (${n})`,
          detail: `${n} ${n === 1 ? 'document' : 'documents'}`,
          href: `/cases/${caseId}?tab=documents`,
          restricted: false,
          count: n,
        });
        edges.push({ from: center, to: key, kind: 'DOCUMENTS', label: DOCUMENT_CATEGORY_LABELS[d.category] });
      }

      for (const o of obligations) {
        const key = `obligation:${o.id}`;
        nodes.set(key, {
          key,
          type: 'OBLIGATION',
          label: o.title,
          detail: o.dueDate ? `Due ${day(o.dueDate)}` : 'No due date',
          href: `/cases/${caseId}?tab=compliance`,
          restricted: false,
          status: o.status,
        });
        edges.push({ from: center, to: key, kind: 'OBLIGATION', label: 'Open duty' });
      }

      // Shared parties: the same name (EXACT/STRONG) as a party on another matter the caller can open.
      const queries = [...parties].map(([k, p]) => ({ key: `party:${k}`, parts: nameParts(p.name) }));
      const tokens = [...new Set(queries.flatMap((q) => searchTokens(q.parts)))];
      const candidates = tokens.length
        ? await relationsRepository.partyCandidates(scope, tokens, caseId, access)
        : [];
      const related = new Set<string>();
      let truncated = false;
      const seenEdge = new Set<string>();
      for (const c of candidates) {
        const parts = nameParts(c.name);
        for (const q of queries) {
          const m = compareNames(q.parts, parts);
          if (!m || !SAME_PARTY.has(m.level)) continue;
          const key = `case:${c.case.id}`;
          if (!nodes.has(key)) {
            if (related.size >= GRAPH_LIMITS.relatedMatters) {
              truncated = true;
              continue;
            }
            related.add(c.case.id);
            nodes.set(key, {
              key,
              type: 'RELATED_MATTER',
              label: c.case.caseRef,
              detail: c.case.title,
              href: caseHref(c.case.id),
              restricted: false,
              status: c.case.status,
            });
          }
          const edgeKey = `${q.key}|${key}`;
          if (seenEdge.has(edgeKey)) continue;
          seenEdge.add(edgeKey);
          edges.push({
            from: q.key,
            to: key,
            kind: 'SHARED_PARTY',
            label: `${m.level === 'EXACT' ? 'Same name' : 'Same name (variant)'} · ${PARTY_ROLE_LABELS[c.partyRole]}${c.isOurClient ? ', our client' : ''}`,
          });
        }
      }

      return {
        center,
        nodes: [...nodes.values()],
        edges,
        limits: {
          hearings: GRAPH_LIMITS.hearings,
          obligations: GRAPH_LIMITS.obligations,
          relatedMatters: GRAPH_LIMITS.relatedMatters,
          truncated:
            truncated ||
            hearings.length >= GRAPH_LIMITS.hearings ||
            obligations.length >= GRAPH_LIMITS.obligations,
        },
      };
    }),
};
