import { z } from 'zod';
import { allRoles, expectedVersion, inputArgs, label, patchArgs, reason, type Command } from '../../shared/contracts';

const fields = {
  name: label, roles: z.array(z.enum(['customer', 'supplier', 'client'])).min(1).max(3),
  email: z.string().email().max(320).nullable().optional(), phone: z.string().min(1).max(50).nullable().optional(), address: z.string().min(1).max(1000).nullable().optional(),
};
export const commands: Command[] = [
  { method: 'POST', path: 'businesses/:businessId/contacts', rpc: 'create_contact', module: 'contacts', roles: allRoles, schema: z.strictObject(fields), args: inputArgs },
  { method: 'PATCH', path: 'businesses/:businessId/contacts/:id', rpc: 'update_contact', module: 'contacts', roles: allRoles,
    schema: z.strictObject(fields).partial().extend({ expectedVersion }), args: patchArgs('contact') },
  { method: 'POST', path: 'businesses/:businessId/contacts/:id/archive', rpc: 'archive_contact', module: 'contacts', roles: allRoles,
    schema: z.strictObject({ reason: reason.optional() }), args: (b,p) => ({ p_contact_id: p.id, p_reason: b.reason ?? null }) },
];
