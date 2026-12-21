import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { clientsController as c } from './clients.controller';
import { contactBody, contactParams, createClientBody, listClientsQuery, updateClientBody } from './clients.validation';

const r = createModuleRouter('/clients', 'Clients');

r.get('/', { summary: 'List clients (search, filter, paginate)', permission: 'clients:read', query: listClientsQuery }, c.list);
r.post('/', { summary: 'Create a client (with optional contacts)', permission: 'clients:write', body: createClientBody }, c.create);
r.get('/:id', { summary: 'Client detail with contacts', permission: 'clients:read', params: idParams }, c.get);
r.patch('/:id', { summary: 'Update a client', permission: 'clients:write', params: idParams, body: updateClientBody }, c.update);
r.post('/:id/archive', { summary: 'Archive a client (no open cases)', permission: 'clients:archive', params: idParams, successStatus: 200 }, c.archive);
r.post('/:id/restore', { summary: 'Restore an archived client', permission: 'clients:archive', params: idParams, successStatus: 200 }, c.restore);
r.post('/:id/pii-reveal', { summary: 'Reveal the full PAN (audited)', permission: 'clients:pii_reveal', params: idParams, successStatus: 200 }, c.revealPii);
r.post('/:id/contacts', { summary: 'Add a contact person', permission: 'clients:write', params: idParams, body: contactBody }, c.addContact);
r.patch('/:id/contacts/:contactId', { summary: 'Update a contact person', permission: 'clients:write', params: contactParams, body: contactBody }, c.updateContact);
r.delete('/:id/contacts/:contactId', { summary: 'Remove a contact person', permission: 'clients:write', params: contactParams }, c.removeContact);

export const clientsRouter = r.router;
