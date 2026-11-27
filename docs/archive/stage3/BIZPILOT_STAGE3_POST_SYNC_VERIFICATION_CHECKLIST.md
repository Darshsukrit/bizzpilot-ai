# BIZPILOT AI — STAGE 3 POST-SYNC VERIFICATION CHECKLIST

**Purpose:** Concrete verification checklist for an independent post-synchronization verification agent.  
**Status:** **PENDING INDEPENDENT VERIFICATION** (Do not treat as passed until executed by a subsequent verification pass.)

---

## 1. Worker Security (`CH-A1` – `CH-A4`)
- [ ] Verify `BIZPILOT_STAGE3_CONTRACT_DESIGN.md` §3.1 specifies raw 256-bit CSPRNG `claim_token` on `claim_document_job`, SHA-256 `claim_token_hash` storage, and `p_claim_token text` on `renew`/`complete`/`fail`/`purge`.
- [ ] Verify `complete_document_job` requires `p_processing_version` and `FOR UPDATE` guards on `document_jobs` (`status = 'processing'`, `lease_expires_at > now()`) and `documents` (`status = 'processing'`).
- [ ] Verify `complete_document_purge` derives `business_id` and `document_id` solely from `document_jobs` (no separate `p_document_id` parameter).
- [ ] Verify `REVOKE ALL ON FUNCTION ... FROM PUBLIC`, `SET search_path = pg_catalog, pg_temp`, 5 split worker roles (`bizpilot_worker_session`, `bizpilot_worker_claim`, `bizpilot_worker_lease`, `bizpilot_worker_ingest`, `bizpilot_worker_purge`) with per-RPC `EXECUTE` grants, and dedicated Storage service principal + `60s` single-object signed URLs are present (`CONTRACT_DESIGN.md`, `DATA_MODEL_PROPOSAL.md`, `SECURITY_THREAT_MODEL.md`, `docs/SECURITY_MODEL.md`).
- [ ] Verify `/api/internal/worker/drain` specifies HMAC-SHA256 (`METHOD + PATH + TIMESTAMP + NONCE + BODY_SHA256`), `<= 60s` skew, `app_private.consume_worker_nonce` (`bizpilot_worker_session`) on `worker_request_nonces`, dual-key rotation, `max 10 req/min` rate limit, single-flight advisory lock, and `429` across `CONTRACT_DESIGN.md`, `API_CONTRACT_PROPOSAL.md`, `SECURITY_THREAT_MODEL.md`, `OWNER_DECISION_PACKET.md`, and `docs/API_CONTRACTS.md`.

## 2. Parser Isolation (`CH-B1` – `CH-B3`)
- [ ] Verify Node `worker_threads` and in-process Vercel Serverless PDF parsing are explicitly prohibited across `CONTRACT_DESIGN.md`, `SECURITY_THREAT_MODEL.md`, `OWNER_DECISION_PACKET.md`, and `docs/AI_RAG_MEMORY_SPEC.md`.
- [ ] Verify production sandbox specifies separate OS process/container/microVM (`memory.max = 256MiB`, CPU quota, read-only FS, zero network egress, zero env secrets, `30s` `SIGKILL` timeout).
- [ ] Verify hostile PDF fixtures (FlateDecode bomb, nested XObjects, `/JS` stripping, NUL/invalid UTF-8/`RLO` sanitization, encrypted/corrupt `xref`, `maxImageSize`) appear in both `SECURITY_THREAT_MODEL.md` §3.4 and `docs/AI_RAG_MEMORY_SPEC.md`.

## 3. Atomic AI Budget Enforcement (`CH-C1` – `CH-C2`)
- [ ] Verify pre-flight `SUM(estimated_cost_microusd)` is removed from `CONTRACT_DESIGN.md` §2.2 and replaced by `ai_monthly_budgets` + `ai_usage_reservations` (`reserve_ai_budget` / `settle_ai_budget` / `release_ai_budget` with `idempotency_key` `UNIQUE (business_id, operation, idempotency_key)`, `25%` overrun bound `LEAST(actual, reserved * 1.25)`, `usage_estimated = true` fallback, and expired reaper).
- [ ] Verify `ai_usage_events.actor_user_id` is nullable for `doc_embed` and `usage_estimated` is present in `DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md`.
- [ ] Verify `CONTRACT_DESIGN.md`, `OWNER_DECISION_PACKET.md`, `docs/AI_RAG_MEMORY_SPEC.md`, `docs/DECISIONS.md` (`D-043`), `docs/FEATURES_AND_ACCEPTANCE.md` (`ACC-OPS-02`), and `SECURITY_THREAT_MODEL.md` all state **all** non-critical LLM/embedding calls hard-reject (`429 AI_BUDGET_EXCEEDED`, including `POST .../memories`) at 100% cap while Stage 1 ops and document `DELETE`/purge remain available.

