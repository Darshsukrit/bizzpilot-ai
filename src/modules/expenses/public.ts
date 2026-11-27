import { z } from 'zod';
import { adminRoles, allRoles, correction, correctionArgs, date, expectedVersion, inputArgs, patchArgs, positiveMoney, uuid, type Command } from '../../shared/contracts';

const expense = z.strictObject({ amount: positiveMoney, category: z.string().trim().min(1).max(100), occurredOn: date,
  description: z.string().min(1).max(1000).optional(), contactId: uuid.nullable().optional() });
export const commands: Command[] = [
  { method: 'POST', path: 'businesses/:businessId/expenses', rpc: 'record_expense', module: 'expenses', roles: allRoles,
    schema: expense.extend({ draft: z.boolean().optional() }), args: inputArgs },
  { method: 'PATCH', path: 'businesses/:businessId/expenses/:id', rpc: 'update_expense', module: 'expenses', roles: adminRoles,
    schema: expense.partial().extend({ expectedVersion }), args: patchArgs('expense') },
  { method: 'POST', path: 'businesses/:businessId/expenses/:id/post', rpc: 'post_expense', module: 'expenses', roles: adminRoles,
    schema: z.strictObject({ expectedVersion }), args: (b,p) => ({ p_expense_id: p.id, p_expected_version: b.expectedVersion }) },
  { method: 'POST', path: 'businesses/:businessId/expenses/:id/reverse', rpc: 'reverse_expense', module: 'expenses', roles: adminRoles,
    schema: correction, args: correctionArgs('expense') },
];
