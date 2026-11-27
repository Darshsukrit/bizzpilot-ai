# BIZPILOT AI — STAGE 3 WS-1 MIGRATION PLAN (REMEDIATED)

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Migrations:** `supabase/migrations/202611260001_ws1_intelligence_foundation.sql` + `supabase/migrations/202611260002_ws1_remediation.sql`  
**Scope:** WS-1 ONLY (Non-Worker Database Foundation). Zero `O-04` objects; zero edits to `202610240001`–`202610240007`.

---

## 1. New Objects Created

- **Schema & Extension:** `extensions` schema + `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions` (`pgvector 0.8.2`, `vector(1536)`).
- **Role:** `bizpilot_budget` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`).
- **Tables (7, owned by migration owner, `ENABLE` + `FORCE ROW LEVEL SECURITY`):**
  1. `app_private.ai_monthly_budgets` (`id uuid DEFAULT gen_random_uuid()`, `PRIMARY KEY (business_id, budget_month)`, `UNIQUE (business_id, id)`).
  2. `app_private.ai_usage_reservations` (`UNIQUE (business_id, id)`, `UNIQUE (business_id, actor_user_id, operation, idempotency_key)`, partial index `(business_id, budget_month, expires_at) WHERE status = 'active'`).
  3. `app_private.ai_usage_events` (append-only `guard_history` trigger, `overrun_microusd = greatest(0::bigint, actual_provider_microusd - reserved_microusd)`).
  4. `app_private.conversations` (`UNIQUE (business_id, id)`).
  5. `app_private.messages` (append-only `guard_history` trigger, `length(content) <= 16000`).
  6. `app_private.memory_items` (`embedding extensions.vector(1536)`, scope/owner CHECK, `supersedes_id <> id`, strict tombstone CHECK `status <> 'deleted' => content IS NOT NULL`, `(embedding IS NULL) = (embedding_model IS NULL)`, `validate_memory_supersedes()` trigger, partial unique `(business_id, supersedes_id)`).
  7. `app_private.attention_items` (`source_type IN ('invoice','product','ai_budget')`, partial unique `(business_id, source_type, source_id, kind) WHERE status <> 'resolved'`, `validate_attention_source()` trigger with `bizpilot_authz` `EXECUTE` on `app_private.fail(text)`).
- **Functions (`SECURITY DEFINER`, `SET search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`):**
  - `app_private.business_timezone(b uuid)`, `app_private.is_member_ever(b uuid, u uuid)`, `app_private.validate_attention_source()`, `app_private.validate_memory_supersedes()` (`OWNER TO bizpilot_authz`).
  - `app_private.reserve_ai_budget(...)`, `app_private.settle_ai_budget(...)`, `app_private.release_ai_budget(...)` (`OWNER TO bizpilot_budget`, `SET lock_timeout = '2s'`, `GRANT EXECUTE TO bizpilot_command`).
- **Views (`security_barrier=true`, `OWNER TO bizpilot_command`):**
  - 6 `app_private.projection_*` + 6 `bizpilot_api.*` views (`conversations`, `messages`, `memory_items` omitting `embedding`, `attention_items`, `ai_monthly_budgets` including `createdAt`, `ai_usage_events`).

## 2. Stage 1 Compatibility & Existing Objects Affected

- `app_private.business_modules`: `business_modules_module_key_check` allows `'ai'`, while **preserving exact 4-row default creation** (`contacts`, `expenses`, `retail`, `service`) in `workspace_command` (`configure_business_module` upserts `'ai'` on explicit Owner configuration).
- `app_private.guard_config()`: preserves original `lowStockThreshold` validation for all 4 Stage 1 modules (`contacts`, `expenses`, `retail`, `service`) and enforces `'{}'` for `'ai'`.
- `bizpilot_api.projection_rows(p_projection text)`: allowlist extended with the 6 readable WS-1 views.

## 3. Forward-Recovery & Non-Destructive Operations

- **Forward-Only Policy:** Never run destructive rollbacks against populated databases; always take a logical backup (`pg_dump`) before schema changes and remediate via additive forward-only migrations (`202611260002_ws1_remediation.sql`).
- **Atomic Application:** Each migration is wrapped in `BEGIN ... COMMIT`, so any apply error rolls back automatically without partial DDL.
- **Hosted Supabase Caveat (`UNVERIFIED ON HOSTED SUPABASE`):** Non-superuser hosted `postgres` must have role membership in `bizpilot_authz`/`bizpilot_budget`/`bizpilot_command`, `GRANT OPTION` on `auth.uid()`, and `extensions.vector` pre-installed in `extensions` schema; local PG15 superuser verification does not certify hosted Supabase.
