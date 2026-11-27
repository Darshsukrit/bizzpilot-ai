# BIZPILOT AI — STAGE 3 WS-1 FINAL OWNER ACCEPTANCE AUDIT

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Audit Date:** November 26, 2026  
**Mode:** Strictly Read-Only Multi-Agent Acceptance Audit (Database/Migration, Security/RLS, Adversarial Budget, Stage 1 Compatibility, Test Evidence)  
**Recommendation:** **REJECT** *(Hold WS-1 acceptance and block WS-2 until the bounded WS-1 remediation items in Section 9 are resolved and verified.)*  
**Stage 1 Baseline Fingerprint (76 files):** `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762` (preserved untouched)  
**`O-04` / Stage 2 Status:** `O-04` remains **DEFERRED / OPEN / BLOCKED**; Stage 2 remains **NOT STARTED**.

---

## 1. Executive Scorecard

| Requirement | Verdict | Key Drivers |
|---|---|---|
| **1. Migration Integrity** | **FAIL** | `validate_attention_source()` (`OWNER TO bizpilot_authz`) lacks `EXECUTE` on `app_private.fail(text)` (`42501`); Plan vs SQL `UNIQUE` mismatch; `memory_items` tombstone `CHECK` allows `content IS NULL` on active rows |
| **2. Tenant Isolation** | **PARTIAL** | Zero `O-04` leakage and `FORCE RLS` verified, but `attention_items` allows unchecked Member read/write on `invoice`/`product` alerts, and `memory_items` `supersedes_id` allows cross-scope DoS/probing |
| **3. Budget Correctness** | **PARTIAL** | Canonical lock order and unclamped `actual_provider_microusd` verified, but mid-flight Member deactivation loses real provider spend, `bigint` overflow risks exist, cross-midnight idempotency races, and late `settle` after `released` drops spend |
| **4. Stage 1 Compatibility** | **PARTIAL** | `guard_config()` tightens `contacts`/`expenses`/`service` modules; `bizpilot_api.modules` now returns 5 rows instead of 4 |
| **5. Workspace Checker** | **FAIL** | `scripts/check-workspace.mjs` hardcodes 16 tables across `supabase/migrations/*.sql` while DB now has 23 across 8 migrations |
| **6. Operational Verification** | **FAIL** | Post-apply rollback plan fails as written; hosted Supabase non-superuser `ALTER ... OWNER TO` / `auth` grant assumptions unverified; missing `lock_timeout` on budget RPCs |
| **7. Test Evidence** | **FAIL** | `ws1-database-foundation.test.ts` (`6/6` = 1 wrapper + 5 subtests) omits 10 critical adversarial cases; Completion Report omits `test:database`, `build`, `test:smoke`, and marks `check:workspace` only in a footnote |

---

## 2. Migration Integrity — **FAIL**

- **Verified Sound:**
  - All 7 WS-1 tables (`ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items`) exist with `ENABLE` + `FORCE ROW LEVEL SECURITY`, migration-owner ownership, `REVOKE ALL FROM public, anon, authenticated`, composite tenant-safe FKs, append-only `guard_history` triggers (`L177-178, L204-205`), `SET search_path = pg_catalog, pg_temp`, and schema-qualified references (`extensions.vector(1536)`, `app_private.*`, `auth.*`, `pg_catalog.*`). Historical migrations `202610240001`–`202610240007` are untouched.
- **Defects:**
  1. **🔴 Blocker — `app_private.validate_attention_source()` (`202611260001:257-284`):** `OWNER TO bizpilot_authz` (`L277`), calls `app_private.fail(...)` (`L262, L266, L270, L273`), but `bizpilot_authz` has **no `EXECUTE` grant** on `app_private.fail(text)` (`REVOKE ALL FROM PUBLIC` in `202610240001:11`). Any invalid/foreign `attention_items` write crashes with `42501 permission denied` instead of `NOT_FOUND` / `VALIDATION_ERROR`.
  2. **🟡 Major — Plan vs SQL `UNIQUE` Drift:** `BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md:16` states `UNIQUE (business_id, operation, idempotency_key)`, whereas `202611260001:149` implements `unique (business_id, actor_user_id, operation, idempotency_key)`.
  3. **🟡 Major — `memory_items` Tombstone `CHECK` (`202611260001:217, 231`):** `check ((status = 'deleted') = (content is null and normalized_key is null and embedding is null and embedding_model is null))` allows `status = 'active'` with `content = NULL` when `normalized_key` or `embedding` is non-null.
  4. **⚪ Nit:** `projection_ai_monthly_budgets` (`L448`) omits `'createdAt', created_at` from `data` JSONB; `unreconciled_liability_microusd` (`L128`) is unused in WS-1; `memory_items` lacks `CHECK ((embedding is null) = (embedding_model is null))`.

---

## 3. Tenant Isolation — **PARTIAL**

