# BIZPILOT AI — INDEPENDENT STAGE 3 POST-SYNCHRONIZATION VERIFICATION REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Verification Date:** November 25, 2026  
**Mode:** Strictly Read-Only Independent Adversarial Verification (`egm-design`, `egm-codebase-details`, `egm-structural`)  
**Executive Verdict:** **NOT READY FOR OWNER DECISIONS**

---

## 1. Executive Verdict

Under Section 5 verdict rules, the Stage 3 specifications are **NOT READY FOR OWNER DECISIONS** because:
1. Two **P0** findings remain **PARTIAL** (`CH-C1` atomic budget reservation defects, `CH-E1` missing `worker_request_nonces` RLS policy).
2. One **P1** security finding is **FAIL** (`CH-A4` `NOLOGIN` `bizpilot_worker` role vs. Supabase Storage HTTP authentication), and six **P1** findings remain **PARTIAL** (`CH-A3`, `CH-D1`, `CH-D4`, `CH-E2`, `CH-E3`, `CH-E4`).
3. Material cross-document contradictions remain (`O-04`/`O-08` Option A/B letter inversion, stale `p_lease_hash`/`caches` in `docs/SECURITY_MODEL.md`, stale `non-critical AI` in `docs/FEATURES_AND_ACCEPTANCE.md:85`, and route-table drift in `docs/API_CONTRACTS.md`).

---

## 2. Exact Files Inspected & Verification Methodology

- **Stage 3 & Canonical Docs (Read-Only):** All 14 required input documents plus `docs/SECURITY_MODEL.md`, `docs/FEATURES_AND_ACCEPTANCE.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/TEST_STRATEGY.md`, `docs/TRACEABILITY.md`, and `docs/OWNER_APPROVAL_PACKET.md`.
- **Stage 1 Code & SQL (Read-Only):** `src/server/http.ts`, `src/server/errors.ts`, `src/server/session.ts`, `src/server/dal.ts`, `src/shared/contracts.ts`, `supabase/migrations/202610240001_core.sql`, `202610240005_reads.sql`, `202610240006_commands.sql`.
- **Methodology:** Independent 3-agent adversarial audit (`egm-design` for A–C & Stage 1, `egm-codebase-details` for D–F & Stage 1, `egm-structural` for cross-document consistency) + `pnpm run check:workspace`.

---

## 3. P0 / P1 / P2 Findings Scorecard (24 Reconciled Findings)

| Severity | Total | PASS | PARTIAL | FAIL | NOT VERIFIED |
|---|---:|---:|---:|---:|---:|
| **P0 (Critical)** | 5 | 3 | 2 | 0 | 0 |
| **P1 (High)** | 13 | 6 | 6 | 1 | 0 |
| **P2 (Medium)** | 6 | 6 | 0 | 0 | 0 |
| **Total** | **24** | **15** | **8** | **1** | **0** |

*(Runtime execution of Stage 3 SQL, `pgvector`, OpenAI/Gemini APIs, and `unpdf` hostile-PDF fixtures remains **NOT VERIFIED** as this is a design-only phase.)*

---

## 4. `CH-A1` through `CH-F3` Findings Matrix & Evidence

