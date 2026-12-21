import type { Client } from '@prisma/client';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { clientsRepository } from './clients.repository';
import type { ClientDetailDto, ClientDto } from './clients.types';
import type { ContactBody, CreateClientBody, ListClientsQuery, UpdateClientBody } from './clients.validation';

export const maskPan = (pan: string | null): string | null =>
  pan ? `${'X'.repeat(Math.max(0, pan.length - 4))}${pan.slice(-4)}` : null;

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
  panMasked: maskPan(c.pan),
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

const toDetail = async (scope: TenantScope, c: Awaited<ReturnType<typeof load>>): Promise<ClientDetailDto> => ({
  ...toDto(c),
  openCaseCount: await clientsRepository.countOpenCases(scope, c.id),
  contacts: c.contacts.map((k) => ({ id: k.id, name: k.name, designation: k.designation, email: k.email, phone: k.phone, isPrimary: k.isPrimary })),
  createdBy: c.createdBy,
});

/** Snapshot without the raw PAN for audit diffs. */
const auditView = (c: Client) => ({ ...c, pan: maskPan(c.pan) });

export const clientsService = {
  /** For other modules: the client must exist in THIS organization (else 404, never a cross-tenant hint). */
  async assertExists(scope: TenantScope, id: string, opts: { allowArchived?: boolean } = {}) {
    const c = await clientsRepository.findById(scope, id);
    if (!c) throw notFound('Client');
    if (c.archivedAt && !opts.allowArchived) throw unprocessable('This client is archived. Restore it first.');
    return c;
  },

  list: (actor: Actor, q: ListClientsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await clientsRepository.list(scope, q);
      return { items: items.map(toDto), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) => withTenant(actor.auth.organizationId, async (scope) => toDetail(scope, await load(scope, id))),

  create: (actor: Actor, body: CreateClientBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { contacts, consentRecorded, ...fields } = body;
      const client = await clientsRepository.create(scope, {
        ...fields,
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
      if (before.archivedAt) throw unprocessable('Archived clients are read-only. Restore the client to edit it.');
      const { consentRecorded, ...fields } = body;
      const updated = await clientsRepository.update(scope, id, {
        ...fields,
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
      if (open > 0) throw unprocessable(`This client has ${open} open case(s). Close or archive them before archiving the client.`);
      await clientsRepository.update(scope, id, { archivedAt: new Date(), status: 'INACTIVE' });
      await auditService.record(scope, actor, { action: 'client.archive', resourceType: 'Client', resourceId: id });
      return toDetail(scope, await load(scope, id));
    }),

  restore: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await load(scope, id);
      if (!client.archivedAt) return toDetail(scope, client);
      await clientsRepository.update(scope, id, { archivedAt: null, status: 'ACTIVE' });
      await auditService.record(scope, actor, { action: 'client.restore', resourceType: 'Client', resourceId: id });
      return toDetail(scope, await load(scope, id));
    }),

  /** DATA_PRIVACY §3.2: explicit, permission-gated and audited reveal of masked identifiers. */
  revealPii: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await load(scope, id);
      await auditService.record(scope, actor, {
        action: 'client.pii_reveal',
        resourceType: 'Client',
        resourceId: id,
        metadata: { fields: ['pan'] },
      });
      return { id: client.id, pan: client.pan };
    }),

  addContact: (actor: Actor, clientId: string, body: ContactBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      if (body.isPrimary) await clientsRepository.clearPrimaryContact(scope, clientId);
      const contact = await clientsRepository.createContact(scope, clientId, body);
      await auditService.record(scope, actor, { action: 'client.contact_add', resourceType: 'ClientContact', resourceId: contact.id, after: contact });
      return contact;
    }),

  updateContact: (actor: Actor, clientId: string, contactId: string, body: ContactBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      const before = await clientsRepository.findContact(scope, clientId, contactId);
      if (!before) throw notFound('Contact');
      if (body.isPrimary) await clientsRepository.clearPrimaryContact(scope, clientId);
      const contact = await clientsRepository.updateContact(scope, contactId, body);
      await auditService.record(scope, actor, { action: 'client.contact_update', resourceType: 'ClientContact', resourceId: contactId, before, after: contact });
      return contact;
    }),

  removeContact: (actor: Actor, clientId: string, contactId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await clientsService.assertExists(scope, clientId);
      const before = await clientsRepository.findContact(scope, clientId, contactId);
      if (!before) throw notFound('Contact');
      await clientsRepository.deleteContact(scope, contactId);
      await auditService.record(scope, actor, { action: 'client.contact_remove', resourceType: 'ClientContact', resourceId: contactId, before });
      return { id: contactId };
    }),
};
