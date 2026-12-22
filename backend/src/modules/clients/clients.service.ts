import { randomUUID } from 'node:crypto';
import type { Client } from '@prisma/client';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { AppError, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor } from '../../shared/http/context';
import { decryptPii, encryptPii, PiiCryptoError } from '../../shared/security/pii';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { clientsRepository } from './clients.repository';
import type { ClientDetailDto, ClientDto, ClientDuplicateDto, ClientDuplicateField } from './clients.types';
import type {
  ContactBody,
  CreateClientBody,
  DuplicateCheckBody,
  ListClientsQuery,
  UpdateClientBody,
} from './clients.validation';

export const maskPan = (pan: string | null): string | null =>
  pan ? `${'X'.repeat(Math.max(0, pan.length - 4))}${pan.slice(-4)}` : null;

/** Masked PAN for display: from the stored last four, or from a not-yet-backfilled legacy value. */
const maskedPanOf = (c: Pick<Client, 'pan' | 'panLast4'>): string | null =>
  c.panLast4 ? `XXXXXX${c.panLast4}` : maskPan(c.pan);

/**
 * Column values for a PAN write (SEC-GAP-03). `undefined` = leave unchanged; `null` = clear.
 * The plaintext column is always cleared; only ciphertext + last four are stored.
 */
function panColumns(pan: string | null | undefined, binding: { organizationId: string; recordId: string }) {
  if (pan === undefined) return {};
  if (!pan) return { pan: null, panCiphertext: null, panLast4: null };
  return { pan: null, panCiphertext: encryptPii(pan, binding), panLast4: pan.slice(-4) };
}

/** Encrypts a legacy plaintext value as stored (it may predate validation), keeping last four when it has four. */
function legacyPanColumns(pan: string, binding: { organizationId: string; recordId: string }) {
  return { pan: null, panCiphertext: encryptPii(pan, binding), panLast4: pan.length >= 4 ? pan.slice(-4) : null };
}

/** Plaintext PAN for an in-memory comparison only; a record that fails to decrypt simply does not match. */
function panOf(c: Pick<Client, 'id' | 'pan' | 'panCiphertext'>, organizationId: string): string | null {
  if (c.panCiphertext) {
    try {
      return decryptPii(c.panCiphertext, { organizationId, recordId: c.id });
    } catch {
      return null;
    }
  }
  return c.pan;
}

const toDto = (c: Client & { _count: { cases: number } }): ClientDto => ({
  id: c.id,
  clientType: c.clientType,
  name: c.name,
  email: c.email,
  phone: c.phone,
  alternatePhone: c.alternatePhone,
  address: c.address,
  city: c.city,
  state: c.state,
  pincode: c.pincode,
  panMasked: maskedPanOf(c),
  gstin: c.gstin,
  occupation: c.occupation,
  notes: c.notes,
  status: c.status,
  consentRecordedAt: c.consentRecordedAt,
  archivedAt: c.archivedAt,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
  caseCount: c._count.cases,
});

async function load(scope: TenantScope, id: string) {
  const client = await clientsRepository.findById(scope, id);
  if (!client) throw notFound('Client');
  return client;
}

const toDetail = async (
  scope: TenantScope,
  c: Awaited<ReturnType<typeof load>>,
): Promise<ClientDetailDto> => ({
  ...toDto(c),
  openCaseCount: await clientsRepository.countOpenCases(scope, c.id),
  contacts: c.contacts.map((k) => ({
    id: k.id,
    name: k.name,
    designation: k.designation,
    email: k.email,
    phone: k.phone,
    isPrimary: k.isPrimary,
  })),
  createdBy: c.createdBy,
});

/** Snapshot for audit diffs: masked PAN only — never plaintext or ciphertext. */
const auditView = (c: Client) => {
  const { pan, panLast4, panCiphertext, ...rest } = c;
  void panCiphertext;
  return { ...rest, pan: maskedPanOf({ pan, panLast4 }) };
};

