# BIZPILOT AI — STAGE 3 POST-REMEDIATION INDEPENDENT VERIFICATION REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Verification Date:** November 25, 2026  
**Mode:** Strictly Read-Only Independent Adversarial Verification (`egm-design`, `egm-codebase-details`, `egm-structural`)  
**Executive Verdict:** **NOT READY FOR OWNER DECISIONS**

---

## 1. Executive Verdict

**NOT READY FOR OWNER DECISIONS.**

Under the Section 6 verdict criteria, Stage 3 specifications cannot proceed to owner decisions or implementation authorization because:
1. **P0 Critical Defects Remain:** `CH-C1` is **FAIL** (the proposed `LEAST(actual, reserved * 1.25)` settlement cap under-records actual provider charges and breaks the USD 25 cap; late-finishing calls after reaper expiry lose cost accounting; AB-BA deadlock and undeclared RPC parameters remain) and `CH-E1` is **PARTIAL** (`FORCE ROW LEVEL SECURITY` lacks `bizpilot_worker`/`bizpilot_command` RLS policies on 7 internal/worker tables, `SECURITY DEFINER` roles are listed as table owners, and `attention_items` has a prose predicate and `uuid` vs `(business_id, budget_month)` PK mismatch).
2. **P1 Security & Identity Blocker Remains:** `CH-A4` is **FAIL** (the claimed 5-role worker split in `BIZPILOT_STAGE3_TARGETED_REMEDIATION_REPORT.md` and `docs/SECURITY_MODEL.md` is contradicted by `BIZPILOT_STAGE3_CONTRACT_DESIGN.md` and `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, and the proposed `bizpilot_storage_worker` Storage RLS grants all-tenant bucket access with unspecified JWT lifecycle and a circular signed-URL fallback). `CH-A3`, `CH-D4`, and `CH-E3` remain **PARTIAL**.
3. **P2 Regressions & Drift Remain:** `CH-E5` is **FAIL** (Stage 1 `idempotency_records.status` was changed to `started/committed`, contradicting `supabase/migrations/202610240007_idempotency_retention.sql:8-9` which added `'expired'`), and `CH-C2` is **PARTIAL** (`AI_BUDGET_EXCEEDED` vs `RATE_LIMITED`).
4. **Seven Cross-Document Contradictions (`C-01`–`C-07`) Remain Active.**

---

## 2. Exact Files Inspected

- **Stage 3 Deliverables & Proposals (Read-Only):**
  - `BIZPILOT_STAGE3_TARGETED_REMEDIATION_REPORT.md`
  - `BIZPILOT_STAGE3_REMEDIATION_TRACEABILITY_MATRIX.md`
  - `BIZPILOT_STAGE3_POST_SYNC_VERIFICATION_CHECKLIST.md`
  - `BIZPILOT_STAGE3_INDEPENDENT_POST_SYNC_VERIFICATION_REPORT.md`
  - `BIZPILOT_STAGE3_CONTRACT_DESIGN.md`
  - `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md`
  - `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`
  - `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`
  - `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`
  - `BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md`
  - `BIZPILOT_STAGE3_DOCUMENTATION_SYNCHRONIZATION_REPORT.md`
- **Canonical Docs (Read-Only):**
  - `docs/AI_RAG_MEMORY_SPEC.md`, `docs/DATA_MODEL.md`, `docs/API_CONTRACTS.md`, `docs/DECISIONS.md`, `docs/TECHNICAL_RESOURCES.md`, `docs/SECURITY_MODEL.md`, `docs/FEATURES_AND_ACCEPTANCE.md`, `docs/IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md`
- **Stage 1 SQL & Scripts (Read-Only):**
  - `supabase/migrations/202610240001_core.sql` through `202610240007_idempotency_retention.sql`, `scripts/check-workspace.mjs`

---

## 3. `CH-A1` through `CH-F3` Matrix

| ID | Sev | Verdict | Exact Line References & Reasoning |
|---|---|---|---|
| **CH-A1** | P0 | **PASS** | `BIZPILOT_STAGE3_CONTRACT_DESIGN.md:61-65`, `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md:25,27`, `docs/DATA_MODEL.md:69,77` (`FOR UPDATE`, `processing_version` match, `documents.status = 'processing'` guard). |
| **CH-A2** | P1 | **PASS** | `BIZPILOT_STAGE3_CONTRACT_DESIGN.md:61-65`, `BIZPILOT_STAGE3_SECURITY_THREAT_MODEL.md:27`, `docs/DATA_MODEL.md:77` (256-bit CSPRNG `claim_token`, SHA-256 hash stored, raw token returned once). |
| **CH-A3** | P1 | **PARTIAL** | HMAC + `<= 60s` skew + dual-key rotation + `worker_request_nonces` present (`CONTRACT_DESIGN.md:66`, `DATA_MODEL_PROPOSAL.md:36,57`). **Gaps:** `consume_worker_nonce` signature drift (`120` in `CONTRACT_DESIGN.md:66` vs `p_expires_at` in `TARGETED_REMEDIATION_REPORT.md:21`), no DB/backing store for `10 req/min` rate limit without Redis, and unspecified advisory lock mode (`pg_try_advisory_lock` vs `xact`) under Supavisor pooling. |
| **CH-A4** | P1 | **FAIL** | `REVOKE ALL FROM PUBLIC` and job-derived `complete_document_purge` exist (`CONTRACT_DESIGN.md:55,65`), **but**: (1) 5-role split claimed in `TARGETED_REMEDIATION_REPORT.md:20` / `docs/SECURITY_MODEL.md:147-151` is contradicted by `CONTRACT_DESIGN.md:54-55` and `DATA_MODEL_PROPOSAL.md:42-57` (grants all 5 RPCs to `bizpilot_worker_session`; omits `bizpilot_worker_claim`/`lease`/`ingest`/`purge`); (2) `bizpilot_storage_worker` Storage RLS (`CONTRACT_DESIGN.md:57`) grants cross-tenant access to all businesses in `bizpilot-documents` with unspecified JWT provisioning/rotation and a circular `60s` signed-URL fallback. |
| **CH-B1** | P0 | **PASS** | `CONTRACT_DESIGN.md:85-86`, `SECURITY_THREAT_MODEL.md:14`, `OWNER_DECISION_PACKET.md:45,49`, `docs/AI_RAG_MEMORY_SPEC.md:193` (`worker_threads` rejected; isolated OS container/microVM `256MiB`, RO FS, zero egress/secrets). |
| **CH-B2** | P1 | **PASS** | `OWNER_DECISION_PACKET.md:25-26`, `CONTRACT_DESIGN.md:67,85`, `DESIGN_CHALLENGE_REPORT.md:30,70` (`O-04` Option A/B aligned; Vercel Serverless prohibited for in-process PDF parsing). |
| **CH-B3** | P2 | **PASS** | `SECURITY_THREAT_MODEL.md:40-48`, `docs/AI_RAG_MEMORY_SPEC.md:97` (all 8 hostile PDF fixture categories present). |
| **CH-C1** | P0 | **FAIL** | Atomic tables/keys and nullable `doc_embed` `actor_user_id` present (`DATA_MODEL_PROPOSAL.md:32-34`), **but**: (1) `LEAST(p_actual_microusd, v_reserved + (v_reserved / 4))` (`CONTRACT_DESIGN.md:42`) under-records actual provider charges and breaks the USD 25 cap; (2) reaper-vs-settle (`L37,L40`) drops cost of late-finishing calls; (3) AB-BA lock-order deadlock risk between `reserve_ai_budget` and `settle_ai_budget`, plus undeclared `v_settled`, omitted `pricing_version` copy, and unspecified replay behavior for settled/released/expired keys (`L36-42`). |
| **CH-C2** | P2 | **PARTIAL** | All LLM/embedding calls block at 100% cap while Stage 1 ops and `DELETE`/purge remain available (`CONTRACT_DESIGN.md:46`, `OWNER_DECISION_PACKET.md:16`), **but** `docs/FEATURES_AND_ACCEPTANCE.md:85` (`ACC-OPS-02`) and `docs/API_CONTRACTS.md:22` use `429 AI_BUDGET_EXCEEDED` (and `ACC-OPS-02` retains `"non-critical AI requests"`) whereas `CONTRACT_DESIGN.md:38,46`, `API_CONTRACT_PROPOSAL.md:20`, and `AI_RAG_MEMORY_SPEC.md:34` use `429 RATE_LIMITED`. |
| **CH-D1** | P1 | **PASS** | `API_CONTRACT_PROPOSAL.md:15`, `CONTRACT_DESIGN.md:76`, `docs/SECURITY_MODEL.md:146,178,223`, `docs/DECISIONS.md:133,135` (`no-store` DB reads; stale `cache`/`caches` wording removed). |
| **CH-D2** | P1 | **PASS** | `CONTRACT_DESIGN.md:76`, `API_CONTRACT_PROPOSAL.md:61`, `SECURITY_THREAT_MODEL.md:28`, `docs/AI_RAG_MEMORY_SPEC.md:23` (post-LLM DB `ready`/`active` re-check before `200`). |
| **CH-D3** | P1 | **PASS** | `DATA_MODEL_PROPOSAL.md:30`, `API_CONTRACT_PROPOSAL.md:14,49`, `docs/DATA_MODEL.md:73` (synchronous tombstone scrub + `CHECK` constraint). |
| **CH-D4** | P1 | **PARTIAL** | `DELETE` cancelling `queued`/`retry_wait` + `complete_document_job` checking `documents.status = 'processing'` are aligned (`CONTRACT_DESIGN.md:63,75`, `API_CONTRACT_PROPOSAL.md:42`), **but** `docs/SECURITY_MODEL.md:147-151` still uses `p_lease_token`/`lease_hash` and mismatched RPC signatures (omitting `p_processing_version` on `complete_document_job` and adding `p_storage_deleted` on `complete_document_purge`) vs `CONTRACT_DESIGN.md:61-65`. |
| **CH-D5** | P1 | **PASS** | `CONTRACT_DESIGN.md:77`, `API_CONTRACT_PROPOSAL.md:13,42-43`, `docs/API_CONTRACTS.md:131`, `docs/AI_RAG_MEMORY_SPEC.md:134,136` (`DB chunks -> Storage delete (404=success) -> complete_document_purge` + `purge-retry`). |
| **CH-D6** | P2 | **PASS** | `API_CONTRACT_PROPOSAL.md:16`, `docs/API_CONTRACTS.md:24,148` (`204` empty body + `X-Idempotency-Replayed: true`). |
| **CH-D7** | P2 | **PASS** | `CONTRACT_DESIGN.md:78-79`, `API_CONTRACT_PROPOSAL.md:17`, `OWNER_DECISION_PACKET.md:38` (5-tier retention disclosures under `O-05`). |
| **CH-E1** | P0 | **PARTIAL** | `DATA_MODEL_PROPOSAL.md:40-57` covers all 12 tables with `FORCE ROW LEVEL SECURITY`, **but**: (1) `ai_usage_reservations` (`L54`), `document_chunks` (`L47`), `documents` (`L46`), `document_jobs` (`L48`), `ai_monthly_budgets` (`L53`), `ai_usage_events` (`L55`), and `worker_audit_events` (`L56`) lack explicit `bizpilot_worker`/`bizpilot_command` RLS policies under `FORCE RLS`; (2) `SECURITY DEFINER` roles are listed as table owners (`L44-57`) contradicting Stage 1 (`docs/SECURITY_MODEL.md:109`); (3) 5-role split in `docs/SECURITY_MODEL.md:147-151` is absent from `DATA_MODEL_PROPOSAL.md:42-57`; (4) `attention_items` (`L52`) has a prose RLS predicate. |
| **CH-E2** | P1 | **PASS** | `DATA_MODEL_PROPOSAL.md:25,27`, `docs/DATA_MODEL.md:69,77` (`documents.processing_version integer NOT NULL DEFAULT 1`, `target_processing_version`, partial unique index, `FOR UPDATE SKIP LOCKED`). |
| **CH-E3** | P1 | **PARTIAL** | `source_type` allowlist (`ai_budget`), `dismissed_by` FK, `resolve_attention_items` hooks, and ER diagram (`DATA_MODEL_PROPOSAL.md:31`, `docs/DATA_MODEL.md:75,115`) are present, **but** `attention_items.source_id uuid` (`DATA_MODEL_PROPOSAL.md:31`) cannot reference `ai_monthly_budgets` whose PK is `(business_id, budget_month)` with no `id uuid` (`L32`). |
| **CH-E4** | P1 | **PASS** | `DATA_MODEL_PROPOSAL.md:30`, `docs/DATA_MODEL.md:26,73`, `API_CONTRACT_PROPOSAL.md:48` (`category` allowlist `('preference','terminology','decision','workflow_note')`, composite `supersedes_id` FK, `FOR UPDATE` scope match). |
| **CH-E5** | P2 | **FAIL** | Chunk delete, `storage_key` prefix, `worker_audit_events` FK, and `messages.business_id` pass (`DATA_MODEL_PROPOSAL.md:25-35`), **but** `DATA_MODEL_PROPOSAL.md:15` and `docs/DATA_MODEL.md:26,76` assert Stage 1 `idempotency_records.status` is `('started','committed')` (citing `202610240001_core.sql:188`), contradicting `supabase/migrations/202610240007_idempotency_retention.sql:8-9` which added `'expired'`. |
| **CH-F1** | P0 | **PASS** | `API_CONTRACT_PROPOSAL.md:59`, `docs/AI_RAG_MEMORY_SPEC.md:66` (`get_expense_summary` Member isolation `submitted_by = auth.uid()`). |
| **CH-F2** | P1 | **PASS** | `API_CONTRACT_PROPOSAL.md:59-61`, `docs/AI_RAG_MEMORY_SPEC.md:19,23` (deterministic `facts[]` + `sourceRef`, 0-row `422 INSUFFICIENT_DATA` short-circuit with `ai_usage_events` settlement). |
| **CH-F3** | P2 | **PASS** | `API_CONTRACT_PROPOSAL.md:60,62`, `docs/AI_RAG_MEMORY_SPEC.md:18,24` (sole `403` / mixed `limitations[]`, advisory `suggestedNextSteps`). |

---

## 4. P0 / P1 / P2 Scorecard

| Severity | Total | PASS | PARTIAL | FAIL | NOT VERIFIED (Runtime) |
|---|---:|---:|---:|---:|---|
| **P0 (Critical)** | 5 | 3 | 1 | 1 | Stage 3 SQL/RLS execution, `pgvector` |
| **P1 (High)** | 13 | 9 | 3 | 1 | OpenAI/Gemini live APIs, `unpdf` hostile PDFs |
| **P2 (Medium)** | 6 | 4 | 1 | 1 | Rate-limit & retention runtime jobs |
| **Total** | **24** | **16** | **5** | **3** | — |

---

## 5. Worker Identity and Storage Authorization Findings (`CH-A4`)

- **Complete Identity Chain:** `Scheduler -> POST /api/internal/worker/drain -> Worker Host (bizpilot_worker_session) -> SECURITY DEFINER RPCs (bizpilot_worker) -> Supabase Storage (bizpilot_storage_worker / 60s signed URL) -> Tenant (document_jobs.business_id)`.
- **5-Role Split Defect:** `BIZPILOT_STAGE3_TARGETED_REMEDIATION_REPORT.md:20` claims a 5-role split (`bizpilot_worker_session`, `bizpilot_worker_claim`, `bizpilot_worker_lease`, `bizpilot_worker_ingest`, `bizpilot_worker_purge`) and `docs/SECURITY_MODEL.md:147-151` references the 4 sub-roles, **but** `CONTRACT_DESIGN.md:54-55` and `DATA_MODEL_PROPOSAL.md:42-57` never define those 4 roles and instead grant all 5 worker RPCs + `consume_worker_nonce` + budget RPCs to `bizpilot_worker_session`. `LOGIN`/`NOLOGIN`, inheritance, `EXECUTE`, and RLS policies for the 4 sub-roles are completely unspecified.
- **Storage Principal & Signed-URL Defects (`CONTRACT_DESIGN.md:56-57`):**
  - `bucket_id = 'bizpilot-documents' AND auth.jwt()->>'app_role' = 'bizpilot_storage_worker'` grants **all-tenant** access across the entire bucket; a compromised Worker Host or web-tier `POST .../content` handler can read/delete any business's objects.
  - No mechanism is specified for how the Worker Host authenticates as an `auth.users` service user, receives the `app_role` JWT claim, or rotates credentials.
  - The `60s` single-object signed-URL fallback is circular: without `service_role`, Supabase Storage requires a JWT that already satisfies `storage.objects` `SELECT` RLS.
  - **Verified Safe:** The isolated PDF parser container has zero Storage credentials and zero network egress (`CONTRACT_DESIGN.md:57,86`).

---

## 6. Nonce-Store RLS and Replay-Protection Findings (`CH-A3`)

- `worker_request_nonces` (`DATA_MODEL_PROPOSAL.md:36,57`) has `FORCE RLS`, `REVOKE ALL FROM PUBLIC, anon, authenticated`, owner `bizpilot_worker`, and policy `USING (true)` for `app_private.consume_worker_nonce`.
- **Defects:**
  1. Signature mismatch: `CONTRACT_DESIGN.md:66` calls `consume_worker_nonce(p_nonce, 120)` (integer TTL) vs `TARGETED_REMEDIATION_REPORT.md:21` `consume_worker_nonce(p_nonce, p_expires_at)`; return type and `unique_violation` -> `401` failure behavior are unspecified.
  2. Unimplementable `10 req/min` rate limit: With Redis prohibited (`DATA_MODEL_PROPOSAL.md:13`) and no DB rate-limit table/RPC, `worker_request_nonces` cannot enforce `10 req/min` (especially for unauthenticated `401` floods before nonce insertion).
  3. Advisory lock pooling hazard: `CONTRACT_DESIGN.md:66` does not specify session vs transaction advisory lock or Supavisor transaction-pooling behavior.

---

## 7. Atomic Budget and 25% Overrun Analysis (`CH-C1`)

- **`LEAST(actual, reserved * 1.25)` Defect (`CONTRACT_DESIGN.md:42`):**
  - Capping `v_settled` at `125%` of `v_reserved` **silently discards** actual provider charges above `1.25 * reserved` from both `ai_monthly_budgets.settled_microusd` and `ai_usage_events.estimated_cost_microusd`.
  - Consequently, `reserve_ai_budget` (`L37`) continues to evaluate `reserved_microusd + settled_microusd < cap_microusd` and allows new AI calls even after actual provider spending has exceeded USD 25.00.
  - **Required Separation:** Persist `reserved_microusd` (pre-call hold), `actual_provider_microusd` (full unclamped cost recorded in `ai_usage_events` and `settled_microusd`), `budget_allowed_microusd`, and `overrun_microusd` (`GREATEST(0, actual - reserved)`).
- **Reaper-vs-Settlement Race & Deadlock (`CONTRACT_DESIGN.md:37,40-42`):**
  - If an AI call finishes after the 5-minute reservation TTL and `reserve_ai_budget` has already reaped it to `'expired'`, `settle_ai_budget` returns `CONFLICT / no-op` and drops the actual provider cost.
  - `reserve_ai_budget` locks `ai_monthly_budgets` then `ai_usage_reservations`, whereas `settle_ai_budget` locks `ai_usage_reservations` then updates `ai_monthly_budgets`, creating an AB-BA deadlock risk.
  - `v_settled` is undeclared in `settle_ai_budget` (`L42`), `pricing_version` copy from the reservation row is omitted (`L41`), and replay handling for non-`active` idempotency keys is unspecified (`L36`).

---

## 8. Full 12-Table RLS Matrix Verification (`CH-E1`)

- **Covered Tables (`DATA_MODEL_PROPOSAL.md:44-57`):** All 12 Stage 3 tables have `ENABLE` + `FORCE ROW LEVEL SECURITY` and `REVOKE INSERT/UPDATE/DELETE` from `anon`/`authenticated`.
- **Defects:**
  1. Missing `bizpilot_worker`/`bizpilot_command` RLS policies under `FORCE RLS` on `ai_usage_reservations` (`L54` — zero policies), `document_chunks` (`L47`), `documents` (`L46`), `document_jobs` (`L48`), `ai_monthly_budgets` (`L53`), `ai_usage_events` (`L55`), and `worker_audit_events` (`L56`).
  2. `SECURITY DEFINER` roles (`bizpilot_command`, `bizpilot_worker`) are listed as table owners (`L44-57`), contradicting Stage 1 (`docs/IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md:55`, `docs/SECURITY_MODEL.md:109`).
  3. `attention_items` (`L52`) uses prose (`"scoped to enabled source module"`) instead of an exact SQL predicate, and `source_id uuid` (`L31`) cannot reference `ai_monthly_budgets(business_id, budget_month)` (`L32`).
  4. `conversations`, `messages`, `memory_items` authenticated predicates and tenant-safe composite FKs are properly defined (`L28-30,49-51`).

---

## 9. Cross-Document Contradiction Register

| ID | Severity | Files & Lines | Summary |
|---|---|---|---|
| **C-01** | **Blocker** | `TARGETED_REMEDIATION_REPORT.md:20`, `docs/SECURITY_MODEL.md:147-151` vs `CONTRACT_DESIGN.md:54-55`, `DATA_MODEL_PROPOSAL.md:42-57`, `docs/DATA_MODEL.md:77` | 5-role worker split (`bizpilot_worker_claim`/`lease`/`ingest`/`purge`) not propagated to `CONTRACT_DESIGN.md` or `DATA_MODEL_PROPOSAL.md`. |
| **C-02** | **Blocker** | `docs/SECURITY_MODEL.md:147-151` vs `CONTRACT_DESIGN.md:61-65`, `POST_SYNC_VERIFICATION_CHECKLIST.md:9,29` | `p_lease_token`/`lease_hash` & mismatched RPC signatures (missing `p_processing_version`, extra `p_storage_deleted`) vs `p_claim_token`/`claim_token_hash`. |
| **C-03** | **Major** | `docs/API_CONTRACTS.md:22`, `docs/FEATURES_AND_ACCEPTANCE.md:85` vs `CONTRACT_DESIGN.md:38,46`, `API_CONTRACT_PROPOSAL.md:20`, `OWNER_DECISION_PACKET.md:16`, `AI_RAG_MEMORY_SPEC.md:34` | `429 AI_BUDGET_EXCEEDED` + `"non-critical AI"` (`ACC-OPS-02`) vs `429 RATE_LIMITED` + all LLM/embedding calls. |
| **C-04** | **Major** | `OWNER_DECISION_PACKET.md:25` vs `CONTRACT_DESIGN.md:56-57` | `OWNER_DECISION_PACKET.md:25` still references `storage.objects` RLS for `bizpilot_worker` instead of `bizpilot_storage_worker` / signed URLs. |
| **C-05** | **Major** | `TARGETED_REMEDIATION_REPORT.md:21` vs `CONTRACT_DESIGN.md:66` | `consume_worker_nonce(p_nonce, p_expires_at)` vs `consume_worker_nonce(p_nonce, 120)`. |
| **C-06** | **Minor** | `CONTRACT_DESIGN.md:42` vs `OWNER_DECISION_PACKET.md:9-17` | `25%` overrun tolerance marked `APPROVAL_REQUIRED` under `O-02` in `CONTRACT_DESIGN.md:42` is omitted from `OWNER_DECISION_PACKET.md:9-17`. |
| **C-07** | **Minor** | `docs/API_CONTRACTS.md:68-70,125,142` vs `API_CONTRACT_PROPOSAL.md:39,53` | Status-code & prose drift on `POST .../content` (`200` vs `200/201`) and `/api/internal/worker/drain` (`403,409` vs omitted). |

*(Previously flagged `E1` `O-04`/`O-08` mapping, `E2` 10-file count, and `CH-D1` cache wording are **RESOLVED**; `E5` regressed against migration `202610240007`.)*

---

## 10. Stage 1 Compatibility

- **Preserved:** `bizpilot_api`/`app_private` schema boundary (`202610240001_core.sql:3-5`), `auth.uid()`/`actor_role()`/`can_access()` helpers (`L196-214`), `security_barrier=true` views (`202610240005_reads.sql:54-70`), and additive `202`/`204` HTTP contracts.
- **Stage 1 Drift / Pre-Migration Requirements:**
  1. `idempotency_records.status` in `DATA_MODEL_PROPOSAL.md:15` and `docs/DATA_MODEL.md:26,76` must be `('started','committed','expired')` per `supabase/migrations/202610240007_idempotency_retention.sql:8-9`.
  2. Table owners must be the migration owner (not `SECURITY DEFINER` roles) per `docs/SECURITY_MODEL.md:109`.
  3. Expanding `business_modules.module_key` requires updating `guard_config()` (`202610240002_guards.sql:114`) if module config keys are added, and extending `bizpilot_api.projection_rows` (`202610240005_reads.sql:59`).

---

## 11. Workspace Failure Investigation

In the remediation execution log:
1. **First run (`Exited with code 1`):** `CommandLine` chained `pnpm run check:workspace && powershell ...` inside Windows PowerShell 5.1, which does not support `&&` as a statement separator (`ParserError: InvalidEndOfLine`). It exited with code 1 **before** `pnpm run check:workspace` executed.
2. **Second run (`Exited with code 0`):** Separated with `; if ($LASTEXITCODE -eq 0) { ... }`. `pnpm run check:workspace` ran cleanly (`PASS: 20 Markdown files; 46 relative links; balanced fences; 7 migrations; exactly 16 application tables` and printed `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`). The trailing inline PowerShell hash loop threw `InvokeMethodOnNull` (non-terminating; did not affect `check:workspace` or exit code 0), and its ad-hoc formatting differed from `scripts/check-workspace.mjs:26-31`.
3. **Independent Verification Run:** Executed `pnpm run check:workspace` directly in this session; it exited with code 0 with zero suppressed warnings (only the pre-existing `Unsupported engine` Node `v24.15.0` vs `22.23.3` warning).

---

## 12. Fingerprint Result

- **Observed Output (`pnpm run check:workspace`):**
  `PASS: 20 Markdown files; 46 relative links; balanced fences; 7 migrations; exactly 16 application tables`
  `Source fingerprint (76 files; docs/generated artifacts excluded): 2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`
- **Result:** **MATCHES** accepted Stage 1 baseline (`2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`).

---

## 13. Exact Repository Changes Observed

- **By This Verification:** Created only `BIZPILOT_STAGE3_POST_REMEDIATION_INDEPENDENT_VERIFICATION_REPORT.md` (zero edits to existing docs, code, SQL, dependencies, or Git state).
- **Note on Git Scope:** `git status --short` confirms `bizpilot-ai/` has no local `.git` directory (Git resolves to parent user directory `C:\Users\DARSH SUKRIT G\.git`).

---

## 14. Owner-Gate Status

- `O-02` (AI Provider, Models, Vector Dimension & Budget): **OPEN** (`APPROVAL_REQUIRED`)
- `O-04` (Worker Infrastructure, Auth & Storage Access): **OPEN** (`APPROVAL_REQUIRED`)
- `O-05` (Privacy, Retention & Deletion Boundaries): **OPEN** (`APPROVAL_REQUIRED`)
- `O-08` (PDF/TXT Parser, Sandbox & Antivirus): **OPEN** (`APPROVAL_REQUIRED`)

---

## 15. Final Recommendation

**NOT READY FOR OWNER DECISIONS.** Execute one bounded specification-fix pass to: (1) reconcile the 5-role vs 2-role worker design and `p_claim_token`/`p_lease_token` signatures (`C-01`, `C-02`, `CH-A4`), (2) fix Storage principal tenant scoping and signed-URL mechanics (`CH-A4`), (3) replace `LEAST(actual, reserved * 1.25)` with unclamped actual cost + explicit overrun tracking and fix reaper/lock-order races (`CH-C1`), (4) add explicit `FORCE RLS` worker/command policies and fix `attention_items.source_id` (`CH-E1`, `CH-E3`), and (5) restore `'expired'` to `idempotency_records.status` per `202610240007_idempotency_retention.sql` (`CH-E5`) and align `RATE_LIMITED` vs `AI_BUDGET_EXCEEDED` (`C-03`).
