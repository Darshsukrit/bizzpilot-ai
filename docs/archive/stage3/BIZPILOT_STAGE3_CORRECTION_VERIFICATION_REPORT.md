# BIZPILOT AI — STAGE 3 CORRECTION VERIFICATION REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Verification Date:** November 25, 2026  
**Mode:** Strictly Read-Only Adversarial Verification (`egm-design` + `egm-codebase-details`)  
**Executive Verdict:** **NOT READY FOR OWNER DECISIONS**

---

## 1. Executive Verdict

The Stage 3 specifications are **NOT READY** for final owner gate decisions (`O-02`, `O-04`, `O-05`, `O-08`) or subsequent implementation authorization.

While `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md` accurately diagnosed 24 architectural/security flaws (and `docs/AI_RAG_MEMORY_SPEC.md` + `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md` + `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md` received partial addenda), **most corrections were never propagated** to `BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`, `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`, `docs/DATA_MODEL.md`, or `docs/API_CONTRACTS.md`, and several P0/P1 items remain incomplete even in the updated files.

### Summary Scorecard (24 Reconciled Challenge Findings)

| Severity | Total | PASS | PARTIAL | FAIL | NOT VERIFIED |
|---|---:|---:|---:|---:|---:|
| **P0 (Critical)** | 5 | 1 | 2 | 2 | 0 |
| **P1 (High)** | 13 | 0 | 8 | 5 | 0 |
| **P2 (Medium)** | 6 | 0 | 2 | 4 | 0 |
| **Total** | **24** | **1** | **12** | **11** | **0** |

**Count Reconciliation:** `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md:12` erroneously states `5 P0, 12 P1, 4 P2` (21 total), whereas the actual rows (`L21-64`) contain **5 P0, 13 P1, 6 P2** (**24 total**).

---

## 2. Verification Scope & Exact Files Inspected

All 11 Stage 3 documents were inspected read-only:
- `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md`
- `BIZPILOT_STAGE3_CONTRACT_DESIGN.md`
- `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`
- `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`
- `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`
- `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`
- `docs/AI_RAG_MEMORY_SPEC.md`
- `docs/DATA_MODEL.md`
- `docs/API_CONTRACTS.md`
- `docs/DECISIONS.md`
- `docs/TECHNICAL_RESOURCES.md`

---

## 3. Findings Matrix (`CH-A1` through `CH-F3`)