## 4. Memory & Document Deletion (`CH-D1` – `CH-D7`)
- [ ] Verify cross-request caching of `document_chunks` and `memory_items` is prohibited (`no-store` DB reads; zero stale `cache`/`caches` wording) across `CONTRACT_DESIGN.md`, `API_CONTRACT_PROPOSAL.md`, `SECURITY_THREAT_MODEL.md`, `docs/AI_RAG_MEMORY_SPEC.md`, `docs/API_CONTRACTS.md`, `docs/SECURITY_MODEL.md`, and `docs/DECISIONS.md` (`D-045`, `D-047`).
- [ ] Verify post-LLM DB `ready`/`active` re-check before `200` is specified in `API_CONTRACT_PROPOSAL.md`, `SECURITY_THREAT_MODEL.md`, `CONTRACT_DESIGN.md`, and `docs/AI_RAG_MEMORY_SPEC.md`.
- [ ] Verify `memory_items` tombstone `CHECK` scrubs `content`, `normalized_key`, `embedding`, and `embedding_model` to `NULL` on `status = 'deleted'`.
- [ ] Verify document `DELETE` cancels `queued` & `retry_wait` jobs, `complete_document_job` rejects non-`processing` docs, purge order (`DB chunks -> Storage delete treating 404 as success -> complete_document_purge`) is documented, `docs/SECURITY_MODEL.md` matches `p_lease_token text` + `complete_document_purge`, and `POST .../purge-retry` (`202`), `POST .../content`, `GET .../documents/{id}`, `GET .../documents/jobs/{jobId}`, `GET .../memories/{id}` are present in `API_CONTRACT_PROPOSAL.md` and `docs/API_CONTRACTS.md`.
- [ ] Verify `204` `Idempotency-Key` empty-body replay (`X-Idempotency-Replayed: true`), removal of `IDEMPOTENCY_REPLAY` from `docs/API_CONTRACTS.md`, and 5-tier backup/provider retention disclosures are consistent.

## 5. Data Model Integrity (`CH-E1` – `CH-E5`)
- [ ] Verify `DATA_MODEL_PROPOSAL.md` §3 defines explicit RLS predicates for all 12 Stage 3 tables (including `worker_request_nonces`, `messages` join to `conversations.owner_user_id = auth.uid()`, zero direct client `SELECT` on `document_chunks`, and all 5 split worker roles).
- [ ] Verify `documents.processing_version integer NOT NULL DEFAULT 1`, `document_jobs.target_processing_version`, partial unique index, `FOR UPDATE SKIP LOCKED` claim semantics, and `idempotency_records.status` `('started','committed')` in `DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md`.
- [ ] Verify `attention_items` (`source_type` allowlist including `ai_budget`, `dismissed_by` FK, `version`, deterministic `resolve_attention_items` command hooks, `AI_MONTHLY_BUDGETS ||--o{ ATTENTION_ITEMS` in `erDiagram`), `memory_items` (`category IN ('preference','terminology','decision','workflow_note')`, composite `supersedes_id` FK, `FOR UPDATE` scope match), `documents.storage_key` prefix check, and `messages.business_id` match across `DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md`.

## 6. Assistant Authorization & Cross-Document Checks (`CH-F1` – `CH-F3`, `E1`–`E5`, `G`)
- [ ] Verify `get_expense_summary` Member restriction (`submitted_by = auth.uid()`), deterministic `facts[]` + `sourceRef` validation, 0-row `INSUFFICIENT_DATA` short-circuit (settling `ai_usage_events`), sole (`403`) vs. mixed (`limitations[]`) disabled-module handling, and advisory-only `suggestedNextSteps`.
- [ ] Verify `O-04` and `O-08` Option A/B mapping in `CONTRACT_DESIGN.md`, `DESIGN_CHALLENGE_REPORT.md`, and `DOCUMENTATION_SYNCHRONIZATION_REPORT.md` matches `OWNER_DECISION_PACKET.md` (`O-04` Option A = Separate Container; `O-08` Option A = `unpdf` in Isolated Container/MicroVM), and `SYNCHRONIZATION_REPORT.md` header states `10 Files`.
- [ ] Verify `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md:12` states `5 P0, 13 P1, 6 P2` (24 total).
- [ ] Verify `O-02`, `O-04`, `O-05`, and `O-08` remain **OPEN** (`PROPOSED` / `APPROVAL_REQUIRED`).
- [ ] Verify `pnpm run check:workspace` passes and Stage 1 fingerprint equals `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`.
