import { z } from 'zod';

export const uuid = z.string().uuid();
export const role = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof role>;
export const moduleKey = z.enum(['contacts', 'expenses', 'retail', 'service']);
export type Module = z.infer<typeof moduleKey>;
export const money = z.string().regex(/^(0|[1-9][0-9]{0,16})(\.[0-9]{1,2})?$/);
export const positiveMoney = money.pipe(z.string().refine(v => BigInt(v.replace('.', '').replace(/^0+/, '') || '0') > 0n));
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
});
export const label = z.string().trim().min(1).max(200);
export const reason = z.string().trim().min(1).max(500);
export const expectedVersion = z.number().int().min(1).max(999999999);
export const correction = z.strictObject({ reason, confirmationToken: uuid });
export const adminRoles: Role[] = ['owner', 'admin'];
export const allRoles: Role[] = ['owner', 'admin', 'member'];
export type Params = Record<string, string>;
export const contextModuleKey = z.enum(['contacts', 'expenses', 'retail', 'service', 'documents', 'ai']);
export type ContextModule = z.infer<typeof contextModuleKey>;
export interface Command {
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  rpc: string;
  schema: z.ZodType;
  roles: Role[];
  module?: ContextModule;
  args: (body: Record<string, unknown>, params: Params) => Record<string, unknown>;
}
export function patchArgs(noun: string) {
  return (body: Record<string, unknown>, params: Params) => {
    const { expectedVersion, ...patch } = body;
    return { [`p_${noun}_id`]: params.id, p_expected_version: expectedVersion, p_patch: patch };
  };
}
export function correctionArgs(noun: string) {
  return (body: Record<string, unknown>, params: Params) => ({
    [`p_${noun}_id`]: params.id, p_reason: body.reason, p_confirmation: body.confirmationToken,
  });
}
export function inputArgs(body: Record<string, unknown>) { return { p_input: body }; }

export const contextSchema = z.strictObject({
  userId: uuid, businessId: uuid, role, modules: z.array(contextModuleKey).max(6),
});
export type Context = z.infer<typeof contextSchema>;
export const commandResultSchema = z.object({
  ok: z.boolean(), code: z.string(), request_id: uuid.optional(),
  object_id: uuid.optional(), replayed: z.boolean().optional(), data: z.unknown().optional(),
});
export const listResultSchema = z.strictObject({ items: z.array(z.record(z.string(), z.unknown())).max(100) });