export const clientsService = {
  /** For other modules: the client must exist in THIS organization (else 404, never a cross-tenant hint). */
  async assertExists(scope: TenantScope, id: string, opts: { allowArchived?: boolean } = {}) {
    const c = await clientsRepository.findById(scope, id);
    if (!c) throw notFound('Client');
    if (c.archivedAt && !opts.allowArchived)
      throw unprocessable('This client is archived. Restore it first.');
    return c;
  },

  list: (actor: Actor, q: ListClientsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await clientsRepository.list(scope, q);
      return { items: items.map(toDto), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => toDetail(scope, await load(scope, id))),

  create: (actor: Actor, body: CreateClientBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { contacts, consentRecorded, pan, ...fields } = body;
      const id = randomUUID(); // known before insert so the PAN ciphertext can be bound to it
      const client = await clientsRepository.create(scope, {
        id,
        ...fields,
        ...panColumns(pan, { organizationId: scope.organizationId, recordId: id }),
        consentRecordedAt: consentRecorded ? new Date() : null,
        createdById: actor.auth.userId,
      });
      let primarySet = false;
      for (const contact of contacts) {
        const isPrimary: boolean = contact.isPrimary && !primarySet;
        primarySet ||= isPrimary;
        await clientsRepository.createContact(scope, client.id, { ...contact, isPrimary });
      }
      await auditService.record(scope, actor, {
        action: 'client.create',
        resourceType: 'Client',
        resourceId: client.id,
        after: { ...auditView(client), contacts: contacts.length },
      });
      return toDetail(scope, await load(scope, client.id));
    }),

  update: (actor: Actor, id: string, body: UpdateClientBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await load(scope, id);
      if (before.archivedAt)
        throw unprocessable('Archived clients are read-only. Restore the client to edit it.');
      const { consentRecorded, pan, ...fields } = body;
      // A legacy row that still holds a plaintext PAN is encrypted on its next save, even when the
      // PAN itself is not being changed (the backfill script does the same for untouched rows).
      const legacyPan = pan === undefined && before.pan && !before.panCiphertext ? before.pan : undefined;
      const updated = await clientsRepository.update(scope, id, {
        ...fields,
        ...(legacyPan
          ? legacyPanColumns(legacyPan, { organizationId: scope.organizationId, recordId: id })
          : panColumns(pan, { organizationId: scope.organizationId, recordId: id })),
        ...(consentRecorded === true && !before.consentRecordedAt ? { consentRecordedAt: new Date() } : {}),
        ...(consentRecorded === false ? { consentRecordedAt: null } : {}),
      });
      await auditService.record(scope, actor, {
        action: 'client.update',
        resourceType: 'Client',
        resourceId: id,
        before: auditView(before),
        after: auditView(updated),
      });
      return toDetail(scope, await load(scope, id));
    }),

  archive: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await load(scope, id);
      if (client.archivedAt) return toDetail(scope, client);
      const open = await clientsRepository.countOpenCases(scope, id);
      if (open > 0)
        throw unprocessable(
          `This client has ${open} open case(s). Close or archive them before archiving the client.`,
        );
      await clientsRepository.update(scope, id, { archivedAt: new Date(), status: 'INACTIVE' });
      await auditService.record(scope, actor, {
        action: 'client.archive',
        resourceType: 'Client',
        resourceId: id,
      });
      return toDetail(scope, await load(scope, id));
    }),

  restore: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await load(scope, id);
      if (!client.archivedAt) return toDetail(scope, client);
      await clientsRepository.update(scope, id, { archivedAt: null, status: 'ACTIVE' });
      await auditService.record(scope, actor, {
        action: 'client.restore',
        resourceType: 'Client',
        resourceId: id,
      });
      return toDetail(scope, await load(scope, id));
    }),

  /** DATA_PRIVACY §3.2: explicit, permission-gated and audited reveal of masked identifiers. */
  /**
   * BL-R1-01 soft duplicate warning (never blocks a save). Results stay inside the caller's firm
   * (tenant scope + RLS) and carry no contact details or PAN. PAN matching is only done for members
   * who may reveal PANs anyway (`clients:pii_reveal`): otherwise the check could be used to guess a
   * PAN one character at a time.
   */
  duplicateCheck: (actor: Actor, body: DuplicateCheckBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<ClientDuplicateDto[]> => {
      const name = body.name?.trim().replace(/\s+/g, ' ').toLowerCase() || undefined;
      const email = body.email?.toLowerCase() || undefined;
      const digits = (v: string | null | undefined) => (v ? v.replace(/\D/g, '').slice(-10) : '');
      const phoneDigits = digits(body.phone) || undefined;
      const pan = body.pan && can(actor.auth, 'clients:pii_reveal') ? body.pan : undefined;
      const ids = await clientsRepository.duplicateCandidateIds(scope, {
        name,
        email,
        phoneDigits,
        panLast4: pan?.slice(-4),
        excludeId: body.excludeId,
      });
      if (!ids.length) return [];
      const rows = await clientsRepository.findManyForDuplicateCheck(scope, ids);
      const order = new Map(ids.map((id, i) => [id, i]));
      return rows
        .map((c) => {
          const matched: ClientDuplicateField[] = [];
          if (name && c.name.trim().replace(/\s+/g, ' ').toLowerCase() === name) matched.push('name');
          if (email && c.email?.toLowerCase() === email) matched.push('email');
          if (phoneDigits && (digits(c.phone) === phoneDigits || digits(c.alternatePhone) === phoneDigits))
            matched.push('phone');
          if (pan && panOf(c, scope.organizationId) === pan) matched.push('pan');
          return {
            id: c.id,
            name: c.name,
            clientType: c.clientType,
            status: c.status,
            archived: c.archivedAt !== null,
            matched,
          };
        })
        .filter((d) => d.matched.length > 0)
        .sort((a, b) => b.matched.length - a.matched.length || order.get(a.id)! - order.get(b.id)!)
        .slice(0, 5);
    }),

  /**
   * Permission-gated (route: clients:pii_reveal), rate-limited and audited. Tenant scope and RLS
   * mean another firm's client is a 404. If the stored value cannot be decrypted (wrong or missing
   * key, tampering, or a ciphertext copied from another record) the failed attempt is audited and
   * the caller gets PII_UNREADABLE, never a partial value.
   */
  async revealPii(actor: Actor, id: string): Promise<{ id: string; pan: string | null }> {
    const outcome = await withTenant(actor.auth.organizationId, async (scope) => {
      const client = await load(scope, id);
      let pan: string | null;
      try {
        pan = client.panCiphertext
          ? decryptPii(client.panCiphertext, { organizationId: scope.organizationId, recordId: client.id })
          : client.pan; // legacy row not yet backfilled
      } catch (err) {
        if (!(err instanceof PiiCryptoError)) throw err;
        await auditService.record(scope, actor, {
          action: 'client.pii_reveal_failed',
          resourceType: 'Client',
          resourceId: id,
          metadata: { fields: ['pan'], reason: err.reason },
        });
        return { ok: false as const, reason: err.reason };
      }
      await auditService.record(scope, actor, {
        action: 'client.pii_reveal',
        resourceType: 'Client',
        resourceId: id,
        metadata: { fields: ['pan'] },
      });
      return { ok: true as const, value: { id: client.id, pan } };
    });
    if (!outcome.ok) {
      throw new AppError(
        500,
        'PII_UNREADABLE',
        'The stored PAN could not be decrypted. An administrator must check the encryption keys; the attempt was recorded.',
      );
    }
    return outcome.value;
  },

  addContact: (actor: Actor, clientId: string, body: ContactBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      if (body.isPrimary) await clientsRepository.clearPrimaryContact(scope, clientId);
      const contact = await clientsRepository.createContact(scope, clientId, body);
      await auditService.record(scope, actor, {
        action: 'client.contact_add',
        resourceType: 'ClientContact',
        resourceId: contact.id,
        after: contact,
      });
      return contact;
    }),

  updateContact: (actor: Actor, clientId: string, contactId: string, body: ContactBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      const before = await clientsRepository.findContact(scope, clientId, contactId);
      if (!before) throw notFound('Contact');
      if (body.isPrimary) await clientsRepository.clearPrimaryContact(scope, clientId);
      const contact = await clientsRepository.updateContact(scope, contactId, body);
      await auditService.record(scope, actor, {
        action: 'client.contact_update',
        resourceType: 'ClientContact',
        resourceId: contactId,
        before,
        after: contact,
      });
      return contact;
    }),

  removeContact: (actor: Actor, clientId: string, contactId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      const before = await clientsRepository.findContact(scope, clientId, contactId);
      if (!before) throw notFound('Contact');
      await clientsRepository.deleteContact(scope, contactId);
      await auditService.record(scope, actor, {
        action: 'client.contact_remove',
        resourceType: 'ClientContact',
        resourceId: contactId,
        before,
      });
      return { id: contactId };
    }),
};
