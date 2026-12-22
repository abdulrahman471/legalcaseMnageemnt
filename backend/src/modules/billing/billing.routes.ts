import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { billingController as c } from './billing.controller';
import {
  addLineBody,
  attachItemsBody,
  billingSettingsBody,
  clientParams,
  createInvoiceBody,
  exportInvoicesQuery,
  issueInvoiceBody,
  lineParams,
  listInvoicesQuery,
  reasonBody,
  recordPaymentBody,
  updateInvoiceBody,
  updateLineBody,
} from './billing.validation';

const READ = 'billing:read' as const;
const MANAGE = ['billing:read', 'billing:manage'] as const;

const billing = createModuleRouter('/billing', 'Billing');
billing.get('/settings', { summary: 'Firm billing settings: GSTIN, SAC, default rates, invoice numbering, bank details', permission: READ }, c.getSettings);
billing.put('/settings', { summary: 'Update billing settings', permission: [...MANAGE], body: billingSettingsBody }, c.updateSettings);
billing.get('/summary', { summary: 'Receivables, ageing, collections this financial year, unbilled work', permission: READ }, c.summary);
billing.get('/clients/:clientId/statement', { summary: 'Client statement of account: invoices, receipts and running balance', permission: READ, params: clientParams }, c.statement);

const invoices = createModuleRouter('/invoices', 'Billing');
invoices.get('/', { summary: 'Invoices (filter by status, client, matter, overdue)', permission: READ, query: listInvoicesQuery }, c.list);
invoices.get('/export', { summary: 'Invoice register as CSV (for GST returns and accounts)', permission: READ, query: exportInvoicesQuery }, c.exportCsv);
invoices.post('/', { summary: 'Draft an invoice for a client (optionally a matter), with unbilled time and expenses', permission: [...MANAGE], body: createInvoiceBody }, c.create);
invoices.get('/:id', { summary: 'Invoice with lines, payments and seller details', permission: READ, params: idParams }, c.get);
invoices.patch('/:id', { summary: 'Edit a draft (tax treatment, client GSTIN, place of supply, notes)', permission: [...MANAGE], params: idParams, body: updateInvoiceBody }, c.update);
invoices.get('/:id/unbilled', { summary: 'Billable time and expenses that could be added to this draft', permission: READ, params: idParams }, c.unbilled);
invoices.post('/:id/items', { summary: 'Add time entries and expenses to a draft', permission: [...MANAGE], params: idParams, body: attachItemsBody }, c.attach);
invoices.post('/:id/lines', { summary: 'Add a fee or disbursement line to a draft', permission: [...MANAGE], params: idParams, body: addLineBody }, c.addLine);
invoices.patch('/:id/lines/:lineId', { summary: 'Edit a draft line', permission: [...MANAGE], params: lineParams, body: updateLineBody }, c.updateLine);
invoices.delete('/:id/lines/:lineId', { summary: 'Remove a draft line (its time or expense becomes unbilled)', permission: [...MANAGE], params: lineParams }, c.removeLine);
invoices.post('/:id/issue', { summary: 'Issue: number it (consecutive per financial year), freeze it, set the due date', permission: [...MANAGE], params: idParams, body: issueInvoiceBody }, c.issue);
invoices.post('/:id/cancel', { summary: 'Discard a draft, or cancel an issued invoice with a reason (payments voided first)', permission: [...MANAGE], params: idParams, body: reasonBody }, c.cancel);
invoices.post('/:id/payments', { summary: 'Record a payment and issue a receipt number', permission: [...MANAGE], params: idParams, body: recordPaymentBody }, c.recordPayment);

const payments = createModuleRouter('/payments', 'Billing');
payments.post('/:id/void', { summary: 'Void a payment with a reason (the invoice balance is restored)', permission: [...MANAGE], params: idParams, body: reasonBody }, c.voidPayment);

export const billingRouter = billing.router;
export const invoicesRouter = invoices.router;
export const paymentsRouter = payments.router;
