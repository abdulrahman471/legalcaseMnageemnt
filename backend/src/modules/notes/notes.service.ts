import { withTenant } from '../../shared/db/prisma';
import { forbidden, notFound, unprocessable } from '../../shared/errors';
import type { Actor, MemberAuth } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { casesService } from '../cases/cases.service';
import { notesRepository } from './notes.repository';
import type { NoteDto } from './notes.types';
import type { CreateNoteBody, UpdateNoteBody } from './notes.validation';

type NoteRow = NonNullable<Awaited<ReturnType<typeof notesRepository.findById>>>;

const toDto = (n: NoteRow, auth: MemberAuth): NoteDto => ({
  id: n.id,
  caseId: n.caseId,
  parentNoteId: n.parentNoteId,
  body: n.body,
  isClientVisible: n.isClientVisible,
  isPinned: n.isPinned,
  editedAt: n.editedAt,
  createdAt: n.createdAt,
  author: n.author,
  canEdit: n.authorId === auth.userId,
  replies: [],
});

/** REQ-NOTE-001 / Business rule 5: notes are internal unless explicitly published by an authorised role. */
function assertCanPublish(auth: MemberAuth, isClientVisible: boolean | undefined) {
  if (isClientVisible && !auth.permissions.has('notes:publish_client')) {
    throw forbidden('You are not allowed to make notes visible to the client');
  }
}

export const notesService = {
  listForCase: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const rows = await notesRepository.listForCase(scope, caseId);
      const byId = new Map<string, NoteDto>();
      const roots: NoteDto[] = [];
      for (const row of rows) byId.set(row.id, toDto(row, actor.auth));
      for (const note of byId.values()) {
        const parent = note.parentNoteId ? byId.get(note.parentNoteId) : undefined;
        if (parent) parent.replies.push(note);
        else roots.push(note);
      }
      // Pinned first, then newest thread first.
      return roots.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt.getTime() - a.createdAt.getTime());
    }),

  create: (actor: Actor, caseId: string, body: CreateNoteBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      assertCanPublish(actor.auth, body.isClientVisible);
      if (body.parentNoteId) {
        const parent = await notesRepository.findById(scope, body.parentNoteId);
        if (!parent || parent.caseId !== caseId) throw notFound('Parent note');
        if (parent.parentNoteId) throw unprocessable('Replies can only be one level deep');
      }
      const note = await notesRepository.create(scope, {
        caseId,
        authorId: actor.auth.userId,
        parentNoteId: body.parentNoteId ?? null,
        body: body.body,
        isClientVisible: body.isClientVisible,
      });
      // Timeline entries never contain note text: case:read users without notes:read see only the fact.
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        caseId,
        body.isClientVisible ? 'CLIENT_NOTE_ADDED' : 'NOTE_ADDED',
        body.parentNoteId ? 'Reply added to a case note' : body.isClientVisible ? 'Client-visible note added' : 'Internal note added',
        { noteId: note.id },
      );
      await auditService.record(scope, actor, {
        action: 'note.create',
        resourceType: 'CaseNote',
        resourceId: note.id,
        after: { caseId, caseRef: ref.caseRef, isClientVisible: note.isClientVisible, length: note.body.length },
      });
      return toDto(note, actor.auth);
    }),

  update: (actor: Actor, id: string, body: UpdateNoteBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const note = await notesRepository.findById(scope, id);
      if (!note) throw notFound('Note');
      await casesService.assertCaseAccess(scope, actor.auth, note.caseId, { write: true });
      if ((body.body !== undefined || body.isClientVisible !== undefined) && note.authorId !== actor.auth.userId) {
        throw forbidden('Only the author can edit a note');
      }
      assertCanPublish(actor.auth, body.isClientVisible);
      const updated = await notesRepository.update(scope, id, {
        ...(body.body !== undefined ? { body: body.body, editedAt: new Date() } : {}),
        ...(body.isClientVisible !== undefined ? { isClientVisible: body.isClientVisible } : {}),
        ...(body.isPinned !== undefined ? { isPinned: body.isPinned } : {}),
      });
      if (body.isClientVisible !== undefined && body.isClientVisible !== note.isClientVisible) {
        await casesService.recordEvent(
          scope,
          actor.auth.userId,
          note.caseId,
          'NOTE_VISIBILITY_CHANGED',
          body.isClientVisible ? 'A note was made client-visible' : 'A note was made internal',
          { noteId: id },
        );
      }
      await auditService.record(scope, actor, {
        action: 'note.update',
        resourceType: 'CaseNote',
        resourceId: id,
        before: { isClientVisible: note.isClientVisible, isPinned: note.isPinned, length: note.body.length },
        after: { isClientVisible: updated.isClientVisible, isPinned: updated.isPinned, length: updated.body.length },
      });
      return toDto(updated, actor.auth);
    }),

  remove: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const note = await notesRepository.findById(scope, id);
      if (!note) throw notFound('Note');
      await casesService.assertCaseAccess(scope, actor.auth, note.caseId, { write: true });
      if (note.authorId !== actor.auth.userId) throw forbidden('Only the author can delete a note');
      await notesRepository.update(scope, id, { deletedAt: new Date() });
      await auditService.record(scope, actor, { action: 'note.delete', resourceType: 'CaseNote', resourceId: id, before: { caseId: note.caseId } });
      return { id };
    }),
};
