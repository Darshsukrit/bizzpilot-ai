import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../server/session';
import { authorizeRead, resolveContext } from '../../../../../server/dal';
import { decodeCursor, encodeCursor } from '../../../../../server/cursor';
import { ApiError } from '../../../../../server/errors';
import { buildSecurityDenialEvent } from '../../../../../server/security-events';
import { emitSecurityDenial } from '../../../../../server/security-events';
import { commandResultSchema, listResultSchema, uuid } from '../../../../../shared/contracts';
import { callEmbeddingWithBudget } from '../../../../../server/ai';
import { assertSafeMemoryContent, formatVectorLiteral } from '../../../../../server/ai/memory-guard';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

function getCursorSecret(): string {
  const secret = process.env.BIZPILOT_CURSOR_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  return secret;
}

const createMemorySchema = z.strictObject({
  scope: z.enum(['business', 'user']),
  category: z.enum(['preference', 'terminology', 'decision', 'workflow_note']),
  provenance: z.enum(['user_explicit', 'business_admin_confirmed', 'system_derived_candidate', 'approved_import']).default('user_explicit'),
  content: z.string().trim().min(1).max(4000),
  normalizedKey: z.string().trim().min(1).max(200).optional(),
  expiresAt: z.string().datetime().optional(),
  status: z.enum(['pending_confirmation', 'active']).optional(),
});

const listFiltersSchema = z.strictObject({
  q: z.string().min(1).max(200).optional(),
  status: z.enum(['pending_confirmation', 'active', 'superseded', 'expired']).optional(),
  scope: z.enum(['business', 'user']).optional(),
  category: z.enum(['preference', 'terminology', 'decision', 'workflow_note']).optional(),
});

export async function GET(
  request: Request,
  contextProps: { params: Promise<{ businessId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId } = await contextProps.params;
    uuid.parse(businessId);

    const context = await resolveContext(session, businessId);
    authorizeRead(context, 'memory_items');

    const url = new URL(request.url);
    const values: Record<string, string> = {};
    for (const [key, value] of url.searchParams) {
      if (Object.hasOwn(values, key)) throw new ApiError('VALIDATION_ERROR');
      values[key] = value;
    }
    const { cursor, limit: rawLimit, ...rawFilters } = values;
    if (rawLimit && !/^[1-9][0-9]{0,2}$/.test(rawLimit)) throw new ApiError('VALIDATION_ERROR');
    const limit = z.number().int().min(1).max(100).parse(rawLimit ? Number(rawLimit) : 25);
    const filters = listFiltersSchema.parse(rawFilters);

    const scope = { businessId: context.businessId, actorId: context.userId, resource: 'memory_items', filters };
    const after = cursor ? decodeCursor(cursor, scope, getCursorSecret()) : null;

    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'memory_items',
      p_id: null,
      p_limit: limit,
      p_after: after,
      p_filters: filters,
    });
    const result = listResultSchema.parse(raw);
    const last = result.items.at(-1);
    const nextCursor = result.items.length === limit && typeof last?.id === 'string'
      ? encodeCursor(scope, last.id, getCursorSecret())
      : null;

    return json({ items: result.items, nextCursor, requestId });
  } catch (error: unknown) {
    return handleError(request, requestId, error);
  }
}

export async function POST(
  request: Request,
  contextProps: { params: Promise<{ businessId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId } = await contextProps.params;
    uuid.parse(businessId);
    const key = uuid.parse(request.headers.get('idempotency-key'));

    const context = await resolveContext(session, businessId);
    if (!context.modules.includes('ai')) {
      throw new ApiError('MODULE_DISABLED');
    }

    const body = createMemorySchema.parse(await request.json());
    if (body.scope === 'business' && context.role !== 'owner' && context.role !== 'admin') {
      throw new ApiError('FORBIDDEN');
    }

    try {
      assertSafeMemoryContent(body.content);
    } catch {
      return json({ error: { code: 'VALIDATION_ERROR', message: 'SENSITIVE_MEMORY_REJECTED' }, requestId }, 422);
    }

    // Generate 1536-dim embedding through WS-2 budget-enforced adapter
    const embedResult = await callEmbeddingWithBudget(
      {
        businessId,
        actorUserId: session.userId,
        operation: 'memory_embed',
        idempotencyKey: key,
        maxMicrousd: 10000n,
      },
      { input: body.content }
    );

    const embeddingLiteral = embedResult.response.embedding.length > 0
      ? formatVectorLiteral(embedResult.response.embedding)
      : null;

    const rpcRaw = await session.rpc('create_memory_item', {
      p_business_id: businessId,
      p_input: {
        scope: body.scope,
        category: body.category,
        provenance: body.provenance,
        content: body.content,
        ...(body.normalizedKey ? { normalizedKey: body.normalizedKey } : {}),
        ...(body.expiresAt ? { expiresAt: body.expiresAt } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(embeddingLiteral ? { embedding: embeddingLiteral, embeddingModel: embedResult.response.model } : {}),
      },
      p_request_id: requestId,
      p_idempotency_key: key,
    });
    const response = commandResultSchema.parse(rpcRaw);
    if (!response.ok) throw new ApiError(response.code);

    const extra: Record<string, string> = response.replayed ? { 'X-Idempotency-Replayed': 'true' } : {};
    return json({ data: response.data, replayed: response.replayed ?? false, requestId }, response.replayed ? 200 : 201, extra);
  } catch (error: unknown) {
    return handleError(request, requestId, error);
  }
}

function handleError(request: Request, requestId: string, error: unknown): Response {
  const err = error as { code?: string; status?: number };
  const safe = error instanceof ApiError
    ? error
    : error instanceof z.ZodError
      ? new ApiError('VALIDATION_ERROR')
      : err.code
        ? new ApiError(err.code)
        : new ApiError('TEMPORARY_FAILURE');
  try {
    emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe));
  } catch {
    // ignore denial sink error
  }
  return json({ error: { code: safe.code, message: safe.code }, requestId }, err.status ?? safe.status);
}
