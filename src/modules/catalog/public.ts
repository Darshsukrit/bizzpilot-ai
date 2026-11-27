import { z } from 'zod';
import { adminRoles, expectedVersion, inputArgs, label, money, positiveMoney, patchArgs, reason, type Command } from '../../shared/contracts';

const product = z.strictObject({ name: label, sku: label, unitPrice: money, unitCost: money, minimumStock: z.number().int().min(0).max(100000).optional() });
const service = z.strictObject({ name: label, description: z.string().min(1).max(500).optional(), unitPrice: positiveMoney, unitCost: money });
export const commands: Command[] = (['product', 'service'] as const).flatMap(noun => {
  const schema = noun === 'product' ? product : service;
  const module = noun === 'product' ? 'retail' : 'service';
  const base = `businesses/:businessId/${noun}s`;
  return [
    { method: 'POST', path: base, rpc: `create_${noun}`, module, roles: adminRoles, schema, args: inputArgs },
    { method: 'PATCH', path: `${base}/:id`, rpc: `update_${noun}`, module, roles: adminRoles, schema: schema.partial().extend({ expectedVersion }), args: patchArgs(noun) },
    { method: 'POST', path: `${base}/:id/archive`, rpc: `archive_${noun}`, module, roles: adminRoles, schema: z.strictObject({ reason: reason.optional() }), args: (b: Record<string, unknown>,p: Record<string,string>) => ({ [`p_${noun}_id`]: p.id, p_reason: b.reason ?? null }) },
  ] satisfies Command[];
});
