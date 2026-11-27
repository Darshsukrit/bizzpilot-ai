# BIZPILOT AI — STAGE 3 IMPLEMENTATION BASELINE REPORT (PHASE 0)

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Mode:** Phase 0 — Read-Only Implementation Baseline Assessment (Zero code, SQL, migration, dependency, or Git changes)  
**Authoritative Stage 1 Baseline Fingerprint:** `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762` (76 files)

---

## 1. Verified Baseline & Current Repository State

### 1.1 Accepted Stage 1 Implementation (Source-Verified)
- **Database (`supabase/migrations/`, 7 migrations, 16 tables):**
  - `202610240001_core.sql`: Creates `app_private` and `bizpilot_api` schemas; `bizpilot_command` and `bizpilot_authz` (`NOLOGIN`, `NOBYPASSRLS`) roles; 16 core tables with `FORCE ROW LEVEL SECURITY` and `module_key in ('contacts','expenses','retail','service')` (`L46`). `pgvector` is **not** enabled.
  - `202610240002_guards.sql:114`: `guard_config()` restricts `business_modules.config` keys to `array['lowStockThreshold']`.
  - `202610240005_reads.sql:54-70`: `bizpilot_api.projection_rows(p_projection text)` (`SECURITY DEFINER`, owned by `bizpilot_command`) allowlists 15 Stage 1 `security_barrier=true` views.
  - `202610240007_idempotency_retention.sql:6-16`: Adds `bizpilot_maintenance` (`NOLOGIN`) and updates `idempotency_records.status` to `('started','committed','expired')`.
- **Server Gateway & DAL (`src/server/` & `src/app/api/[...segments]/route.ts`):**
  - `route.ts` exports `GET`, `POST`, `PATCH` only (no `DELETE` handler yet).
  - `src/server/http.ts`: `body()` enforces `application/json` and `131,072`-byte cap (`L41-52`); `readPaths` covers Stage 1 resources only; `json()` emits `200`/`201` (no `202`/`204` or `X-Idempotency-Replayed` yet).
  - `src/server/errors.ts`: Defines Stage 1 error codes only (lacks `AI_BUDGET_EXCEEDED`, `RATE_LIMITED`, `INSUFFICIENT_DATA`, `PURGE_PENDING`).
  - `src/server/dal.ts`: `resolveContext`, `authorizeCommand`, `authorizeRead`, `enforceProjection` cover Stage 1 modules only (`contacts`, `retail`, `service`, `expenses`).
- **Dependencies (`package.json`):** `next@16.4.5`, `react@19.3.1`, `zod@4.6.7`, `@supabase/supabase-js@2.118.0`, `pg@8.23.1`. Zero AI SDKs (`openai`) and zero PDF parsers (`unpdf`) are installed.

### 1.2 Recorded Owner Decisions (November 26, 2026)
- **`O-02`:** **APPROVED — OPTION A1** (OpenAI `gpt-5-mini` Responses API + `text-embedding-3-small`, `1536` dims, USD 25/mo, 70% warn, `429 AI_BUDGET_EXCEEDED`, Overrun Policy 1; external pricing/DPA/ZDR verification outstanding).
- **`O-04`:** **DEFERRED — NOT APPROVED (OPEN)** (Worker infrastructure, 2-session DB roles, `/drain`, private Storage worker principal & JWT lifecycle, and worker-based purge remain **BLOCKED**).
- **`O-05`:** **APPROVED FOR SYNTHETIC / STAGING ONLY** (Real customer data, external pilot, and production remain **PROHIBITED**).
- **`O-08`:** **APPROVED — OPTION A FOR SYNTHETIC / STAGING ONLY** (`unpdf` in isolated `256MiB` OS container/microVM; hostile-PDF runtime & container isolation verification outstanding).

---

## 2. Workstream Dependency Matrix

| Workstream | Classification | Technical & Gate Dependencies |
|---|---|---|
| **WS-1: Non-Worker DB Foundation** (`module_key` expansion, `guard_config()`, `pgvector` `vector(1536)`, `bizpilot_budget`, `ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items`, `projection_rows`) | **Independently implementable under current approvals** *(local dev, synthetic/staging only)* | Depends on `O-02` (approved: `1536` dims, budget policy) + `O-05` (approved: staging/synthetic). Must preserve Stage 1 migrations (forward-only). |
| **WS-2: AI Budget Accounting & OpenAI Provider Adapters** (`reserve`/`settle`/`release_ai_budget`, `LlmAdapter`, `EmbeddingAdapter`, `AI_BUDGET_EXCEEDED`) | **Independently implementable under current approvals** *(synthetic/staging only; external terms unverified)* | Depends on `O-02` + `O-05` + WS-1. Real pricing/DPA/ZDR/billing reconciliation require external verification before pilot. |
| **WS-3: Conversations, Memory & Assistant RAG (Stage 1 Tools + Memories)** (`POST/GET .../conversations`, `.../memories` + `204` scrub, `.../attention`, `POST .../assistant/questions`) | **Independently implementable under current approvals** *(without document-chunk ingestion)* | Depends on WS-1 + WS-2 + `DELETE` handler + `204`/`422`/`429` gateway extensions. Document-chunk search (`documents`/`document_chunks`) has no ingested chunks while `O-04` blocks the worker. |
| **WS-4: Isolated `unpdf` Parser Sandbox (`O-08`)** (`unpdf` pinning, `256MiB` RO-FS container/microVM, hostile-PDF fixture tests) | **Implementable only after additional verification** *(staging only; cannot wire to worker/Storage)* | Depends on `O-08` (approved for staging). Requires runtime resource-limit, timeout, container isolation, and hostile-PDF fixture verification (`CH-B3`). |
| **WS-5: Worker Auth, Drain, Storage & Document Ingestion/Purge Pipeline** (`bizpilot_drain_session`, `bizpilot_worker_session`, `bizpilot_worker`, nonces/rate-limits/locks, `/api/internal/worker/drain`, `bizpilot_storage_worker`, `document_jobs`, `documents`/`document_chunks` pipeline & purge) | **Blocked by `O-04`** | Directly and indirectly blocked by deferred `O-04` (see §3). |
| **WS-6: Real Customer Data, External Pilot (Stage 2) & Production** | **Blocked by another decision / gate (`O-05` & `O-04`)** | Blocked by `O-05` (staging-only), `O-04` (deferred), `O-02` external DPA/ZDR/pricing verification, and `O-08` runtime verification. |

