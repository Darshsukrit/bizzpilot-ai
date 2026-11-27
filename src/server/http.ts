import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commands as workspace } from '../modules/workspace/public';
import { commands as contacts } from '../modules/contacts/public';
import { commands as catalog } from '../modules/catalog/public';
import { commands as expenses } from '../modules/expenses/public';
import { commands as retail } from '../modules/retail/public';
import { commands as billing } from '../modules/billing/public';
import { commands as ai } from '../modules/ai/public';
import { commands as documents } from '../modules/documents/public';
import { commandResultSchema, date, listResultSchema, moduleKey, uuid, type Context, type Params } from '../shared/contracts';
import { authorizeCommand, authorizeRead, enforceProjection, resolveContext } from './dal';
import { decodeCursor, encodeCursor } from './cursor';
import { ApiError } from './errors';
import { buildSecurityDenialEvent, type SecurityDenialEvent } from './security-events';
import type { Session } from './session';

export const commands = [...workspace, ...contacts, ...catalog, ...expenses, ...retail, ...billing, ...ai, ...documents];
export interface Dependencies {
  authenticate: (request: Request) => Promise<Session>;
  cursorSecret: () => string;
  denial: (event: SecurityDenialEvent) => void;
}
function match(pattern: string, segments: string[]): Params | null {
  const parts = pattern.split('/');
  if (parts.length !== segments.length) return null;
  const params: Params = {};
  for (let i=0; i<parts.length; i++) {
    const part = parts[i]!, value = segments[i]!;
    if (part.startsWith(':')) params[part.slice(1)] = value;
    else if (part !== value) return null;
  }
  return params;
}
function validateParams(params: Params) {
  for (const [key,value] of Object.entries(params)) {
    if (key === 'moduleKey') moduleKey.parse(value);
    else uuid.parse(value);
  }
}
async function body(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length)>131072)) throw new ApiError('TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError('VALIDATION_ERROR');
  const chunks: Uint8Array[] = []; let size=0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size>131072) { await reader.cancel(); throw new ApiError('TOO_LARGE'); }
    chunks.push(chunk.value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ApiError('VALIDATION_ERROR'); }
}
const filtersSchema = z.strictObject({
  q: z.string().min(1).max(200).optional(),
  status: z.enum([
    'active','inactive','archived','draft','posted','issued','partially_paid','paid','voided',
    'pending_confirmation','superseded','expired','open','dismissed','resolved',
    'upload_pending','processing','ready','processing_failed','unsupported_scanned_pdf','deletion_pending','deletion_failed',
    'queued','retry_wait','completed','failed','cancelled',
  ]).optional(),
  type: z.enum(['customer','supplier','client']).optional(), category: z.string().min(1).max(100).optional(),
  contactId: uuid.optional(), customerId: uuid.optional(), clientId: uuid.optional(), invoiceId: uuid.optional(), productId: uuid.optional(),
  conversationId: uuid.optional(), documentId: uuid.optional(), scope: z.enum(['business','user']).optional(), sourceType: z.enum(['invoice','product','ai_budget','document']).optional(),
  from: date.optional(), to: date.optional(), dueBefore: date.optional(), asOf: date.optional(), moduleKey: moduleKey.optional(),
});
const readPaths = [
  ['businesses/:businessId/products/:parentId/inventory-movements','inventory_movements','productId'],
  ['businesses/:businessId/invoices/:parentId/payments','payments','invoiceId'],
  ['businesses/:businessId/conversations/:parentId/messages','messages','conversationId'],
  ['businesses/:businessId/documents/:parentId/jobs','document_jobs','documentId'],
  ['businesses/:businessId/modules/:moduleKey','modules','moduleKey'],
  ...['contacts','products','services','expenses','sales','invoices','payments','conversations','documents'].flatMap(resource => [
    [`businesses/:businessId/${resource}`,resource,''], [`businesses/:businessId/${resource}/:id`,resource,''],
  ]),
  ['businesses/:businessId/document-jobs','document_jobs',''], ['businesses/:businessId/document-jobs/:id','document_jobs',''],
  ['businesses/:businessId/memories','memory_items',''], ['businesses/:businessId/memories/:id','memory_items',''],
  ['businesses/:businessId/attention','attention_items',''], ['businesses/:businessId/attention/:id','attention_items',''],
  ...['settings','modules','memberships','audit-events'].map(resource => [`businesses/:businessId/${resource}`,resource.replace('-','_'),'']),
] as const;