| ID | Sev | Verdict | Exact Evidence & Reasoning |
|---|---|---|---|
| **CH-A1** | P0 | **PASS** | `p_processing_version` + `FOR UPDATE` lease/status guards and `target_processing_version` synchronized across `CONTRACT_DESIGN.md:49,51`, `DATA_MODEL_PROPOSAL.md:27`, `docs/DATA_MODEL.md:77`, `SECURITY_THREAT_MODEL.md:27`, `docs/AI_RAG_MEMORY_SPEC.md:192`. |
| **CH-A2** | P1 | **PASS** | 256-bit CSPRNG `claim_token`, SHA-256 `claim_token_hash` storage, and raw `p_claim_token` verification synchronized (`CONTRACT_DESIGN.md:49-53`, `SECURITY_THREAT_MODEL.md:27`, `DATA_MODEL_PROPOSAL.md:27`, `docs/DATA_MODEL.md:77`). *(Impl note: schema-qualify `extensions.digest`/`gen_random_bytes` under fixed `search_path`.)* |
| **CH-A3** | P1 | **PARTIAL** | HMAC-SHA256, `<= 60s` skew, dual-key rotation, and `worker_request_nonces` added (`CONTRACT_DESIGN.md:57-58`, `API_CONTRACT_PROPOSAL.md:20,29,52`, `DATA_MODEL_PROPOSAL.md:35`). **Gaps:** `worker_request_nonces` has `FORCE RLS` with **no RLS policy** (`DATA_MODEL_PROPOSAL.md:42-50`); `/api/internal/worker/drain` has **no defined DB credential/role** to access `worker_request_nonces` without `service_role`; `429` threshold/store is unspecified. |
| **CH-A4** | P1 | **FAIL** | `REVOKE ALL FROM PUBLIC`, `SET search_path`, and job-derived `complete_document_purge(p_job_id, p_claim_token)` are present (`CONTRACT_DESIGN.md:48,53`). **Blocker:** `CONTRACT_DESIGN.md:48` defines `bizpilot_worker` as `NOLOGIN` and grants `EXECUTE` to an unnamed session role, while `CONTRACT_DESIGN.md:56`, `DATA_MODEL_PROPOSAL.md:50`, `OWNER_DECISION_PACKET.md:25`, and `SECURITY_THREAT_MODEL.md:27` scope `storage.objects` RLS to `bizpilot_worker`. A `NOLOGIN` role cannot authenticate to Supabase Storage HTTP API as a JWT role claim, and minting signed URLs without `service_role` is unspecified. |
| **CH-B1** | P0 | **PASS** | `worker_threads` prohibited; isolated OS container/microVM (`memory.max = 256MiB`, CPU quota, `30s` `SIGKILL`, `read_only: true`, zero egress/secrets) synchronized (`CONTRACT_DESIGN.md:80-86`, `SECURITY_THREAT_MODEL.md:14,26`, `OWNER_DECISION_PACKET.md:45,49`, `docs/AI_RAG_MEMORY_SPEC.md:193`). |
| **CH-B2** | P1 | **PASS** | In-process Vercel Serverless PDF parsing prohibited (`CONTRACT_DESIGN.md:61,80-81`, `OWNER_DECISION_PACKET.md:25-26`, `SECURITY_THREAT_MODEL.md:14`). *(See Contradiction #1 on `O-04` Option A/B letter inversion.)* |
| **CH-B3** | P2 | **PASS** | All 8 hostile PDF fixture categories present in `SECURITY_THREAT_MODEL.md:40-48` and `docs/AI_RAG_MEMORY_SPEC.md:97`. |
| **CH-C1** | P0 | **PARTIAL** | `ai_monthly_budgets`, `ai_usage_reservations`, `usage_estimated`, and nullable `actor_user_id` for `doc_embed` added (`CONTRACT_DESIGN.md:34-40`, `DATA_MODEL_PROPOSAL.md:32-33`, `docs/DATA_MODEL.md:78-79`). **4 Defects:** (1) `ai_usage_reservations` (`DATA_MODEL_PROPOSAL.md:32`) lacks `idempotency_key` + `UNIQUE` constraint despite `reserve_ai_budget(..., p_idempotency_key)`; (2) `settle_ai_budget` (`CONTRACT_DESIGN.md:36`) references undeclared `p_reserved_microusd` and lacks `FOR UPDATE` + `status = 'active'` guard against concurrent reaper; (3) `ai_usage_reservations` / `settle_ai_budget` omit `actor_user_id` needed for `ai_usage_events`; (4) "bounded overrun settlement" (`CONTRACT_DESIGN.md:36`) has no numeric bound. |
| **CH-C2** | P2 | **PASS** | All LLM/embedding calls pause at 100% cap while Stage 1 ops and `DELETE`/purge remain available (`CONTRACT_DESIGN.md:41`, `OWNER_DECISION_PACKET.md:16`, `docs/AI_RAG_MEMORY_SPEC.md:34,191`, `docs/DECISIONS.md:131`). *(Legacy `ACC-OPS-02` wording noted in Contradiction #5.)* |
| **CH-D1** | P1 | **PARTIAL** | `no-store` / no cross-request caching added to `API_CONTRACT_PROPOSAL.md:15`, `CONTRACT_DESIGN.md:70`, `docs/API_CONTRACTS.md:74`, `docs/AI_RAG_MEMORY_SPEC.md:134,162`; **stale** `"application-managed caches"` / `cache` remains in `docs/SECURITY_MODEL.md:146,177,222` and `docs/DECISIONS.md:133,135`. |
| **CH-D2** | P1 | **PASS** | Post-LLM DB `ready`/`active` re-check failing closed to `422 INSUFFICIENT_DATA` synchronized (`API_CONTRACT_PROPOSAL.md:60`, `docs/AI_RAG_MEMORY_SPEC.md:23`, `CONTRACT_DESIGN.md:70`, `SECURITY_THREAT_MODEL.md:28`, `OWNER_DECISION_PACKET.md:35`). |
| **CH-D3** | P1 | **PASS** | Tombstone `CHECK` + 4-column `NULL` scrub synchronized (`DATA_MODEL_PROPOSAL.md:30`, `docs/DATA_MODEL.md:73`, `docs/AI_RAG_MEMORY_SPEC.md:162`, `docs/API_CONTRACTS.md:74`). |
| **CH-D4** | P1 | **PARTIAL** | `DELETE` cancelling `queued`/`retry_wait` + `complete_document_job` checking `documents.status = 'processing'` synchronized (`CONTRACT_DESIGN.md:51,69`, `API_CONTRACT_PROPOSAL.md:41`, `docs/DATA_MODEL.md:69`, `docs/AI_RAG_MEMORY_SPEC.md:136`); **stale** `p_lease_hash bytea` signature remains in `docs/SECURITY_MODEL.md:140,149`. |
| **CH-D5** | P1 | **PASS** | Strict purge order (`DB chunks -> Storage delete treating 404 as success -> complete_document_purge`) and `POST .../purge-retry` (`202`) synchronized (`API_CONTRACT_PROPOSAL.md:13,41-42`, `docs/API_CONTRACTS.md:129`, `docs/DATA_MODEL.md:69`, `docs/AI_RAG_MEMORY_SPEC.md:134,136`). |
| **CH-D6** | P2 | **PASS** | `204 No Content` empty body + `X-Idempotency-Replayed: true` synchronized (`API_CONTRACT_PROPOSAL.md:16`, `docs/API_CONTRACTS.md:24`). |
| **CH-D7** | P2 | **PASS** | 5-tier live store / WAL backup (7–30d) / provider abuse-log (30d/55d) / `messages` retention disclosures synchronized (`API_CONTRACT_PROPOSAL.md:17`, `CONTRACT_DESIGN.md:72-73`, `SECURITY_THREAT_MODEL.md:28`, `OWNER_DECISION_PACKET.md:38`, `docs/AI_RAG_MEMORY_SPEC.md:136`). |
| **CH-E1** | P0 | **PARTIAL** | Explicit `FORCE RLS` predicates defined for 11 tables + `bizpilot_worker` (`DATA_MODEL_PROPOSAL.md:39-50`, `docs/DATA_MODEL.md:70-72`), **but** `worker_request_nonces` (`DATA_MODEL_PROPOSAL.md:35`) has **no RLS policy** in Section 3. |
| **CH-E2** | P1 | **PARTIAL** | `document_jobs` partial unique index, `target_processing_version`, and `FOR UPDATE SKIP LOCKED` added (`DATA_MODEL_PROPOSAL.md:27`, `docs/DATA_MODEL.md:77`), **but** `documents.processing_version` lacks `NOT NULL DEFAULT 1` (`DATA_MODEL_PROPOSAL.md:25`, `docs/DATA_MODEL.md:69`). |
| **CH-E3** | P1 | **PARTIAL** | `source_type` allowlist, `dismissed_by` FK, `version`, and partial unique index added (`DATA_MODEL_PROPOSAL.md:31`, `docs/DATA_MODEL.md:75`), **but** auto-resolve mechanism (`"via SECURITY DEFINER derivation"`) is underspecified and `docs/DATA_MODEL.md:111-114` ER diagram omits `ai_budget`. |
| **CH-E4** | P1 | **PARTIAL** | `supersedes_id <> id`, partial unique `(business_id, supersedes_id)`, `category` allowlist, and `FOR UPDATE` scope check added (`DATA_MODEL_PROPOSAL.md:30`, `API_CONTRACT_PROPOSAL.md:47`), **but** `docs/DATA_MODEL.md:26,73` omits the explicit `category` allowlist values. |
| **CH-E5** | P2 | **PASS** | Explicit chunk deletion, `storage_key` prefix check, `worker_audit_events` job FK, `messages.business_id` sync, and `ai_usage_events` indexes synchronized (`DATA_MODEL_PROPOSAL.md:25-34`, `docs/DATA_MODEL.md:69-72`). |
| **CH-F1** | P0 | **PASS** | `get_expense_summary` Member isolation (`submitted_by = auth.uid()`) synchronized (`docs/AI_RAG_MEMORY_SPEC.md:66`, `API_CONTRACT_PROPOSAL.md:58`, `SECURITY_THREAT_MODEL.md:24,37`). |
| **CH-F2** | P1 | **PASS** | Deterministic `facts[]`, `sourceRef`/`recordOrDocumentId` validation, and 0-row `422 INSUFFICIENT_DATA` short-circuit with `ai_usage_events` settlement synchronized (`API_CONTRACT_PROPOSAL.md:58-59`, `docs/AI_RAG_MEMORY_SPEC.md:19,23`, `SECURITY_THREAT_MODEL.md:25`). |
| **CH-F3** | P2 | **PASS** | Disabled-module `403` / mixed `limitations[]` and strictly advisory `suggestedNextSteps` synchronized (`docs/AI_RAG_MEMORY_SPEC.md:18,24`, `API_CONTRACT_PROPOSAL.md:59,61`, `SECURITY_THREAT_MODEL.md:23`). |

---

## 5. Cross-Document Contradiction Register

1. **Major — `O-04` / `O-08` Option Letter Inversion:** `OWNER_DECISION_PACKET.md:25-26,49-50` labels Separate Container as `O-04` Option A and Vercel Serverless as Option B, whereas `CONTRACT_DESIGN.md:61,81`, `DESIGN_CHALLENGE_REPORT.md:30,70`, and `SYNCHRONIZATION_REPORT.md:54` invert A and B.
2. **Major — `SYNCHRONIZATION_REPORT.md` File Count:** `SYNCHRONIZATION_REPORT.md:17` states `Modified Specifications (9 Files)` then lists **10** files (`L18-27`).
3. **Major — `docs/API_CONTRACTS.md` vs. `API_CONTRACT_PROPOSAL.md` Drift:** `PATCH .../memories/{id}` omits `422` in `docs/API_CONTRACTS.md:132`; `conversations` POST (`201`) and `GET .../documents/{id}`, `GET .../memories/{id}`, `GET .../documents/jobs/{jobId}`, binary upload/download, and `/api/internal/worker/drain` are inconsistent between prose and canonical tables (`docs/API_CONTRACTS.md:68,74,82,124-139`); `docs/API_CONTRACTS.md:22` still lists `IDEMPOTENCY_REPLAY` as an error code.
4. **Major — Stale `docs/SECURITY_MODEL.md` & `docs/FEATURES_AND_ACCEPTANCE.md`:** `docs/SECURITY_MODEL.md:140,146,148-150,177,222` still uses `p_lease_hash bytea` and `"application-managed caches"`; `docs/FEATURES_AND_ACCEPTANCE.md:85` (`ACC-OPS-02`) still says `"pauses non-critical AI"`.
5. **Minor — Stage 1 `idempotency_records.status` Misstatement:** `DATA_MODEL_PROPOSAL.md:15` claims Stage 1 SQL has `status in ('started','committed','expired')`, whereas `supabase/migrations/202610240001_core.sql:188` has `check (status in ('started','committed'))`.

---

## 6. Stage 1 Compatibility, Fingerprint, Workspace & Owner Gates

- **Workspace Integrity (`pnpm run check:workspace`):** `PASS: 20 Markdown files; 46 relative links; balanced fences; 7 migrations; exactly 16 application tables`.
- **Stage 1 Source Fingerprint:** `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762` (**UNCHANGED**).
- **Exact Repository Changes Observed:** Created only `BIZPILOT_STAGE3_INDEPENDENT_POST_SYNC_VERIFICATION_REPORT.md`. Zero edits to existing docs, source code, SQL, migrations, dependencies, or Git state.
- **Owner Gates Status:** `O-02`, `O-04`, `O-05`, and `O-08` all remain **OPEN**.
- **Final Recommendation:** Execute one targeted cleanup pass to resolve the 8 `PARTIAL` and 1 `FAIL` (`CH-A4`) items and the 5 cross-document contradictions above before presenting `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md` for owner gate approvals.
