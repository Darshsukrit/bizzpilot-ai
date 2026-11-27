import { z } from 'zod';
import { adminRoles, allRoles, correction, correctionArgs, money, reason, uuid, type Command } from '../../shared/contracts';

export const commands: Command[] = [
  { method: 'POST', path: 'businesses/:businessId/sales', rpc: 'post_retail_sale', module: 'retail', roles: allRoles,
    schema: z.strictObject({ customerId: uuid.optional(), items: z.array(z.strictObject({ productId: uuid, quantity: z.number().int().min(1).max(100000), discount: money })).min(1).max(100) }),
    args: b => ({ p_items: b.items, p_customer_id: b.customerId ?? null }) },
  { method: 'POST', path: 'businesses/:businessId/sales/:id/void', rpc: 'void_retail_sale', module: 'retail', roles: adminRoles,
    schema: correction, args: correctionArgs('sale') },
  { method: 'POST', path: 'businesses/:businessId/products/:id/opening-balance', rpc: 'opening_inventory', module: 'retail', roles: adminRoles,
    schema: z.strictObject({ quantity: z.number().int().min(1).max(100000), reason }), args: (b,p) => ({ p_product_id: p.id, p_delta: b.quantity, p_reason: b.reason }) },
  { method: 'POST', path: 'businesses/:businessId/products/:id/adjustments', rpc: 'adjust_inventory', module: 'retail', roles: adminRoles,
    schema: z.strictObject({ delta: z.number().int().min(-100000).max(100000).refine(v => v !== 0), reason }), args: (b,p) => ({ p_product_id: p.id, p_delta: b.delta, p_reason: b.reason }) },
];
