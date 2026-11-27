# BIZPILOT AI — STAGE 3 WS-1 REMEDIATION REPORT

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Scope:** WS-1 Bounded Remediation Only (`BIZPILOT_STAGE3_WS1_FINAL_ACCEPTANCE_AUDIT.md`)  
**Status:** **REMEDIATION COMPLETE — READY FOR INDEPENDENT RE-AUDIT** *(WS-2, WS-3, WS-4, `O-04`, and Stage 2 remain **NOT STARTED / BLOCKED**.)*

---

## 1. Files Created & Modified

- **Created:** [supabase/migrations/202611260002_ws1_remediation.sql](supabase/migrations/202611260002_ws1_remediation.sql) (forward-only remediation migration; applied to local PostgreSQL `127.0.0.1:54322`; zero edits to `202610240001`–`202610240007`)
- **Created:** [BIZPILOT_STAGE3_WS1_REMEDIATION_REPORT.md](BIZPILOT_STAGE3_WS1_REMEDIATION_REPORT.md)
- **Created:** [BIZPILOT_STAGE3_WS1_UPDATED_TEST_EVIDENCE.md](BIZPILOT_STAGE3_WS1_UPDATED_TEST_EVIDENCE.md)
- **Modified:** [scripts/check-workspace.mjs](scripts/check-workspace.mjs) (version-aware Stage 1 + Stage 3 WS-1 checker + `O-04` denylist)
- **Modified:** [BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md](BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md)
- **Modified:** [tests/integration/ws1-database-foundation.test.ts](tests/integration/ws1-database-foundation.test.ts)

---

## 2. Finding-by-Finding Traceability & Independent Reviewer Verdict

| Original Audit Finding | Root Cause | Remediation Applied | Test Evidence | Independent Reviewer Verdict |
|---|---|---|---|---|
| **Req 1.1 (Blocker): `validate_attention_source()` missing `EXECUTE` on `app_private.fail(text)`** | `PUBLIC` execute revoked on `app_private.fail`; `bizpilot_authz` lacked grant | `grant execute on function app_private.fail(text) to bizpilot_authz` (`202611260002:5`) | Subtest 6a (`NOT_FOUND` raised, not `42501`) | **PASS** |
| **Req 1.2 (Major): Plan vs SQL `UNIQUE` mismatch** | Plan omitted `actor_user_id` | Updated `BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md:16` to `UNIQUE (business_id, actor_user_id, operation, idempotency_key)` | Verified in `check-workspace.mjs` + Subtest 7a | **PASS** |
| **Req 1.3 (Major): `memory_items` tombstone `CHECK` allowed `content IS NULL` on active rows & missing embedding pair check** | Biconditional `CHECK` only required 1 of 4 fields non-null | Replaced with `memory_items_tombstone_check` (`status <> 'deleted' => content is not null`) & `memory_items_embedding_pair_check` (`202611260002:20-29`) | Subtest 6c & Subtest 8 | **PASS** |
| **Req 1.4 (Nit): `projection_ai_monthly_budgets` omitted `createdAt`** | Missing field in `jsonb_build_object` | Added `'createdAt', created_at` (`202611260002:142-145`) | Verified in `202611260002` | **PASS** |
| **Req 2.1 (Major): `attention_items` allowed Member read/write on `invoice`/`product` alerts** | Missing `actor_role` check in `att_cmd_sel`/`ins`/`upd` | Restricted `invoice`/`ai_budget` reads and all `bizpilot_command` `INSERT`/`UPDATE`s to `owner`/`admin` (`202611260002:63-97`) | Subtest 6b (`product` insert) & Subtest 9 (`invoice` read + `product` update + `ON CONFLICT`) | **PASS** |
| **Req 2.2 (Major): `memory_items` cross-scope `supersedes_id` DoS & missing `created_by = auth.uid()`** | FK checked `(business_id, id)` without `scope`/`owner_user_id` | Added `validate_memory_supersedes()` trigger (`OWNER TO bizpilot_authz`) & `created_by = auth.uid()` in `mem_cmd_ins` (`202611260002:31-60`) | Subtest 6d | **PASS** |
| **Req 3.1 (Blocker): Mid-flight Member deactivation lost provider spend** | `settle`/`release` & `bizpilot_budget` RLS required active `can_access(business_id)` | Added `app_private.is_member_ever(b, u)` for `settle`/`release` & `bizpilot_budget` RLS while keeping `can_access(b, 'ai')` on `reserve_ai_budget` (`202611260002:8-17, 100-140, 386, 468`) | Subtest 7b | **PASS** |
| **Req 3.2 (Major): `bigint` overflow in `* 4`, `* 70`, `* 100` & unbounded `p_actual_microusd`** | Uncast `bigint` multiplication | Cast arithmetic to `::numeric` & capped `p_actual_microusd <= 1000000000000` (`202611260002:331, 346, 379, 430`) | Subtest 7e | **PASS** |
| **Req 3.3 (Major): Cross-midnight idempotency race & un-reaped expiry replay** | `reserve_ai_budget` created/locked new month before checking existing key | Added `pg_advisory_xact_lock` on `(biz, actor, op, key)`, pre-check before month insert, and expired-replay cleanup (`202611260002:274-303`) | Subtest 4 (`reserve` replay), Subtest 7a (`IDEMPOTENCY_KEY_REUSE`) & Subtest 9 (cross-month rollover replay) | **PASS** |
| **Req 3.4 (Major): Late `settle` after premature `released` dropped cost** | `released` returned `settled: false` | Transitions `released` + `p_actual_microusd > 0` to `settled_late`, recording 100% cost (`202611260002:399-420`) | Subtest 7c | **PASS** |
| **Req 4 (Partial): Stage 1 `guard_config()` & 5-row `bizpilot_api.modules` drift** | Tightened Stage 1 non-retail modules & backfilled 5th `'ai'` row | Restored Stage 1 `guard_config()` for all 4 Stage 1 modules; deleted `'ai' (false)` rows; `workspace_command` seeds 4 Stage 1 modules & upserts `'ai'` in `configure_business_module` (`202611260002:148-236`) | Subtest 8 & `authenticated-workflows.test.ts` (`16/16`) | **PASS** |
| **Req 5 (Fail): `scripts/check-workspace.mjs` hardcoded 16 tables** | Unaware of WS-1 migration stage | Implemented version-aware `stage1` (16) + `stage3-ws1` (7) = 23-table checker + `O-04` denylist (`scripts/check-workspace.mjs`) | `pnpm run check:workspace` **PASS** | **PASS** |
| **Req 6 (Fail): Incomplete rollback plan, missing `lock_timeout`, hosted caveats** | Missing objects & `lock_timeout` | Added `SET lock_timeout = '2s'` on all 3 budget RPCs (`202611260002:246, 365, 454`); updated plan with non-destructive forward-recovery & explicit `UNVERIFIED ON HOSTED SUPABASE` caveats | Verified in SQL & Plan | **PASS** |
| **Req 7 (Fail): Missing adversarial tests & omitted build/smoke gates** | Incomplete test file & report | Added Subtests 6–8 covering adversarial cases; executed `typecheck`, `lint`, `pnpm test`, `check:workspace`, `pnpm build`, `test:smoke`, `authenticated-workflows.test.ts` | See `BIZPILOT_STAGE3_WS1_UPDATED_TEST_EVIDENCE.md` | **PASS** *(after final subtest 8 additions)* |
