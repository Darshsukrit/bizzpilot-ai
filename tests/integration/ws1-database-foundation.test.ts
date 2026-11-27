import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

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

async function asRole<T>(
  role: 'authenticated' | 'anon' | 'bizpilot_command' | 'bizpilot_budget',
  userId: string | null,
  fn: (client: Client) => Promise<T>
): Promise<T> {
  return withDb(async (client) => {
    await client.query('begin');
    try {
      await client.query(`set local role ${role}`);
      if (userId) {
        await client.query(
          `select set_config('request.jwt.claims', $1, true)`,
          [JSON.stringify({ sub: userId, role: 'authenticated' })]
        );
      } else {
        await client.query(`select set_config('request.jwt.claims', '', true)`);
      }
      const res = await fn(client);
      await client.query('commit');
      return res;
    } catch (err) {
      await client.query('rollback');
      throw err;
    }
  });
}

test('WS-1 DATABASE FOUNDATION — SCHEMA, FORCE RLS, ISOLATION & ATOMIC AI BUDGET', async (t) => {
  const ownerId = randomUUID();
  const memberId = randomUUID();
  const memberBId = randomUUID();
  const foreignUserId = randomUUID();
  const bizId = randomUUID();
  const foreignBizId = randomUUID();

  // Setup isolated test identities and businesses
  await withDb(async (c) => {
    await c.query('begin');
    for (const [uid, email] of [
      [ownerId, `ws1-owner-${ownerId.slice(0, 8)}@bizpilot.local`],
      [memberId, `ws1-member-${memberId.slice(0, 8)}@bizpilot.local`],
      [memberBId, `ws1-memberb-${memberBId.slice(0, 8)}@bizpilot.local`],
      [foreignUserId, `ws1-foreign-${foreignUserId.slice(0, 8)}@bizpilot.local`],
    ] as const) {
      await c.query(
        `insert into auth.users (id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
         values ($1, $2, 'authenticated', 'authenticated', now(), '{}', '{}', now(), now())`,
        [uid, email]
      );
    }
    await c.query(
      `insert into app_private.businesses (id, name, template, created_by) values ($1, 'WS1 Biz', 'service', $2), ($3, 'Foreign Biz', 'service', $4)`,
      [bizId, ownerId, foreignBizId, foreignUserId]
    );
    await c.query(
      `insert into app_private.business_memberships (business_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'member'), ($5, $6, 'owner')`,
      [bizId, ownerId, memberId, memberBId, foreignBizId, foreignUserId]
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

  t.after(async () => {
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`alter table app_private.ai_usage_events disable trigger immutable_ai_usage_events`);
      await c.query(`alter table app_private.messages disable trigger immutable_messages`);
      await c.query(`delete from app_private.attention_items where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_usage_events where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_usage_reservations where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.ai_monthly_budgets where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.messages where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.conversations where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.memory_items where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`alter table app_private.invoices disable trigger immutable_history`);
      await c.query(`delete from app_private.invoices where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`alter table app_private.invoices enable trigger immutable_history`);
      await c.query(`delete from app_private.products where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.contacts where business_id in ($1, $2)`, [bizId, foreignBizId]);

      await c.query(`delete from app_private.business_modules where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.business_settings where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.business_memberships where business_id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from app_private.businesses where id in ($1, $2)`, [bizId, foreignBizId]);
      await c.query(`delete from auth.users where id in ($1, $2, $3, $4)`, [ownerId, memberId, memberBId, foreignUserId]);
      await c.query(`alter table app_private.ai_usage_events enable trigger immutable_ai_usage_events`);
      await c.query(`alter table app_private.messages enable trigger immutable_messages`);
      await c.query('commit');
    });
  });

  await t.test('1. Migration objects, pgvector(1536), FORCE RLS & authorized O-04 schema/roles', async () => {
    await withDb(async (c) => {
      const ext = await c.query(`select extname from pg_extension where extname = 'vector'`);
      assert.equal(ext.rows.length, 1, 'pgvector installed');

      const o4Tables = await c.query(
        `select tablename from pg_tables where schemaname = 'app_private'
         and tablename in ('documents','document_chunks','document_jobs','worker_audit_events','worker_request_nonces','worker_rate_limits','worker_drain_locks')`
      );
      assert.equal(o4Tables.rows.length, 7, 'All 7 authorized O-04 tables exist');

      const o4Roles = await c.query(
        `select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('bizpilot_worker','bizpilot_worker_session','bizpilot_drain_session','bizpilot_storage_worker')`
      );
      assert.equal(o4Roles.rows.length, 4, 'All 4 least-privilege O-04 worker roles exist');
      for (const role of o4Roles.rows as Array<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>) {
        assert.equal(role.rolsuper, false, `${role.rolname} must not be superuser`);
        assert.equal(role.rolbypassrls, false, `${role.rolname} must not bypass RLS`);
      }

      const forced = await c.query(
        `select relname, relrowsecurity, relforcerowsecurity from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'app_private'
           and c.relname in ('ai_monthly_budgets','ai_usage_reservations','ai_usage_events','conversations','messages','memory_items','attention_items')`
      );
      assert.equal(forced.rows.length, 7);
      for (const r of forced.rows) {
        assert.equal(r.relrowsecurity, true, `${r.relname} RLS enabled`);
        assert.equal(r.relforcerowsecurity, true, `${r.relname} FORCE RLS enabled`);
      }
    });
  });

  await t.test('2. Privilege boundaries: authenticated cannot read app_private or call budget RPCs directly', async () => {
    await assert.rejects(
      () => asRole('authenticated', ownerId, (c) => c.query(`select * from app_private.ai_monthly_budgets`)),
      /permission denied/
    );
    await assert.rejects(
      () => asRole('authenticated', ownerId, (c) => c.query(`select * from bizpilot_api.ai_usage_reservations`)),
      /does not exist|permission denied/
    );
    await assert.rejects(
      () =>
        asRole('authenticated', ownerId, (c) =>
          c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', 'v1', 1000, $2)`, [bizId, randomUUID()])
        ),
      /permission denied/
    );
  });

  await t.test('3. Cross-tenant & Member RLS isolation on budgets, conversations, messages, memory_items', async () => {
    // Seed conversation, message, and business memory via bizpilot_command
    const convId = randomUUID();
    const memBizId = randomUUID();
    await asRole('bizpilot_command', ownerId, async (c) => {
      await c.query(
        `insert into app_private.conversations (id, business_id, owner_user_id, title) values ($1, $2, $3, 'Owner Private Chat')`,
        [convId, bizId, ownerId]
      );
      await c.query(
        `insert into app_private.messages (business_id, conversation_id, role, content) values ($1, $2, 'user', 'Secret owner question')`,
        [bizId, convId]
      );
      const vec = `[${Array(1536).fill(0.01).join(',')}]`;
      await c.query(
        `insert into app_private.memory_items (id, business_id, owner_user_id, created_by, scope, category, status, provenance, content, normalized_key, embedding, embedding_model)
         values ($1, $2, null, $3, 'business', 'decision', 'active', 'business_admin_confirmed', 'Net 30 terms', 'net_30_terms', $4::extensions.vector(1536), 'text-embedding-3-small')`,
        [memBizId, bizId, ownerId, vec]
      );
    });

    // Member can read active business memory via projection, NOT owner's private conversation or messages
    const memRows = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where business_id = $1`, [bizId])
    );
    assert.equal(memRows.rows.length, 1);

    const convRows = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.conversations where business_id = $1`, [bizId])
    );
    assert.equal(convRows.rows.length, 0, 'Member cannot see Owner private conversation');

    const msgRows = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.messages where business_id = $1`, [bizId])
    );
    assert.equal(msgRows.rows.length, 0, 'Member cannot see Owner private messages');

    // Member CANNOT hijack active business memory into scope='user' via UPDATE
    const hijackRes = await asRole('bizpilot_command', memberId, (c) =>
      c.query(
        `update app_private.memory_items set scope = 'user', owner_user_id = $1 where id = $2`,
        [memberId, memBizId]
      )
    );
    assert.equal(hijackRes.rowCount, 0, 'Member cannot update business-scoped memory');

    // Foreign user sees zero rows across all WS-1 views
    const foreignMem = await asRole('authenticated', foreignUserId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where business_id = $1`, [bizId])
    );
    assert.equal(foreignMem.rows.length, 0, 'Foreign user sees zero memories');
  });

  await t.test('4. Atomic AI budget: reserve, idempotency, concurrency cap, unclamped overrun, late settlement & release', async () => {
    const key1 = randomUUID();
    const res1 = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 200000, $2) as r`, [bizId, key1])
    );
    assert.equal(res1.rows[0].r.allowed, true);
    assert.equal(res1.rows[0].r.replayed, false);
    const reservationId1 = res1.rows[0].r.reservationId as string;

    // Idempotent replay returns same reservationId without double-reserving
    const replay1 = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 200000, $2) as r`, [bizId, key1])
    );
    assert.equal(replay1.rows[0].r.replayed, true);
    assert.equal(replay1.rows[0].r.reservationId, reservationId1);

    // Unclamped settlement exceeding reservation by >25% (reserved 200k, actual 500k)
    const settle1 = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(
        `select app_private.settle_ai_budget($1, 'gpt-5-mini', 1000, 500, 500000, false) as r`,
        [reservationId1]
      )
    );
    assert.equal(settle1.rows[0].r.settled, true);
    assert.equal(settle1.rows[0].r.actualProviderMicrousd, '500000', '100% actual cost recorded without clamping');
    assert.equal(settle1.rows[0].r.overrunMicrousd, '300000');
    assert.equal(settle1.rows[0].r.lateSettlement, false);

    // Duplicate settlement is an idempotent no-op
    const settleDup = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(
        `select app_private.settle_ai_budget($1, 'gpt-5-mini', 1000, 500, 500000, false) as r`,
        [reservationId1]
      )
    );
    assert.equal(settleDup.rows[0].r.replayed, true);

    // Overrun >25% created an ai_budget attention_item visible to Owner, NOT Member
    const ownerAtt = await asRole('authenticated', ownerId, (c) =>
      c.query(`select data from bizpilot_api.attention_items where business_id = $1`, [bizId])
    );
    assert.equal(ownerAtt.rows.length, 1);
    assert.equal(ownerAtt.rows[0].data.kind, 'ai_budget_overrun_25');

    const memberAtt = await asRole('authenticated', memberId, (c) =>
      c.query(`select data from bizpilot_api.attention_items where business_id = $1`, [bizId])
    );
    assert.equal(memberAtt.rows.length, 0, 'Member cannot see ai_budget attention items');

    // Member cannot read ai_monthly_budgets or ai_usage_events via projection_rows
    const memberBudgets = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.ai_monthly_budgets where business_id = $1`, [bizId])
    );
    assert.equal(memberBudgets.rows.length, 0, 'Member cannot read ai_monthly_budgets');

    // Reservation expiry + reaper + late settlement
    const key2 = randomUUID();
    const res2 = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 100000, $2) as r`, [bizId, key2])
    );
    const reservationId2 = res2.rows[0].r.reservationId as string;

    // Force expiry in DB, then trigger reaper via a new reservation
    await withDb(async (c) => {
      await c.query(`update app_private.ai_usage_reservations set created_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' where id = $1`, [reservationId2]);
    });

    const key3 = randomUUID();
    const res3 = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 50000, $2) as r`, [bizId, key3])
    );
    const reservationId3 = res3.rows[0].r.reservationId as string;

    // Release reservation 3
    const rel3 = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.release_ai_budget($1) as r`, [reservationId3])
    );
    assert.equal(rel3.rows[0].r.released, true);

    // Late settlement on reaped reservation 2 must record settled_late without decrementing reserved_microusd
    const late2 = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 200, 100, 120000, false) as r`, [reservationId2])
    );
    assert.equal(late2.rows[0].r.status, 'settled_late');
    assert.equal(late2.rows[0].r.lateSettlement, true);

    // Verify exact monthly budget totals: settled = 500000 + 120000 = 620000, reserved = 0
    const budgetRow = await asRole('authenticated', ownerId, (c) =>
      c.query(`select data from bizpilot_api.ai_monthly_budgets where business_id = $1`, [bizId])
    );
    assert.equal(budgetRow.rows[0].data.settledMicrousd, '620000');
    assert.equal(budgetRow.rows[0].data.reservedMicrousd, '0');

    // Concurrent reservation test at near-cap ($24.90 settled -> $24,900,000)
    await withDb(async (c) => {
      await c.query(`update app_private.ai_monthly_budgets set settled_microusd = 24900000 where business_id = $1`, [bizId]);
    });

    const [c1, c2] = await Promise.allSettled([
      asRole('bizpilot_command', ownerId, (c) =>
        c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 80000, $2) as r`, [bizId, randomUUID()])
      ),
      asRole('bizpilot_command', memberId, (c) =>
        c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 80000, $2) as r`, [bizId, randomUUID()])
      ),
    ]);
    const fulfilled = [c1, c2].filter((r) => r.status === 'fulfilled');
    const rejected = [c1, c2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Exactly one concurrent near-cap reservation succeeds');
    assert.equal(rejected.length, 1, 'Second concurrent near-cap reservation fails with AI_BUDGET_EXCEEDED');
    assert.match(String((rejected[0] as PromiseRejectedResult).reason), /AI_BUDGET_EXCEEDED/);
  });

  await t.test('5. Additional security boundaries: cross-actor settle/release denial, projection_rows denial, pending_confirmation hidden', async () => {
    const key = randomUUID();
    const res = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'memory_embed', '2026-11', 5000, $2) as r`, [bizId, key])
    );
    const resId = res.rows[0].r.reservationId as string;

    // Cross-actor settle and release must fail with NOT_FOUND
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberId, (c) =>
          c.query(`select app_private.settle_ai_budget($1, 'text-embedding-3-small', 100, 0, 1000, false)`, [resId])
        ),
      /NOT_FOUND/
    );
    await assert.rejects(
      () => asRole('bizpilot_command', memberId, (c) => c.query(`select app_private.release_ai_budget($1)`, [resId])),
      /NOT_FOUND/
    );

    // Owner releases cleanly
    const rel = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.release_ai_budget($1) as r`, [resId])
    );
    assert.equal(rel.rows[0].r.released, true);

    // projection_rows('ai_usage_reservations') must fail with NOT_FOUND
    await assert.rejects(
      () =>
        asRole('authenticated', ownerId, (c) =>
          c.query(`select * from bizpilot_api.projection_rows('ai_usage_reservations')`)
        ),
      /NOT_FOUND/
    );

    // pending_confirmation business memory is visible to Owner, hidden from Member
    const pendingId = randomUUID();
    await asRole('bizpilot_command', ownerId, (c) =>
      c.query(
        `insert into app_private.memory_items (id, business_id, owner_user_id, created_by, scope, category, status, provenance, content, normalized_key)
         values ($1, $2, null, $3, 'business', 'preference', 'pending_confirmation', 'system_derived_candidate', 'Unconfirmed note', 'unconfirmed_note')`,
        [pendingId, bizId, ownerId]
      )
    );
    const ownerMem = await asRole('authenticated', ownerId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where id = $1`, [pendingId])
    );
    assert.equal(ownerMem.rows.length, 1);

    const memberMem = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where id = $1`, [pendingId])
    );
    assert.equal(memberMem.rows.length, 0, 'Member cannot read pending_confirmation business memory');
  });

  await t.test('6. Adversarial integrity: validate_attention_source NOT_FOUND, Member invoice attention blocked, memory NULL/supersedes_id blocked', async () => {
    // 6a. Non-existent/foreign source_id in attention_items raises NOT_FOUND (not 42501 permission denied)
    await assert.rejects(
      () =>
        asRole('bizpilot_command', ownerId, (c) =>
          c.query(
            `insert into app_private.attention_items (business_id, source_type, source_id, kind, condition_fingerprint, title)
             values ($1, 'invoice', $2, 'overdue_invoice', 'fp-1', 'Bad invoice')`,
            [bizId, randomUUID()]
          )
        ),
      /NOT_FOUND/
    );

    // 6b. Member cannot insert/update product or invoice attention_items
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberId, (c) =>
          c.query(
            `insert into app_private.attention_items (business_id, source_type, source_id, kind, condition_fingerprint, title)
             values ($1, 'product', $2, 'low_stock', 'fp-2', 'Member attempt')`,
            [bizId, randomUUID()]
          )
        ),
      /row-level security|NOT_FOUND/
    );

    // 6c. Active memory_items with NULL content rejected by CHECK
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberId, (c) =>
          c.query(
            `insert into app_private.memory_items (business_id, owner_user_id, created_by, scope, category, status, provenance, content, normalized_key)
             values ($1, $2, $2, 'user', 'preference', 'active', 'user_explicit', null, 'non_null_key')`,
            [bizId, memberId]
          )
        ),
      /memory_items_tombstone_check/
    );

    // 6d. Cross-scope supersedes_id (Member user-scope trying to supersede Owner business-scope memory) rejected with NOT_FOUND
    const bizMem = await asRole('authenticated', ownerId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where business_id = $1 and data->>'scope' = 'business' limit 1`, [bizId])
    );
    const targetBizMemId = bizMem.rows[0].id as string;
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberId, (c) =>
          c.query(
            `insert into app_private.memory_items (business_id, owner_user_id, created_by, supersedes_id, scope, category, status, provenance, content)
             values ($1, $2, $2, $3, 'user', 'preference', 'active', 'user_explicit', 'Hijack attempt')`,
            [bizId, memberId, targetBizMemId]
          )
        ),
      /NOT_FOUND/
    );

    // 6e. Embedding omitted from projection_memory_items & Member A cannot see Member B conversation
    const convBId = randomUUID();
    await asRole('bizpilot_command', memberBId, (c) =>
      c.query(`insert into app_private.conversations (id, business_id, owner_user_id, title) values ($1, $2, $3, 'Member B Private')`, [convBId, bizId, memberBId])
    );
    const memberASeesB = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.conversations where id = $1`, [convBId])
    );
    assert.equal(memberASeesB.rows.length, 0, 'Member A cannot see Member B conversation');

    const projMem = await asRole('authenticated', ownerId, (c) =>
      c.query(`select data from bizpilot_api.memory_items where id = $1`, [targetBizMemId])
    );
    assert.equal(projMem.rows[0].data.embedding, undefined, 'Embedding omitted from projection');
  });

  await t.test('7. Adversarial budget: IDEMPOTENCY_KEY_REUSE, mid-flight deactivation/disable, released->settled_late, bigint overflow & immutability', async () => {
    await withDb(async (c) => {
      await c.query(`update app_private.ai_monthly_budgets set settled_microusd = 0, reserved_microusd = 0 where business_id = $1`, [bizId]);
    });
    // 7a. IDEMPOTENCY_KEY_REUSE on mismatched p_max_microusd
    const dupKey = randomUUID();
    await asRole('bizpilot_command', memberBId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2)`, [bizId, dupKey])
    );
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberBId, (c) =>
          c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 12000, $2)`, [bizId, dupKey])
        ),
      /IDEMPOTENCY_KEY_REUSE/
    );

    // 7b. Mid-flight Member deactivation still allows settle_ai_budget (never loses cost), while new reserve fails FORBIDDEN
    const resDeact = await asRole('bizpilot_command', memberBId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2) as r`, [bizId, randomUUID()])
    );
    const deactResId = resDeact.rows[0].r.reservationId as string;

    await withDb(async (c) => {
      await c.query(`update app_private.business_memberships set status = 'inactive' where business_id = $1 and user_id = $2`, [bizId, memberBId]);
    });

    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberBId, (c) =>
          c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2)`, [bizId, randomUUID()])
        ),
      /FORBIDDEN/
    );

    const settledAfterDeact = await asRole('bizpilot_command', memberBId, (c) =>
      c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 10, 10, 15000, false) as r`, [deactResId])
    );
    assert.equal(settledAfterDeact.rows[0].r.settled, true, 'Deactivated member in-flight call settles cleanly');

    // Reactivate memberBId for cleanup consistency
    await withDb(async (c) => {
      await c.query(`update app_private.business_memberships set status = 'active' where business_id = $1 and user_id = $2`, [bizId, memberBId]);
    });

    // 7c. Settlement after premature release with p_actual_microusd > 0 records settled_late
    const resRel = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2) as r`, [bizId, randomUUID()])
    );
    const relResId = resRel.rows[0].r.reservationId as string;
    await asRole('bizpilot_command', memberId, (c) => c.query(`select app_private.release_ai_budget($1)`, [relResId]));
    const lateAfterRel = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 50, 20, 8000, false) as r`, [relResId])
    );
    assert.equal(lateAfterRel.rows[0].r.status, 'settled_late');
    assert.equal(lateAfterRel.rows[0].r.actualProviderMicrousd, '8000');

    // 7d. Mid-flight 'ai' module disable still allows settle_ai_budget; new reserve fails MODULE_DISABLED
    const resDis = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2) as r`, [bizId, randomUUID()])
    );
    const disResId = resDis.rows[0].r.reservationId as string;
    await withDb(async (c) => {
      await c.query(`update app_private.business_modules set enabled = false where business_id = $1 and module_key = 'ai'`, [bizId]);
    });
    await assert.rejects(
      () =>
        asRole('bizpilot_command', memberId, (c) =>
          c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2)`, [bizId, randomUUID()])
        ),
      /MODULE_DISABLED/
    );
    const settleDis = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 10, 5, 0, false) as r`, [disResId])
    );
    assert.equal(settleDis.rows[0].r.settled, true, 'p_actual_microusd = 0 settles cleanly even when ai disabled');

    // 7e. Bigint overflow guard rejects absurd p_actual_microusd (> 1e12) with VALIDATION_ERROR
    await assert.rejects(
      () =>
        asRole('bizpilot_command', ownerId, (c) =>
          c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 10, 5, 9000000000000000000, false)`, [disResId])
        ),
      /VALIDATION_ERROR/
    );

    // 7f. Immutability trigger blocks DELETE on ai_usage_events & messages
    await assert.rejects(
      () => withDb((c) => c.query(`delete from app_private.ai_usage_events where business_id = $1`, [bizId])),
      /IMMUTABLE_RECORD/
    );
    await assert.rejects(
      () => withDb((c) => c.query(`delete from app_private.messages where business_id = $1`, [bizId])),
      /IMMUTABLE_RECORD/
    );
  });

  await t.test('8. Stage 1 module compatibility & anon denial across all 6 WS-1 views', async () => {
    for (const view of ['conversations', 'messages', 'memory_items', 'attention_items', 'ai_monthly_budgets', 'ai_usage_events']) {
      await assert.rejects(
        () => asRole('anon', null, (c) => c.query(`select * from bizpilot_api.${view}`)),
        /permission denied/
      );
      const foreignRows = await asRole('authenticated', foreignUserId, (c) =>
        c.query(`select id from bizpilot_api.${view} where business_id = $1`, [bizId])
      );
      assert.equal(foreignRows.rows.length, 0, `Foreign user sees 0 rows in ${view}`);
    }

    // workspace_command creates exact 4 Stage 1 modules, configure_business_module upserts 'ai', guard_config rejects non-empty 'ai' config, update_business_membership blocks owner
    const s1BizId = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`set local role bizpilot_command`);
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ownerId, role: 'authenticated' })]);
      await c.query(
        `select app_private.workspace_command('create_business_workspace', $1, $2::jsonb)`,
        [s1BizId, JSON.stringify({ name: 'Stage1 Compat Biz', template: 'service', currency: 'INR', timezone: 'Asia/Kolkata' })]
      );
      const mods = await c.query(`select module_key from app_private.business_modules where business_id = $1 order by module_key`, [s1BizId]);
      assert.deepEqual(mods.rows.map((r) => r.module_key), ['contacts', 'expenses', 'retail', 'service']);

      // configure_business_module upserts 'ai' with empty config
      await c.query(
        `select app_private.workspace_command('configure_business_module', $1, $2::jsonb)`,
        [s1BizId, JSON.stringify({ moduleKey: 'ai', enabled: true, config: {}, expectedVersion: 1 })]
      );
      // guard_config rejects non-empty config on 'ai'
      await c.query('savepoint sp_guard');
      await assert.rejects(
        () =>
          c.query(
            `select app_private.workspace_command('configure_business_module', $1, $2::jsonb)`,
            [s1BizId, JSON.stringify({ moduleKey: 'ai', enabled: true, config: { lowStockThreshold: 5 }, expectedVersion: 2 })]
          ),
        /VALIDATION_ERROR/
      );
      await c.query('rollback to savepoint sp_guard');
      // update_business_membership rejects role='owner' with FORBIDDEN
      await assert.rejects(
        () =>
          c.query(
            `select app_private.workspace_command('update_business_membership', $1, $2::jsonb)`,
            [s1BizId, JSON.stringify({ userId: ownerId, role: 'owner', status: 'active', expectedVersion: 1 })]
          ),
        /FORBIDDEN/
      );
      await c.query('rollback');
    });

    // bizpilot_command has zero access to ai_usage_reservations; memory_items_embedding_pair_check & per-call ceiling enforced
    await assert.rejects(
      () => asRole('bizpilot_command', ownerId, (c) => c.query(`select * from app_private.ai_usage_reservations`)),
      /permission denied/
    );
    await assert.rejects(
      () =>
        withDb((c) =>
          c.query(
            `insert into app_private.memory_items (business_id, owner_user_id, created_by, scope, category, status, provenance, content, embedding_model)
             values ($1, $2, $2, 'user', 'preference', 'active', 'user_explicit', 'Missing vec', 'text-embedding-3-small')`,
            [bizId, memberId]
          )
        ),
      /memory_items_embedding_pair_check/
    );
    await assert.rejects(
      () =>
        asRole('bizpilot_command', ownerId, (c) =>
          c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 250001, $2)`, [bizId, randomUUID()])
        ),
      /VALIDATION_ERROR/
    );
  });

  await t.test('9. Closure adversarial suite: cross-midnight rollover, attention ON CONFLICT & invoice, Member A/B messages & user memory, ai_usage_events denial, UPDATE immutability', async () => {
    // 9a. Cross-midnight / monthly rollover idempotency: prior-month reservation replayed in current month returns original without creating/mutating new month
    const rolloverKey = randomUUID();
    const priorMonth = '2026-10-01';
    const priorResId = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(
        `insert into app_private.ai_monthly_budgets (business_id, budget_month, cap_microusd, reserved_microusd, settled_microusd, pricing_version)
         values ($1, $2, 25000000, 15000, 0, '2026-10') on conflict (business_id, budget_month) do nothing`,
        [bizId, priorMonth]
      );
      await c.query(
        `insert into app_private.ai_usage_reservations (id, business_id, budget_month, actor_user_id, idempotency_key, operation, pricing_version, reserved_microusd, status, expires_at)
         values ($1, $2, $3, $4, $5, 'assistant_chat', '2026-10', 15000, 'active', now() + interval '5 minutes')`,
        [priorResId, bizId, priorMonth, ownerId, rolloverKey]
      );
      await c.query('commit');
    });
    // Ensure 'ai' is enabled for bizId before reserve_ai_budget
    await withDb((c) => c.query(`update app_private.business_modules set enabled = true where business_id = $1 and module_key = 'ai'`, [bizId]));
    const replayRollover = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-10', 15000, $2) as r`, [bizId, rolloverKey])
    );
    assert.equal(replayRollover.rows[0].r.replayed, true);
    assert.equal(replayRollover.rows[0].r.reservationId, priorResId);

    // 9b. attention_items ON CONFLICT deduplication increments version & keeps 1 open row; Member denied invoice read & product update
    const budgetRow = await withDb((c) =>
      c.query(`select id from app_private.ai_monthly_budgets where business_id = $1 and budget_month = '2026-11-01'`, [bizId])
    );
    const budgetId = budgetRow.rows[0].id as string;
    const beforeVer = await withDb((c) =>
      c.query(`select version from app_private.attention_items where business_id = $1 and source_type = 'ai_budget' and source_id = $2 and kind = 'ai_budget_overrun_25'`, [bizId, budgetId])
    );
    const v0 = beforeVer.rows[0].version as number;
    const dupRes = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.reserve_ai_budget($1, 'assistant_chat', '2026-11', 10000, $2) as r`, [bizId, randomUUID()])
    );
    await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`select app_private.settle_ai_budget($1, 'gpt-5-mini', 10, 10, 20000, false)`, [dupRes.rows[0].r.reservationId])
    );
    const afterVer = await withDb((c) =>
      c.query(`select count(*)::int cnt, max(version)::int ver from app_private.attention_items where business_id = $1 and source_type = 'ai_budget' and source_id = $2 and kind = 'ai_budget_overrun_25' and status <> 'resolved'`, [bizId, budgetId])
    );
    assert.equal(afterVer.rows[0].cnt, 1, 'ON CONFLICT keeps single open attention_item');
    assert.equal(afterVer.rows[0].ver, v0 + 1, 'ON CONFLICT increments version');

    // Member cannot read invoice attention_items or update product attention_items
    const invId = randomUUID();
    const clientId = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`insert into app_private.business_modules (business_id, module_key, enabled) values ($1, 'service', true), ($1, 'retail', true) on conflict (business_id, module_key) do update set enabled = true`, [bizId]);
      await c.query(`insert into app_private.contacts (id, business_id, name, roles) values ($1, $2, 'Attn Client', array['client'])`, [clientId, bizId]);
      await c.query(`insert into app_private.invoices (id, business_id, client_id, client_snapshot, actor_user_id, invoice_number, issued_at, due_date, currency, subtotal, discount, total, status) values ($1, $2, $3, '{"name":"Attn Client"}'::jsonb, $4, 'INV-ATT-001', now(), '2026-12-31', 'INR', 100.00, 0.00, 100.00, 'issued')`, [invId, bizId, clientId, ownerId]);
      await c.query(`insert into app_private.attention_items (business_id, source_type, source_id, kind, condition_fingerprint, title) values ($1, 'invoice', $2, 'overdue_invoice', 'fp-inv', 'Overdue #1')`, [bizId, invId]);
      await c.query('commit');
    });
    // Positive control: owner can read the invoice attention_item (confirms insert succeeded)
    const ownerInvAtt = await asRole('authenticated', ownerId, (c) =>
      c.query(`select id from bizpilot_api.attention_items where business_id = $1 and data->>'sourceType' = 'invoice'`, [bizId])
    );
    assert.ok(ownerInvAtt.rows.length >= 1, 'Owner can read invoice attention_items (confirms row inserted)');
    // Denial: member sees 0 rows
    const memberInvAtt = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.attention_items where business_id = $1 and data->>'sourceType' = 'invoice'`, [bizId])
    );
    assert.equal(memberInvAtt.rows.length, 0, 'Member cannot read invoice attention_items');

    const prodId = randomUUID();
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`insert into app_private.products (id, business_id, name, sku, unit_price, unit_cost, stock_on_hand, minimum_stock) values ($1, $2, 'Widget', 'SKU-W1', 10.00, 5.00, 1, 5)`, [prodId, bizId]);
      await c.query(`insert into app_private.attention_items (business_id, source_type, source_id, kind, condition_fingerprint, title) values ($1, 'product', $2, 'low_stock', 'fp-prod', 'Low stock')`, [bizId, prodId]);
      await c.query('commit');
    });
    const memberUpdProdAtt = await asRole('bizpilot_command', memberId, (c) =>
      c.query(`update app_private.attention_items set status = 'dismissed' where business_id = $1 and source_type = 'product' and source_id = $2`, [bizId, prodId])
    );
    assert.equal(memberUpdProdAtt.rowCount, 0, 'Member cannot update product attention_items');
    // Positive control: owner can update same row (confirms row exists and denial was due to RLS not absence)
    const ownerUpdProdAtt = await asRole('bizpilot_command', ownerId, (c) =>
      c.query(`update app_private.attention_items set status = 'dismissed' where business_id = $1 and source_type = 'product' and source_id = $2 and status <> 'dismissed'`, [bizId, prodId])
    );
    assert.equal(ownerUpdProdAtt.rowCount, 1, 'Owner CAN update product attention_items (confirms RLS, not absence, blocked member)');

    // 9c. Member A vs Member B isolation on messages & scope='user' memory_items
    const convB2 = randomUUID();
    const memB2 = randomUUID();
    await asRole('bizpilot_command', memberBId, async (c) => {
      await c.query(`insert into app_private.conversations (id, business_id, owner_user_id, title) values ($1, $2, $3, 'B Chat 2')`, [convB2, bizId, memberBId]);
      await c.query(`insert into app_private.messages (business_id, conversation_id, role, content) values ($1, $2, 'user', 'Member B secret msg')`, [bizId, convB2]);
      await c.query(`insert into app_private.memory_items (id, business_id, owner_user_id, created_by, scope, category, status, provenance, content) values ($1, $2, $3, $3, 'user', 'preference', 'active', 'user_explicit', 'Member B private pref')`, [memB2, bizId, memberBId]);
    });
    const aSeesBMsg = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.messages where business_id = $1 and data->>'conversationId' = $2`, [bizId, convB2])
    );
    assert.equal(aSeesBMsg.rows.length, 0, 'Member A cannot see Member B messages');
    const aSeesBMem = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.memory_items where id = $1`, [memB2])
    );
    assert.equal(aSeesBMem.rows.length, 0, 'Member A cannot see Member B user-scoped memory');

    // 9d. Member denied SELECT on bizpilot_api.ai_usage_events
    // Positive control: owner sees >= 1 usage_event (from settle in 9b above, confirming data exists)
    const ownerEvents = await asRole('authenticated', ownerId, (c) =>
      c.query(`select id from bizpilot_api.ai_usage_events where business_id = $1`, [bizId])
    );
    assert.ok(ownerEvents.rows.length >= 1, 'Owner can read ai_usage_events (confirms data exists for denial test)');
    // Denial: member sees 0 rows
    const memberEvents = await asRole('authenticated', memberId, (c) =>
      c.query(`select id from bizpilot_api.ai_usage_events where business_id = $1`, [bizId])
    );
    assert.equal(memberEvents.rows.length, 0, 'Member cannot read ai_usage_events');

    // 9e. UPDATE immutability on ai_usage_events & messages
    await assert.rejects(
      () => withDb((c) => c.query(`update app_private.ai_usage_events set model = 'tampered' where business_id = $1`, [bizId])),
      /IMMUTABLE_RECORD/
    );
    await assert.rejects(
      () => withDb((c) => c.query(`update app_private.messages set content = 'tampered' where business_id = $1`, [bizId])),
      /IMMUTABLE_RECORD/
    );

    // Cleanup extra synthetic invoice/product/contact rows
    await withDb(async (c) => {
      await c.query('begin');
      await c.query(`delete from app_private.attention_items where business_id = $1 and source_type in ('invoice','product')`, [bizId]);
      await c.query('commit');
    });
  });
});
