# BIZPILOT AI — STAGE 3 / WS-3 / PHASE 1 READ-ONLY VERIFICATION REPORT

**Date:** November 27, 2026  
**Mode:** Strictly Read-Only Verification (Zero code, test, migration, config, DB, or Git mutations)  
**Context Baseline:** `BIZPILOT_AI_CURRENT_PROJECT_HANDOVER.md` (independently verified against repository files)  

---

## 1. Overall Readiness Verdict

**VERDICT: READY FOR PHASE 2 (CONTRACT RECONCILIATION & DESIGN)**

All WS-1 database tables/views/policies and WS-2 AI/budget adapters exist and match the handover claims. No WS-3 requirement depends on `O-04` or `WS-4` (provided `document_chunks` / `documents` retrieval remains inactive). However, **6 concrete gaps** (1 High, 3 Medium, 2 Low) must be reconciled in **Phase 2** before any WS-3 implementation begins.

---

## 2. Independent Verification of WS-1, WS-2 & Stage 1 Baseline

### A. Database Migrations & Schemas (`supabase/migrations/`)
- **Verified 11 migrations on disk:**
  - Stage 1 (`202610240001`–`0007`): 16 `app_private` tables, `FORCE RLS`, `bizpilot_command`/`bizpilot_authz`/`bizpilot_maintenance`, `bizpilot_api.resolve_context` (`202610240005_reads.sql:87-92`).
  - WS-1 (`202611260001`–`0002`): `pgvector` (`vector(1536)`), `bizpilot_budget`, 7 tables (`ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items`), 6 `bizpilot_api` views, `reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget`, `is_member_ever`, `validate_memory_supersedes`, `validate_attention_source`.
  - WS-2 (`202611270001`–`0002`): `ai_evt_bgt_sel` policy on `ai_usage_events`, replay payloads (`warning70Pct`, `actualProviderMicrousd`, `overrunMicrousd`, `lateSettlement`), `mark_ai_budget_ambiguous_timeout`.
- **Live PostgreSQL Catalog at Audit Time:** **UNKNOWN (Docker Stopped)** — `docker exec supabase_db_bizpilot-ai psql` failed with `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`. Live DB state was last verified during WS-2 closure; Docker Desktop must be started before Phase 3/4 DB execution.

