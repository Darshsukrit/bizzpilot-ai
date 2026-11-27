import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../server/session';
import { authorizeRead, resolveContext } from '../../../../../../server/dal';
import { ApiError } from '../../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../../server/security-events';
import { commandResultSchema, expectedVersion, listResultSchema, uuid } from '../../../../../../shared/contracts';
import { callEmbeddingWithBudget } from '../../../../../../server/ai';
import { assertSafeMemoryContent, formatVectorLiteral } from '../../../../../../server/ai/memory-guard';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

const patchMemorySchema = z.strictObject({
  expectedVersion,
  content: z.string().trim().min(1).max(4000).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function GET(
  request: Request,
  contextProps: { params: Promise<{ businessId: string; memoryId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId, memoryId } = await contextProps.params;
    uuid.parse(businessId);
    uuid.parse(memoryId);

    const context = await resolveContext(session, businessId);
    authorizeRead(context, 'memory_items');

    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'memory_items',
      p_id: memoryId,
      p_limit: 1,
      p_after: null,
      p_filters: {},
    });
    const result = listResultSchema.parse(raw);
    if (!result.items[0]) throw new ApiError('NOT_FOUND');
    return json({ data: result.items[0], requestId });
  } catch (error: unknown) {
    return handleError(request, requestId, error);
  }
}

export async function PATCH(
  request: Request,
  contextProps: { params: Promise<{ businessId: string; memoryId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId, memoryId } = await contextProps.params;
    uuid.parse(businessId);
    uuid.parse(memoryId);
    const key = uuid.parse(request.headers.get('idempotency-key'));

    const context = await resolveContext(session, businessId);
    if (!context.modules.includes('ai')) throw new ApiError('MODULE_DISABLED');

    const body = patchMemorySchema.parse(await request.json());
    const patch: Record<string, unknown> = {};

    // Pre-check existence, scope/role permission, status, and optimistic version before burning embedding budget
    const preRaw = await session.rpc('read_records', {
      p_business_id: businessId,
      p_resource: 'memory_items',
      p_id: memoryId,
      p_limit: 1,
      p_after: null,
      p_filters: {},
    });
    const existing = listResultSchema.parse(preRaw).items[0];
    if (!existing) throw new ApiError('NOT_FOUND');
    if (existing.scope === 'business' && context.role === 'member') throw new ApiError('FORBIDDEN');
    if (existing.scope === 'user' && existing.ownerUserId !== session.userId) throw new ApiError('FORBIDDEN');
    if (existing.status === 'superseded' || existing.status === 'expired' || existing.status === 'deleted') {
      throw new ApiError('CONFLICT');
    }
    if (existing.version !== body.expectedVersion) throw new ApiError('CONFLICT');

    if (body.content !== undefined) {
      try {
        assertSafeMemoryContent(body.content);
      } catch {
        return json({ error: { code: 'VALIDATION_ERROR', message: 'SENSITIVE_MEMORY_REJECTED' }, requestId }, 422);
      }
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
      patch.content = body.content;
      if (embedResult.response.embedding.length > 0) {
        patch.embedding = formatVectorLiteral(embedResult.response.embedding);
        patch.embeddingModel = embedResult.response.model;
      }
    }
    if (body.expiresAt !== undefined) {
      patch.expiresAt = body.expiresAt;
    }

    const rpcRaw = await session.rpc('update_memory_item', {
      p_business_id: businessId,
      p_memory_id: memoryId,
      p_expected_version: body.expectedVersion,
      p_patch: patch,
      p_request_id: requestId,
      p_idempotency_key: key,
    });
    const response = commandResultSchema.parse(rpcRaw);
    if (!response.ok) throw new ApiError(response.code);

    const extra: Record<string, string> = response.replayed ? { 'X-Idempotency-Replayed': 'true' } : {};
    return json({ data: response.data, replayed: response.replayed ?? false, requestId }, 200, extra);
  } catch (error: unknown) {
    return handleError(request, requestId, error);
  }
}

export async function DELETE(
  request: Request,
  contextProps: { params: Promise<{ businessId: string; memoryId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId, memoryId } = await contextProps.params;
    uuid.parse(businessId);
    uuid.parse(memoryId);
    const key = uuid.parse(request.headers.get('idempotency-key'));

    const context = await resolveContext(session, businessId);
    if (!context.modules.includes('ai')) throw new ApiError('MODULE_DISABLED');

    const rpcRaw = await session.rpc('delete_memory_item', {
      p_business_id: businessId,
      p_memory_id: memoryId,
      p_request_id: requestId,
      p_idempotency_key: key,
    });
    const response = commandResultSchema.parse(rpcRaw);
    if (!response.ok) throw new ApiError(response.code);

    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(response.replayed ? { 'X-Idempotency-Replayed': 'true' } : {}),
      },
    });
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
    // ignore
  }
  return json({ error: { code: safe.code, message: safe.code }, requestId }, err.status ?? safe.status);
}
