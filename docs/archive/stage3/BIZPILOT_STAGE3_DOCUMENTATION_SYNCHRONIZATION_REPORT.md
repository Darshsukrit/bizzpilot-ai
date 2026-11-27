# BIZPILOT AI — STAGE 3 DOCUMENTATION SYNCHRONIZATION REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Authorization:** Stage 3 Documentation Synchronization & Reconciliation ONLY (Zero implementation, SQL, migrations, `pgvector`, dependency, or Git changes)

---

## 1. Executive Summary

All 23 `PARTIAL` / `FAIL` findings identified in `BIZPILOT_STAGE3_CORRECTION_VERIFICATION_REPORT.md` (alongside the 1 existing `PASS`, `CH-F1`) have been synchronized across the Stage 3 design proposals and canonical `docs/` specifications. The Stage 1 baseline remains untouched (`2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`), and all 4 Stage 3 owner gates (`O-02`, `O-04`, `O-05`, `O-08`) remain **OPEN**.

---

## 2. Exact Files Changed or Created

### Modified Specifications (10 Files)
1. `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md` (corrected summary count to **5 P0 / 13 P1 / 6 P2 = 24 total**)
2. `BIZPILOT_STAGE3_CONTRACT_DESIGN.md`
3. `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`
4. `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`
5. `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`
6. `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`
7. `docs/AI_RAG_MEMORY_SPEC.md`
8. `docs/DATA_MODEL.md`
9. `docs/API_CONTRACTS.md`
10. `docs/DECISIONS.md`

### Created Deliverables (2 Files)
1. `BIZPILOT_STAGE3_DOCUMENTATION_SYNCHRONIZATION_REPORT.md` (this file)
2. `BIZPILOT_STAGE3_POST_SYNC_VERIFICATION_CHECKLIST.md`

---

## 3. Authoritative Contract Decisions Used

1. **Worker Security:** `bizpilot_worker` (`NOLOGIN`, `SET search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`, explicit RLS under `FORCE RLS`, no `service_role`/`BYPASSRLS`), raw 256-bit CSPRNG `claim_token` (SHA-256 `claim_token_hash` stored), `p_processing_version` + `FOR UPDATE` lease/status fencing, job-derived `business_id`/`document_id` in `complete_document_purge`, scoped `storage.objects` RLS/signed URLs, and HMAC-SHA256 (`<= 60s` skew, DB `worker_request_nonces`, dual-key rotation, `429`) on `/api/internal/worker/drain`.
2. **Parser Isolation:** Isolated OS process/container/microVM (`memory.max = 256MiB`, CPU quota, read-only FS, zero network egress, zero env secrets, `30s` `SIGKILL` timeout). Node `worker_threads` and in-process Vercel Serverless PDF parsing are explicitly prohibited.
3. **Atomic AI Budget:** `ai_monthly_budgets` + `ai_usage_reservations` (`reserve` $\to$ `settle` / `release` + expired reaper + conservative fallback + nullable `actor_user_id` for `doc_embed`). At 100% cap (USD 25/mo), **all** LLM/embedding calls stop (`429`); Stage 1 ops & `DELETE`/purge remain 100% available.
4. **Deletion & Retention:** Cross-request caching prohibited (`no-store` DB reads); post-LLM DB `ready`/`active` re-check before `200`; `memory_items` tombstone scrubbing (`status = 'deleted'`, `content/normalized_key/embedding/embedding_model = NULL`); document `DELETE` (`202`) cancels `queued`/`retry_wait` jobs and purges in strict order (`DB chunks -> Storage delete treating 404 as success -> complete_document_purge`, with `purge-retry` for `deletion_failed`); `204` `Idempotency-Key` replays `204` empty body with `X-Idempotency-Replayed: true`; explicit 5-tier backup/provider retention disclosure.
5. **Assistant & Data Model:** Per-table `FORCE RLS` predicates (including `messages` join to `conversations.owner_user_id = auth.uid()`, zero direct client `SELECT` on `document_chunks`), `document_jobs` partial unique index + `FOR UPDATE SKIP LOCKED`, `attention_items` source verification/auto-resolve, `memory_items` cycle/scope checks, `get_expense_summary` `submitted_by = auth.uid()` for Members, deterministic `facts[]` + `sourceRef` validation, 0-row `INSUFFICIENT_DATA` short-circuit, sole vs. mixed disabled-module handling, and advisory-only `suggestedNextSteps`.