function json(data: unknown, status=200, extra: Record<string,string>={}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
}
function parseOutput<T>(schema: z.ZodType<T>,value: unknown): T {
  const parsed=schema.safeParse(value);
  if (!parsed.success) throw new ApiError('TEMPORARY_FAILURE');
  return parsed.data;
}
export function createHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const requestId = randomUUID();
    try {
      const session = await deps.authenticate(request);
      const url = new URL(request.url);
      const segments = url.pathname.split('/').filter(Boolean).slice(1);
      if (!url.pathname.startsWith('/api/') || segments.length>6) throw new ApiError('NOT_FOUND');
      if (request.method==='GET') {
        if (segments.join('/')==='workspaces') {
          const query: Record<string,string>={};
          for (const [key,value] of url.searchParams) {
            if (Object.hasOwn(query,key) || !['limit','cursor'].includes(key)) throw new ApiError('VALIDATION_ERROR');
            query[key]=value;
          }
          if (query.limit && !/^[1-9][0-9]{0,2}$/.test(query.limit)) throw new ApiError('VALIDATION_ERROR');
          const limit=z.number().int().min(1).max(100).parse(query.limit ? Number(query.limit) : 25);
          const scope={businessId:null,actorId:session.userId,resource:'workspaces',filters:{}};
          const after=query.cursor ? decodeCursor(query.cursor,scope,deps.cursorSecret()) : null;
          const items = parseOutput(z.array(z.record(z.string(),z.unknown())).max(100),await session.rpc('list_workspaces',{p_limit:limit,p_after:after}));
          const boundary=items.at(-1)?.id;
          const nextCursor=items.length===limit && typeof boundary==='string' ? encodeCursor(scope,boundary,deps.cursorSecret()) : null;
          return json({ items, nextCursor, requestId });
        }
        for (const [pattern, resource, parentFilter] of readPaths) {
          if (!pattern || !resource) continue;
          const params=match(pattern,segments);
          if (!params) continue;
          validateParams(params);
          const context=await resolveContext(session,params.businessId!);
          authorizeRead(context,resource);
          const values: Record<string,string>={};
          for (const [key,value] of url.searchParams) {
            if (Object.hasOwn(values,key)) throw new ApiError('VALIDATION_ERROR');
            values[key]=value;
          }
          const { cursor, limit: rawLimit, ...rawFilters }=values;
          if (rawLimit && !/^[1-9][0-9]{0,2}$/.test(rawLimit)) throw new ApiError('VALIDATION_ERROR');
          const limit=z.number().int().min(1).max(100).parse(rawLimit ? Number(rawLimit) : 25);
          if (parentFilter) {
            if (parentFilter in rawFilters) throw new ApiError('VALIDATION_ERROR');
            rawFilters[parentFilter]=parentFilter==='moduleKey' ? params.moduleKey! : params.parentId!;
          }
          const filters=filtersSchema.parse(rawFilters);
          const isSingle=Boolean(params.id) || resource==='settings' || Boolean(params.moduleKey);
          if ((isSingle || resource==='modules') && cursor) throw new ApiError('INVALID_CURSOR');
          const scope={ businessId:context.businessId, actorId:context.userId, resource, filters };
          const after=cursor ? decodeCursor(cursor,scope,deps.cursorSecret()) : null;
          const result=parseOutput(listResultSchema,await session.rpc('read_records',{
            p_business_id:context.businessId,p_resource:resource,p_id:params.id ?? (resource==='settings' ? context.businessId : null),
            p_limit:resource==='modules' ? 6 : limit,p_after:after,p_filters:filters,
          }));
          for (const item of result.items) enforceProjection(context,resource,item);
          if (isSingle) {
            if (!result.items[0]) throw new ApiError('NOT_FOUND');
            return json({ data:result.items[0],requestId });
          }
          const last=result.items.at(-1);
          const boundary=last?.id ?? last?.userId;
          const nextCursor=resource!=='modules' && result.items.length===limit && typeof boundary==='string'
            ? encodeCursor(scope,boundary,deps.cursorSecret()) : null;
          return json({ items:result.items,nextCursor,requestId });
        }
        throw new ApiError('NOT_FOUND');
      }
      const selection=match('workspaces/:businessId/select',segments);
      if (request.method==='POST' && selection) {
        validateParams(selection); z.strictObject({}).parse(await body(request));
        const context=await resolveContext(session,selection.businessId!);
        return json({ data:{ businessId:context.businessId },requestId });
      }
      for (const command of commands) {
        if (command.method!==request.method) continue;
        const params=match(command.path,segments);
        if (!params) continue;
        validateParams(params);
        if (url.search) throw new ApiError('VALIDATION_ERROR');
        const key=uuid.parse(request.headers.get('idempotency-key'));
        const parsed=command.schema.parse(
          command.method==='DELETE' && !request.headers.get('content-type') ? {} : await body(request)
        ) as Record<string,unknown>;
        let context: Context | undefined;
        if (params.businessId) {
          context=await resolveContext(session,params.businessId);
          authorizeCommand(context,command,parsed,params);
        } else if (!session.emailVerified) throw new ApiError('FORBIDDEN');
        const response=parseOutput(commandResultSchema,await session.rpc(command.rpc,{
          ...(params.businessId ? { p_business_id:params.businessId } : {}),
          ...command.args(parsed,params),p_request_id:requestId,p_idempotency_key:key,
        }));
        if (!response.ok) throw new ApiError(response.code);
        if (context && response.data && typeof response.data==='object' && !Array.isArray(response.data)) {
          enforceProjection(context, command.module==='expenses' ? 'expenses' : '', response.data as Record<string,unknown>);
        }
        const replayHeader: Record<string, string> = response.replayed ? { 'X-Idempotency-Replayed': 'true' } : {};
        const accepted=/^(complete_document_upload|reprocess_document|delete_document|retry_document_purge)$/.test(command.rpc);
        if (command.method === 'DELETE' && !accepted) {
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...replayHeader } });
        }
        const created=/^(create_|record_|post_retail_sale|reverse_|opening_inventory|adjust_inventory|append_message|supersede_)/.test(command.rpc);
        const status=response.replayed ? 200 : accepted ? 202 : created ? 201 : 200;
        return json({ data:response.data,replayed:response.replayed ?? false,requestId }, status, replayHeader);
      }
      throw new ApiError('NOT_FOUND');
    } catch (error) {
      const safe=error instanceof ApiError ? error : new ApiError(error instanceof z.ZodError ? 'VALIDATION_ERROR' : 'TEMPORARY_FAILURE');
      // A failed operational sink must not replace a safe response with an uncaught exception.
      try { deps.denial(buildSecurityDenialEvent(request,requestId,safe)); } catch { /* No raw error logging. */ }
      return json({ error:{ code:safe.code,message:safe.code },requestId },safe.status,
        safe.code==='COMMAND_IN_PROGRESS' ? { 'Retry-After':'1' } : {});
    }
  };
}
