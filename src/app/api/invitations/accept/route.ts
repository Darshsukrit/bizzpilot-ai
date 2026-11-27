import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../server/session';
import { ApiError } from '../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../server/security-events';
import { commandResultSchema } from '../../../../shared/contracts';

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

const acceptSchema = z.strictObject({
  token: z.string().trim().min(16).max(200),
});

export async function POST(request: Request): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    if (!session.emailVerified) {
      throw new ApiError('FORBIDDEN');
    }
    const body = acceptSchema.parse(await request.json());
    const raw = await session.rpc('accept_business_invitation', { p_token: body.token });
    const parsed = commandResultSchema.parse(raw);
    if (!parsed.ok) {
      throw new ApiError(parsed.code);
    }
    return json({ data: parsed.data, requestId }, 200);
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