### B. Stage 1 Gateway, Auth, DAL & Errors
- [`src/app/api/[...segments]/route.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/%5B...segments%5D/route.ts): Exports `GET`, `POST`, `PATCH` only (**no `DELETE`**).
- [`src/server/session.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/session.ts): `authenticate` rejects `service_role` keys, requires `sb_publishable_` + Bearer JWT, returns `{ userId, emailVerified, rpc }`.
- [`src/server/dal.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/dal.ts):
  - `resolveContext` parses `resolve_context` via `contextSchema` (`src/shared/contracts.ts:43-47`), which already supports `contextModuleKey` (`'contacts' | 'expenses' | 'retail' | 'service' | 'ai'`, `.max(5)`).
  - `readModules` (`dal.ts:6-9`) only maps Stage 1 resources (`settings`, `modules`, `memberships`, `contacts`, `products`, `services`, `expenses`, `sales`, `inventory_movements`, `invoices`, `payments`, `audit_events`). It does **not** include `conversations`, `messages`, `memory_items`, or `attention_items`.
- [`src/server/http.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/http.ts): `readPaths` (`L63-71`) covers Stage 1 resources only; `json()` emits `200`/`201` only (no `202`/`204`, no `X-Idempotency-Replayed: true`).
- [`src/server/errors.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/errors.ts): Includes `AI_BUDGET_EXCEEDED: 429`, `AI_PROVIDER_ERROR: 502`, `AI_INCOMPLETE_RESPONSE: 502`, `AI_INVALID_RESPONSE: 502`, `AI_TIMEOUT: 504`, `AI_CONFIG_ERROR: 503`; **missing** `INSUFFICIENT_DATA: 422` and `RATE_LIMITED: 429`.

### C. WS-1 Conversation, Message, Memory & Attention Schemas (`202611260001` & `202611260002`)
- **`conversations` (`L180-191`):** `id`, `business_id`, `owner_user_id`, `title` (1..200), `status` (`active|archived`), composite FK to `business_memberships`. RLS (`L335-341`): `can_access(business_id, 'ai') and owner_user_id = auth.uid()`.
- **`messages` (`L193-205`):** `id`, `business_id`, `conversation_id`, `role` (`user|assistant`), `content` (1..16000), `evidence_meta` (jsonb object). Immutable trigger `immutable_messages` (`before update or delete`). RLS (`L344-359`): `SELECT`/`INSERT` only, gated on parent conversation `owner_user_id = auth.uid()`.
- **`memory_items` (`L207-234`, `202611260002:19-60`):** `scope` (`business|user`), `category` (`preference|terminology|decision|workflow_note`), `status` (`pending_confirmation|active|superseded|expired|deleted`), `provenance` (`user_explicit|business_admin_confirmed|system_derived_candidate|approved_import`), `embedding extensions.vector(1536)`, `embedding_model`, `version`. Enforces `memory_items_tombstone_check`, `memory_items_embedding_pair_check`, and `validate_memory_supersedes_trg`. RLS (`L362-389`): `user` scope owned by `auth.uid()`; `business` scope writable by `owner`/`admin` only, readable by `member` only when `status = 'active'`.
- **`attention_items` (`L236-284`, `202611260002:62-97`):** `source_type` (`invoice|product|ai_budget`), `status` (`open|dismissed|resolved`), `version`, `ON CONFLICT (business_id, source_type, source_id, kind) WHERE status <> 'resolved'`. RLS: `ai_budget` and `invoice` readable/writable by `owner`/`admin` only; `product` readable by members if `retail` enabled, writable by `owner`/`admin` only.

---

## 3. WS-3A–WS-3F Gap & Dependency Mapping

| Sub-Workstream | Existing Foundation | Missing Functionality |
|---|---|---|
| **WS-3A: Gateway & DAL** | `contextModuleKey` (`'ai'`), `AI_BUDGET_EXCEEDED: 429`, `resolveContext`. | `DELETE` handler (`route.ts`), `204` + `X-Idempotency-Replayed` (`http.ts`), `INSUFFICIENT_DATA: 422` & `RATE_LIMITED: 429` (`errors.ts`), `readModules`/`readPaths` for WS-1 views (`dal.ts`, `http.ts`). |
| **WS-3B: Conversations & Messages** | `conversations`, `messages` tables, `bizpilot_api` views, RLS, `immutable_messages`. | `bizpilot_api` write RPCs (create/archive conversation, append message) + REST routes (`POST/GET .../conversations`, `.../messages`). |
| **WS-3C: Persistent Memory** | `memory_items` table, `bizpilot_api.memory_items` view, RLS, `callEmbeddingWithBudget('memory_embed')`. | Memory RPCs (`create_memory`, `confirm_memory`, `supersede_memory`, `forget_memory` tombstone scrub), `tsv` FTS column/index (or query-time FTS), REST routes (`GET/POST/PATCH/DELETE .../memories`, `.../confirm`, `.../supersede`), sensitive-pattern deny filter. |
| **WS-3D: Attention Queue** | `attention_items` table, `bizpilot_api.attention_items` view, RLS, `ai_budget` emission. | `bizpilot_api` dismiss/resolve RPCs (with `expectedVersion`), REST routes (`GET .../attention`, `POST .../attention/:id/dismiss`). |
| **WS-3E: Grounded Assistant** | `callLlmWithBudget` (`gpt-5-mini`), `callEmbeddingWithBudget` (`1536` dims), Stage 1 `read_records`. | `POST .../assistant/questions`, 7 allowlisted non-document read tools (`get_sales_summary`, `get_collection_summary`, `get_outstanding_invoices`, `get_expense_summary`, `get_low_stock_products`, `search_memory`, `get_contact_operations`), hybrid `memory_items` RRF search RPC, citation validator + post-LLM `active` re-check, prompt-injection delimiters, Member cost stripping. |
| **WS-3F: UI, Tests & Eval** | Stage 1 14 UI pages + `app-shell.tsx`; WS-1/WS-2 test harnesses. | Assistant/Memory/Attention UI pages, WS-3 adversarial integration tests (isolation, scrub, injection, budget 429), `ai-eval-v1` (50+ question citation/abstention suite). |

---

## 4. Findings Register (Phase 1)

1. **F-01 [HIGH] — `memory_items` Lacks Full-Text Search (`tsv` / GIN Index) and Vector Search RPC**
   - **Evidence:** `202611260001_ws1_intelligence_foundation.sql:207-234` defines `embedding extensions.vector(1536)` on `memory_items` with no `tsv tsvector` column and no GIN index; `projection_memory_items` (`L439-441`) intentionally omits `embedding`.
   - **Impact:** Hybrid retrieval (`search_memory`: vector + FTS + RRF `k=60`) cannot query `embedding` through `bizpilot_api.memory_items`. Requires a forward-only WS-3 migration adding `tsv` (or `to_tsvector`) + a `SECURITY DEFINER` `bizpilot_api.search_memory_items(...)` RPC enforcing tenant/scope/active predicates before ranking.

2. **F-02 [MEDIUM] — Missing `bizpilot_api` Write/Action RPCs for WS-3 Entities**
   - **Evidence:** `202610240006_commands.sql` and `202611260001`–`202611270002` contain **zero** `bizpilot_api` RPCs for creating/archiving conversations, appending messages, creating/confirming/superseding/scrubbing memories, or dismissing/resolving attention items.
   - **Impact:** Requires a forward-only WS-3 migration (`202611270003_ws3_*.sql` or similar) defining `SECURITY DEFINER` `bizpilot_api` RPCs (owned by `bizpilot_command`, granted to `authenticated`, with durable idempotency).

3. **F-03 [MEDIUM] — `http.ts` / `route.ts` / `errors.ts` / `dal.ts` Lack `DELETE`, `204`, `X-Idempotency-Replayed`, and `INSUFFICIENT_DATA`**
   - **Evidence:** `src/app/api/[...segments]/route.ts` (no `DELETE`), `src/server/http.ts:173-174` (`200`/`201` only), `src/server/errors.ts:3-11` (no `INSUFFICIENT_DATA: 422` or `RATE_LIMITED: 429`), `src/server/dal.ts:6-9` (no WS-1/WS-3 `readModules`).
   - **Impact:** Either extend `http.ts`/`route.ts` carefully (preserving Stage 1 regression) or mount dedicated Next.js App Router routes (like `ai/budget/route.ts`). Must be decided in Phase 2.

4. **F-04 [MEDIUM] — `ai-eval-v1` Fixture Set & `search_documents` Stub Boundary Not Yet Defined**
   - **Evidence:** `docs/AI_RAG_MEMORY_SPEC.md:68` lists `search_documents`, while `O-04` blocks `documents`/`document_chunks` and `docs/TRACEABILITY.md:45` requires `ai-eval-v1` (50+ questions).
   - **Impact:** WS-3 Phase 2 must explicitly exclude `search_documents` (or return `limitations[]` when document questions are asked) and specify the synthetic `ai-eval-v1` fixture scope without `documents`.

5. **F-05 [LOW] — `attention_items` API Contract vs WS-1 RLS Policy Tension**
   - **Evidence:** `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md:53` lists `GET/POST .../attention` as `Member+`, whereas `202611260002_ws1_remediation.sql:67-97` restricts `att_cmd_upd` (dismiss/resolve) strictly to `owner`/`admin` and restricts `ai_budget`/`invoice` reads to `owner`/`admin`.
   - **Impact:** Phase 2 must align the API contract to WS-1's stricter RLS (`owner`/`admin` only for `dismiss`/`resolve` and `ai_budget`/`invoice` reads; Members can read `product` attention items only if `retail` is enabled).

6. **F-06 [LOW] — Dual DB Execution Path (`session.rpc` vs `src/server/ai/db.ts`)**
   - **Evidence:** Stage 1 uses `session.rpc()` (`authenticated` + Bearer JWT $\to$ `bizpilot_api`); WS-2 `src/server/ai/db.ts` uses `pg` Pool + `SET LOCAL ROLE bizpilot_command`.
   - **Impact:** WS-3 must keep `callLlmWithBudget` / `callEmbeddingWithBudget` on `src/server/ai/index.ts` and route structured WS-3 CRUD/tools through `session.rpc()` (`bizpilot_api`), avoiding direct `pg` queries outside `src/server/ai/db.ts`.

---

## 5. `O-04` / `WS-4` Independence Confirmation

- **Confirmed:** Zero WS-3A–3F requirements depend on `O-04` or `WS-4`:
  - `conversations`, `messages`, `memory_items`, `attention_items`, `ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events` all exist in WS-1.
  - `gpt-5-mini` + `text-embedding-3-small` + budget engine exist in WS-2.
  - Stage 1 read tools query existing 16 core tables.
  - `documents`, `document_chunks`, `document_jobs`, Storage, `/drain`, and `unpdf` remain completely excluded.

---

## 6. Unresolved Owner Decisions

- **`O-04` (Worker runtime, Storage principal, document ingestion/purge):** Remains **DEFERRED / OPEN / BLOCKED** (does not block WS-3).
- **`O-05` (Privacy/retention) & `O-08` (Parser sandbox):** Approved for **synthetic/staging only**; production/real customer data remains prohibited.
- **`O-02` External Terms:** Live OpenAI pricing, DPA, ZDR, and billing reconciliation remain unverified (local WS-3 uses synthetic/staging + mock/test controls).
- **Attention Item Role Rule (F-05):** Confirm keeping WS-1's stricter `owner`/`admin`-only `dismiss`/`resolve` policy rather than relaxing RLS to `Member+`.

---

## 7. Proposed Phase 2 Contract Reconciliation Plan

**Can WS-3 proceed to Phase 2?** **YES.**

Exact Phase 2 deliverables (design/contracts only, no implementation yet):
1. **Reconcile WS-3A Gateway Contracts:** Decide between extending `http.ts`/`route.ts` vs dedicated Next.js routes under `src/app/api/businesses/[businessId]/...` (`conversations`, `memories`, `attention`, `assistant/questions`), specify `DELETE` `204` + `X-Idempotency-Replayed: true`, and add `INSUFFICIENT_DATA: 422` & `RATE_LIMITED: 429`.
2. **Design Forward-Only WS-3 Migration (`202611270003_ws3_assistant_and_memory.sql`):**
   - Impact assessment: forward-only, zero edits to Stage 1/WS-1/WS-2 migrations, zero `O-04` objects.
   - Add `tsv tsvector` generated column + GIN index on `app_private.memory_items` (`coalesce(content, '')`).
   - Define `bizpilot_api` `SECURITY DEFINER` RPCs (`OWNER TO bizpilot_command`, `GRANT EXECUTE TO authenticated`) for conversations, messages, memory CRUD/confirm/supersede/scrub, hybrid `search_memory_items` (vector + FTS + RRF `k=60`), and attention dismiss/resolve (preserving `owner`/`admin` write RLS).
3. **Lock WS-3E Assistant & Tool DTOs (Zod):**
   - Define 7 allowlisted Stage 1/memory read tools (excluding `search_documents` while `O-04` is open; emit explicit `limitations[]` when document evidence is requested).
   - Define `facts[]`, `sources[]`, post-LLM DB `active` revalidation, Member `unitCost`/margin/budget stripping, and `ai-eval-v1` synthetic fixture plan.
4. **Update `scripts/check-workspace.mjs` Design:** Plan narrow exclusion for new WS-3 `src/`/`tests/` paths and registration of the forward-only WS-3 migration.

**STOPPED after Phase 1. Awaiting owner review and explicit approval to proceed to Phase 2 (or Phase 2+3).**