---

## 3. `O-04` Dependency Analysis (Direct & Indirect)

Because **`O-04` is DEFERRED — NOT APPROVED**, the following are **strictly blocked**:
1. **Direct `O-04` Dependencies:**
   - Database roles: `bizpilot_drain_session`, `bizpilot_worker_session`, `bizpilot_worker`.
   - Worker/drain tables & RPCs: `worker_request_nonces`, `worker_rate_limits`, `worker_drain_locks`, `worker_audit_events`, `consume_worker_nonce`, `check_worker_rate_limit`, `acquire_drain_lock`, `release_drain_lock`.
   - HTTP & runtime: `POST /api/internal/worker/drain`, worker hosting/scheduling, and HMAC secret provisioning.
   - Storage security: `bizpilot_storage_worker` principal, `storage.objects` RLS policies, and Storage JWT provisioning/rotation.
2. **Indirect `O-04` Dependencies:**
   - `document_jobs` claiming/lease/renewal/completion/failure RPCs (`claim_document_job`, `renew_document_job`, `complete_document_job`, `fail_document_job`).
   - Document upload/ingestion APIs (`upload-intent`, `.../content`, `.../complete`, `.../reprocess`) whose lifecycle requires Storage + `document_jobs`.
   - Worker-based document deletion/purge (`DELETE .../documents/{id}`, `complete_document_purge`, `.../purge-retry`).
   - Document-chunk RAG (`document_chunks` population and `doc_embed` budget reservations).

---

## 4. Outstanding Technical & Security Verification

- **External (`O-02` / `O-05`):** Live OpenAI `gpt-5-mini` / `text-embedding-3-small` pricing, DPA, ZDR eligibility, and billing-reconciliation behavior.
- **Runtime (`O-08`):** Hostile-PDF fixture suite (`CH-B3`), `256 MiB` memory limit, `30s` forced termination, read-only FS, and zero-egress container isolation.
- **Hosting/Storage (`O-04`):** Supabase Storage service-principal JWT provisioning/rotation in target environment (blocked until `O-04` is decided).
- **Local Pre-existing (`Stage 1`):** `pnpm run test:database` via WSL2/Linux and Node `v22.23.3` vs `v24.15.0` alignment.

---

## 5. Recommended Safe Implementation Sequence (Non-`O-04` Scope Only)

1. **Step 1 (Forward-Only DB Foundation — Non-Worker):** Enable `vector` (`1536`) in `extensions`; expand `module_key` + `guard_config()`; create `bizpilot_budget` role; create `ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items` with migration-owner ownership, `FORCE RLS`, and `projection_rows` extensions; add `reserve`/`settle`/`release_ai_budget` RPCs. Verify with DB role & concurrency tests.
2. **Step 2 (AI Budget & OpenAI Adapters — Staging/Synthetic Only):** Add `AI_BUDGET_EXCEEDED` (`429`), `INSUFFICIENT_DATA` (`422`), `204` + `X-Idempotency-Replayed: true` gateway support; implement `LlmAdapter` (`gpt-5-mini`) & `EmbeddingAdapter` (`text-embedding-3-small`) with strict `max_output_tokens` + unclamped `actual_provider_microusd` settlement.
3. **Step 3 (Conversations, Memory, Attention & Assistant APIs):** Implement `DELETE` route handler, `/conversations`, `/memories` (`204` tombstone scrub), `/attention`, and `/assistant/questions` (Stage 1 structured tools + memory retrieval + citation validation).
4. **Step 4 (Standalone `O-08` Parser Sandbox Verification):** Build & test isolated `unpdf` container/microVM against synthetic/hostile PDF fixtures (`CH-B3`) without touching `O-04` worker/Storage.
5. **Hold Point:** Stop before any `documents` / `document_jobs` / Storage / `/drain` implementation until `O-04` is explicitly approved.

---

## 6. Exact Implementation Gates & Blocked Work List

- **Entry Gate for WS-1..WS-3:** Explicit owner authorization to begin **Non-`O-04` Stage 3 Implementation (Synthetic/Staging Only)** + local PostgreSQL `pgvector` (`0.8.2`) & `OPENAI_API_KEY` availability in `.env.local` (or mocked unit/integration boundary where offline).
- **Must Remain Blocked:** All `O-04` worker/Storage components (§3), real customer data (`O-05`), external pilot / Stage 2, production deployment, and Stage 1 modifications.
