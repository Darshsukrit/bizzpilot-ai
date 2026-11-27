import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../server/session';
import { resolveContext } from '../../../../../server/dal';
import { ApiError } from '../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../server/security-events';
import { commandResultSchema, uuid } from '../../../../../shared/contracts';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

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
    if (context.role !== 'owner' && context.role !== 'admin') {
      throw new ApiError('FORBIDDEN');
    }

    const url = new URL(request.url);
    const rawLimit = url.searchParams.get('limit');
    const limit = rawLimit ? z.number().int().min(1).max(100).parse(Number(rawLimit)) : 50;

    const result = await session.rpc('list_business_invitations', {
      p_business_id: context.businessId,
      p_limit: limit,
    });
    const parsed = z.object({ items: z.array(z.record(z.string(), z.unknown())) }).parse(result);

    return json({ items: parsed.items, nextCursor: null, requestId });
  } catch (error: unknown) {
    const safe =
      error instanceof ApiError
        ? error
        : new ApiError(error instanceof z.ZodError ? 'VALIDATION_ERROR' : 'TEMPORARY_FAILURE');
    try {
      emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe));
    } catch {
      // ignore
    }
    return json({ error: { code: safe.code, message: safe.code }, requestId }, safe.status);
  }
}

const createInvitationSchema = z.strictObject({
  email: z.string().trim().email().max(320),
  role: z.enum(['admin', 'member']),
});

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
    if (context.role !== 'owner' && context.role !== 'admin') {
      throw new ApiError('FORBIDDEN');
    }

    const body = createInvitationSchema.parse(await request.json());
    if (body.role === 'admin' && context.role !== 'owner') {
      throw new ApiError('FORBIDDEN');
    }

    const raw = await session.rpc('create_business_invitation', {
      p_business_id: context.businessId,
      p_input: body,
      p_request_id: requestId,
      p_idempotency_key: key,
    });
    const parsed = commandResultSchema.parse(raw);
    if (!parsed.ok) {
      throw new ApiError(parsed.code);
    }

    const extra: Record<string, string> = parsed.replayed ? { 'X-Idempotency-Replayed': 'true' } : {};
    return json({ data: parsed.data, replayed: parsed.replayed ?? false, requestId }, parsed.replayed ? 200 : 201, extra);
  } catch (error: unknown) {
    const safe =
      error instanceof ApiError
        ? error
        : new ApiError(error instanceof z.ZodError ? 'VALIDATION_ERROR' : 'TEMPORARY_FAILURE');
    try {
      emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe));
    } catch {
      // ignore
    }
    return json({ error: { code: safe.code, message: safe.code }, requestId }, safe.status);
  }
}
