import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import {
  getBudgetVisibility,
  AI_CONSTANTS,
  AiBudgetExceededError,
  AiConflictError,
  AiProviderError,
  AiValidationError,
  type AiProvider,
  type LlmRequest,
  type LlmResponse,
  type EmbeddingRequest,
  type EmbeddingResponse,
} from '../../src/server/ai';
import { executeAiCompletion, executeAiEmbedding } from '../../src/server/ai/budget-engine';
import { dbReserveAiBudget, dbSettleAiBudget } from '../../src/server/ai/db';
import { OpenAIAdapter } from '../../src/server/ai/openai-adapter';
import { GET as getBudgetRoute } from '../../src/app/api/businesses/[businessId]/ai/budget/route';
import { contextSchema } from '../../src/shared/contracts';
import { ApiError } from '../../src/server/errors';

const DB_CONFIG = {
  host: '127.0.0.1',
  port: 54322,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
};

async function withDb<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client(DB_CONFIG);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

class MockAiProvider implements AiProvider {
  public callsCount = 0;
  public delayMs = 0;
  public lastLlmRequest?: LlmRequest;
  public lastEmbeddingRequest?: EmbeddingRequest;

  public mockLlmResponse?: LlmResponse;
  public mockLlmError?: Error;

  public mockEmbeddingResponse?: EmbeddingResponse;
  public mockEmbeddingError?: Error;

  async generateCompletion(req: LlmRequest): Promise<LlmResponse> {
    this.callsCount++;
    this.lastLlmRequest = req;

    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs));
    }

    if (this.mockLlmError) {
      throw this.mockLlmError;
    }

    return (
      this.mockLlmResponse ?? {
        content: 'Default mock completion',
        tokensIn: 50,
        tokensOut: 25,
        actualMicrousd: 23n,
        model: AI_CONSTANTS.PRIMARY_CHAT_MODEL,
        usageEstimated: false,
      }
    );
  }

  async generateEmbedding(req: EmbeddingRequest): Promise<EmbeddingResponse> {
    this.callsCount++;
    this.lastEmbeddingRequest = req;

    if (this.mockEmbeddingError) {
      throw this.mockEmbeddingError;
    }

    return (
      this.mockEmbeddingResponse ?? {
        embedding: new Array(AI_CONSTANTS.EMBEDDING_DIMENSIONS).fill(0.01),
        tokensIn: 20,
        actualMicrousd: 1n,
        model: AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL,
        usageEstimated: false,
      }
    );
  }
}

