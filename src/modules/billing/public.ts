import { z } from 'zod';
import { adminRoles, allRoles, correction, correctionArgs, date, expectedVersion, inputArgs, money, patchArgs, positiveMoney, uuid, type Command } from '../../shared/contracts';

const quantity = z.string().regex(/^(0|[1-9][0-9]{0,4})(\.[0-9]{1,3})?$/).pipe(z.string().refine(v => {
  const [whole = '0', fraction = ''] = v.split('.');
  const scaled = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3,'0'));
  return scaled > 0n && scaled <= 10000000n;
}));
const draft = z.strictObject({ clientId: uuid, dueDate: date, notes: z.string().min(1).max(2000).optional(),
  items: z.array(z.strictObject({ serviceId: uuid.optional(), description: z.string().trim().min(1).max(500), quantity, unitPrice: money, discount: money })).min(1).max(100) });
export const commands: Command[] = [
  { method: 'POST', path: 'businesses/:businessId/invoices', rpc: 'create_invoice_draft', module: 'service', roles: allRoles, schema: draft, args: inputArgs },
  { method: 'PATCH', path: 'businesses/:businessId/invoices/:id', rpc: 'update_invoice_draft', module: 'service', roles: allRoles, schema: draft.partial().extend({ expectedVersion }), args: patchArgs('invoice') },
  { method: 'POST', path: 'businesses/:businessId/invoices/:id/issue', rpc: 'issue_invoice', module: 'service', roles: allRoles,
    schema: z.strictObject({ expectedVersion }), args: (b,p) => ({ p_invoice_id: p.id, p_expected_version: b.expectedVersion }) },
  { method: 'POST', path: 'businesses/:businessId/invoices/:id/void', rpc: 'void_invoice', module: 'service', roles: adminRoles, schema: correction, args: correctionArgs('invoice') },
  { method: 'POST', path: 'businesses/:businessId/invoices/:id/payments', rpc: 'record_payment', module: 'service', roles: allRoles,
    schema: z.strictObject({ amount: positiveMoney, method: z.enum(['cash','bank','card','other']), reference: z.string().min(1).max(200).optional() }),
    args: (b,p) => ({ p_invoice_id: p.id, p_amount: b.amount, p_method: b.method, p_reference: b.reference ?? null }) },
  { method: 'POST', path: 'businesses/:businessId/payments/:id/reverse', rpc: 'reverse_payment', module: 'service', roles: adminRoles, schema: correction, args: correctionArgs('payment') },
];
