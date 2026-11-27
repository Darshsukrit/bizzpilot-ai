import { z } from 'zod';

export const uuid = z.string().uuid();
export const role = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof role>;

export const moduleKey = z.enum(['contacts', 'expenses', 'retail', 'service']);
export type Module = z.infer<typeof moduleKey>;
export const contextModuleKey = z.enum(['contacts', 'expenses', 'retail', 'service', 'documents', 'ai']);
export type ContextModule = z.infer<typeof contextModuleKey>;

export const money = z.string().regex(/^(0|[1-9][0-9]{0,16})(\.[0-9]{1,2})?$/);
export const positiveMoney = money.pipe(
  z.string().refine(v => BigInt(v.replace('.', '').replace(/^0+/, '') || '0') > 0n)
);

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

export type Money = z.infer<typeof money>;
export type DateInput = z.infer<typeof date>;
export type Label = z.infer<typeof label>;
export type ExpectedVersion = z.infer<typeof expectedVersion>;
export type Correction = z.infer<typeof correction>;
