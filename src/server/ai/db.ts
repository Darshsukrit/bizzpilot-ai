import 'server-only';
import { Pool, type PoolClient } from 'pg';
import {
  AiBudgetExceededError,
  AiConflictError,
  AiForbiddenError,
  AiModuleDisabledError,
  AiValidationError,
  AiAuthenticationError,
  AiProviderError,
  type AiOperation,
  type AiReservationResult,
  type AiSettlementResult,
  type AiReleaseResult,
  type AiBudgetVisibility,
} from './types';

let poolInstance: Pool | null = null;

function resolveDatabaseUrl(): string {
  const configured = process.env.BIZPILOT_DATABASE_URL || process.env.DATABASE_URL;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new AiProviderError('DATABASE_URL_NOT_CONFIGURED', 503, 'TEMPORARY_FAILURE', false);
  }
  return 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
}

export function getDatabasePool(): Pool {
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: resolveDatabaseUrl(),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }
  return poolInstance;
}

export async function closeDatabasePool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}

export async function executeAsBizpilotCommand<T>(
  actorUserId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getDatabasePool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE bizpilot_command');
    await client.query(
      `SELECT set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: actorUserId, role: 'authenticated' })]
    );

    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error: unknown) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // rollback error suppressed
    }
    mapAndRethrowDbError(error);
  } finally {
    client.release();
  }
}

function mapAndRethrowDbError(error: unknown): never {
  if (
    error instanceof AiBudgetExceededError ||
    error instanceof AiConflictError ||
    error instanceof AiForbiddenError ||
    error instanceof AiModuleDisabledError ||
    error instanceof AiValidationError ||
    error instanceof AiAuthenticationError ||
    error instanceof AiProviderError
  ) {
    throw error;
  }
  const err = error as { code?: string; message?: string };
  const msg = err.message || '';

  if (msg.includes('AI_BUDGET_EXCEEDED')) {
    throw new AiBudgetExceededError('AI_BUDGET_EXCEEDED');
  }
  if (msg.includes('IDEMPOTENCY_KEY_REUSE')) {
    throw new AiConflictError('IDEMPOTENCY_KEY_REUSE', 'IDEMPOTENCY_KEY_REUSE');
  }
  if (msg.includes('MODULE_DISABLED')) {
    throw new AiModuleDisabledError('MODULE_DISABLED');
  }
  if (msg.includes('FORBIDDEN') || err.code === '42501') {
    throw new AiForbiddenError('FORBIDDEN');
  }
  if (msg.includes('UNAUTHENTICATED')) {
    throw new AiAuthenticationError('UNAUTHENTICATED');
  }
  if (msg.includes('NOT_FOUND')) {
    throw new AiProviderError('NOT_FOUND', 404, 'NOT_FOUND', false);
  }
  if (msg.includes('VALIDATION_ERROR') || err.code?.startsWith('22')) {
    throw new AiValidationError('VALIDATION_ERROR');
  }

  throw new AiProviderError('DATABASE_ERROR', 503, 'TEMPORARY_FAILURE', true);
}

export async function dbReserveAiBudget(
  businessId: string,
  actorUserId: string,
  operation: AiOperation,
  pricingVersion: string,
  maxMicrousd: bigint,
  idempotencyKey: string
): Promise<AiReservationResult> {
  return executeAsBizpilotCommand(actorUserId, async (client) => {
    const res = await client.query(
      `SELECT app_private.reserve_ai_budget($1, $2, $3, $4, $5) AS r`,
      [businessId, operation, pricingVersion, maxMicrousd.toString(), idempotencyKey]
    );
    const row = res.rows[0]?.r;
    return {
      allowed: Boolean(row?.allowed),
      reservationId: String(row?.reservationId),
      status: String(row?.status),
      reservedMicrousd: String(row?.reservedMicrousd),
      warning70Pct: Boolean(row?.warning70Pct),
      replayed: Boolean(row?.replayed),
    };
  });
}

export async function dbSettleAiBudget(
  reservationId: string,
  actorUserId: string,
  model: string,
  tokensIn: number,
  tokensOut: number,
  actualMicrousd: bigint,
  usageEstimated: boolean
): Promise<AiSettlementResult> {
  return executeAsBizpilotCommand(actorUserId, async (client) => {
    const res = await client.query(
      `SELECT app_private.settle_ai_budget($1, $2, $3, $4, $5, $6) AS r`,
      [reservationId, model, tokensIn, tokensOut, actualMicrousd.toString(), usageEstimated]
    );
    const row = res.rows[0]?.r;
    return {
      settled: Boolean(row?.settled),
      status: String(row?.status),
      actualProviderMicrousd: String(row?.actualProviderMicrousd ?? '0'),
      overrunMicrousd: String(row?.overrunMicrousd ?? '0'),
      lateSettlement: Boolean(row?.lateSettlement),
      replayed: Boolean(row?.replayed),
    };
  });
}

export async function dbReleaseAiBudget(
  reservationId: string,
  actorUserId: string
): Promise<AiReleaseResult> {
  return executeAsBizpilotCommand(actorUserId, async (client) => {
    const res = await client.query(
      `SELECT app_private.release_ai_budget($1) AS r`,
      [reservationId]
    );
    const row = res.rows[0]?.r;
    return {
      released: Boolean(row?.released),
      status: String(row?.status),
      replayed: Boolean(row?.replayed),
    };
  });
}

export async function dbMarkAiBudgetAmbiguousTimeout(
  reservationId: string,
  actorUserId: string
): Promise<{ recorded: boolean; status: string; unreconciledLiabilityMicrousd: string; replayed: boolean }> {
  return executeAsBizpilotCommand(actorUserId, async (client) => {
    const res = await client.query(
      `SELECT app_private.mark_ai_budget_ambiguous_timeout($1) AS r`,
      [reservationId]
    );
    const row = res.rows[0]?.r;
    return {
      recorded: Boolean(row?.recorded),
      status: String(row?.status),
      unreconciledLiabilityMicrousd: String(row?.unreconciledLiabilityMicrousd ?? '0'),
      replayed: Boolean(row?.replayed),
    };
  });
}

export async function dbGetAiMonthlyBudget(
  businessId: string,
  actorUserId: string
): Promise<AiBudgetVisibility | null> {
  return executeAsBizpilotCommand(actorUserId, async (client) => {
    const res = await client.query(
      `SELECT data FROM bizpilot_api.projection_rows('ai_monthly_budgets')
       WHERE business_id = $1
         AND (data->>'budgetMonth')::date = date_trunc('month', now() AT TIME ZONE app_private.business_timezone($1))::date
       LIMIT 1`,
      [businessId]
    );
    const data = res.rows[0]?.data;
    if (!data) return null;

    const cap = BigInt(data.capMicrousd ?? '25000000');
    const reserved = BigInt(data.reservedMicrousd ?? '0');
    const settled = BigInt(data.settledMicrousd ?? '0');
    const unreconciled = BigInt(data.unreconciledLiabilityMicrousd ?? '0');
    const used = reserved + settled + unreconciled;
    const remaining = cap > used ? cap - used : 0n;
    const warning = used * 100n >= cap * 70n;
    const hardBlocked = used >= cap;

    return {
      businessId: String(data.businessId),
      budgetMonth: String(data.budgetMonth),
      capMicrousd: cap.toString(),
      reservedMicrousd: reserved.toString(),
      settledMicrousd: settled.toString(),
      unreconciledLiabilityMicrousd: String(data.unreconciledLiabilityMicrousd ?? '0'),
      remainingMicrousd: remaining.toString(),
      warning70Pct: warning,
      hardBlocked,
      pricingVersion: String(data.pricingVersion ?? '2026-11'),
      updatedAt: String(data.updatedAt ?? new Date().toISOString()),
    };
  });
}
