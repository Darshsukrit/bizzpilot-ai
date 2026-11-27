# BIZPILOT AI — STAGE 3 DATA INTEGRITY DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (All 14 Stage 3 tables; Stage 1 compatibility verified)

---

## 1. Stage 1 Migration Compatibility (Resolving `CH-E5`)

- **Idempotency Status Enum:** Actual Stage 1 migration `supabase/migrations/202610240007_idempotency_retention.sql:8-9` alters `app_private.idempotency_records` to `check (status in ('started','committed','expired'))` (updating `202610240001_core.sql:188`). All Stage 3 docs must reflect `('started','committed','expired')`.
- **Module Config Guard (`202610240002_guards.sql:114`):** `guard_config()` currently restricts `business_modules.config` keys to `array['lowStockThreshold']`. When Stage 3 adds `'documents'` and `'ai'` to `module_key`, Stage 3 migrations must explicitly update `guard_config()` if module-specific config keys are added.
- **Read Projections (`202610240005_reads.sql:54-70`):** Stage 3 read views must extend `bizpilot_api.projection_rows` (owned by `bizpilot_command`, `security_barrier=true`).

---

## 2. Attention Item Referential Integrity Fix (Resolving `CH-E3`)

- **Defect Resolved:** `attention_items.source_id uuid` previously attempted to reference `ai_monthly_budgets`, whose primary key was `(business_id, budget_month)` with no `id uuid`.
- **Solution:** Add surrogate `id uuid NOT NULL DEFAULT gen_random_uuid()` and `UNIQUE (business_id, id)` to `app_private.ai_monthly_budgets` while keeping `PRIMARY KEY (business_id, budget_month)`.
- **Tenant-Safe Source Verification & Auto-Resolve:**
  - `source_type IN ('invoice','product','document','ai_budget')`.
  - Creation/resolution validates `(business_id, source_id)` exists in the corresponding source table (`invoices`, `products`, `documents`, `ai_monthly_budgets`).
  - Deterministic `app_private.resolve_attention_items(p_business_id, p_source_type, p_source_id)` hooks run inside invoice payment/void, stock restock/adjustment, document `deletion_pending`/`deleted`/reprocess, and monthly budget rollover/reset.

---

## 3. Memory Integrity (`CH-E4`, `CH-D3`)

- **Categories:** `category IN ('preference','terminology','decision','workflow_note')`.
- **Scope & Ownership:** `CHECK ((scope = 'business' AND owner_user_id IS NULL) OR (scope = 'user' AND owner_user_id IS NOT NULL))` + composite FK `(business_id, owner_user_id) -> business_memberships` when non-null.
- **Supersession:** `CHECK (supersedes_id IS NULL OR supersedes_id <> id)`, composite FK `(business_id, supersedes_id) -> memory_items(business_id, id)`, `UNIQUE (business_id, supersedes_id) WHERE supersedes_id IS NOT NULL`, and `FOR UPDATE` scope-match verification inside `supersede_memory`.
- **Tombstone Scrub:** `CHECK ((status = 'deleted') = (content IS NULL AND normalized_key IS NULL AND embedding IS NULL AND embedding_model IS NULL))`.
- **LLM Boundary:** LLMs cannot directly confirm, supersede, or delete memory; all mutations require authenticated REST calls + `Idempotency-Key`.

---

## 4. Supporting Tables Summary (14 Stage 3 Tables)

1. `documents`, 2. `document_chunks`, 3. `document_jobs`, 4. `conversations`, 5. `messages`, 6. `memory_items`, 7. `attention_items`, 8. `ai_monthly_budgets` (with `id uuid` + `UNIQUE(business_id, id)`), 9. `ai_usage_reservations` (`idempotency_key` + `UNIQUE(business_id, operation, idempotency_key)`), 10. `ai_usage_events` (`actual_provider_microusd`, `overrun_microusd`, `late_settlement`), 11. `worker_audit_events`, 12. `worker_request_nonces`, 13. `worker_rate_limits`, 14. `worker_drain_locks`.
