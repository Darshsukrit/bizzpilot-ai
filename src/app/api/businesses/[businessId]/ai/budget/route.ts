import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../server/session';
import { resolveContext } from '../../../../../../server/dal';
import { uuid } from '../../../../../../shared/contracts';
import { getBudgetVisibility, AI_CONSTANTS } from '../../../../../../server/ai';

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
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

    // Only Owner and Admin may view budget ledger
    if (context.role !== 'owner' && context.role !== 'admin') {
      return json({ error: { code: 'FORBIDDEN', message: 'FORBIDDEN' }, requestId }, 403);
    }

    // AI module check
    if (!context.modules.includes('ai')) {
      return json({ error: { code: 'MODULE_DISABLED', message: 'MODULE_DISABLED' }, requestId }, 403);
    }

    const budget = await getBudgetVisibility(businessId, session.userId);
    if (!budget) {
      const currentMonth = new Date().toISOString().slice(0, 7) + '-01';
      return json({
        data: {
          businessId,
          budgetMonth: currentMonth,
          capMicrousd: AI_CONSTANTS.MONTHLY_CAP_MICROUSD.toString(),
          reservedMicrousd: '0',
          settledMicrousd: '0',
          unreconciledLiabilityMicrousd: '0',
          remainingMicrousd: AI_CONSTANTS.MONTHLY_CAP_MICROUSD.toString(),
          warning70Pct: false,
          hardBlocked: false,
          pricingVersion: AI_CONSTANTS.DEFAULT_PRICING_VERSION,
          updatedAt: new Date().toISOString(),
        },
        requestId,
      });
    }

    return json({ data: budget, requestId });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return json({ error: { code: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR' }, requestId }, 400);
    }
    const err = error as { code?: string; status?: number; message?: string };
    const code = err.code || 'TEMPORARY_FAILURE';
    const status = err.status || 500;
    return json({ error: { code, message: code }, requestId }, status);
  }
}