---

## 4. Traceability Matrix (`CH-A1` through `CH-F3`)

| ID | Sev | Prior Verdict | Sync Action & Target Locations | Sync Status |
|---|---|---|---|---|
| **CH-A1** | P0 | FAIL | `CONTRACT_DESIGN.md` §3.1, `DATA_MODEL_PROPOSAL.md` §2 (`document_jobs.target_processing_version`), `docs/DATA_MODEL.md` (`document_jobs`), `SECURITY_THREAT_MODEL.md` (`T3-05`) | **Synchronized** |
| **CH-A2** | P1 | FAIL | `CONTRACT_DESIGN.md` §3.1 (`p_claim_token` raw 256-bit CSPRNG), `SECURITY_THREAT_MODEL.md` (`T3-05`), `docs/DATA_MODEL.md` (`document_jobs`) | **Synchronized** |
| **CH-A3** | P1 | PARTIAL | `CONTRACT_DESIGN.md` §3.1, `SECURITY_THREAT_MODEL.md` §1.2, `API_CONTRACT_PROPOSAL.md` §2–3, `OWNER_DECISION_PACKET.md` (`O-04`), `docs/API_CONTRACTS.md`, `DATA_MODEL_PROPOSAL.md` (`worker_request_nonces`) | **Synchronized** |
| **CH-A4** | P1 | PARTIAL | `CONTRACT_DESIGN.md` §3.1 (`REVOKE ALL FROM PUBLIC`, `complete_document_purge(p_job_id, p_claim_token)`, `storage.objects` RLS), `DATA_MODEL_PROPOSAL.md` §3 (`bizpilot_worker` RLS) | **Synchronized** |
| **CH-B1** | P0 | FAIL | `CONTRACT_DESIGN.md` §5.1, `SECURITY_THREAT_MODEL.md` §1.4 & `T3-04`, `OWNER_DECISION_PACKET.md` (`O-08`), `docs/AI_RAG_MEMORY_SPEC.md` | **Synchronized** |
| **CH-B2** | P1 | FAIL | `CONTRACT_DESIGN.md` §3.1 & §5.1, `OWNER_DECISION_PACKET.md` (`O-04` Option B Vercel Serverless in-process PDF parsing incompatibility explicitly flagged; Option A Separate Worker/Parser Container recommended) | **Synchronized** |
| **CH-B3** | P2 | FAIL | `SECURITY_THREAT_MODEL.md` §3.4, `docs/AI_RAG_MEMORY_SPEC.md` (hostile PDF fixture list) | **Synchronized** |
| **CH-C1** | P0 | PARTIAL | `CONTRACT_DESIGN.md` §2.2, `DATA_MODEL_PROPOSAL.md` §2, `SECURITY_THREAT_MODEL.md` (`T3-08`), `OWNER_DECISION_PACKET.md` (`O-02`), `docs/DATA_MODEL.md` | **Synchronized** |
| **CH-C2** | P2 | FAIL | `CONTRACT_DESIGN.md` §2.2, `OWNER_DECISION_PACKET.md` (`O-02`), `docs/AI_RAG_MEMORY_SPEC.md`, `docs/DECISIONS.md` (`D-043`), `SECURITY_THREAT_MODEL.md` (`T3-08`) | **Synchronized** |
| **CH-D1** | P1 | FAIL | `CONTRACT_DESIGN.md` §4, `API_CONTRACT_PROPOSAL.md` §1.1, `SECURITY_THREAT_MODEL.md` (`T3-06`), `docs/AI_RAG_MEMORY_SPEC.md`, `docs/API_CONTRACTS.md` | **Synchronized** |
| **CH-D2** | P1 | FAIL | `CONTRACT_DESIGN.md` §4, `API_CONTRACT_PROPOSAL.md` §4.3, `SECURITY_THREAT_MODEL.md` (`T3-06`), `docs/AI_RAG_MEMORY_SPEC.md` (step 8) | **Synchronized** |
| **CH-D3** | P1 | PARTIAL | `CONTRACT_DESIGN.md` §4, `DATA_MODEL_PROPOSAL.md` §2 (`memory_items`), `SECURITY_THREAT_MODEL.md` (`T3-06`), `docs/DATA_MODEL.md`, `docs/AI_RAG_MEMORY_SPEC.md` | **Synchronized** |
| **CH-D4** | P1 | PARTIAL | `CONTRACT_DESIGN.md` §3.1 & §4, `API_CONTRACT_PROPOSAL.md` §3 (`DELETE`), `SECURITY_THREAT_MODEL.md` (`T3-06`), `docs/DATA_MODEL.md`, `docs/AI_RAG_MEMORY_SPEC.md`, `docs/API_CONTRACTS.md` | **Synchronized** |
| **CH-D5** | P1 | PARTIAL | `CONTRACT_DESIGN.md` §4, `API_CONTRACT_PROPOSAL.md` §3 (`purge-retry`), `docs/AI_RAG_MEMORY_SPEC.md`, `docs/API_CONTRACTS.md` | **Synchronized** |
| **CH-D6** | P2 | FAIL | `API_CONTRACT_PROPOSAL.md` §1.1, `docs/API_CONTRACTS.md` (`204` idempotency replay) | **Synchronized** |
| **CH-D7** | P2 | PARTIAL | `CONTRACT_DESIGN.md` §4, `API_CONTRACT_PROPOSAL.md` §1.1, `SECURITY_THREAT_MODEL.md` (`T3-06`), `OWNER_DECISION_PACKET.md` (`O-05`) | **Synchronized** |
| **CH-E1** | P0 | PARTIAL | `DATA_MODEL_PROPOSAL.md` §3 (`messages` join + all tables + `bizpilot_worker`), `docs/DATA_MODEL.md` (`conversations`/`messages`) | **Synchronized** |
| **CH-E2** | P1 | FAIL | `DATA_MODEL_PROPOSAL.md` §2 (`document_jobs` partial unique + `SKIP LOCKED` + `target_processing_version`), `docs/DATA_MODEL.md` | **Synchronized** |
| **CH-E3** | P1 | PARTIAL | `DATA_MODEL_PROPOSAL.md` §2 (`attention_items` auto-resolve + FKs), `docs/DATA_MODEL.md` & ERD | **Synchronized** |
| **CH-E4** | P1 | PARTIAL | `DATA_MODEL_PROPOSAL.md` §2 (`memory_items` `category` allowlist + composite FK + cycle check), `API_CONTRACT_PROPOSAL.md` §3 (`supersede` `FOR UPDATE`) | **Synchronized** |
| **CH-E5** | P2 | PARTIAL | `DATA_MODEL_PROPOSAL.md` §2 (`storage_key` check, explicit chunk delete, `ai_usage_events` indexes), `docs/DATA_MODEL.md` (`messages.business_id`) | **Synchronized** |
| **CH-F1** | P0 | PASS | Preserved in `docs/AI_RAG_MEMORY_SPEC.md` (`get_expense_summary`), `API_CONTRACT_PROPOSAL.md` §4.1, `SECURITY_THREAT_MODEL.md` (`T3-02`) | **Synchronized** |
| **CH-F2** | P1 | PARTIAL | `API_CONTRACT_PROPOSAL.md` §4.1–4.2, `SECURITY_THREAT_MODEL.md` (`T3-03`), `docs/AI_RAG_MEMORY_SPEC.md` (step 4 & 8) | **Synchronized** |
| **CH-F3** | P2 | FAIL | `API_CONTRACT_PROPOSAL.md` §4.2 & §4.4, `SECURITY_THREAT_MODEL.md` (`T3-01`), `docs/AI_RAG_MEMORY_SPEC.md` (step 3 & 9) | **Synchronized** |

---

## 5. Unresolved Owner Decisions, Stage 1 Compatibility & Verification Status

- **Owner Gates Still OPEN:** `O-02` (AI provider/models/dimension/budget), `O-04` (worker container/auth/storage), `O-05` (privacy/retention/legal), and `O-08` (PDF parser/sandbox/AV).
- **Stage 1 Compatibility & Fingerprint:** `pnpm run check:workspace` passed; Stage 1 source fingerprint remains `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`.
- **Implementation Authorization Status:** **NOT AUTHORIZED.** Next step is an independent post-synchronization verification pass using [BIZPILOT_STAGE3_POST_SYNC_VERIFICATION_CHECKLIST.md](BIZPILOT_STAGE3_POST_SYNC_VERIFICATION_CHECKLIST.md).
