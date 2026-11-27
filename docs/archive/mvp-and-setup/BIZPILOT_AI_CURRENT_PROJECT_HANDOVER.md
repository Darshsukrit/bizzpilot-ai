# BIZPILOT AI — CURRENT PROJECT HANDOVER (STAGE 3 / WS-3 CONTINUATION)

**Generated:** November 27, 2026  
**Mode:** Audit & Reporting Only (Zero code, SQL, migration, config, or Git mutations)  
**Canonical Project Root:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  

---

## 1. Executive Status

- **Stage 0 (Specifications & Governance):** **COMPLETE** (`docs/*.md`, `BIZPILOT_STAGE3_*.md`).
- **Stage 1 (Core Business SaaS — 16 Entities):** **COMPLETE & ACCEPTED** (7 migrations, 16 `app_private` tables, 6 backend modules, 14 Next.js App Router pages, locally verified).
- **Stage 3 / WS-1 (Database Intelligence Foundation — 7 Tables):** **COMPLETE & ACCEPTED** (2 migrations, `pgvector(1536)`, `bizpilot_budget` role, atomic budget RPCs, 6 `bizpilot_api` views).
- **Stage 3 / WS-2 (AI Budget & OpenAI Adapters):** **COMPLETE & CLOSED (`ACCEPT`)** (2 forward-only remediation migrations, `src/server/ai/*`, `GET /api/businesses/[businessId]/ai/budget`, independent security & financial accounting `ACCEPT`).
- **Stage 3 / WS-3 (Conversations, Memory, Attention & Grounded Assistant):** **AUTHORIZED — NEXT WORKSTREAM** (Phase 1 read-only verification must execute first before any WS-3 edits).
- **Stage 3 / WS-4 (`unpdf` Isolated Parser Sandbox):** **NOT AUTHORIZED** (`O-08` Option A approved for staging design only; WS-4 separately gated).
- **Stage 3 / WS-5 (Workers, Drain, Storage & Document Ingestion/Purge):** **BLOCKED BY `O-04`** (`O-04` remains `DEFERRED / OPEN`).
- **Stage 2 (External Pilot & Production Launch):** **NOT STARTED** (`O-04`, `O-06`, `O-07`, external `O-02` DPA/ZDR/pricing, and production `O-05` remain open).

---

## 2. Repository State

