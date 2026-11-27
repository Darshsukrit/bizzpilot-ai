import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../../server/session';
import { resolveContext } from '../../../../../../../server/dal';
import { ApiError } from '../../../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../../../server/security-events';
import { commandResultSchema, expectedVersion, uuid } from '../../../../../../../shared/contracts';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

const confirmSchema = z.strictObject({ expectedVersion });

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

    const body = confirmSchema.parse(await request.json());
    const rpcRaw = await session.rpc('confirm_memory_item', {
      p_business_id: businessId,
      p_memory_id: memoryId,
      p_expected_version: body.expectedVersion,
      p_request_id: requestId,
      p_idempotency_key: key,
    });
    const response = commandResultSchema.parse(rpcRaw);
    if (!response.ok) throw new ApiError(response.code);

    const extra: Record<string, string> = response.replayed ? { 'X-Idempotency-Replayed': 'true' } : {};
    return json({ data: response.data, replayed: response.replayed ?? false, requestId }, 200, extra);
  } catch (error: unknown) {
    const safe = error instanceof ApiError ? error : new ApiError(error instanceof z.ZodError ? 'VALIDATION_ERROR' : 'TEMPORARY_FAILURE');
    try { emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe)); } catch { /* ignore */ }
    return json({ error: { code: safe.code, message: safe.code }, requestId }, safe.status);
  }
}
