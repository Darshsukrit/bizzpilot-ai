# BIZPILOT AI — STAGE 3 CONTRACT DESIGN & ARCHITECTURE RECONCILIATION

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** DESIGN & SPECIFICATION ONLY (No implementation, migrations, or SDK installs authorized)  
**Authoritative Prerequisite:** Stage 1 Accepted Local Baseline + `BIZPILOT_STAGE3_READINESS_AUDIT.md`

---

## 1. Purpose & Scope

This document is the reconciled Stage 3 contract design across Workstreams A–F before any Stage 3 migrations or implementation begin. All proposals herein remain `PROPOSED` or `APPROVAL_REQUIRED` until explicitly authorized by the owner in [BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md](BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md).

---

## 2. Workstream A — AI Provider & Atomic Usage Architecture (`O-02`)

### 2.1 Provider & Model Comparison (No External Calls Made)

| Dimension | Option 1: OpenAI (Recommended Proposal) | Option 2: Google Gemini Developer / Vertex AI |
|---|---|---|
| **Generation Model** | `gpt-5-mini` via **Responses API** (Assistants API sunset Aug 26, 2026) | `gemini-2.5-flash` (note: thinking tokens billed as output tokens) |
| **Embedding Model** | `text-embedding-3-small` (default `1536` dims; MRL down to `512`) | `gemini-embedding-001` (`3072` / `1536` / `768` dims via MRL) |
| **Embedding Pricing** | USD $0.02 / 1M tokens (standard); $0.01 / 1M (Batch) | USD $0.15 / 1M tokens (7.5x higher than OpenAI standard) |
| **API Training Policy** | No model training on API data by default | Paid tier: no model training (Free tier may be human-reviewed — forbidden) |
| **Abuse Log Retention** | Up to 30 days (ZDR available for qualifying enterprise) | 55 days on self-serve Paid tier (ZDR requires Vertex AI enterprise) |
| **DPA / SCCs** | Standard API DPA with SCCs | Commercial Paid-tier DPA with SCCs |

**Recommendation (`O-02`):** OpenAI (`gpt-5-mini` via Responses API + `text-embedding-3-small` at `1536` dimensions) behind a thin server-only `LlmAdapter` and `EmbeddingAdapter` interface.

