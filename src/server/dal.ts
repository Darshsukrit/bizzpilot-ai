import 'server-only';
import { contextSchema, type Command, type Context, type ContextModule, type Module } from '../shared/contracts';
import { ApiError } from './errors';
import type { Session } from './session';

export const readModules: Record<string, ContextModule | undefined> = {
  settings: undefined, modules: undefined, memberships: undefined, contacts: 'contacts', products: 'retail', services: 'service',
  expenses: 'expenses', sales: 'retail', inventory_movements: 'retail', invoices: 'service', payments: 'service', audit_events: undefined,
  conversations: 'ai', messages: 'ai', memory_items: 'ai', attention_items: undefined,
  documents: 'documents', document_jobs: 'documents',
};
export async function resolveContext(session: Session, businessId: string): Promise<Context> {
  const result = contextSchema.safeParse(await session.rpc('resolve_context', { p_business_id: businessId }));
  if (!result.success || result.data.userId !== session.userId || result.data.businessId !== businessId) throw new ApiError('TEMPORARY_FAILURE');
  return result.data;
}
export function authorizeCommand(context: Context, command: Command, body: Record<string, unknown>, params: Record<string,string>) {
  if (!command.roles.includes(context.role)) throw new ApiError('FORBIDDEN');
  if (command.module && !context.modules.includes(command.module)) throw new ApiError('MODULE_DISABLED');
  if (context.role !== 'owner') {
    if (command.rpc === 'update_business_settings' && ('timezone' in body || 'currency' in body)) throw new ApiError('FORBIDDEN');
    if (command.rpc === 'configure_business_module' && body.enabled !== context.modules.includes(params.moduleKey as Module)) throw new ApiError('FORBIDDEN');
  }
}
export function authorizeRead(context: Context, resource: string) {
  if (!Object.hasOwn(readModules, resource)) throw new ApiError('NOT_FOUND');
  const module = readModules[resource];
  if (module && !context.modules.includes(module)) throw new ApiError('MODULE_DISABLED');
  if (resource === 'audit_events' && context.role === 'member') throw new ApiError('FORBIDDEN');
}
function containsSensitive(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key,v]) => /cost|margin/i.test(key) || containsSensitive(v));
}
export function enforceProjection(context: Context, resource: string, item: Record<string, unknown>) {
  if (item.businessId !== context.businessId) throw new ApiError('TEMPORARY_FAILURE');
  if (resource === 'memory_items' && item.scope === 'user' && item.ownerUserId !== context.userId) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  if (context.role === 'member') {
    if (resource === 'expenses' && item.submittedBy !== context.userId) throw new ApiError('TEMPORARY_FAILURE');
    if (resource === 'memberships' && item.userId !== context.userId) throw new ApiError('TEMPORARY_FAILURE');
    if (resource === 'attention_items' && (item.sourceType === 'ai_budget' || item.sourceType === 'invoice')) {
      throw new ApiError('TEMPORARY_FAILURE');
    }
    if (containsSensitive(item)) throw new ApiError('TEMPORARY_FAILURE');
  }
}
