# BIZPILOT AI — STAGE 3 DESIGN CHALLENGE REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Review Date:** November 25, 2026  
**Mode:** Strictly Read-Only Design Challenge Review (`egm-design` + `egm-codebase-details`)  
**Stage 1 Preservation:** Accepted Stage 1 source fingerprint untouched (`2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`). No code, SQL, migrations, `pgvector`, dependencies, or Git state modified.

---

## 1. Executive Summary

The hostile design challenge across Areas A–F identified **5 P0 (Critical)**, **13 P1 (High)**, and **6 P2 (Medium)** flaws (**24 total**) in the initial Stage 3 contract design. Open owner gates (`O-02`, `O-04`, `O-05`, `O-08`) remain **OPEN** and unapproved.

---

## 2. Challenge Findings by Area & Severity

### Area A — Worker Security
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-A1** | **P0** | 5-min lease expiry race & stale-worker overwrite on `reprocess`/`DELETE` (`complete_document_job` lacked `p_processing_version` & `FOR UPDATE` lease/status guards) | `CONTRACT_DESIGN.md:45-53`, `DATA_MODEL_PROPOSAL.md:27` | Require `SELECT ... FOR UPDATE` verifying `status = 'processing' AND claim_token_hash = sha256(p_claim_token) AND lease_expires_at > now()`, plus `p_processing_version` match against `documents.processing_version` and `documents.status = 'processing'`. |
| **CH-A2** | **P1** | Hash-as-bearer anti-pattern (`claim_token_hash` returned/passed as secret; CSPRNG entropy unspecified) | `CONTRACT_DESIGN.md:45-49`, `SECURITY_THREAT_MODEL.md:26` | Generate 256-bit CSPRNG `claim_token`, store only SHA-256 `claim_token_hash`, return raw `claim_token` once on claim, verify `sha256(p_claim_token)` on `renew`/`complete`/`fail`/`purge`. |
| **CH-A3** | **P1** | Shared `BIZPILOT_WORKER_SECRET` lacks replay protection, rotation, caller identity, and `/drain` rate limit | `CONTRACT_DESIGN.md:50`, `API_CONTRACT_PROPOSAL.md:50` | Require HMAC-SHA256 over `METHOD + PATH + TIMESTAMP + NONCE + BODY_SHA256` (`<= 60s` skew + single-use nonce cache) or OIDC JWT, dual-key rotation (`CURRENT` + `PREVIOUS`), and `429` rate/concurrency limit. |
| **CH-A4** | **P1** | `SECURITY DEFINER` missing `REVOKE ALL FROM PUBLIC`, missing `bizpilot_worker` RLS policies under `FORCE RLS`, `complete_document_purge` IDOR (`p_document_id`), and unspecified non-`service_role` Storage access | `CONTRACT_DESIGN.md:43-49`, `DATA_MODEL_PROPOSAL.md:41` | Mandate `REVOKE ALL ON FUNCTION ... FROM PUBLIC`; add explicit `bizpilot_worker` RLS policies on worker-touched tables; derive `business_id`/`document_id` solely from `document_jobs`; define non-`NOLOGIN` Storage service principal / signed URLs. |

### Area B — Parser Isolation
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-B1** | **P0** | `worker_threads` is NOT a process/memory/security sandbox (shares V8 process, `process.env`, crash domain; decompression bombs bypass JS heap cap) | `CONTRACT_DESIGN.md:83`, `OWNER_DECISION_PACKET.md:47`, `AI_RAG_MEMORY_SPEC.md:193` | Remove `worker_threads` as a production sandbox; require an isolated OS process/container/microVM (`memory.max = 256MiB`, read-only FS, zero network egress, zero env secrets). |
| **CH-B2** | **P1** | `unpdf` unsuitable inside Vercel Serverless / Fluid Compute (`O-04` Option B) due to event-loop blocking and shared RAM | `CONTRACT_DESIGN.md:53,77,83`, `OWNER_DECISION_PACKET.md:26,49` | Do not combine Vercel Serverless with untrusted PDF parsing; require a dedicated isolated worker/parser container (`O-04` Option A / `O-08` Option A). |
| **CH-B3** | **P2** | Incomplete hostile PDF test fixtures | `SECURITY_THREAT_MODEL.md:38`, `AI_RAG_MEMORY_SPEC.md:97` | Add FlateDecode decompression bombs, nested XObject recursion, `/JS`/`/OpenAction` stripping, NUL-byte/invalid UTF-8/Unicode `RLO` sanitization, encrypted/corrupt `xref` PDFs, and `maxImageSize` fixtures. |

