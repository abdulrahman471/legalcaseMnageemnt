import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { timeController as c } from './time.controller';
import { createExpenseBody, createTimeEntryBody, listExpensesQuery, listTimeQuery, updateExpenseBody, updateTimeEntryBody } from './time.validation';

// Listing needs time:write (own rows) or billing:read (the firm's); the service enforces "either".
const time = createModuleRouter('/time-entries', 'Time & expenses');
time.get('/', { summary: 'Time entries: your own, or the firm\'s with billing access. Totals cover every matching row.', query: listTimeQuery }, c.listTime);
time.get('/:id', { summary: 'One time entry', params: idParams }, c.getTime);
time.post('/', { summary: 'Log time on a matter you can work on', permission: 'time:write', body: createTimeEntryBody }, c.createTime);
time.patch('/:id', { summary: 'Edit a time entry (author or billing manager; not once invoiced)', params: idParams, body: updateTimeEntryBody }, c.updateTime);
time.delete('/:id', { summary: 'Delete a time entry (author or billing manager; not once invoiced)', params: idParams }, c.deleteTime);

const expenses = createModuleRouter('/expenses', 'Time & expenses');
expenses.get('/', { summary: 'Expenses and disbursements: your own, or the firm\'s with billing access', query: listExpensesQuery }, c.listExpenses);
expenses.post('/', { summary: 'Record a court fee, stamp paper, travel or other cost on a matter', permission: 'time:write', body: createExpenseBody }, c.createExpense);
expenses.patch('/:id', { summary: 'Edit an expense (who incurred it or a billing manager; not once invoiced)', params: idParams, body: updateExpenseBody }, c.updateExpense);
expenses.delete('/:id', { summary: 'Delete an expense (who incurred it or a billing manager; not once invoiced)', params: idParams }, c.deleteExpense);

export const timeRouter = time.router;
export const expensesRouter = expenses.router;