### Project Root & Structure
- **Project Root:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`
- **Git Status (Read-Only Inspection):**
  - `git rev-parse --show-toplevel` resolves to the parent directory `C:/Users/DARSH SUKRIT G` (there is **no** `.git` directory inside `bizpilot-ai`).
  - `git branch -a` / `git log -n 3`: `fatal: your current branch 'main' does not have any commits yet` (0 commits; Git is not initialized for `bizpilot-ai` per `AGENTS.md`).
- **Directory Layout:**
  - `src/app/` — 14 UI pages (`page.tsx`, `login`, `workspaces/new`, `contacts`, `products`, `services`, `inventory`, `sales`, `invoices`, `payments`, `expenses`, `members`, `audit`, `settings`) + 3 API route files (`api/[...segments]/route.ts`, `api/businesses/[businessId]/ai/budget/route.ts`, `api/dev-demo-creds/route.ts`).
  - `src/components/` — `layout/app-shell.tsx` and 11 UI primitives (`badge`, `button`, `card`, `date-input`, `dialog`, `empty-state`, `input`, `module-badge`, `money-input`, `role-badge`, `table`).
  - `src/hooks/` — `useApi.ts`, `useRole.tsx`, `useWorkspace.tsx`.
  - `src/lib/` — `api.ts`, `contracts.ts`, `money.ts`, `utils.ts`.
  - `src/modules/` — `workspace/public.ts`, `contacts/public.ts`, `catalog/public.ts`, `expenses/public.ts`, `retail/public.ts`, `billing/public.ts`.
  - `src/server/` — `session.ts`, `dal.ts`, `http.ts`, `errors.ts`, `cursor.ts`, `security-events.ts`, plus `src/server/ai/` (`types.ts`, `pricing.ts`, `db.ts`, `openai-adapter.ts`, `budget-engine.ts`, `index.ts`).
  - `src/shared/` — `contracts.ts`.
  - `supabase/migrations/` — 11 SQL migrations (`202610240001`–`0007`, `202611260001`–`0002`, `202611270001`–`0002`).
  - `tests/` — `unit/` (`boundaries.test.ts`, `client-infrastructure.test.ts`), `database/` (`auth-fixture.sql`, `helpers.ts`, `integration.test.ts`, `security.test.ts`), `integration/` (`authenticated-workflows.test.ts`, `ws1-database-foundation.test.ts`, `ws2-ai-adapters.test.ts`).
  - `scripts/` — `check-workspace.mjs`, `cleanup-idempotency.mjs`, `smoke-server.mjs`, `test-database.mjs`, `verify-health.mjs`.
  - `docs/` — 18 specification/governance Markdown files.
- **Package / Dependency State (`package.json`):**
  - Runtime/engine: `packageManager: "pnpm@10.28.2"`, `engines.node: "22.23.3"` (local machine runs Node `v24.15.0`, emitting non-blocking engine warning).
  - Dependencies: `@supabase/supabase-js@2.118.0`, `next@16.4.5`, `react@19.3.1`, `react-dom@19.3.1`, `zod@4.6.7`, `server-only@0.0.1`, `clsx@^2.1.1`, `lucide-react@^1.74.0`, `tailwind-merge@^3.7.0`.
  - DevDependencies: `pg@8.23.1`, `@types/pg@8.15.6`, `tsx@4.23.15`, `typescript@5.9.3`, `eslint@10.13.0`, `typescript-eslint@8.72.0`, `tailwindcss@^3.4.19`, `@types/node@22.19.15`.
  - **No `openai` npm SDK** and **no `unpdf` PDF parser** are installed.
- **Untracked / Extra Artifacts in Root:**
  - `bizpilot-ai-handoff.zip` (627,405 bytes; secret-free export archive created for handoff) and `BIZPILOT_CHATGPT_HANDOFF_BRIEF.md`.
  - `.env.local` (local dev env vars, excluded from workspace checks/zips).
  - `.backups/`, `.claude/`, `.next/`, `node_modules/`, `tsconfig.tsbuildinfo`.
  - Extensive root audit/report Markdown files (`BIZPILOT_*.md`, `MVP_*.md`, `P0_*.md`, `STAGE_1_*.md`).

---

## 3. Architecture

- **Pattern:** Modular monolith (`Next.js 16.4.5` App Router + TypeScript strict mode) backed by PostgreSQL 15 + Supabase Auth.
- **Database Schema Separation:**
  - `app_private` — internal tables, `FORCE ROW LEVEL SECURITY`, `SECURITY DEFINER` command/budget helpers. Never exposed directly to PostgREST/anon/authenticated.
  - `bizpilot_api` — the **only** exposed database API schema (`projection_rows`, `resolve_context`, `list_workspaces`, `read_records`, 27 Stage 1 command RPCs, 15 Stage 1 views + 6 WS-1 views).
- **Authentication & Gateway:**
  - `src/app/api/[...segments]/route.ts` $\to$ `src/server/http.ts` (`createHandler`).
  - `src/server/session.ts` (`authenticate`, `validateSupabaseConfig`) **rejects** `service_role`/secret keys and requires `sb_publishable_` + valid Supabase Auth JWT (`Bearer`).
  - `src/app/api/businesses/[businessId]/ai/budget/route.ts` handles `GET /api/businesses/:businessId/ai/budget` directly with `authenticate` + `resolveContext`.

---

## 4. Stage 1 Baseline

- **Entities & Migrations:** 7 migrations (`202610240001_core.sql` through `202610240007_idempotency_retention.sql`) defining 16 tables (`businesses`, `business_memberships`, `business_settings`, `business_modules`, `contacts`, `products`, `services`, `expenses`, `sales`, `sale_items`, `inventory_movements`, `invoices`, `invoice_items`, `payments`, `audit_events`, `idempotency_records`) with `FORCE ROW LEVEL SECURITY` and 30 RLS policies.
- **Database Roles:** `bizpilot_command`, `bizpilot_authz`, `bizpilot_maintenance` (all `NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`).
- **Financial & Role Rules (`O-01`):**
  - INR only, `NUMERIC(19,2)` (`app_private.money`), exact `BigInt` math in TS, server-generated timestamps, append-only payment reversals, zero-balance voids.
  - Roles: `owner`, `admin`, `member`. Members cannot view `unit_cost`/margins, audit events, or perform corrections (stock adjustments, voids, reversals); Members see only their own submitted expenses.
- **Historical Migration Restriction:** `202610240001`–`0007` are **locked and immutable**; all new DB work must be forward-only.
- **Stage 1 Compatibility Updates in WS-2:** `src/shared/contracts.ts` preserved `moduleKey` (`contacts|expenses|retail|service`) and added `contextModuleKey` (`+ 'ai'`, `.max(5)`) on `contextSchema`; `src/server/errors.ts` appended AI error codes without altering Stage 1 codes. `stage1CoreSources` (75 files) SHA-256 is `3e10c6df2c6faabc9755404d842add5365a4cd8f6f1a99bb138fb5acbbee225b` (historical pre-WS-2 digest was `f9b75ef79067f8d1c7089a8c079512a876d7d92db5eb5ac05d83f6de938dec2f`).

---

## 5. WS-1 Implementation & Acceptance

- **Migrations:** `202611260001_ws1_intelligence_foundation.sql` + `202611260002_ws1_remediation.sql` (0 O-04 objects).
- **Extensions & Roles:** Enables `pgvector` (`vector(1536)` in `extensions`), creates `bizpilot_budget` (`NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`), expands `business_modules.module_key` to allow `'ai'`, and updates `guard_config()`.
- **7 New `app_private` Tables (`FORCE RLS`):**
  1. `ai_monthly_budgets` (USD 25.00 = `25000000` micro-USD cap, `reserved_microusd`, `settled_microusd`, `unreconciled_liability_microusd`)
  2. `ai_usage_reservations` (`operation in ('assistant_chat','memory_embed')`, 5-min expiry, idempotency unique key)
  3. `ai_usage_events` (immutable ledger via `immutable_ai_usage_events` trigger; unclamped `actual_provider_microusd`, `overrun_microusd`, `late_settlement`)
  4. `conversations` (`owner_user_id = auth.uid()` private RLS)
  5. `messages` (immutable via `immutable_messages` trigger; owner-only via parent conversation)
  6. `memory_items` (`scope in ('user','business')`, `status in ('pending_confirmation','active','superseded','expired','deleted')`, `vector(1536)`, `tsv` FTS, tombstone check constraint)
  7. `attention_items` (`source_type in ('ai_budget','invoice','product')`, `ON CONFLICT` deduplication)
- **6 New `bizpilot_api` Views:** `conversations`, `messages`, `memory_items`, `attention_items`, `ai_monthly_budgets`, `ai_usage_events` (zero view for `ai_usage_reservations`).
- **Budget RPCs (`OWNER TO bizpilot_budget`, `GRANT EXECUTE TO bizpilot_command`):** `app_private.reserve_ai_budget`, `app_private.settle_ai_budget`, `app_private.release_ai_budget` (canonical lock order `ai_monthly_budgets -> ai_usage_reservations`, `lock_timeout = '2s'`, `pg_advisory_xact_lock`, `is_member_ever` for mid-flight deactivation).
- **Acceptance & Limitations:** Closed with **ACCEPT** (`10/10` tests in `tests/integration/ws1-database-foundation.test.ts` on local Docker PostgreSQL 15). Known limitation: `pnpm run test:database` (`scripts/test-database.mjs`) is **ENVIRONMENT-BLOCKED** on Windows/WSL2 without `/usr/lib/postgresql/15/bin`; hosted Supabase verification remains outstanding.

---

## 6. WS-2 Implementation & Acceptance

- **Migrations (Forward-Only, 0 New Tables):**
  - `202611270001_ws2_remediation.sql`: Grants `SELECT` + `ai_evt_bgt_sel` RLS policy on `app_private.ai_usage_events` to `bizpilot_budget`; adds `warning70Pct` to `reserve_ai_budget` replay and `actualProviderMicrousd`/`overrunMicrousd`/`lateSettlement` to `settle_ai_budget` replay.
  - `202611270002_ws2_timeout_liability.sql`: Adds `app_private.mark_ai_budget_ambiguous_timeout(uuid)` (`OWNER TO bizpilot_budget`, `EXECUTE` to `bizpilot_command`) and counts `unreconciled_liability_microusd` toward `reserve_ai_budget` cap and 70% warning.
- **Provider & Adapter (`src/server/ai/openai-adapter.ts`, `pricing.ts`, `types.ts`):**
  - Native `fetch`-based thin adapter (no `openai` npm package) targeting `/v1/responses` (`gpt-5-mini`) and `/v1/embeddings` (`text-embedding-3-small`, `1536` dims).
  - Extracts multi-item Responses API `output[]` (`type === 'message'`, `output_text`/`text`) and top-level `output_text`; explicitly rejects `data.status === 'incomplete'` (`502 AI_INCOMPLETE_RESPONSE`), `data.status === 'failed'`, and empty/whitespace-only responses (`502 AI_INVALID_RESPONSE`).
  - Clamps `max_output_tokens` to `[1, 4096]`, enforces `30s` `AbortSignal.timeout` (fail-fast `504 AI_TIMEOUT`, no retries), retries only `429`/`500-504` (`MAX_RETRIES = 2`), validates integer tokens, and uses `BigInt` micro-USD math (`ceilDiv`) + `ceil(chars/4)` fallback estimation.
- **Budget Engine & DB Bridge (`src/server/ai/budget-engine.ts`, `db.ts`, `index.ts`):**
  - Public exports restricted to `callLlmWithBudget`, `callEmbeddingWithBudget`, `getBudgetVisibility`, types, and pricing helpers (no raw `OpenAIAdapter` or pool bypasses).
  - Active in-flight replay (`replayed && status === 'active'`) fails with `409 COMMAND_IN_PROGRESS`.
  - `AI_TIMEOUT` routes to `dbMarkAiBudgetAmbiguousTimeout` (moving `reserved_microusd` to `unreconciled_liability_microusd`, marking reservation `expired`, creating `ai_budget_unreconciled_timeout` attention item); other non-timeout failures release via `dbReleaseAiBudget`.
  - `db.ts` fails closed in `production` if `BIZPILOT_DATABASE_URL`/`DATABASE_URL` is unset, executes via `SET LOCAL ROLE bizpilot_command` + JWT claims, maps `IDEMPOTENCY_KEY_REUSE` to `409`, and filters `dbGetAiMonthlyBudget` by business timezone month.
- **API Route (`src/app/api/businesses/[businessId]/ai/budget/route.ts`):**
  - `GET /api/businesses/:businessId/ai/budget`: `400` on invalid UUID, `401` unauthenticated, `403 FORBIDDEN` for Member, `403 MODULE_DISABLED` if `'ai'` disabled, `200` with `Cache-Control: no-store` for Owner/Admin.
- **Acceptance:** Closed with **ACCEPT** (`28/28` tests in `tests/integration/ws2-ai-adapters.test.ts`, `egm-design` **ACCEPT**, `egm-codebase-details` **ACCEPT**). *Caveat:* `MockAiProvider` and `customFetch` stubs were used (**0 real OpenAI API calls**).

---

## 7. WS-3 Authorization & Remaining Work (WS-3A through WS-3F)

WS-3 is **AUTHORIZED** (local synthetic/staging only), starting with **Phase 1 read-only verification** first.

| Sub-Workstream | What Exists | What Remains Unimplemented | Key Files & DB Dependencies | Conflicts / Security / Tests |
|---|---|---|---|---|
| **WS-3A: Gateway & DAL** | `route.ts` has `GET/POST/PATCH`; `errors.ts` has Stage 1 + WS-2 codes; `contextSchema` includes `'ai'`. | `DELETE` handler (`202`/`204`), `X-Idempotency-Replayed` header, `INSUFFICIENT_DATA` (`422`), `RATE_LIMITED` (`429`), `dal.ts` `readModules` entries for WS-1/WS-3 views (`conversations`, `messages`, `memory_items`, `attention_items`). | `src/app/api/[...segments]/route.ts`, `src/server/http.ts`, `src/server/dal.ts`, `src/server/errors.ts`. | Must not break Stage 1 `readPaths` or `moduleKey` routes. Unit + HTTP envelope tests required. |
| **WS-3B: Conversations & Messages** | `app_private.conversations`, `app_private.messages`, `bizpilot_api.conversations`, `bizpilot_api.messages`, owner-only RLS, `immutable_messages` trigger. | `bizpilot_api` create/archive conversation & append message RPCs (or `run_command` extensions), `POST/GET .../conversations`, `.../messages` routes/commands, `src/modules/ai/` (or `conversations`). | `202611260001_ws1_intelligence_foundation.sql`, new forward-only WS-3 migration, `src/server/http.ts`. | Strictly `owner_user_id = auth.uid()` (Member A vs Member B isolation). Cannot mutate/delete immutable messages. |
| **WS-3C: Persistent Memory** | `app_private.memory_items` (`vector(1536)`, `tsv`, tombstone check, `scope`), `bizpilot_api.memory_items`, RLS policies `mem_cmd_*`. | Memory CRUD RPCs (`create_memory_item`, `approve_memory_item`, `supersede_memory_item`, `delete_memory_item` tombstone scrub), `POST/GET/PATCH/DELETE .../memories` (`204`), embedding generation via `callEmbeddingWithBudget('memory_embed')`. | `callEmbeddingWithBudget` (`src/server/ai`), `memory_items` table/view. | Members can manage only `scope='user'` own memories; only Owner/Admin can create/approve/delete `scope='business'`. `204` scrub must null content/embedding/normalized_key. |
| **WS-3D: Attention Queue** | `app_private.attention_items`, `bizpilot_api.attention_items`, `att_cmd_sel/ins/upd` RLS, `ai_budget` items already emitted by WS-1/WS-2. | Attention dismiss/resolve RPCs (`dismiss_attention_item`, `resolve_attention_item`), `GET/POST/PATCH .../attention` endpoints. | `attention_items` table/view, `src/server/dal.ts`. | Members cannot read/update `source_type = 'ai_budget'` or `'invoice'` attention items. |
| **WS-3E: Grounded Assistant** | `callLlmWithBudget` (`gpt-5-mini`), `callEmbeddingWithBudget` (`1536` dims), `429 AI_BUDGET_EXCEEDED`, Stage 1 `read_records`/module data. | `POST /api/businesses/:businessId/assistant/questions`, allowlisted Stage 1 read-only tools, hybrid `memory_items` retrieval (`pgvector` + FTS), citation validator (DB `active` re-check), prompt-injection guard, Member cost-field stripping. | `src/server/ai/index.ts`, `memory_items`, `conversations`/`messages`, Stage 1 read projections. | **Do NOT** wire `document_chunks` / `documents` (`O-04` blocked). Must never auto-save conversation content as `active` memory. |
| **WS-3F: UI, Adversarial Tests & Eval** | `app-shell.tsx` & 14 Stage 1 UI pages; `ws1` & `ws2` test harnesses. | Assistant/Memory/Attention UI pages, WS-3 adversarial isolation/injection/scrub tests, `ai-eval-v1` (50+ question citation/abstention suite). | `src/app/*`, `tests/integration/ws3-*.test.ts`, `ai-eval-v1` fixture. | `O-05` synthetic/staging data only. |

---

## 8. Database / Migration Inventory

11 registered migrations in `supabase/migrations/` (23 `app_private` tables total, 0 `O-04` objects):
- **Stage 1 (7 migrations, 16 tables — LOCKED):** `202610240001_core.sql`, `202610240002_guards.sql`, `202610240003_operations.sql`, `202610240004_financial.sql`, `202610240005_reads.sql`, `202610240006_commands.sql`, `202610240007_idempotency_retention.sql`.
- **WS-1 (2 migrations, 7 tables — ACCEPTED):** `202611260001_ws1_intelligence_foundation.sql`, `202611260002_ws1_remediation.sql`.
- **WS-2 (2 migrations, 0 new tables — ACCEPTED):** `202611270001_ws2_remediation.sql`, `202611270002_ws2_timeout_liability.sql`.

---

## 9. Security & Privacy Constraints

- **Locked Gates:** `O-01` APPROVED; `O-02` APPROVED Option A1 (external pricing/DPA/ZDR unverified); `O-04` **DEFERRED / OPEN / BLOCKED**; `O-05` **SYNTHETIC / STAGING ONLY**; `O-08` Option A **SYNTHETIC / STAGING ONLY** (WS-4 not authorized).
- **Hard Bans:** No `service_role` key in app code; no arbitrary SQL or unapproved LLM mutations; no `document_chunks`/`documents`/`worker_*` objects; no real customer data; no hosted/production DB or infra mutations; no Git init/commits/pushes without explicit approval; production `BIZPILOT_DATABASE_URL` must use a least-privilege non-superuser `LOGIN` role granted `bizpilot_command`.

---

## 10. Test & Audit Evidence (Exact Observed Results)

| Check / Suite | Status | Exact Command & Observed Count / Result |
|---|---|---|
| **Unit Tests** | **PASS** | `pnpm test` $\to$ **32/32 passed** (`0` fail, `0` skip) |
| **WS-2 Integration** | **PASS** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts` $\to$ **28/28 passed** (27 subtests; mock/stub OpenAI + live local Auth/DB; **0 real OpenAI API calls**) |
| **WS-1 Integration** | **PASS** | `node --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts` $\to$ **10/10 passed** (local Docker PostgreSQL 15) |
| **Authenticated Workflows** | **PASS** | `node --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts` $\to$ **16/16 passed** (local Next.js + Supabase Auth + PostgreSQL) |
| **Database Socket Suite** | **BLOCKED (OS)** | `pnpm run test:database` (`scripts/test-database.mjs`) $\to$ **BLOCKED** on Windows/WSL2 (requires Linux `/usr/lib/postgresql/15/bin/initdb`) |
| **TypeScript Typecheck** | **PASS** | `pnpm run typecheck` (`tsc --noEmit`) $\to$ **0 errors** |
| **ESLint** | **PASS** | `pnpm run lint` (`eslint src tests scripts`) $\to$ **0 errors, 0 warnings** |
| **Workspace Integrity** | **PASS** | `pnpm run check:workspace` $\to$ **PASS** (20 docs, 48 links, 11 migrations, 23 tables, 0 O-04 objects; 75-file `stage1CoreSources` SHA-256 `3e10c6df2c6faabc9755404d842add5365a4cd8f6f1a99bb138fb5acbbee225b`; 89-file workspace SHA-256 `4b4cb29858f49dd45c2db14a7200e35e3b5cc208af6359479e5648874135638d`) |
| **Production Build** | **PASS** | `pnpm build` (`next build --webpack`) $\to$ **PASS** (Next.js `16.4.5`, 17 static pages + 3 dynamic API routes) |
| **HTTP Smoke (`test:smoke`)** | **NOT RUN** *(in WS-2 closure)* | Last run in Stage 1 (`6/6` PASS); **NOT RUN** after WS-2 edits |
| **Playwright / Browser E2E** | **NOT RUN / ABSENT** | No browser E2E suite exists in the repository |
| **Live OpenAI API Calls** | **NOT RUN** | 0 live calls executed; all WS-2 adapter tests used `MockAiProvider` or `customFetch` stubs |
| **Independent Reviews** | **PASS (`ACCEPT`)** | WS-2 Closure: `egm-design` (Security) **ACCEPT**; `egm-codebase-details` (Financial Accounting) **ACCEPT** |

---

## 11. Known Issues & Blockers

1. **`O-04` Deferred:** Blocks `documents`, `document_chunks`, `document_jobs`, `/api/internal/worker/drain`, `bizpilot_storage_worker`, and document RAG/purge.
2. **Windows `pnpm run test:database` Blocked:** Native runner requires Linux PostgreSQL 15 binaries (`/usr/lib/postgresql/15/bin`).
3. **Budget Route Empty-Row UTC Fallback (Nit):** `src/app/api/businesses/[businessId]/ai/budget/route.ts:43` uses UTC month when no `ai_monthly_budgets` row exists yet.
4. **OpenAI Live Verification (`O-02`):** Live `gpt-5-mini` Responses API behavior, pricing, DPA, and ZDR remain unverified against OpenAI's live endpoint.
5. **Node Engine Mismatch:** Local Node `v24.15.0` vs pinned `22.23.3`.
6. **Hosted Environment Unprovisioned:** No hosted Supabase/Vercel project, no scheduled `cleanup_expired_idempotency` job, and no project `.git` repo initialized.

---

## 12. Exact Next Action: WS-3 Phase 1 Read-Only Verification

Before writing any WS-3 code or migrations, execute **WS-3 Phase 1 (Read-Only Verification)**:
1. Inspect `supabase/migrations/202611260001_ws1_intelligence_foundation.sql` and `202611260002_ws1_remediation.sql` for exact column names, check constraints, triggers, and `bizpilot_api` views on `conversations`, `messages`, `memory_items`, and `attention_items`.
2. Inspect `src/server/http.ts`, `src/server/dal.ts`, `src/server/errors.ts`, `src/app/api/[...segments]/route.ts`, and `src/modules/*/public.ts` to map WS-3A–3E contracts cleanly without breaking Stage 1.
3. Inspect `BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md`, `BIZPILOT_STAGE3_DATA_MODEL_PROPOSAL.md`, and `docs/AI_RAG_MEMORY_SPEC.md` for exact WS-3 DTOs, tool allowlists, citation rules, and `ai-eval-v1` requirements.

---

## 13. Recommended Next Steps (Do Not Implement Yet)

1. Complete **WS-3 Phase 1** read-only contract/schema audit and lock WS-3A–3F TypeScript & SQL contracts (Phase 2).
2. Implement **WS-3A–3E** (gateway extensions, conversations/messages, memory CRUD + `204` scrub, attention queue, grounded assistant with Stage 1 read tools + `memory_items` hybrid retrieval, keeping `document_chunks` inactive under `O-04`).
3. Implement **WS-3F** (Assistant/Memory/Attention UI, adversarial isolation/injection tests, `ai-eval-v1`), then run independent security/accounting/structural audits for WS-3 closure.
4. Afterward, seek owner decision on **`O-04`** (WS-5 workers/Storage) and **`O-08` verification** (WS-4 `unpdf` sandbox) before Stage 2 market launch.