### 2.2 Atomic Spend Reservation & Quota Accounting (`D-042` / `D-043`)
- **Daily & Workspace Quotas (`D-042`):** 50 assistant requests/user/day; 10 document uploads/user/day; 500 uploaded pages/business/month; 100 ready documents/business.
- **Monthly Spend Cap (`D-043`):** USD 25.00 (`25,000,000` micro-USD) per calendar month per business (month boundary derived from stored business timezone).
- **Concurrency-Safe Reservation RPC Contracts (`SECURITY DEFINER`, `REVOKE ALL FROM PUBLIC`, `SET search_path = pg_catalog, pg_temp`):**
  1. **`app_private.reserve_ai_budget(p_business_id uuid, p_actor_user_id uuid, p_operation text, p_pricing_version text, p_max_microusd bigint, p_idempotency_key uuid) returns jsonb`:**
     - Checks `ai_usage_reservations` on `(business_id, operation, idempotency_key)` first for idempotent replay.
     - Locks `(business_id, budget_month)` in `ai_monthly_budgets` `FOR UPDATE` (upserting on monthly rollover with current `pricing_version`), reaps any `active` reservations with `expires_at < now()` (setting `status = 'expired'` and decrementing `reserved_microusd`), and executes `UPDATE ai_monthly_budgets SET reserved_microusd = reserved_microusd + p_max_microusd WHERE business_id = p_business_id AND budget_month = v_month AND (reserved_microusd + settled_microusd + p_max_microusd) <= cap_microusd`.
     - If 0 rows match, returns `429 AI_BUDGET_EXCEEDED`. Otherwise inserts `ai_usage_reservations` (`actor_user_id = p_actor_user_id`, `idempotency_key = p_idempotency_key`, `reserved_microusd = p_max_microusd`, `status = 'active'`, `expires_at = now() + interval '5 minutes'`) and returns `{ reservationId, reservedMicrousd, warning70Pct }`. (Idempotent replay on `(business_id, operation, idempotency_key)` returns existing `{ reservationId, status, reservedMicrousd, replayed: true }` without re-reserving.)
  2. **`app_private.settle_ai_budget(p_reservation_id uuid, p_model text, p_tokens_in integer, p_tokens_out integer, p_actual_microusd bigint, p_usage_estimated boolean) returns jsonb`:**
     - Looks up `(business_id, budget_month)` for `p_reservation_id`, then locks `ai_monthly_budgets` `FOR UPDATE` **first** and `ai_usage_reservations` `FOR UPDATE` **second** (matching `reserve_ai_budget` lock order to prevent AB-BA deadlocks).
     - Reads `v_reserved := reserved_microusd`, `v_actor := actor_user_id`, `v_pricing_version := pricing_version`, `v_status := status` from the locked reservation row. If `v_status IN ('settled','settled_late','released')`, returns `{ settled: true, replayed: true }`.
     - **Unclamped Actual Cost Accounting (`O-02`):** **Never** caps recorded expenditure. Computes `v_overrun := GREATEST(0, p_actual_microusd - v_reserved)`. If `v_status = 'active'`, decrements `reserved_microusd` by `v_reserved`, increments `settled_microusd` by full `p_actual_microusd`, and sets `status = 'settled'`. If `v_status = 'expired'` (reaped before late provider response), increments `settled_microusd` by full `p_actual_microusd` (without decrementing `reserved_microusd`), sets `status = 'settled_late'`, and marks `late_settlement = true`. Inserts `app_private.ai_usage_events` with full `actual_provider_microusd`, `overrun_microusd`, `v_pricing_version`, and `v_actor` (`NULL` for `doc_embed`). If `v_overrun > v_reserved * 0.25`, emits an `ai_budget` `attention_item` for Owner/Admin.
  3. **`app_private.release_ai_budget(p_reservation_id uuid) returns jsonb`:**
     - Locks `ai_monthly_budgets` `FOR UPDATE` first, then `ai_usage_reservations` `FOR UPDATE`; only if `status = 'active'`, sets `status = 'released'` and decrements `ai_monthly_budgets.reserved_microusd` by `reserved_microusd`.
  4. **Missing Usage Metadata Fallback:** Deterministic formula `ceil(input_chars / 4) * in_rate + max_output_tokens * out_rate` using `pricing_version`, setting `usage_estimated = true`.
  5. **100% Cap Behavior:** At $\ge 70\%$ (USD 17.50), emit `warning` flag; at $\ge 100\%$ (USD 25.00), **all** outbound LLM and embedding calls (`assistant_chat`, `doc_embed`, `memory_embed`) return `429 AI_BUDGET_EXCEEDED`, while **all Stage 1 financial/operational workflows, non-AI admin operations, and document `DELETE`/purge remain 100% available**.

---

## 3. Workstream B — Worker Identity, Security & Storage Access (`O-04`)