### Area A — Worker Security
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-A1** | P0 | **FAIL** | Lease-expiry/reprocess race noted in `AI_RAG_MEMORY_SPEC.md:192`, **but not applied** to `CONTRACT_DESIGN.md:47` (`complete_document_job` still lacks `p_processing_version` and `FOR UPDATE` lease/status guards) or `DATA_MODEL_PROPOSAL.md:27` / `docs/DATA_MODEL.md:77` (`document_jobs` lacks `target_processing_version`). |
| **CH-A2** | P1 | **FAIL** | Hash-as-bearer anti-pattern noted in `AI_RAG_MEMORY_SPEC.md:192`, **but not applied** to `CONTRACT_DESIGN.md:46-49` (all 4 worker RPCs still take `p_claim_token_hash`) or `SECURITY_THREAT_MODEL.md:26` (`T3-05` still says `claim_document_job` returns `claim_token_hash`). |
| **CH-A3** | P1 | **PARTIAL** | `API_CONTRACT_PROPOSAL.md:51` and `AI_RAG_MEMORY_SPEC.md:192` add HMAC+timestamp/nonce+rotation+`429`, **but** `CONTRACT_DESIGN.md:50`, `SECURITY_THREAT_MODEL.md:12`, `OWNER_DECISION_PACKET.md:25`, and `docs/API_CONTRACTS.md:162` still reference static `BIZPILOT_WORKER_SECRET`. Canonical signing string, `<=60s` skew, and non-Redis nonce storage are unspecified. |
| **CH-A4** | P1 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:42` mentions `bizpilot_worker` RLS policies generically, **but** omits exact tables/predicates; `CONTRACT_DESIGN.md:44,49` omits `REVOKE ALL FROM PUBLIC` and `complete_document_purge` still accepts `p_document_id` separately from `p_job_id`. Non-`service_role` Storage access remains unspecified. |

### Area B — Parser Isolation
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-B1** | P0 | **FAIL** | `AI_RAG_MEMORY_SPEC.md:193` rejects `worker_threads`, **but** `CONTRACT_DESIGN.md:83` (`worker_threads or separate container` + `--max-old-space-size=256`), `OWNER_DECISION_PACKET.md:47` (`O-08` Option A still recommends `unpdf in Sandboxed Worker Thread`), and `SECURITY_THREAT_MODEL.md:25` (`isolated worker-thread/container`) were not updated. |
| **CH-B2** | P1 | **FAIL** | `OWNER_DECISION_PACKET.md:25,47` and `CONTRACT_DESIGN.md:53,77,83` still recommend combining `O-04` Option A (Vercel Pro/Fluid) with `O-08` Option A (`unpdf`, labeled `Serverless-friendly`) with no incompatibility warning. |
| **CH-B3** | P2 | **FAIL** | Hostile PDF fixtures (FlateDecode bombs, nested XObjects, `/JS` stripping, NUL/UTF-8/`RLO` sanitization, corrupt `xref`, `maxImageSize`) exist only in `DESIGN_CHALLENGE_REPORT.md:31`, **not** in `SECURITY_THREAT_MODEL.md:38` or `AI_RAG_MEMORY_SPEC.md:97`. |

### Area C — Atomic AI Budget Enforcement
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-C1** | P0 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:32-33` adds `ai_monthly_budgets`, `ai_usage_reservations`, `usage_estimated`, and nullable `actor_user_id` for `doc_embed`. **Remaining gaps:** `CONTRACT_DESIGN.md:35` still uses TOCTOU pre-flight `SUM(estimated_cost_microusd)`, `docs/DATA_MODEL.md:78` lacks the reservation tables, and exact `reserve`/`settle`/`release` RPCs, expired-reservation reaper, `actual > reserved` handling, and conservative fallback formula are unspecified. |
| **CH-C2** | P2 | **FAIL** | `AI_RAG_MEMORY_SPEC.md:191` states all LLM/embedding calls pause at 100% cap, **but** `CONTRACT_DESIGN.md:37`, `OWNER_DECISION_PACKET.md:16`, `AI_RAG_MEMORY_SPEC.md:34`, and `docs/DECISIONS.md:131` still say `non-critical AI`. |