- **Verified Sound:** Zero `O-04` tables/roles/Storage policies; `bizpilot_budget` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) is isolated from `bizpilot_command`; `ai_usage_reservations` has zero `bizpilot_command` grants/policies and is excluded from `projection_rows` (`L467-472`); `projection_memory_items` (`L439-441`) omits `embedding` and `embedding_model`; `ai_monthly_budgets`, `ai_usage_events`, and `ai_budget` attention items restrict `bizpilot_command` reads to `owner`/`admin`.
- **Defects:**
  1. **🟡 Major — `attention_items` (`202611260001:392-420`):** `att_cmd_sel`, `att_cmd_ins`, and `att_cmd_upd` gate `invoice` and `product` alerts solely on `can_access(business_id, 'service'|'retail')` with **no `actor_role` check**, allowing any Member to read `invoice` `data_ref` payloads and dismiss/overwrite shared `invoice`/`product` alerts.
  2. **🟡 Major — `memory_items` Cross-Scope `supersedes_id` DoS (`L228, L233, L369-389`):** `foreign key (business_id, supersedes_id)` and `memory_items_supersedes_uniq` do not check matching `scope`/`owner_user_id`, letting a Member insert a `scope = 'user'` row referencing a `scope = 'business'` UUID to probe existence and block Owner/Admin supersession.
  3. **⚪ Nit:** `mem_cmd_ins` (`L369-375`) does not enforce `created_by = auth.uid()`.

---

## 4. Budget Correctness — **PARTIAL**

- **Verified Sound:** Canonical lock order (`ai_monthly_budgets -> ai_usage_reservations`), unclamped `actual_provider_microusd`, `expired -> settled_late` without double-decrementing `reserved_microusd`, duplicate settlement/release no-ops, `p_max_microusd <= 0` rejection, `p_actual_microusd = 0` handling, and mid-flight `'ai'` module disable settlement (`can_access(v_biz)`).
- **Defects:**
  1. **🔴 Blocker — Mid-flight Member Deactivation Loses Actual Provider Spend (`L614-618, L695-699, L307-327, L422-428`):** If a Member is deactivated (`status = 'inactive'`) while an LLM call is in flight, `can_access(v_biz)` returns `false`, blocking `settle_ai_budget` and `release_ai_budget` with `NOT_FOUND` (and `v_res_actor is distinct from v_actor` / `actor_user_id = auth.uid()` also blocks Owner/Admin settlement). Actual provider spend is permanently lost.
  2. **🟡 Major — `bigint` Overflow (`L562, L577, L637, L644, L659`):** `v_overrun * 4`, `cap_microusd * 70`, and `(reserved + settled) * 100` lack `numeric` casts and throw `22003` on large `bigint` values.
  3. **🟡 Major — Cross-Midnight Month-Rollover Idempotency Race (`L522-545, L571`):** `reserve_ai_budget` inserts/locks the new month's budget row before checking `(business_id, actor_user_id, operation, idempotency_key)`, causing unnecessary new-month row creation on replay and `23505 unique_violation` on concurrent midnight-straddling retries.
  4. **🟡 Major — Late `settle_ai_budget` After Premature `released` (`L629-631`):** Returns `settled: false, replayed: true` and discards `p_actual_microusd > 0` instead of recording `settled_late` or failing explicitly.
  5. **⚪ Nit:** `reserve_ai_budget` idempotency check (`L531-545`) precedes the reaper, returning `allowed: true` on un-reaped expired reservations; `greatest(0::bigint, ...)` (`L557, L636, L715`) masks negative drift.

---

## 5. Stage 1 Compatibility — **PARTIAL**

- **`workspace_command()` (`202611260001:77-118` vs `202610240003:2-42`):** Preserves owner/grants, `audit_events` logging, Owner-only `enabled` toggling, `update_business_membership` `FORBIDDEN` on `owner`, and default-disabled `'ai'` (`enabled = false`). However, `bizpilot_api.modules` (`202610240005:10-11`) now returns **5** module rows instead of **4** (`resolve_context` still filters `WHERE enabled`). *(Drops inline `0003:33-34` comment on `update_business_membership`.)*
- **`guard_config()` (`202611260001:38-75` vs `202610240002:105-118`):** **Tightens** non-retail Stage 1 modules (`contacts`, `expenses`, `service`) to reject `config <> '{}'::jsonb` (Stage 1 allowed `lowStockThreshold` on all modules).

---

## 6. Workspace Checker (`scripts/check-workspace.mjs`) — **FAIL**

- **Root Cause:** `scripts/check-workspace.mjs:18-21` hardcodes `expected` to the 16 Stage 1 tables, while lines `19-20` parse all `supabase/migrations/*.sql` (now 8 files, **23** tables) and fail `assert.deepEqual(tables, expected)`.
- **Proposed Backward-Compatible, Version-Aware Design (No File Edited):**
  - Maintain immutable stage manifests (`stage1`: `202610240001`–`202610240007` = 16 tables; `stage3-ws1`: `202611260001` = 7 tables + explicit `O-04` denylist).
  - Assert Stage 1 migrations independently equal the 16 Stage 1 tables, and each registered stage matches its exact delta.
  - Harden DDL regex (`/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_]+)\.([a-z_]+)/gi`) and assert `app_private` schema.
  - Support `--stage=stage1|stage3-ws1|latest` and emit both the pinned Stage 1 SHA-256 and cumulative workspace SHA-256.