### 3.1 Five Distinct Identities (Never Conflated)
1. **Scheduler Identity:** External cron/scheduler signing requests to `POST /api/internal/worker/drain` via HMAC-SHA256.
2. **Drain Handler DB Role (`bizpilot_drain_session`):** Dedicated `LOGIN` role (`NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`, zero direct table DML, `GRANT USAGE ON SCHEMA app_private`) used **only** by `/api/internal/worker/drain`; granted `EXECUTE` **only** on `consume_worker_nonce`, `check_worker_rate_limit`, `acquire_drain_lock`, and `release_drain_lock`.
3. **Worker Host DB Role (`bizpilot_worker_session`):** Dedicated `LOGIN` role (`NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`, zero direct table DML, `GRANT USAGE ON SCHEMA app_private`) used **only** by the trusted Worker Host; granted `EXECUTE` **only** on the 5 `app_private.*_document_job`/`purge` RPCs and `reserve_ai_budget`/`settle_ai_budget`/`release_ai_budget`.
4. **Database `SECURITY DEFINER` Owner (`bizpilot_worker`):** `NOLOGIN` role (`NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`, **not** table owner — migration owner owns all tables) that owns the worker/nonce/drain `SECURITY DEFINER` functions (`SET search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`) and has explicit RLS policies under `FORCE ROW LEVEL SECURITY`.
5. **Supabase Storage Authorization Identity (`REQUIRES_VENDOR_VERIFICATION` under `O-04`):** Browser uploads/downloads (`POST .../content`) use the **authenticated user's Supabase Auth JWT** directly against tenant-scoped `storage.objects` RLS. Background worker download/purge uses a dedicated secret-managed Storage service principal (`auth.users` service identity with `app_role = 'bizpilot_storage_worker'`, `SELECT`/`DELETE` only on `bucket_id = 'bizpilot-documents'`, DB-derived `storage_key` validated against `^[0-9a-f-]+/[0-9a-f-]+/v[0-9]+\.(pdf|txt)$`). Crucially, **the isolated PDF parser container never receives Storage credentials or network egress**.
6. **User/Business Tenant Identity:** Derived solely from `document_jobs.business_id` / `document_id` (never client-supplied).

### 3.2 Worker SQL Contracts & Scheduler Auth
- **`app_private.claim_document_job(p_worker_id text, p_lease_seconds integer)`:** Claims via `FOR UPDATE SKIP LOCKED` (including expired leases `status = 'processing' AND lease_expires_at < now()`), increments `attempt_count` (marking `failed` if `>= 5`), generates a **256-bit CSPRNG `claim_token`** (`extensions.gen_random_bytes(32)`), stores only `encode(extensions.digest(claim_token, 'sha256'), 'hex')` in `claim_token_hash`, and returns raw `claim_token` once alongside DB-bound `business_id`, `document_id`, `storage_key`, and `target_processing_version`.
- **`app_private.renew_document_job(p_job_id uuid, p_claim_token text, p_lease_seconds integer)`:** Locks `document_jobs` `FOR UPDATE` verifying `status = 'processing' AND claim_token_hash = encode(extensions.digest(p_claim_token, 'sha256'), 'hex') AND lease_expires_at > now()`.
- **`app_private.complete_document_job(p_job_id uuid, p_claim_token text, p_processing_version integer, p_chunks jsonb, p_model text, p_dims integer)`:** Locks `document_jobs` AND `documents` `FOR UPDATE`; verifies active lease, `p_processing_version = documents.processing_version`, and `documents.status = 'processing'` (rejecting `deletion_pending`/`deleted`/superseded jobs); atomically replaces chunks and marks `documents.status = 'ready'`.
- **`app_private.fail_document_job(p_job_id uuid, p_claim_token text, p_safe_error text, p_retryable boolean)`:** Verifies active lease under `FOR UPDATE` before transitioning to `retry_wait` or `failed`.
- **`app_private.complete_document_purge(p_job_id uuid, p_claim_token text)`:** Derives `business_id` and `document_id` **solely** from the locked `document_jobs` row (`job_type = 'purge'`, active lease), deletes `document_chunks`, and marks `documents.status = 'deleted'`, `purge_verified_at = now()`.
- **Scheduler Auth (`POST /api/internal/worker/drain`):** Authenticated via HMAC-SHA256 over `METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + NONCE + "\n" + BODY_SHA256`, enforcing `<= 60s` clock skew, dual-key rotation (`BIZPILOT_WORKER_SECRET` + `BIZPILOT_WORKER_SECRET_PREVIOUS`), DB-backed rate limiting (`app_private.check_worker_rate_limit('worker_drain', 10, 60)` $\to$ `429 RATE_LIMITED`), atomic single-use nonce (`app_private.consume_worker_nonce(p_nonce text, p_ttl_seconds integer default 120)` executed by `bizpilot_drain_session` $\to$ `401` on replay), and Supavisor-safe DB drain lock (`app_private.acquire_drain_lock` on `worker_drain_locks` $\to$ `409 CONFLICT`; session-level `pg_try_advisory_lock` is prohibited). Never accepts browser JWTs.
- **Runtime & Deployment (`O-04` Option A vs Option B):** `O-04` **Option A** (Separate Worker / Parser Container) is recommended; `O-04` **Option B** (Vercel Serverless `300s`) is **prohibited** for in-process PDF parsing.
- **Background Worker Audit Attribution:** Recorded in `app_private.worker_audit_events` (`business_id`, `worker_id`, `job_id`, `action`, `object_type`, `object_id`, `outcome`, `safe_error_code`, `created_at`).

