import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../../server/session';
import { resolveContext } from '../../../../../../../server/dal';
import { ApiError } from '../../../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../../../server/security-events';
import { commandResultSchema, expectedVersion, uuid } from '../../../../../../../shared/contracts';
import { callEmbeddingWithBudget } from '../../../../../../../server/ai';
import { assertSafeMemoryContent, formatVectorLiteral } from '../../../../../../../server/ai/memory-guard';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

const supersedeSchema = z.strictObject({
  expectedVersion,
  content: z.string().trim().min(1).max(4000),
  normalizedKey: z.string().trim().min(1).max(200).optional(),
  expiresAt: z.string().datetime().optional(),
});

export async function POST(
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

    const body = supersedeSchema.parse(await request.json());
    try {
      assertSafeMemoryContent(body.content);
    } catch {
      return json({ error: { code: 'VALIDATION_ERROR', message: 'SENSITIVE_MEMORY_REJECTED' }, requestId }, 422);
    }

    // Pre-check existence, scope/role permission, status, and optimistic version before burning embedding budget
    const preRaw = await session.rpc('read_records', {
      p_business_id: businessId,
      p_resource: 'memory_items',
      p_id: memoryId,
      p_limit: 1,
      p_after: null,
      p_filters: {},
    });
    const existing = (preRaw as { items?: Array<Record<string, unknown>> })?.items?.[0];
    if (!existing) throw new ApiError('NOT_FOUND');
    if (existing.scope === 'business' && context.role === 'member') throw new ApiError('FORBIDDEN');
    if (existing.scope === 'user' && existing.ownerUserId !== session.userId) throw new ApiError('FORBIDDEN');
    if (existing.status !== 'active') throw new ApiError('CONFLICT');
    if (existing.version !== body.expectedVersion) throw new ApiError('CONFLICT');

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

    const rpcRaw = await session.rpc('supersede_memory_item', {
      p_business_id: businessId,
      p_memory_id: memoryId,
      p_expected_version: body.expectedVersion,
      p_input: {
        content: body.content,
        ...(body.normalizedKey ? { normalizedKey: body.normalizedKey } : {}),
        ...(body.expiresAt ? { expiresAt: body.expiresAt } : {}),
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
    const err = error as { code?: string; status?: number };
    const safe = error instanceof ApiError ? error : error instanceof z.ZodError ? new ApiError('VALIDATION_ERROR') : err.code ? new ApiError(err.code) : new ApiError('TEMPORARY_FAILURE');
    try { emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe)); } catch { /* ignore */ }
    return json({ error: { code: safe.code, message: safe.code }, requestId }, err.status ?? safe.status);
  }
}