---

## 7. Operational Verification — **FAIL**

- **Rollback Plan (`BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md:40`) — Incomplete:** Fails on post-apply execution because it omits: (1) deleting `'ai'` rows before restoring `business_modules_module_key_check`, (2) `DROP OWNED BY bizpilot_budget` / dropping 12 RLS policies before `DROP ROLE bizpilot_budget`, (3) dropping the 6 `app_private.projection_*` views, (4) restoring Stage 1 `workspace_command()`, `guard_config()`, and `projection_rows`, and (5) dropping `bizpilot_authz` policies/grants + `extensions` grant.
- **Hosted Supabase Assumptions (Unverified):**
  1. Hosted non-superuser `postgres` may lack `ROLE` membership for `ALTER ... OWNER TO bizpilot_authz/bizpilot_budget/bizpilot_command` and `CREATE OR REPLACE` on `bizpilot_command`-owned `projection_rows`.
  2. `GRANT USAGE ON SCHEMA auth` / `GRANT EXECUTE ON FUNCTION auth.uid()` (`L12-13`) requires `GRANT OPTION` on `supabase_auth_admin`-owned `auth` objects.
  3. `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions` (`L7`) silently no-ops if `vector` is pre-installed in `public`, breaking `extensions.vector(1536)` (`L220`); version `'0.8.2'` is unpinned.
  4. Missing `SET lock_timeout = '2s'` on `reserve_ai_budget`, `settle_ai_budget`, and `release_ai_budget`.
- **Local vs Hosted Distinction:** All WS-1 tests ran only against local PostgreSQL `15.20` (`127.0.0.1:54322`) as superuser; hosted Supabase and Supavisor pooling were **not** tested.

---

## 8. Test Evidence — **FAIL**

- **`tests/integration/ws1-database-foundation.test.ts` (`6/6` = 1 outer `test` + 5 subtests):**
  - Overstated comments: `L209` claims all WS-1 views tested for foreign user (only `memory_items` queried); `L265` claims `ai_usage_events` tested for Member (only `ai_monthly_budgets` queried); `anon` role never tested.
  - **10 Missing Adversarial Cases:** (1) `workspace_command` seeding `'ai'` / `guard_config()` rejecting non-empty `'ai'` config / `update_business_membership` `FORBIDDEN`; (2) `IDEMPOTENCY_KEY_REUSE` on mismatched `p_max_microusd`/`pricing_version`; (3) mid-flight `'ai'` disable & Member deactivation during active reservation; (4) `ai_usage_events` & `messages` immutability trigger rejections; (5) `attention_items` foreign `source_id` rejection & `ON CONFLICT` deduplication; (6) Member A vs Member B isolation on `conversations`/`messages`/`user` memory; (7) `memory_items` tombstone `CHECK`, `supersedes_id`, and `embedding` omission; (8) `p_actual_microusd = 0`, per-call ceilings, and `bigint` overflow; (9) monthly rollover & timezone boundary; (10) `anon` and `bizpilot_command` table-denial checks.
- **Stage 1 Regression & Omitted Gates in `BIZPILOT_STAGE3_WS1_COMPLETION_REPORT.md`:**
  - `16/16` `authenticated-workflows.test.ts` and `32/32` `pnpm test` unit tests are verified (`task-2835`), **but** `pnpm run test:database` (blocked on native Windows by `/usr/lib/postgresql/15/bin/initdb`), `pnpm build`, and `pnpm run test:smoke` were **not executed** after WS-1 and were omitted from the Completion Report, while `pnpm run check:workspace` (known `FAIL` on 23 vs 16 tables) was relegated to a footnote.

---

## 9. Required Remediation Before WS-1 Acceptance

1. Grant `EXECUTE` on `app_private.fail(text)` to `bizpilot_authz`.
2. Fix mid-flight Member deactivation settlement/release (allow finalizing own existing reservation or Owner/Admin reconciliation without dropping actual provider spend).
3. Cast `reserve_ai_budget` / `settle_ai_budget` arithmetic to `numeric` (no `bigint` overflow), check idempotency before inserting a new month's budget row (cross-midnight race), and handle late `settle` after `released`.
4. Restrict `attention_items` Member read/write (`invoice`/`product`) to `owner`/`admin` (unless explicitly approved), enforce same-scope/same-owner `supersedes_id` on `memory_items`, and fix `memory_items` tombstone `CHECK` (`status <> 'deleted' => content IS NOT NULL`).
5. Add `SET lock_timeout = '2s'` to budget RPCs, sync `BIZPILOT_STAGE3_WS1_MIGRATION_PLAN.md` (`UNIQUE` key + complete rollback script), and add the missing adversarial tests + run `pnpm build` & `pnpm run test:smoke`.