test('WS-2 AI BUDGET & OPENAI ADAPTERS — 27 ADVERSARIAL TESTS', async (t) => {
  const ownerId = randomUUID();
  const memberId = randomUUID();
  const foreignOwnerId = randomUUID();
  const bizId = randomUUID();
  const foreignBizId = randomUUID();

  // Setup test users, business, memberships, and modules
  await withDb(async (c) => {
    await c.query('begin');
    for (const [uid, email] of [
      [ownerId, `ws2-owner-${ownerId.slice(0, 8)}@bizpilot.local`],
      [memberId, `ws2-member-${memberId.slice(0, 8)}@bizpilot.local`],
      [foreignOwnerId, `ws2-foreign-${foreignOwnerId.slice(0, 8)}@bizpilot.local`],
    ] as const) {
      await c.query(
        `insert into auth.users (id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
         values ($1, $2, 'authenticated', 'authenticated', now(), '{}', '{}', now(), now())`,
        [uid, email]
      );
    }
    await c.query(
      `insert into app_private.businesses (id, name, template, created_by) values ($1, 'WS2 Biz', 'service', $2), ($3, 'WS2 Foreign Biz', 'service', $4)`,
      [bizId, ownerId, foreignBizId, foreignOwnerId]
    );
    await c.query(
      `insert into app_private.business_memberships (business_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($4, $5, 'owner')`,
      [bizId, ownerId, memberId, foreignBizId, foreignOwnerId]
    );
    await c.query(
      `insert into app_private.business_settings (business_id, timezone) values ($1, 'Asia/Kolkata'), ($2, 'Asia/Kolkata')`,
      [bizId, foreignBizId]
    );
    await c.query(
      `insert into app_private.business_modules (business_id, module_key, enabled)
       values ($1, 'ai', true), ($2, 'ai', true)`,
      [bizId, foreignBizId]
    );
    await c.query('commit');
  });

  const prevOpenAiKey = process.env.BIZPILOT_OPENAI_API_KEY;
  t.after(async () => {
    if (prevOpenAiKey === undefined) delete process.env.BIZPILOT_OPENAI_API_KEY;
    else process.env.BIZPILOT_OPENAI_API_KEY = prevOpenAiKey;
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`alter table app_private.ai_usage_events disable trigger immutable_ai_usage_events`);
      await c.query(`delete from app_private.attention_items where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_usage_events where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_usage_reservations where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_monthly_budgets where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`alter table app_private.ai_usage_events enable trigger immutable_ai_usage_events`);
      await c.query(`delete from app_private.business_modules where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.business_settings where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.business_memberships where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.businesses where id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from auth.users where id in ($1, $2, $3)`, [ownerId, memberId, foreignOwnerId]);
      await c.query('commit');
    });
  });

  // 1. Successful LLM request and settlement
  await t.test('1. Successful LLM request and settlement', async () => {
    const mock = new MockAiProvider();
    mock.mockLlmResponse = {
      content: 'Financial summary result',
      tokensIn: 100,
      tokensOut: 50,
      actualMicrousd: 45n,
      model: 'gpt-5-mini',
      usageEstimated: false,
    };

    const res = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 10000n,
      },
      { prompt: 'Summarize expenses', maxOutputTokens: 200 }
    );

    assert.equal(res.response.content, 'Financial summary result');
    assert.equal(res.reservation.status, 'active');
    assert.equal(res.settlement.settled, true);
    assert.equal(res.settlement.status, 'settled');
    assert.equal(res.settlement.actualProviderMicrousd, '45');
    assert.equal(mock.callsCount, 1);
  });

  // 2. Successful embedding request and settlement
  await t.test('2. Successful embedding request and settlement', async () => {
    const mock = new MockAiProvider();
    const res = await executeAiEmbedding(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'memory_embed',
        idempotencyKey: randomUUID(),
        maxMicrousd: 500n,
      },
      { input: 'Invoice payment policy' }
    );

    assert.equal(res.response.embedding.length, AI_CONSTANTS.EMBEDDING_DIMENSIONS);
    assert.equal(res.settlement.settled, true);
    assert.equal(res.settlement.status, 'settled');
    assert.equal(mock.callsCount, 1);
  });

  // 3. Provider failure and reservation release
  await t.test('3. Provider failure and reservation release', async () => {
    const mock = new MockAiProvider();
    mock.mockLlmError = new AiProviderError('500 Internal Server Error', 502, 'AI_PROVIDER_ERROR', true);

    const key = randomUUID();
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: key,
            maxMicrousd: 5000n,
          },
          { prompt: 'Failing prompt' }
        ),
      /500 Internal Server Error/
    );

    // Verify reservation was released in database
    const dbRes = await withDb(async (c) => {
      const r = await c.query(
        `select status, reserved_microusd from app_private.ai_usage_reservations
         where business_id = $1 and idempotency_key = $2`,
        [bizId, key]
      );
      return r.rows[0];
    });
    assert.equal(dbRes?.status, 'released');
  });

  // 4. Provider timeout records unreconciled liability (does not blindly release as $0)
  await t.test('4. Provider timeout records unreconciled liability without releasing as zero cost', async () => {
    const mock = new MockAiProvider();
    mock.mockLlmError = new AiProviderError('OpenAI request timed out', 504, 'AI_TIMEOUT', false);

    const key = randomUUID();
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: key,
            maxMicrousd: 5000n,
          },
          { prompt: 'Hanging prompt' }
        ),
      (err: unknown) => err instanceof AiProviderError && err.status === 504 && err.code === 'AI_TIMEOUT'
    );

    const dbState = await withDb(async (c) => {
      const res = await c.query(
        `select status from app_private.ai_usage_reservations where business_id = $1 and idempotency_key = $2`,
        [bizId, key]
      );
      const bgt = await c.query(
        `select reserved_microusd, unreconciled_liability_microusd from app_private.ai_monthly_budgets where business_id = $1`,
        [bizId]
      );
      const att = await c.query(
        `select kind, status from app_private.attention_items where business_id = $1 and kind = 'ai_budget_unreconciled_timeout'`,
        [bizId]
      );
      return { res: res.rows[0], bgt: bgt.rows[0], att: att.rows[0] };
    });
    assert.equal(dbState.res?.status, 'expired');
    assert.equal(dbState.bgt?.reserved_microusd, '0');
    assert.equal(dbState.bgt?.unreconciled_liability_microusd, '5000');
    assert.equal(dbState.att?.kind, 'ai_budget_unreconciled_timeout');
    assert.equal(dbState.att?.status, 'open');

    // Reset unreconciled_liability_microusd for subsequent tests
    await withDb((c) =>
      c.query(`update app_private.ai_monthly_budgets set unreconciled_liability_microusd = 0 where business_id = $1`, [bizId])
    );
  });

  // 5. Budget exhaustion -> HTTP 429 AI_BUDGET_EXCEEDED
  await t.test('5. Budget exhaustion -> HTTP 429 AI_BUDGET_EXCEEDED (zero provider calls)', async () => {
    const mock = new MockAiProvider();

    // Artificially max out settled_microusd to cap_microusd (25,000,000)
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = cap_microusd, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });

    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: randomUUID(),
            maxMicrousd: 1000n,
          },
          { prompt: 'Exhausted budget prompt' }
        ),
      (err: unknown) => err instanceof AiBudgetExceededError && err.status === 429
    );

    // Verify zero outbound provider calls occurred
    assert.equal(mock.callsCount, 0);

    // Restore settled_microusd to 0 for subsequent tests
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 0, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });
  });

  // 6. Concurrent requests competing for remaining budget
  await t.test('6. Concurrent requests competing for remaining budget', async () => {
    // Set settled_microusd so only 150,000 remains of 25,000,000
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = cap_microusd - 150000, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });

    const mock = new MockAiProvider();
    mock.delayMs = 100; // Hold active reservation so concurrent request collides
    const req1 = executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 100000n,
      },
      { prompt: 'Concurrent request 1' }
    );
    const req2 = executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 100000n,
      },
      { prompt: 'Concurrent request 2' }
    );

    const results = await Promise.allSettled([req1, req2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(
      rejected[0]?.status === 'rejected' &&
        (rejected[0].reason instanceof AiBudgetExceededError ||
          (rejected[0].reason as Error).message.includes('AI_BUDGET_EXCEEDED'))
    );

    // Reset budget for next tests
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 0, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });
  });

  // 7. Duplicate request / idempotency behavior
  await t.test('7. Duplicate request / idempotency behavior', async () => {
    const key = randomUUID();
    const mock = new MockAiProvider();

    const first = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: key,
        maxMicrousd: 5000n,
      },
      { prompt: 'Idempotency test prompt' }
    );
    assert.equal(first.settlement.settled, true);

    // Replay with identical key
    const replay = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: key,
        maxMicrousd: 5000n,
      },
      { prompt: 'Idempotency test prompt' }
    );
    assert.equal(replay.reservation.replayed, true);
    assert.equal(replay.reservation.reservationId, first.reservation.reservationId);
    assert.equal(mock.callsCount, 1); // Second call didn't invoke provider
  });

  // 8. Retry without double charging
  await t.test('8. Retry without double charging', async () => {
    const key = randomUUID();
    const mock = new MockAiProvider();
    mock.mockLlmResponse = {
      content: 'Settled once',
      tokensIn: 10,
      tokensOut: 10,
      actualMicrousd: 8n,
      model: 'gpt-5-mini',
      usageEstimated: false,
    };

    const first = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: key,
        maxMicrousd: 1000n,
      },
      { prompt: 'No double charging' }
    );
    assert.equal(first.settlement.settled, true);

    const settledBefore = await withDb(async (c) => {
      const r = await c.query(`select settled_microusd from app_private.ai_monthly_budgets where business_id = $1`, [bizId]);
      return BigInt(r.rows[0].settled_microusd);
    });

    const replay = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: key,
        maxMicrousd: 1000n,
      },
      { prompt: 'No double charging' }
    );
    assert.equal(replay.settlement.replayed, true);

    const settledAfter = await withDb(async (c) => {
      const r = await c.query(`select settled_microusd from app_private.ai_monthly_budgets where business_id = $1`, [bizId]);
      return BigInt(r.rows[0].settled_microusd);
    });

    assert.equal(settledAfter, settledBefore);
  });

  // 9. Expired reservation and late settlement
  await t.test('9. Expired reservation and late settlement', async () => {
    const key = randomUUID();

    // 1. Reserve under owner identity
    const resRow = await withDb(async (c) => {
      await c.query('begin');
      await c.query('set local role bizpilot_command');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: ownerId, role: 'authenticated' }),
      ]);
      const r = await c.query(
        `select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 20000, $2) as r`,
        [bizId, key]
      );
      await c.query('commit');
      return r.rows[0].r;
    });
    const resId = resRow.reservationId as string;

    // 2. Force reservation to expire in DB and trigger reaper via a new reservation
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_usage_reservations
         set created_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute'
         where id = $1`,
        [resId]
      );
    });

    // A subsequent reservation triggers the reaper to reap expired active reservations
    const reaperKey = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query('set local role bizpilot_command');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: ownerId, role: 'authenticated' }),
      ]);
      await c.query(
        `select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2) as r`,
        [bizId, reaperKey]
      );
      await c.query('commit');
    });

    // 3. Late settlement executes (unclamped late settlement)
    const settleRow = await withDb(async (c) => {
      await c.query('begin');
      await c.query('set local role bizpilot_command');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: ownerId, role: 'authenticated' }),
      ]);
      const r = await c.query(
        `select app_private.settle_ai_budget($1, 'gpt-5-mini', 50, 50, 25000, false) as r`,
        [resId]
      );
      await c.query('commit');
      return r.rows[0].r;
    });

    assert.equal(settleRow.status, 'settled_late');
    assert.equal(settleRow.lateSettlement, true);
    assert.equal(settleRow.actualProviderMicrousd, '25000');
  });

  // 10. Actual cost exceeding reservation
  await t.test('10. Actual cost exceeding reservation (unclamped recording)', async () => {
    const mock = new MockAiProvider();
    // Reserved 1,000, actual 5,000
    mock.mockLlmResponse = {
      content: 'Large cost response',
      tokensIn: 500,
      tokensOut: 200,
      actualMicrousd: 5000n,
      model: 'gpt-5-mini',
      usageEstimated: false,
    };

    const res = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 1000n,
      },
      { prompt: 'Exceed reservation cost' }
    );

    assert.equal(res.settlement.actualProviderMicrousd, '5000');
    assert.equal(res.settlement.overrunMicrousd, '4000');
  });

  // 11. Overrun > 25% -> attention item
  await t.test('11. Overrun > 25% creates attention item', async () => {
    const mock = new MockAiProvider();
    // Reserved 10,000, actual 20,000 (overrun = 10,000 > 25% of 10,000 = 2,500)
    mock.mockLlmResponse = {
      content: 'High overrun response',
      tokensIn: 1000,
      tokensOut: 500,
      actualMicrousd: 20000n,
      model: 'gpt-5-mini',
      usageEstimated: false,
    };

    const res = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 10000n,
      },
      { prompt: 'Trigger attention item' }
    );

    assert.equal(res.settlement.actualProviderMicrousd, '20000');

    // Check that attention_item was created in DB
    const attItem = await withDb(async (c) => {
      const r = await c.query(
        `select * from app_private.attention_items
         where business_id = $1 and source_type = 'ai_budget'
         order by created_at desc limit 1`,
        [bizId]
      );
      return r.rows[0];
    });

    assert.ok(attItem);
    assert.equal(attItem.source_type, 'ai_budget');
    assert.equal(attItem.kind, 'ai_budget_overrun_25');
  });

  // 12. 70% warning threshold
  await t.test('12. 70% warning threshold', async () => {
    // Set settled_microusd to 17,500,000 (exactly 70% of 25,000,000)
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 17500000, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });

    const mock = new MockAiProvider();
    const res = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: ownerId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 5000n,
      },
      { prompt: 'Warning threshold prompt' }
    );

    assert.equal(res.warning70Pct, true);

    // Reset budget
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 0, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });
  });

  // 13. Calendar-month rollover
  await t.test('13. Calendar-month rollover preserves prior month boundary', async () => {
    const priorKey = randomUUID();

    // Insert prior month reservation (2026-10-01)
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(
        `insert into app_private.ai_monthly_budgets (business_id, budget_month, pricing_version, settled_microusd)
         values ($1, '2026-10-01', '2026-10', 50000)
         on conflict do nothing`,
        [bizId]
      );
      await c.query(
        `insert into app_private.ai_usage_reservations (
           business_id, budget_month, actor_user_id, idempotency_key, operation, pricing_version, reserved_microusd, status, created_at, expires_at
         ) values (
           $1, '2026-10-01', $2, $3, 'assistant_chat', '2026-10', 5000, 'settled', now() - interval '31 days', now() - interval '30 days'
         )`,
        [bizId, ownerId, priorKey]
      );
      await c.query('commit');
    });

    // Replay prior month key under reserve_ai_budget
    const replayRes = await withDb(async (c) => {
      await c.query('begin');
      await c.query('set local role bizpilot_command');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: ownerId, role: 'authenticated' }),
      ]);
      const r = await c.query(
        `select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-10', 5000, $2) as r`,
        [bizId, priorKey]
      );
      await c.query('commit');
      return r.rows[0].r;
    });

    assert.equal(replayRes.replayed, true);
    assert.equal(replayRes.allowed, false); // settled status
  });

  // 14. Tenant isolation
  await t.test('14. Tenant isolation: cross-tenant access denied', async () => {
    // Foreign user creates a reservation in foreignBizId
    const foreignKey = randomUUID();
    const foreignRes = await withDb(async (c) => {
      await c.query('begin');
      await c.query('set local role bizpilot_command');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: foreignOwnerId, role: 'authenticated' }),
      ]);
      const r = await c.query(
        `select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 5000, $2) as r`,
        [foreignBizId, foreignKey]
      );
      await c.query('commit');
      return r.rows[0].r;
    });
    const foreignResId = foreignRes.reservationId as string;

    // Owner of bizId attempts to settle or release foreignBizId's reservation
    // Setting actor to ownerId
    await assert.rejects(
      () =>
        withDb(async (c) => {
          await c.query('begin');
          await c.query('set local role bizpilot_command');
          await c.query(`select set_config('request.jwt.claims', $1, true)`, [
            JSON.stringify({ sub: ownerId, role: 'authenticated' }),
          ]);
          await c.query(
            `select app_private.settle_ai_budget($1, 'gpt-5-mini', 10, 10, 10, false)`,
            [foreignResId]
          );
        }),
      /NOT_FOUND/
    );
  });

  // 15. Member permissions / unauthorized access
  await t.test('15. Member permissions & budget visibility restrictions', async () => {
    // Member CAN execute assistant completion
    const mock = new MockAiProvider();
    const memberCompletion = await executeAiCompletion(
      mock,
      {
        businessId: bizId,
        actorUserId: memberId,
        operation: 'assistant_chat',
        idempotencyKey: randomUUID(),
        maxMicrousd: 2000n,
      },
      { prompt: 'Member request' }
    );
    assert.equal(memberCompletion.settlement.settled, true);

    // Member CANNOT view budget ledger
    const memberVisibility = await getBudgetVisibility(bizId, memberId);
    // Under RLS, projection_ai_monthly_budgets returns 0 rows for member
    assert.equal(memberVisibility, null);

    // Owner CAN view budget ledger
    const ownerVisibility = await getBudgetVisibility(bizId, ownerId);
    assert.ok(ownerVisibility);
    assert.equal(ownerVisibility.businessId, bizId);
    assert.equal(ownerVisibility.capMicrousd, AI_CONSTANTS.MONTHLY_CAP_MICROUSD.toString());
  });

  // 16. Provider errors and malformed responses
  await t.test('16. Provider errors and malformed responses release reservation', async () => {
    const mock = new MockAiProvider();
    mock.mockLlmError = new AiProviderError('Malformed JSON payload', 502, 'AI_INVALID_RESPONSE', false);

    const key = randomUUID();
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: key,
            maxMicrousd: 5000n,
          },
          { prompt: 'Malformed response test' }
        ),
      /Malformed JSON payload/
    );

    const dbRes = await withDb(async (c) => {
      const r = await c.query(
        `select status from app_private.ai_usage_reservations where business_id = $1 and idempotency_key = $2`,
        [bizId, key]
      );
      return r.rows[0];
    });
    assert.equal(dbRes?.status, 'released');
  });

  // 17. Strict output-token enforcement
  await t.test('17. Strict output-token enforcement', async () => {
    // Testing OpenAIAdapter token bounds
    let capturedBody: { max_output_tokens?: number } | undefined;
    const customFetch: typeof fetch = async (_url, init) => {
      capturedBody = JSON.parse(init?.body as string) as { max_output_tokens?: number };
      return new Response(
        JSON.stringify({
          output: [{ type: 'message', content: [{ type: 'text', text: 'Bounded response' }] }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const adapter = new OpenAIAdapter(customFetch);
    process.env.BIZPILOT_OPENAI_API_KEY = 'test-token-key';

    // Request with 99999 tokens should be capped at 4096
    await adapter.generateCompletion({
      prompt: 'Check max tokens',
      maxOutputTokens: 99999,
    });
    assert.equal(capturedBody?.max_output_tokens, AI_CONSTANTS.MAX_OUTPUT_TOKENS_LIMIT);

    // Request with 0 tokens should be clamped to 1
    await adapter.generateCompletion({
      prompt: 'Check min tokens',
      maxOutputTokens: 0,
    });
    assert.equal(capturedBody?.max_output_tokens, 1);
  });

  // 18. No outbound provider calls when budget exhausted
  await t.test('18. No outbound provider calls when budget exhausted', async () => {
    const mock = new MockAiProvider();

    // Set budget to 100% capacity
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = cap_microusd, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });

    // Both completion and embedding must fail at DB reservation without invoking provider
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: randomUUID(),
            maxMicrousd: 1000n,
          },
          { prompt: 'No call prompt' }
        ),
      (err: unknown) => err instanceof AiBudgetExceededError && err.status === 429
    );

    await assert.rejects(
      () =>
        executeAiEmbedding(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'memory_embed',
            idempotencyKey: randomUUID(),
            maxMicrousd: 1000n,
          },
          { input: 'No call embedding' }
        ),
      (err: unknown) => err instanceof AiBudgetExceededError && err.status === 429
    );

    // Provider was never invoked
    assert.equal(mock.callsCount, 0);

    // Reset budget
    await withDb(async (c) => {
      await c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 0, reserved_microusd = 0
         where business_id = $1`,
        [bizId]
      );
    });
  });

  // 19. OpenAIAdapter real Responses API output_text & reasoning-item parsing + generateEmbedding
  await t.test('19. OpenAIAdapter parses multi-item Responses API output_text and 1536-dim embeddings', async () => {
    process.env.BIZPILOT_OPENAI_API_KEY = 'test-key-19';
    const llmFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: 'completed',
          output: [
            { type: 'reasoning', id: 'rs_1', summary: [] },
            {
              type: 'message',
              content: [
                { type: 'output_text', text: 'Hello ' },
                { type: 'output_text', text: 'world!' },
              ],
            },
          ],
          usage: { input_tokens: 100, output_tokens: 50 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const llmAdapter = new OpenAIAdapter(llmFetch);
    const llmRes = await llmAdapter.generateCompletion({ prompt: 'Hi' });
    assert.equal(llmRes.content, 'Hello world!');
    assert.equal(llmRes.actualMicrousd, 125n);
    assert.equal(llmRes.usageEstimated, false);

    const vector = new Array(1536).fill(0.02);
    const embedFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: [{ embedding: vector }],
          usage: { prompt_tokens: 100, total_tokens: 100 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const embedAdapter = new OpenAIAdapter(embedFetch);
    const embedRes = await embedAdapter.generateEmbedding({ input: 'Embed me' });
    assert.equal(embedRes.embedding.length, 1536);
    assert.equal(embedRes.actualMicrousd, 2n);
    assert.equal(embedRes.usageEstimated, false);
  });

  // 20. OpenAIAdapter retries, fail-fast TimeoutError, malformed JSON, missing API key, token validation
  await t.test('20. OpenAIAdapter handles retries, fail-fast TimeoutError, malformed JSON, missing key & invalid tokens', async () => {
    // Missing API key -> 503 AI_CONFIG_ERROR
    const savedKey = process.env.BIZPILOT_OPENAI_API_KEY;
    const savedFallback = process.env.OPENAI_API_KEY;
    delete process.env.BIZPILOT_OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    await assert.rejects(
      () => new OpenAIAdapter(async () => new Response('{}')).generateCompletion({ prompt: 'No key' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 503 && err.code === 'AI_CONFIG_ERROR'
    );
    process.env.BIZPILOT_OPENAI_API_KEY = savedKey ?? 'test-key-20';
    if (savedFallback !== undefined) process.env.OPENAI_API_KEY = savedFallback;

    // TimeoutError fails fast (1 attempt, zero retries)
    let timeoutAttempts = 0;
    const timeoutAdapter = new OpenAIAdapter(async () => {
      timeoutAttempts++;
      throw new DOMException('The operation timed out', 'TimeoutError');
    });
    await assert.rejects(
      () => timeoutAdapter.generateCompletion({ prompt: 'Timeout test' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 504 && err.code === 'AI_TIMEOUT'
    );
    assert.equal(timeoutAttempts, 1);

    // Malformed JSON fails fast (1 attempt, 502 AI_INVALID_RESPONSE)
    let badJsonAttempts = 0;
    const badJsonAdapter = new OpenAIAdapter(async () => {
      badJsonAttempts++;
      return new Response('{bad-json', { status: 200 });
    });
    await assert.rejects(
      () => badJsonAdapter.generateCompletion({ prompt: 'Malformed JSON' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 502 && err.code === 'AI_INVALID_RESPONSE'
    );
    assert.equal(badJsonAttempts, 1);

    // 503 retries up to MAX_RETRIES + 1 attempts then succeeds
    let retryAttempts = 0;
    const retryAdapter = new OpenAIAdapter(async () => {
      retryAttempts++;
      if (retryAttempts < 2) {
        return new Response('{"error":{"code":"server_error"}}', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          output_text: 'Recovered',
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200 }
      );
    });
    const recovered = await retryAdapter.generateCompletion({ prompt: 'Retry test' });
    assert.equal(recovered.content, 'Recovered');
    assert.equal(retryAttempts, 2);

    // NaN maxOutputTokens rejected with AiValidationError
    await assert.rejects(
      () => retryAdapter.generateCompletion({ prompt: 'NaN tokens', maxOutputTokens: Number.NaN }),
      (err: unknown) => err instanceof AiValidationError
    );

    // Wrong embedding dimensions rejected
    await assert.rejects(
      () => retryAdapter.generateEmbedding({ input: 'Bad dims', dimensions: 512 }),
      (err: unknown) => err instanceof AiValidationError
    );
  });

  // 21. OpenAIAdapter omitted usage deterministic fallback estimation
  await t.test('21. OpenAIAdapter omitted usage triggers deterministic fallback estimation', async () => {
    process.env.BIZPILOT_OPENAI_API_KEY = 'test-key-21';
    const adapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          output_text: 'No usage metadata',
        }),
        { status: 200 }
      )
    );
    const res = await adapter.generateCompletion({ prompt: '12345678', maxOutputTokens: 100 });
    assert.equal(res.usageEstimated, true);
    assert.equal(res.tokensIn, 2); // ceil(8 / 4)
    assert.equal(res.tokensOut, 100);
    assert.equal(res.actualMicrousd, 201n); // ceil(2*250/1000)=1 + ceil(100*2000/1000)=200
  });

  // 22. In-flight active replay rejects with 409 COMMAND_IN_PROGRESS (no duplicate provider call)
  await t.test('22. In-flight replay (replayed && active) blocks duplicate provider call with 409', async () => {
    const key = randomUUID();
    const res1 = await dbReserveAiBudget(bizId, ownerId, 'assistant_chat', '2026-11-v2', 5000n, key);
    assert.equal(res1.status, 'active');

    const mock = new MockAiProvider();
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: key,
            maxMicrousd: 5000n,
          },
          { prompt: 'Duplicate in-flight' }
        ),
      (err: unknown) => err instanceof AiConflictError && err.status === 409 && err.code === 'COMMAND_IN_PROGRESS'
    );
    assert.equal(mock.callsCount, 0);

    // Clean up reservation via settle
    await dbSettleAiBudget(res1.reservationId, ownerId, 'gpt-5-mini', 10, 5, 5n, false);
  });

  // 23. Replay payloads include warning70Pct & settle financial fields
  await t.test('23. Replay payloads preserve warning70Pct and settle financial fields', async () => {
    await withDb((c) =>
      c.query(`update app_private.ai_monthly_budgets set settled_microusd = 17500000, reserved_microusd = 0 where business_id = $1`, [bizId])
    );

    const key = randomUUID();
    const firstRes = await dbReserveAiBudget(bizId, ownerId, 'assistant_chat', '2026-11', 10000n, key);
    assert.equal(firstRes.warning70Pct, true);

    const replayRes = await dbReserveAiBudget(bizId, ownerId, 'assistant_chat', '2026-11', 10000n, key);
    assert.equal(replayRes.replayed, true);
    assert.equal(replayRes.warning70Pct, true);

    const firstSettle = await dbSettleAiBudget(firstRes.reservationId, ownerId, 'gpt-5-mini', 100, 50, 20000n, false);
    assert.equal(firstSettle.actualProviderMicrousd, '20000');
    assert.equal(firstSettle.overrunMicrousd, '10000');

    const replaySettle = await dbSettleAiBudget(firstRes.reservationId, ownerId, 'gpt-5-mini', 100, 50, 20000n, false);
    assert.equal(replaySettle.replayed, true);
    assert.equal(replaySettle.actualProviderMicrousd, '20000');
    assert.equal(replaySettle.overrunMicrousd, '10000');
    assert.equal(replaySettle.lateSettlement, false);

    await withDb((c) =>
      c.query(`update app_private.ai_monthly_budgets set settled_microusd = 0, reserved_microusd = 0 where business_id = $1`, [bizId])
    );
  });

  // 24. dbGetAiMonthlyBudget ignores stale prior-month rows
  await t.test('24. getBudgetVisibility ignores stale prior-month rows when current month has no row', async () => {
    const staleBizId = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(
        `insert into app_private.businesses (id, name, template, created_by) values ($1, 'Stale Biz', 'service', $2)`,
        [staleBizId, ownerId]
      );
      await c.query(
        `insert into app_private.business_memberships (business_id, user_id, role) values ($1, $2, 'owner')`,
        [staleBizId, ownerId]
      );
      await c.query(
        `insert into app_private.business_settings (business_id, timezone) values ($1, 'Asia/Kolkata')`,
        [staleBizId]
      );
      await c.query(
        `insert into app_private.business_modules (business_id, module_key, enabled) values ($1, 'ai', true)`,
        [staleBizId]
      );
      await c.query(
        `insert into app_private.ai_monthly_budgets (business_id, budget_month, pricing_version, settled_microusd)
         values ($1, '2026-10-01', '2026-10', 25000000)`,
        [staleBizId]
      );
      await c.query('commit');
    });

    try {
      const visibility = await getBudgetVisibility(staleBizId, ownerId);
      assert.equal(visibility, null);
    } finally {
      await withDb(async (c) => {
        await c.query('begin');
        await c.query(`delete from app_private.ai_monthly_budgets where business_id = $1`, [staleBizId]);
        await c.query(`delete from app_private.business_modules where business_id = $1`, [staleBizId]);
        await c.query(`delete from app_private.business_settings where business_id = $1`, [staleBizId]);
        await c.query(`delete from app_private.business_memberships where business_id = $1`, [staleBizId]);
        await c.query(`delete from app_private.businesses where id = $1`, [staleBizId]);
        await c.query('commit');
      });
    }
  });

  // 25. GET /api/businesses/[businessId]/ai/budget route handler + contextSchema + ApiError 429
  await t.test('25. Budget HTTP route enforces 400/401/403/200, no-store headers, contextSchema ai module & ApiError 429', async () => {
    // Verify contextSchema accepts 'ai' alongside Stage 1 modules and ApiError maps AI_BUDGET_EXCEEDED -> 429
    const parsedCtx = contextSchema.parse({
      userId: ownerId,
      businessId: bizId,
      role: 'owner',
      modules: ['contacts', 'expenses', 'retail', 'service', 'ai'],
    });
    assert.ok(parsedCtx.modules.includes('ai'));
    assert.equal(new ApiError('AI_BUDGET_EXCEEDED').status, 429);

    // Route handler unauthenticated -> 401
    const unauthRes = await getBudgetRoute(
      new Request(`http://127.0.0.1:3000/api/businesses/${bizId}/ai/budget`),
      { params: Promise.resolve({ businessId: bizId }) }
    );
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.headers.get('cache-control'), 'no-store');
    assert.equal(unauthRes.headers.get('x-content-type-options'), 'nosniff');

    // Create real Supabase Auth users via local GoTrue to test full route handler (fail loudly if env missing)
    const supabaseUrl = process.env.BIZPILOT_SUPABASE_URL || 'http://127.0.0.1:54321';
    const publishableKey = process.env.BIZPILOT_SUPABASE_PUBLISHABLE_KEY || '';
    assert.ok(publishableKey.startsWith('sb_publishable_'), 'BIZPILOT_SUPABASE_PUBLISHABLE_KEY must be set via --env-file=.env.local');
    {
      const ownerEmail = `ws2-http-owner-${randomUUID().slice(0, 8)}@bizpilot.local`;
      const memberEmail = `ws2-http-member-${randomUUID().slice(0, 8)}@bizpilot.local`;
      const pass = 'TestPass!12345';

      const signUp = async (email: string) => {
        const res = await fetch(`${supabaseUrl}/auth/v1/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: publishableKey },
          body: JSON.stringify({ email, password: pass }),
        });
        const body = (await res.json()) as { user?: { id: string }; access_token?: string };
        return { userId: body.user?.id ?? '', token: body.access_token ?? '' };
      };

      const httpOwner = await signUp(ownerEmail);
      const httpMember = await signUp(memberEmail);
      assert.ok(httpOwner.userId && httpOwner.token);
      assert.ok(httpMember.userId && httpMember.token);

      await withDb(async (c) => {
        await c.query(
          `insert into app_private.business_memberships (business_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')`,
          [bizId, httpOwner.userId, httpMember.userId]
        );
      });

      try {
        // Invalid UUID -> 400 VALIDATION_ERROR
        const badUuidRes = await getBudgetRoute(
          new Request(`http://127.0.0.1:3000/api/businesses/not-a-uuid/ai/budget`, {
            headers: { Authorization: `Bearer ${httpOwner.token}` },
          }),
          { params: Promise.resolve({ businessId: 'not-a-uuid' }) }
        );
        assert.equal(badUuidRes.status, 400);

        // Member -> 403 FORBIDDEN
        const memberRes = await getBudgetRoute(
          new Request(`http://127.0.0.1:3000/api/businesses/${bizId}/ai/budget`, {
            headers: { Authorization: `Bearer ${httpMember.token}` },
          }),
          { params: Promise.resolve({ businessId: bizId }) }
        );
        assert.equal(memberRes.status, 403);

        // Owner with 'ai' enabled -> 200
        const ownerRes = await getBudgetRoute(
          new Request(`http://127.0.0.1:3000/api/businesses/${bizId}/ai/budget`, {
            headers: { Authorization: `Bearer ${httpOwner.token}` },
          }),
          { params: Promise.resolve({ businessId: bizId }) }
        );
        assert.equal(ownerRes.status, 200);
        const ownerJson = (await ownerRes.json()) as { data?: { businessId?: string; capMicrousd?: string } };
        assert.equal(ownerJson.data?.businessId, bizId);
        assert.equal(ownerJson.data?.capMicrousd, '25000000');

        // Disable 'ai' module -> 403 MODULE_DISABLED
        await withDb((c) =>
          c.query(`update app_private.business_modules set enabled = false where business_id = $1 and module_key = 'ai'`, [bizId])
        );
        const disabledRes = await getBudgetRoute(
          new Request(`http://127.0.0.1:3000/api/businesses/${bizId}/ai/budget`, {
            headers: { Authorization: `Bearer ${httpOwner.token}` },
          }),
          { params: Promise.resolve({ businessId: bizId }) }
        );
        assert.equal(disabledRes.status, 403);
        const disabledJson = (await disabledRes.json()) as { error?: { code?: string } };
        assert.equal(disabledJson.error?.code, 'MODULE_DISABLED');
      } finally {
        await withDb(async (c) => {
          await c.query(`update app_private.business_modules set enabled = true where business_id = $1 and module_key = 'ai'`, [bizId]);
          await c.query(`delete from app_private.business_memberships where business_id = $1 and user_id in ($2, $3)`, [bizId, httpOwner.userId, httpMember.userId]);
          await c.query(`delete from auth.users where id in ($1, $2)`, [httpOwner.userId, httpMember.userId]);
        });
      }
    }
  });

  // 26. Adversarial Responses API status & content guards (incomplete, failed, empty, whitespace, valid)
  await t.test('26. OpenAIAdapter rejects incomplete, failed, empty & whitespace-only responses and accepts valid completed responses', async () => {
    process.env.BIZPILOT_OPENAI_API_KEY = 'test-key-26';

    // 1) status: 'incomplete' even with partial output_text -> 502 AI_INCOMPLETE_RESPONSE
    const incompleteAdapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          status: 'incomplete',
          incomplete_details: { reason: 'max_output_tokens' },
          output_text: 'Truncated partial answer...',
          usage: { input_tokens: 20, output_tokens: 100 },
        }),
        { status: 200 }
      )
    );
    await assert.rejects(
      () => incompleteAdapter.generateCompletion({ prompt: 'Incomplete test' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 502 && err.code === 'AI_INCOMPLETE_RESPONSE'
    );

    // 2) status: 'failed' -> 502 AI_INVALID_RESPONSE
    const failedAdapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          status: 'failed',
          output_text: 'Should not be accepted',
        }),
        { status: 200 }
      )
    );
    await assert.rejects(
      () => failedAdapter.generateCompletion({ prompt: 'Failed test' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 502 && err.code === 'AI_INVALID_RESPONSE'
    );

    // 3) empty "" response -> 502 AI_INVALID_RESPONSE
    const emptyAdapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: '' }] }],
          usage: { input_tokens: 10, output_tokens: 0 },
        }),
        { status: 200 }
      )
    );
    await assert.rejects(
      () => emptyAdapter.generateCompletion({ prompt: 'Empty test' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 502 && err.code === 'AI_INVALID_RESPONSE'
    );

    // 4) whitespace-only "   \n\t " response -> 502 AI_INVALID_RESPONSE
    const whitespaceAdapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          status: 'completed',
          output_text: '   \n\t  ',
          usage: { input_tokens: 10, output_tokens: 2 },
        }),
        { status: 200 }
      )
    );
    await assert.rejects(
      () => whitespaceAdapter.generateCompletion({ prompt: 'Whitespace test' }),
      (err: unknown) => err instanceof AiProviderError && err.status === 502 && err.code === 'AI_INVALID_RESPONSE'
    );

    // 5) valid completed response -> succeeds
    const validAdapter = new OpenAIAdapter(async () =>
      new Response(
        JSON.stringify({
          status: 'completed',
          output: [
            { type: 'reasoning', id: 'rs_26', summary: [] },
            { type: 'message', content: [{ type: 'output_text', text: 'Complete answer.' }] },
          ],
          usage: { input_tokens: 50, output_tokens: 10 },
        }),
        { status: 200 }
      )
    );
    const validRes = await validAdapter.generateCompletion({ prompt: 'Valid test' });
    assert.equal(validRes.content, 'Complete answer.');
  });

  // 27. Ambiguous timeout unreconciled liability counts toward cap & visibility
  await t.test('27. Unreconciled timeout liability counts toward budget cap and visibility remainingMicrousd', async () => {
    await withDb((c) =>
      c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 24990000, reserved_microusd = 0, unreconciled_liability_microusd = 0
         where business_id = $1`,
        [bizId]
      )
    );

    const mock = new MockAiProvider();
    mock.mockLlmError = new AiProviderError('OpenAI request timed out', 504, 'AI_TIMEOUT', false);

    // Timeout consumes 8,000 micro-USD into unreconciled_liability_microusd (leaving only 2,000 of 25,000,000)
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: randomUUID(),
            maxMicrousd: 8000n,
          },
          { prompt: 'Timeout consuming remaining cap' }
        ),
      (err: unknown) => err instanceof AiProviderError && err.code === 'AI_TIMEOUT'
    );

    const visibility = await getBudgetVisibility(bizId, ownerId);
    assert.equal(visibility?.unreconciledLiabilityMicrousd, '8000');
    assert.equal(visibility?.remainingMicrousd, '2000');
    assert.equal(visibility?.warning70Pct, true);

    // Next request for 5,000 must fail with 429 AI_BUDGET_EXCEEDED because unreconciled_liability counts toward cap
    mock.mockLlmError = undefined;
    mock.callsCount = 0;
    await assert.rejects(
      () =>
        executeAiCompletion(
          mock,
          {
            businessId: bizId,
            actorUserId: ownerId,
            operation: 'assistant_chat',
            idempotencyKey: randomUUID(),
            maxMicrousd: 5000n,
          },
          { prompt: 'Should be blocked by unreconciled liability' }
        ),
      (err: unknown) => err instanceof AiBudgetExceededError && err.status === 429
    );
    assert.equal(mock.callsCount, 0);

    await withDb((c) =>
      c.query(
        `update app_private.ai_monthly_budgets
         set settled_microusd = 0, reserved_microusd = 0, unreconciled_liability_microusd = 0
         where business_id = $1`,
        [bizId]
      )
    );
  });
});