### Area C — Atomic AI Budget Enforcement
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-C1** | **P0** | TOCTOU race in pre-flight `SUM(estimated_cost_microusd)` allows `N` concurrent requests to exceed USD 25 cap; `ai_usage_events.actor_user_id` FK fails if uploader removed before `doc_embed` | `CONTRACT_DESIGN.md:33-37`, `DATA_MODEL_PROPOSAL.md:32` | Replace pre-flight `SUM` with atomic `ai_monthly_budgets` + `ai_usage_reservations` (`reserve_ai_budget` $\to$ `settle_ai_budget` / `release_ai_budget` + expired reservation reaper + conservative fallback when provider omits `usage`). Make `ai_usage_events.actor_user_id` nullable for `doc_embed`. |
| **CH-C2** | **P2** | Ambiguous "non-critical AI" exemption at 100% cap | `CONTRACT_DESIGN.md:37`, `AI_RAG_MEMORY_SPEC.md:34` | Clarify **all** LLM/embedding calls are paused at 100% cap while all Stage 1 ops and document `DELETE`/purge remain 100% available. |

### Area D — Memory & Document Deletion
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-D1** | **P1** | `204` overpromises "synchronous cache purge" without Redis / multi-instance invalidation | `API_CONTRACT_PROPOSAL.md:14,46`, `AI_RAG_MEMORY_SPEC.md:162` | Prohibit cross-request caching of `memory_items` and `document_chunks` (request-scoped/no-store DB reads only). |
| **CH-D2** | **P1** | In-flight `/assistant/questions` snapshot race can return deleted evidence after `204`/`202` | `SECURITY_THREAT_MODEL.md:27`, `AI_RAG_MEMORY_SPEC.md:23` | Post-LLM validator must re-verify cited docs are still `ready` and memories still `active` in DB immediately before returning `200`. |
| **CH-D3** | **P1** | `memory_items` `status = 'deleted'` vs. physical `content`/`embedding` purge & `supersedes_id` FK contradiction | `DATA_MODEL_PROPOSAL.md:30`, `SECURITY_THREAT_MODEL.md:27` | Define tombstone semantics: scrub `content = NULL`, `normalized_key = NULL`, `embedding = NULL`, `embedding_model = NULL` with `CHECK ((status = 'deleted') = (content IS NULL AND embedding IS NULL))`. |
| **CH-D4** | **P1** | `DELETE /documents/{id}` vs. in-flight `ingest`/`reprocess` resurrection race | `DATA_MODEL_PROPOSAL.md:25-27`, `API_CONTRACT_PROPOSAL.md:40` | Cancel queued/retry jobs on `DELETE` and reject `complete_document_job` if `documents.status NOT IN ('upload_pending','processing','ready')`. |
| **CH-D5** | **P1** | Document purge partial failure (Storage `404` on retry) & missing admin `purge-retry` route for `deletion_failed` | `DATA_MODEL_PROPOSAL.md:25`, `API_CONTRACT_PROPOSAL.md:34-50` | Mandate purge order (DB chunks $\to$ Storage delete treating `404` as success $\to$ `complete_document_purge`) and add `POST .../documents/{documentId}/purge-retry`. |
| **CH-D6** | **P2** | `204 No Content` vs. `Idempotency-Key` `200` JSON replay contradiction | `API_CONTRACT_PROPOSAL.md:14,46`, `docs/API_CONTRACTS.md:24` | Clarify `DELETE /memories/{id}` replays `204` empty body (or is naturally idempotent returning `204`/`404`). |
| **CH-D7** | **P2** | Undisclosed WAL/backup & provider abuse-log retention on `204`/`202` summaries | `API_CONTRACT_PROPOSAL.md:14,40,46`, `SECURITY_THREAT_MODEL.md:27` | Explicitly scope `204`/`202` to live app stores, noting 7–30d DB backups, 30d/55d provider logs, and prior `messages` transcripts are governed by `O-05`. |

