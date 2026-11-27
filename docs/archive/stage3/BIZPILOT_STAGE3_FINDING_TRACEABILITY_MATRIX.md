# BIZPILOT AI — STAGE 3 FINDING TRACEABILITY MATRIX

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Scope:** All 24 Challenge Findings (`CH-A1`–`CH-F3`) and 7 Cross-Document Contradictions (`C-01`–`C-07`)

---

## 1. Challenge Findings (`CH-A1`–`CH-F3`)

| ID | Sev | Original Problem | Proposed Architectural Correction & Primary Files | Status |
|---|---|---|---|---|
| **CH-A1** | P0 | Stale worker lease/reprocess overwrite race | `p_processing_version` + `FOR UPDATE` lease/status guards (`BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_DOCUMENT_LIFECYCLE_AND_PURGE_DESIGN.md`) | **PASS** *(Runtime NOT VERIFIED)* |
| **CH-A2** | P1 | Hash-as-bearer token anti-pattern | 256-bit CSPRNG `claim_token`, SHA-256 `claim_token_hash` stored, raw token returned once (`BIZPILOT_STAGE3_CONTRACT_DESIGN.md`) | **PASS** |
| **CH-A3** | P1 | Static secret, replay protection, rotation, rate limit | Dual-key HMAC-SHA256, `consume_worker_nonce(p_nonce, p_ttl_seconds)` (`bizpilot_drain_session`), DB `worker_rate_limits` (`10 req/min`), Supavisor-safe DB `worker_drain_locks` (`BIZPILOT_STAGE3_WORKER_AND_STORAGE_SECURITY_DESIGN.md`) | **PASS** *(Runtime NOT VERIFIED)* |
| **CH-A4** | P1 | Coarse worker role, `SECURITY DEFINER` grants, Storage IDOR | Retired unpropagated 5-role split; standardized `bizpilot_drain_session` + `bizpilot_worker_session` + `bizpilot_worker` (`NOLOGIN`); migration-owner table ownership; user JWT for browser uploads; isolated Storage principal with DB-derived `storage_key` (`BIZPILOT_STAGE3_WORKER_AND_STORAGE_SECURITY_DESIGN.md`, `docs/SECURITY_MODEL.md`) | **OWNER DECISION REQUIRED** (`O-04` hosted JWT verification) |
| **CH-B1** | P0 | `worker_threads` vs process sandbox | `worker_threads` prohibited; isolated OS container/microVM `256MiB`, RO FS, zero egress/secrets (`BIZPILOT_STAGE3_DOCUMENT_LIFECYCLE_AND_PURGE_DESIGN.md`) | **PASS** |
| **CH-B2** | P1 | Vercel Serverless & hostile PDF parsing | `O-04` Option B prohibited for in-process PDF parsing (`BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`) | **PASS** |
| **CH-B3** | P2 | Hostile PDF fixtures | 8 hostile PDF fixture categories (`BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`, `docs/AI_RAG_MEMORY_SPEC.md`) | **PASS** *(Runtime NOT VERIFIED)* |
| **CH-C1** | P0 | AI budget TOCTOU & 25% silent under-recording | Eliminated `LEAST(actual, reserved * 1.25)`; unclamped `actual_provider_microusd`, `overrun_microusd`, `settled_late` for late responses, `ai_monthly_budgets -> ai_usage_reservations` lock order (`BIZPILOT_STAGE3_AI_BUDGET_AND_ACCOUNTING_DESIGN.md`) | **PASS** *(Runtime NOT VERIFIED)* |
| **CH-C2** | P2 | Ambiguous non-critical AI exemption & error code | Standardized `429 AI_BUDGET_EXCEEDED` blocking **all** outbound LLM/embedding calls; Stage 1 & `DELETE`/purge stay 100% available (`BIZPILOT_STAGE3_API_AND_AI_SECURITY_DESIGN.md`, `docs/FEATURES_AND_ACCEPTANCE.md`) | **PASS** |
| **CH-D1** | P1 | Cache purge guarantees | Cross-request caching prohibited (`no-store` DB reads); stale `cache`/`caches` wording removed (`docs/SECURITY_MODEL.md`, `docs/DECISIONS.md`) | **PASS** |
| **CH-D2** | P1 | In-flight LLM snapshot race | Post-LLM DB `ready`/`active` re-check failing closed to `422 INSUFFICIENT_DATA` (`BIZPILOT_STAGE3_API_AND_AI_SECURITY_DESIGN.md`) | **PASS** |
| **CH-D3** | P1 | Tombstone vs physical purge | Synchronous `204` DB tombstone scrub + `CHECK` constraint (`BIZPILOT_STAGE3_DATA_INTEGRITY_DESIGN.md`) | **PASS** |
| **CH-D4** | P1 | Ingest/reprocess resurrection race & signature drift | `DELETE` cancels `queued`/`retry_wait`; `complete_document_job` rejects non-`processing`; `docs/SECURITY_MODEL.md` updated to `p_claim_token text` & exact signatures | **PASS** |
| **CH-D5** | P1 | Purge partial failure & retry | `DB chunks -> Storage delete (404=success) -> complete_document_purge` + `POST .../purge-retry` (`BIZPILOT_STAGE3_DOCUMENT_LIFECYCLE_AND_PURGE_DESIGN.md`) | **PASS** |
| **CH-D6** | P2 | `204` vs idempotency replay | `204 No Content` empty body + `X-Idempotency-Replayed: true` (`BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`, `docs/API_CONTRACTS.md`) | **PASS** |
| **CH-D7** | P2 | Backups & provider retention | 5-tier retention disclosures under `O-05` (`BIZPILOT_STAGE3_PRIVACY_AND_RETENTION_DESIGN.md`) | **OWNER DECISION REQUIRED** (`O-05`) |
| **CH-E1** | P0 | Missing per-table RLS predicates | All 14 Stage 3 tables owned by migration owner, `FORCE RLS`, explicit `bizpilot_command`/`bizpilot_worker` policies, executable SQL predicate on `attention_items` (`BIZPILOT_STAGE3_RLS_AND_TENANT_ISOLATION_MATRIX.md`) | **PASS** *(Runtime NOT VERIFIED)* |
| **CH-E2** | P1 | Partial unique job index & `processing_version` | `processing_version integer NOT NULL DEFAULT 1`, `target_processing_version`, partial unique index (`BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`) | **PASS** |
| **CH-E3** | P1 | `attention_items` polymorphic references | Added surrogate `id uuid` + `UNIQUE(business_id, id)` on `ai_monthly_budgets` + deterministic `resolve_attention_items` hooks (`BIZPILOT_STAGE3_DATA_INTEGRITY_DESIGN.md`) | **PASS** |
| **CH-E4** | P1 | Memory supersession integrity | `category` allowlist, composite `supersedes_id` FK, `FOR UPDATE` scope match (`BIZPILOT_STAGE3_DATA_INTEGRITY_DESIGN.md`) | **PASS** |
| **CH-E5** | P2 | Storage key/chunk delete & Stage 1 `idempotency_records.status` | Restored `('started','committed','expired')` matching `supabase/migrations/202610240007_idempotency_retention.sql:8-9` (`BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, `docs/DATA_MODEL.md`) | **PASS** |
| **CH-F1** | P0 | Member expense isolation | `get_expense_summary` enforces `submitted_by = auth.uid()` for Members (`BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`) | **PASS** |
| **CH-F2** | P1 | Citation & `facts[]` validation | Deterministic `facts[]` + `sourceRef`; 0-row `422 INSUFFICIENT_DATA` short-circuit (`BIZPILOT_STAGE3_API_AND_AI_SECURITY_DESIGN.md`) | **PASS** |
| **CH-F3** | P2 | Disabled module & advisory `suggestedNextSteps` | Sole `403 MODULE_DISABLED` / mixed `limitations[]`; advisory `suggestedNextSteps` (`BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`) | **PASS** |

---

## 2. Cross-Document Contradictions (`C-01`–`C-07`)

| ID | Resolution | Status |
|---|---|---|
| **C-01** | Retired unpropagated 5-role split; standardized `bizpilot_drain_session` + `bizpilot_worker_session` + `bizpilot_worker` across all docs | **RESOLVED** |
| **C-02** | Standardized `p_claim_token text` & exact worker RPC signatures in `docs/SECURITY_MODEL.md:147-151` & all Stage 3 docs | **RESOLVED** |
| **C-03** | Separated `429 AI_BUDGET_EXCEEDED` (spend/quota cap blocking **all** LLM/embedding calls) from `429 RATE_LIMITED` (HTTP throttling) across all docs | **RESOLVED** |
| **C-04** | Updated `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md` `O-04` Option A to match Storage service principal + user JWT browser upload | **RESOLVED** |
| **C-05** | Standardized `app_private.consume_worker_nonce(p_nonce text, p_ttl_seconds integer default 120)` | **RESOLVED** |
| **C-06** | Added explicit `O-02` overrun control policy choice to `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md` | **RESOLVED** |
| **C-07** | Synchronized `POST .../content` (`200; 400, 403, 404, 409, 413, 415, 422, 503`) and `POST /api/internal/worker/drain` (`200; 401, 403, 409, 429, 503`) | **RESOLVED** |