### Area D — Memory & Document Deletion
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-D1** | P1 | **FAIL** | Cross-request caching prohibition is **not** in `API_CONTRACT_PROPOSAL.md:14,47`, `AI_RAG_MEMORY_SPEC.md:134,136,162`, or `docs/API_CONTRACTS.md:74,134` (all still promise purging `"application caches"`). |
| **CH-D2** | P1 | **FAIL** | Post-LLM DB `ready`/`active` re-check before `200` is **not** in `API_CONTRACT_PROPOSAL.md:57-60`, `SECURITY_THREAT_MODEL.md:24,27`, or `AI_RAG_MEMORY_SPEC.md:23`. |
| **CH-D3** | P1 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:30` adds `CHECK ((status='deleted') = (content IS NULL AND embedding IS NULL))`, **but** omits `normalized_key = NULL`, `embedding_model = NULL`, and `supersedes_id` FK behavior; `SECURITY_THREAT_MODEL.md:27` and `docs/DATA_MODEL.md:73` were not updated. |
| **CH-D4** | P1 | **PARTIAL** | `API_CONTRACT_PROPOSAL.md:40` cancels `queued` jobs on `DELETE`, **but** omits `retry_wait` jobs, and `complete_document_job` guard rejecting `status NOT IN ('upload_pending','processing','ready')` is missing from `DATA_MODEL_PROPOSAL.md`, `CONTRACT_DESIGN.md:47`, and `AI_RAG_MEMORY_SPEC.md:136`. |
| **CH-D5** | P1 | **PARTIAL** | `API_CONTRACT_PROPOSAL.md:41` adds `POST .../purge-retry`, **but** mandated purge order (DB chunks $\to$ Storage delete treating `404` as success $\to$ `complete_document_purge`) is missing from all target specs, and `docs/API_CONTRACTS.md:124-138` omits `purge-retry`. |
| **CH-D6** | P2 | **FAIL** | `API_CONTRACT_PROPOSAL.md:14,47` and `docs/API_CONTRACTS.md:24,144` still conflict on `204 No Content` empty-body vs. `200` JSON `Idempotency-Key` replay. |
| **CH-D7** | P2 | **PARTIAL** | `CONTRACT_DESIGN.md:64-67` and `OWNER_DECISION_PACKET.md:37-38` include backup/provider retention disclosures, **but** `API_CONTRACT_PROPOSAL.md:14,40,47` and `SECURITY_THREAT_MODEL.md:27` do not qualify `202`/`204` guarantees. |

### Area E — Data Model Integrity
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-E1** | P0 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:42` adds RLS predicates for `conversations`, `messages`, `memory_items`, `document_chunks`, `worker_audit_events`, and `ai_usage_events`. **Gaps:** `messages` (`:29`) lacks `owner_user_id` so the predicate needs a join to `conversations`; `documents`, `document_jobs`, `attention_items`, `ai_monthly_budgets`, `ai_usage_reservations`, and exact `bizpilot_worker` policies lack explicit predicates. |
| **CH-E2** | P1 | **FAIL** | `DATA_MODEL_PROPOSAL.md:27`, `CONTRACT_DESIGN.md:45`, and `docs/DATA_MODEL.md:77` still lack the partial unique index, `target_processing_version`, and `FOR UPDATE SKIP LOCKED` claim semantics. |
| **CH-E3** | P1 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:31` adds `source_type` check, `dismissed_by` FK, `version`, and `SECURITY DEFINER` verification, **but** omits auto-resolve on source delete, and `docs/DATA_MODEL.md:75,111-113` was not updated. |
| **CH-E4** | P1 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:30` adds `supersedes_id <> id` and partial `UNIQUE (business_id, supersedes_id)`, **but** omits `category` allowlist, composite FK `(business_id, supersedes_id)`, and `FOR UPDATE` scope-matching in `API_CONTRACT_PROPOSAL.md:46`. |
| **CH-E5** | P2 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:33-34` adds `ai_usage_events` index and `worker_audit_events` job FK, **but** omits `storage_key LIKE business_id::text || '/%'` check, explicit chunk deletion in `complete_document_purge`, and `docs/DATA_MODEL.md:72` `messages.business_id` sync. |

### Area F — Assistant Authorization Boundary
| ID | Sev | Verdict | Evidence & Reasoning |
|---|---|---|---|
| **CH-F1** | P0 | **PASS** | `docs/AI_RAG_MEMORY_SPEC.md:66` restricts `get_expense_summary` for `member` to own `submitted_by` only; `owner`/`admin` see business ledger. |
| **CH-F2** | P1 | **PARTIAL** | `API_CONTRACT_PROPOSAL.md:59` mandates deterministic `facts[]` from Stage 1 DTOs, **but** omits `facts[].sourceRef` validation, 0-row `INSUFFICIENT_DATA` short-circuiting, and `ai_usage_events` settlement on short-circuit. |
| **CH-F3** | P2 | **FAIL** | `AI_RAG_MEMORY_SPEC.md:18-19,24,72` and `API_CONTRACT_PROPOSAL.md:48,55-60` were not updated for sole vs. mixed disabled-module handling or advisory-only `suggestedNextSteps`. |

---

## 4. Stage 1 Fingerprint & Workspace Integrity

- **Command Executed:** `pnpm run check:workspace`
- **Result:** `PASS: 20 Markdown files; 46 relative links; balanced fences; 7 migrations; exactly 16 application tables`
- **Stage 1 Source Fingerprint:** `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762` (**UNCHANGED**)

---

## 5. Remaining Decisions & Final Recommendation

1. **Owner Gates Still Open:** `O-02`, `O-04`, `O-05`, and `O-08` remain **OPEN**.
2. **Recommendation:** Authorize a **Stage 3 Documentation Synchronization Pass** to propagate all 23 `PARTIAL`/`FAIL` challenge-review fixes into `BIZPILOT_STAGE3_CONTRACT_DESIGN.md`, `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`, `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`, `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`, `docs/DATA_MODEL.md`, `docs/API_CONTRACTS.md`, `docs/AI_RAG_MEMORY_SPEC.md`, and `docs/DECISIONS.md` (and fix the `5/13/6` count in `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md:12`) before presenting `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md` for final owner gate approvals.
