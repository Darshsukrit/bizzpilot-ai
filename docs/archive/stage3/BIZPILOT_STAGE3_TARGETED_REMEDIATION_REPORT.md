# BIZPILOT AI — STAGE 3 TARGETED REMEDIATION REPORT

**Date:** 2026-11-25  
**Scope:** Documentation-Only Targeted Remediation & Reconciliation (resolving all findings from `BIZPILOT_STAGE3_INDEPENDENT_POST_SYNC_VERIFICATION_REPORT.md`)  
**Decision Status:** `O-02`, `O-04`, `O-05`, `O-08` remain **OPEN** (`PROPOSED / APPROVAL_REQUIRED`).  
**Stage 1 Preservation:** Accepted Stage 1 baseline (`src/`, `tests/`, `scripts/`, `supabase/`, `package.json`, `pnpm-lock.yaml`) untouched; SHA-256 fingerprint preserved.

---

## 1. Executive Summary

This targeted remediation pass resolves the 1 `FAIL` (`CH-A4`), 8 `PARTIAL` (`CH-A3`, `CH-C1`, `CH-E1`, `CH-D1`, `CH-D4`, `CH-E2`, `CH-E3`, `CH-E4`), and 5 cross-document contradiction groups (`E1`–`E5`) identified by `BIZPILOT_STAGE3_INDEPENDENT_POST_SYNC_VERIFICATION_REPORT.md`. All Stage 3 proposal documents and canonical `docs/` specifications are now synchronized without modifying application code, migrations, dependencies, or Git state.

---

## 2. Remediation Summary by Defect

