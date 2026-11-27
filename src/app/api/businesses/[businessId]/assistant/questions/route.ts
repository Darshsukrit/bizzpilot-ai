import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../server/session';
import { resolveContext } from '../../../../../../server/dal';
import { ApiError } from '../../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../../server/security-events';
import { uuid } from '../../../../../../shared/contracts';
import { answerAssistantQuestion } from '../../../../../../server/ai/assistant';

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

const questionSchema = z.strictObject({
  question: z.string().trim().min(1).max(8000),
  conversationId: uuid.optional(),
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
    if (!context.modules.includes('ai')) {
      throw new ApiError('MODULE_DISABLED');
    }

    const body = questionSchema.parse(await request.json());
    const result = await answerAssistantQuestion({
      session,
      context,
      question: body.question,
      conversationId: body.conversationId,
      requestId,
      idempotencyKey: key,
    });

    return json(
      { data: result.data, warning70Pct: result.warning70Pct, requestId },
      200
    );
  } catch (error: unknown) {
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
}