### Area E — Data Model Integrity
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-E1** | **P0** | Missing per-table RLS predicates for private `conversations`, `messages`, `memory_items`, `document_chunks`, and `worker_audit_events` | `DATA_MODEL_PROPOSAL.md:26-33,41` | Define exact per-table RLS predicates (`owner_user_id = auth.uid()` for conversations/messages/user memory; no direct client `SELECT` on `document_chunks`; Owner/Admin on `worker_audit_events`). |
| **CH-E2** | **P1** | `document_jobs` lacks partial unique index, `FOR UPDATE SKIP LOCKED` claim spec, and `target_processing_version` | `DATA_MODEL_PROPOSAL.md:27` | Add partial unique index on `(business_id, document_id, job_type) WHERE status IN ('queued','processing','retry_wait')`, `target_processing_version`, and `FOR UPDATE SKIP LOCKED` semantics. |
| **CH-E3** | **P1** | Polymorphic `attention_items` allows cross-tenant `source_id` injection and lacks `source_type` allowlist, `dismissed_by` FK, and `version` | `DATA_MODEL_PROPOSAL.md:31`, `docs/DATA_MODEL.md:75` | Add `source_type` `CHECK`, `dismissed_by` composite FK, `version int`, and typed nullable FK columns or `SECURITY DEFINER` source-verification + auto-resolve on source delete. |
| **CH-E4** | **P1** | `memory_items` supersession cycles, cross-scope supersession, and concurrent double-supersede | `DATA_MODEL_PROPOSAL.md:30`, `API_CONTRACT_PROPOSAL.md:45` | Add `CHECK (supersedes_id IS NULL OR supersedes_id <> id)`, `UNIQUE (business_id, supersedes_id) WHERE supersedes_id IS NOT NULL`, `category` allowlist, and `FOR UPDATE` scope-matching check. |
| **CH-E5** | **P2** | `document_chunks` `ON DELETE CASCADE` never fires on soft-delete; missing `storage_key` prefix check, `worker_audit_events` job FK, and `messages.business_id` doc sync | `DATA_MODEL_PROPOSAL.md:25-33`, `docs/DATA_MODEL.md:72` | Mandate explicit chunk deletion in `complete_document_purge`, add `storage_key LIKE business_id::text || '/%'` check, `worker_audit_events` composite job FK, and `ai_usage_events` indexes. |

### Area F — Assistant Authorization Boundary
| ID | Sev | Finding | Affected Docs | Correction Applied / Required |
|---|---|---|---|---|
| **CH-F1** | **P0** | `get_expense_summary` tool omitted Phase 1A Member expense isolation (`submitted_by = auth.uid()`) | `docs/AI_RAG_MEMORY_SPEC.md:66`, `docs/API_CONTRACTS.md:7` | Explicitly restrict `get_expense_summary` for `role = 'member'` to `submitted_by = current_user_id` (disclosed in output scope); `Owner/Admin` see business ledger. |
| **CH-F2** | **P1** | `facts[].sourceRef` and numeric DTO provenance not enforced; stale history in `messages` could leak when tools return 0 rows | `API_CONTRACT_PROPOSAL.md:54-59`, `docs/AI_RAG_MEMORY_SPEC.md:23,85` | Populate `facts[]` deterministically from Stage 1 tool DTOs, validate `facts[].sourceRef`, short-circuit to `INSUFFICIENT_DATA` when tools return 0 rows, and still settle `ai_usage_events`. |
| **CH-F3** | **P2** | Mixed-module disabled handling & advisory `suggestedNextSteps` boundary unspecified | `docs/AI_RAG_MEMORY_SPEC.md:18-19,24,72` | Never invoke disabled-module tools (403 if sole target; omit + generic `limitations[]` if mixed); keep `suggestedNextSteps` strictly advisory (mutations require explicit user REST commands). |

---

## 3. Remaining Architectural Decisions & Revised Implementation Prerequisites

1. **Owner Gate `O-04` + `O-08` Coupling:** Because `worker_threads` and Vercel Serverless cannot safely isolate untrusted PDF extraction (`CH-B1`, `CH-B2`), `O-04` Option B (Vercel Serverless) should **not** be paired with in-process PDF parsing. Stage 3 ingestion requires an isolated worker/parser container or sandboxed microVM (`O-04` Option A / `O-08` Option A).
2. **Owner Gates Still Open:** `O-02` (OpenAI vs. Gemini + `1536` dims + atomic budget cap), `O-04` (worker container/scheduler auth + Storage access), `O-05` (backup/provider/conversation retention), and `O-08` (sandboxed parser + AV decision) remain **OPEN**.
3. **Verification Status:**
   - **Verified:** All Stage 3 specs, Stage 1 code/SQL boundaries (`src/server/`, `supabase/migrations/`), Markdown relative links, balanced fences, and Stage 1 source fingerprint (`2e1ba9d7...`).
   - **Not Verified (Blocked Pending Approval):** Runtime `pgvector` query plans, OpenAI/Gemini API calls, `unpdf` hostile-PDF extraction benchmarks, and `bizpilot_worker` SQL/RLS execution tests.