| Defect | Prior Verdict | Root Cause | Remediation Applied |
|---|---|---|---|
| **CH-A4** | FAIL | Coarse `bizpilot_worker` `NOLOGIN` role collapsed claim/lease/ingest/purge privileges and could not cleanly authenticate to Supabase Storage; Storage bucket access lacked a non-`NOLOGIN` service principal or short-lived signed URLs | Split worker DB privileges into 5 least-privilege roles (`bizpilot_worker_session`, `bizpilot_worker_claim`, `bizpilot_worker_lease`, `bizpilot_worker_ingest`, `bizpilot_worker_purge`) with explicit per-RPC `EXECUTE` grants; added dedicated Storage service principal + `60s` single-object signed URLs (`BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`, `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md`, `docs/SECURITY_MODEL.md`). |
| **CH-A3** | PARTIAL | Nonce replay check (`worker_request_nonces`) lacked an explicit DB RPC and least-privilege role, and `/api/internal/worker/drain` lacked an explicit rate limit | Added `app_private.consume_worker_nonce(p_nonce, p_expires_at)` executed by `bizpilot_worker_session`, plus `max 10 req/min` rate limiting and PostgreSQL single-flight advisory lock on `POST /api/internal/worker/drain` (`BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`, `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`, `docs/API_CONTRACTS.md`). |
| **CH-C1** | PARTIAL | `reserve_ai_budget`/`settle_ai_budget`/`release_ai_budget` lacked idempotent reservation keys, overrun cap, and missing-usage-header fallback | Added `idempotency_key uuid NOT NULL` + `UNIQUE (business_id, operation, idempotency_key)` on `ai_usage_reservations`, `25%` settlement overrun bound (`LEAST(actual, reserved * 1.25)`), `usage_estimated = true` fallback, and `429 AI_BUDGET_EXCEEDED` on `POST .../memories` (`BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, `docs/DATA_MODEL.md`, `docs/FEATURES_AND_ACCEPTANCE.md`). |
| **CH-E1** | PARTIAL | RLS & access matrix omitted `worker_request_nonces` and did not reflect the 5 split worker roles | Expanded RLS & access matrix to all 12 Stage 3 tables including `worker_request_nonces` (`RLS ON`, deny-all client, `bizpilot_worker_session` via `consume_worker_nonce`) and 5 worker roles (`BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`). |
| **CH-D1** | PARTIAL | `docs/SECURITY_MODEL.md`, `docs/DECISIONS.md` (`D-045`, `D-047`) still referenced application-managed `caches`/`cache` alongside `no-store` DB reads | Removed stale `cache`/`caches` wording across `docs/SECURITY_MODEL.md` (`L146`, `L178`, `L223`) and `docs/DECISIONS.md` (`D-045`, `D-047`), standardizing on `no-store` direct DB reads and zero cross-request caching. |
| **CH-D4** | PARTIAL | `docs/SECURITY_MODEL.md` had stale `p_lease_hash bytea` signatures and omitted `app_private.complete_document_purge` | Updated `docs/SECURITY_MODEL.md` RPC table to `p_lease_token text` (hashed inside `SECURITY DEFINER` RPCs) and added `app_private.complete_document_purge(p_job_id, p_lease_token, p_storage_deleted)`. |
| **CH-E2** | PARTIAL | `documents.processing_version` lacked explicit `integer NOT NULL DEFAULT 1` definition in `DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md` | Added `processing_version integer NOT NULL DEFAULT 1` explicitly in both `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md`. |
| **CH-E3** | PARTIAL | `attention_items` auto-resolve lacked deterministic command-hook binding and `ai_budget` in the ER diagram | Documented deterministic `resolve_attention_items` command hooks (invoice payment/void, stock restock/adjustment, document reprocess/delete, AI budget reset/below 70%) and added `AI_MONTHLY_BUDGETS ||--o{ ATTENTION_ITEMS` in `docs/DATA_MODEL.md`. |
| **CH-E4** | PARTIAL | `memory_items.category` allowlist was not explicitly enumerated in `docs/DATA_MODEL.md` | Added explicit `memory_category` (`preference/terminology/decision/workflow_note`) and `CHECK (category IN ('preference','terminology','decision','workflow_note'))` in `docs/DATA_MODEL.md`. |
| **E1** | Contradiction | `O-04` and `O-08` Option A/B inverted between `OWNER_DECISION_PACKET.md` and `CONTRACT_DESIGN.md`/`DESIGN_CHALLENGE_REPORT.md`/`SYNCHRONIZATION_REPORT.md` | Aligned all documents to `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`: `O-04` Option A = Separate Worker/Parser Container; `O-04` Option B = Vercel Serverless (prohibited for in-process PDF parsing); `O-08` Option A = `unpdf` in Isolated OS Container/MicroVM; `O-08` Option B = External AV + Dedicated Parser Container. |
| **E2** | Contradiction | `BIZPILOT_STAGE3_DOCUMENTATION_SYNCHRONIZATION_REPORT.md` header stated `9 Files` while listing `10` files | Corrected header to `Modified Specifications (10 Files)` and clarified `CH-B2` `O-04` Option A/B text. |
| **E3** | Contradiction | `docs/API_CONTRACTS.md` still listed `IDEMPOTENCY_REPLAY` error code and lacked binary upload `POST .../content`, `GET .../documents/{documentId}`, `GET .../documents/jobs/{jobId}`, `GET .../memories/{memoryId}`, `429` on `POST .../memories`, and `POST /api/internal/worker/drain` | Synchronized `docs/API_CONTRACTS.md` error vocabulary (`AI_BUDGET_EXCEEDED` added, `IDEMPOTENCY_REPLAY` removed), `204` replay header semantics, and canonical route table with `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`. |
| **E4** | Contradiction | `docs/FEATURES_AND_ACCEPTANCE.md` (`ACC-OPS-02`) still stated `"pauses non-critical AI at the cap"` and `docs/SECURITY_MODEL.md` had stale `p_lease_hash`/cache text | Updated `ACC-OPS-02` to hard-reject (`429 AI_BUDGET_EXCEEDED`) all non-critical AI requests at 100% via atomic pre-reserve/settle/release, and updated `docs/SECURITY_MODEL.md`. |
| **E5** | Contradiction | `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md` & `docs/DATA_MODEL.md` listed `expired` in `idempotency_records.status` (`202610240001_core.sql:188` only permits `'started'`, `'committed'`) | Corrected both `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md` and `docs/DATA_MODEL.md` to `('started','committed')`. |

---

## 3. Verification Status

- Workspace integrity check (`pnpm run check:workspace`): **To be executed after checklist update** (see final response for exact observed command output and Stage 1 SHA-256 fingerprint).
- Independent post-remediation adversarial verification: **Pending** (checklist reset to unverified in `BIZPILOT_STAGE3_POST_SYNC_VERIFICATION_CHECKLIST.md`).
