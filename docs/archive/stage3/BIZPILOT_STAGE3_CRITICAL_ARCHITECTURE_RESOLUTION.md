# BIZPILOT AI — STAGE 3 CRITICAL ARCHITECTURE RESOLUTION

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (Design & specification resolution only; Stage 1 baseline `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762` preserved; zero implementation authorized)

---

## 1. Executive Architectural Resolution

This document establishes the unified Stage 3 architecture resolving all P0/P1/P2 defects (`CH-A1`–`CH-F3`) and cross-document contradictions (`C-01`–`C-07`) identified in [BIZPILOT_STAGE3_POST_REMEDIATION_INDEPENDENT_VERIFICATION_REPORT.md](BIZPILOT_STAGE3_POST_REMEDIATION_INDEPENDENT_VERIFICATION_REPORT.md).

Core architectural decisions (all `PROPOSED / APPROVAL_REQUIRED` under `O-02`, `O-04`, `O-05`, `O-08`):
1. **Unclamped AI Cost Accounting (`CH-C1`):** Eliminate `LEAST(actual, reserved * 1.25)`. Record 100% of actual provider cost in `ai_monthly_budgets.settled_microusd` and `ai_usage_events.actual_provider_microusd`, track `overrun_microusd` explicitly, handle `expired -> settled_late` without cost loss, and enforce deterministic `ai_monthly_budgets -> ai_usage_reservations` `FOR UPDATE` lock ordering.
2. **Coherent Worker & Storage Identity (`CH-A3`, `CH-A4`, `C-01`, `C-02`, `C-05`):** Retire the unpropagated 5-role split (`bizpilot_worker_claim/lease/ingest/purge`). Standardize on two non-overlapping `LOGIN` session roles (`bizpilot_drain_session` for `/api/internal/worker/drain` and `bizpilot_worker_session` for the Worker Host), one `NOLOGIN` `SECURITY DEFINER` owner (`bizpilot_worker`), migration-owner table ownership, DB-backed rate limits (`worker_rate_limits`) and drain locks (`worker_drain_locks`), and `p_claim_token text` across all RPCs.
3. **Complete `FORCE RLS` Policies (`CH-E1`):** Migration owner owns all Stage 3 tables; every table accessed by `bizpilot_worker` or `bizpilot_command` receives explicit `TO bizpilot_worker` / `TO bizpilot_command` RLS policies; `attention_items` uses an executable SQL predicate and references `ai_monthly_budgets(business_id, id)` via surrogate `id uuid`.
4. **Stage 1 Compatibility (`CH-E5`):** Preserve `idempotency_records.status IN ('started','committed','expired')` per `supabase/migrations/202610240007_idempotency_retention.sql:8-9`.
5. **Consistent Error & Budget Semantics (`CH-C2`, `C-03`):** Separate `429 AI_BUDGET_EXCEEDED` (monthly/daily AI spend & quota cap blocking **all** outbound LLM/embedding calls) from `429 RATE_LIMITED` (request-rate throttling).

---

## 2. Component Boundaries & Dependency Map

```mermaid
flowchart LR
  Browser["Next.js Client (No Secrets)"] -->|Bearer JWT + Idempotency-Key| WebAPI["Next.js App Router API (Node)"]
  Scheduler["External Cron / Scheduler"] -->|HMAC-SHA256 + Timestamp + Nonce| Drain["POST /api/internal/worker/drain"]
  Drain -->|bizpilot_drain_session| DB[(Supabase PostgreSQL: bizpilot_api / app_private)]
  WebAPI -->|User JWT| DB
  WebAPI -->|User JWT| Storage[(Supabase Private Storage: bizpilot-documents)]
  Worker["Isolated Worker Host"] -->|bizpilot_worker_session| DB
  Worker -->|Scoped Storage Service Principal| Storage
  Worker -->|Local IPC / stdin-stdout / unix socket| Parser["Isolated PDF/TXT Parser Container (256MiB, RO FS, Zero Egress/Secrets)"]
  WebAPI -->|Server-only LlmAdapter / EmbeddingAdapter| AIProvider["External AI Provider (OpenAI / Gemini)"]
  Worker -->|Server-only EmbeddingAdapter| AIProvider
```

---

## 3. Trust Boundaries & Failure Boundaries

1. **Client <-> Next.js API:** Zero trust. Every request authenticates via Supabase Auth JWT, resolves membership/role/module in server DAL (`resolveContext`), and re-enforces in `bizpilot_api` / `app_private` RLS.
2. **Scheduler <-> `/api/internal/worker/drain`:** Authenticated via dual-key HMAC-SHA256 over `METHOD\nPATH\nTIMESTAMP\nNONCE\nBODY_SHA256`, `<= 60s` clock skew, atomic DB nonce (`consume_worker_nonce`), DB rate limit (`10 req/min`), and DB drain lock (`worker_drain_locks`). Never accepts browser JWTs.
3. **Worker Host <-> PostgreSQL:** Connects as `bizpilot_worker_session` (`LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, zero direct table DML); calls only `SECURITY DEFINER` RPCs owned by `bizpilot_worker` / `bizpilot_command`.
4. **Worker Host <-> Parser Container:** Hard OS container/microVM boundary (`memory.max = 256MiB`, CPU quota, `read_only: true`, `30s` `SIGKILL`, zero network egress, zero DB/Storage/AI credentials).
5. **Failure Boundaries:** AI provider outage or `429 AI_BUDGET_EXCEEDED` degrades intelligence features only; Stage 1 retail/service/expenses/payments and document `DELETE`/purge remain 100% operational.