---

## 4. Workstream C — Privacy & Data Lifecycle (`O-05`)

Five explicit lifecycle boundaries (never conflated):
1. **Immediate Retrieval Exclusion:** `DELETE .../documents/{id}` (`202`) synchronously sets `documents.status = 'deletion_pending'`, cancels `queued`/`retry_wait` jobs, and excludes the document from `ready`-only search. `DELETE .../memories/{id}` (`204`) synchronously scrubs the row.
2. **Live Application-Store Deletion:** Cross-request caching of `document_chunks` and `memory_items` is **prohibited** (`no-store` DB reads only). `memory_items` uses tombstone scrubbing (`status = 'deleted'`, `content = NULL`, `normalized_key = NULL`, `embedding = NULL`, `embedding_model = NULL`). Post-LLM validator re-checks DB `ready`/`active` status before returning `200`.
3. **Physical Storage Purge:** Document purge executes in strict order: (1) delete `document_chunks` in DB, (2) delete Storage object (treating Storage `404` as idempotent success), (3) call `complete_document_purge`. `deletion_failed` is retryable via `POST .../documents/{id}/purge-retry`.
4. **Backup / WAL Expiration:** Provider-managed PostgreSQL backups/WAL expire on a 7–30 day cycle; instant backup erasure is not claimed (`O-05`).
5. **External Provider Retention:** OpenAI API abuse logs (up to 30d, or ZDR) / Gemini Paid abuse logs (55d) and prior `conversations`/`messages` transcripts (proposed 90-day inactive retention) are governed by `O-05`.

---

## 5. Workstream D — Document Ingestion & Parser Security (`O-08`)

- **Prohibited:** Node `worker_threads` (JS concurrency only; shares OS process, `process.env`, crash domain, and external `ArrayBuffer`/WASM memory) and in-process Vercel Serverless PDF parsing (`O-04` Option B).
- **Required Production Boundary (`O-08` Option A / B):** Separate OS process / container / microVM enforcing `memory.max = 256MiB`, CPU quota, `30s` `SIGKILL` timeout + temp cleanup, `read_only: true` root FS, **zero network egress**, and **zero environment secrets**.
- **Parser Candidates (No Package Installed):** `unpdf` (universal ESM/TS, `maxImageSize` cap, `inspectPages()`), `pdf-parse` v2+ (`getHeader()`), `pdfjs-dist` (heavy raw). Selection remains `APPROVAL_REQUIRED` under `O-08`.
- **Hard Caps (`D-042`):** `10 MiB` (`10,485,760` bytes), `%PDF-` / UTF-8 magic-byte validation, `50` pages, `200,000` chars, `200` chunks (`800`-token target, `120`-token overlap), `< 50` non-whitespace chars $\to$ `unsupported_scanned_pdf`.

---

## 6. Workstream E & F — Data Model, API & Security Reconciliation

Full DDL proposals and the 14-table RLS matrix are in [BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md](BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md), API contracts in [BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md](BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md), and threat mitigations in [BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md](BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md).
