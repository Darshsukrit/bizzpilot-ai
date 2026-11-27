# BIZPILOT AI — STAGE 3 IMPLEMENTATION READINESS CHECKLIST

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Current Gate Status:** `O-02` APPROVED (Option A1), `O-05` APPROVED (Synthetic/Staging Only), `O-08` APPROVED (Option A, Synthetic/Staging Only); **`O-04` DEFERRED (OPEN)** — worker/drain/Storage-principal/worker-purge implementation remains **BLOCKED**.

---

## 1. Owner Approval Gates (Recorded November 26, 2026)
- [x] **`O-02`:** **APPROVED — OPTION A1** (OpenAI `gpt-5-mini` Responses API + `text-embedding-3-small`, `1536` dims, Overrun Policy 1: strict `max_output_tokens` + 100% unclamped recording; external pricing/DPA/ZDR verification outstanding).
- [ ] **`O-04`:** **DEFERRED — NOT APPROVED (OPEN)** (Worker infrastructure, 2-session DB roles, `/drain`, and Supabase Storage worker principal/JWT remain unauthorized).
- [x] **`O-05`:** **APPROVED FOR SYNTHETIC / STAGING ONLY** (Real customer documents, external pilot, and production remain prohibited).
- [x] **`O-08`:** **APPROVED — OPTION A FOR SYNTHETIC / STAGING ONLY** (`unpdf` in isolated OS container/microVM, `256 MiB`, `30s` timeout, RO FS, zero egress/secrets; hostile-PDF runtime verification outstanding).

## 2. Migration & Database Prerequisites
- [ ] Verify Stage 1 baseline fingerprint (`2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`) prior to Stage 3 branching.
- [ ] Update `app_private.guard_config()` (`202610240002_guards.sql:114`) if `'documents'` or `'ai'` modules introduce config keys.
- [ ] Extend `bizpilot_api.projection_rows` (`202610240005_reads.sql:54-70`) for Stage 3 read views.
- [ ] Keep migration owner as table owner for all 14 Stage 3 tables with `FORCE ROW LEVEL SECURITY` and explicit `bizpilot_command`/`bizpilot_worker` policies.

## 3. Required Future Test Suites (Before Stage 2 Pilot)
- [ ] Concurrent `reserve_ai_budget` / `settle_ai_budget` / `release_ai_budget` / reaper race tests (verifying zero AB-BA deadlocks, `settled_late` accounting, and unclamped `actual_provider_microusd`).
- [ ] Cross-tenant & role isolation tests (`documents`, `document_chunks`, `conversations`, `messages`, `memory_items`, `attention_items`, `get_expense_summary` Member isolation).
- [ ] Worker HMAC, `consume_worker_nonce` replay, `worker_rate_limits` (`429`), `worker_drain_locks` (`409`), and stale-lease `p_processing_version` rejection tests.
- [ ] Hostile PDF fixture suite (`CH-B3`) inside isolated `256MiB` OS container/microVM.
- [ ] `ai-eval-v1` (50+ questions) citation, abstention, and prompt-injection evaluation.
