# BIZPILOT AI — COMPLETE PROJECT HANDOFF & CONTINUATION BRIEF (FOR CHATGPT)

**Generated:** November 27, 2026  
**Canonical Workspace:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Overall Progress:** ~55–60% Complete (Stage 0, Stage 1, Stage 3 WS-1, and Stage 3 WS-2 are complete & accepted; WS-3, WS-4, WS-5, and Stage 2 Market Launch remain).  

---

## 1. What This Project Is
**BizPilot AI** is a configurable small-business operations and decision-support SaaS for **Retail** and **Services** businesses (INR-only in v1, `NUMERIC(19,2)` exact decimal math, no GST/tax filing or payment gateway processing).

### Locked Technology Stack
- **Frontend / App:** Next.js `16.4.5` (App Router, `--webpack`), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `3.4.19`, Zod `4.6.7`.
- **Database / Auth:** Supabase Auth + PostgreSQL 15 (`app_private` internal tables with `FORCE ROW LEVEL SECURITY`, `bizpilot_api` exposed views/RPCs), `pgvector` (`1536` dims), `pg` `8.23.1`.
- **AI Provider (`O-02` Approved Option A1):** OpenAI `gpt-5-mini` via **Responses API** (`/v1/responses`) and `text-embedding-3-small` (`1536` dims) via `/v1/embeddings` through a thin server-only native `fetch` adapter (`src/server/ai/`).
- **Architecture:** Modular monolith (`src/modules/*`, `src/server/*`, `src/app/*`), deployed later on Vercel + Supabase.

---

## 2. Current Implementation Status (Verified Local State)

| Workstream / Stage | Status | What Is Implemented & Verified |
|---|---|---|
| **Stage 0 (Specs & Governance)** | **COMPLETE** | Full architecture, data model, security model, API contracts, AI/RAG/memory spec, traceability matrix (`docs/*.md`), and Stage 3 threat/contract designs (`BIZPILOT_STAGE3_*.md`). |
| **Stage 1 (Core SaaS Platform)** | **COMPLETE & ACCEPTED** | 7 migrations (`202610240001`–`0007`), 16 core tables in `app_private`, 30 RLS policies, 6 backend modules (`workspace`, `contacts`, `catalog`, `expenses`, `retail`, `billing`), 14 App Router UI pages (`/` POS, invoices, payments, expenses, inventory, contacts, members, audit, settings, etc.). Verified: `32/32` unit tests, `16/16` authenticated E2E workflow tests, `pnpm build` (17 static pages + 3 API routes). |
| **Stage 3 WS-1 (DB Intelligence Foundation)** | **COMPLETE & ACCEPTED** | 2 migrations (`202611260001`–`0002`), `pgvector(1536)`, `bizpilot_budget` role, 7 tables (`ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items`), 6 `bizpilot_api` views, atomic budget RPCs (`reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget`). Verified: `10/10` DB foundation tests. |
| **Stage 3 WS-2 (AI Budget & OpenAI Adapters)** | **COMPLETE & CLOSED (`ACCEPT`)** | 2 forward-only remediation migrations (`202611270001`–`0002`), `src/server/ai/` (`openai-adapter.ts`, `budget-engine.ts`, `pricing.ts`, `db.ts`, `types.ts`, `index.ts`), `GET /api/businesses/[businessId]/ai/budget`. Enforces USD 25/mo (`25,000,000` micro-USD) cap, 70% warning, `429 AI_BUDGET_EXCEEDED`, strict `max_output_tokens` `[1, 4096]`, unclamped `BigInt` cost accounting, `>25%` overrun attention item, `409 COMMAND_IN_PROGRESS` on active replay, `incomplete`/whitespace response rejection, and ambiguous `AI_TIMEOUT` `unreconciled_liability_microusd` tracking. Verified: `28/28` adversarial tests (mock/stub OpenAI + live local Auth/DB). |
| **Stage 3 WS-3 (Conversations, Memory, Attention & Assistant)** | **NOT STARTED (NEXT)** | Unblocked and ready for owner authorization. DB tables and AI/budget adapters already exist. |
| **Stage 3 WS-4 (`unpdf` Isolated Parser Sandbox)** | **NOT STARTED** | Approved for staging (`O-08` Option A), requires isolated 256 MiB / 30s / RO-FS / zero-egress container + hostile-PDF `CH-B3` verification. |
| **Stage 3 WS-5 (Workers, Storage & Document Ingestion/Purge)** | **BLOCKED (`O-04`)** | Blocked until owner approves `O-04` (worker runtime, `bizpilot_worker_session`/`bizpilot_drain_session`, `/api/internal/worker/drain`, `bizpilot_storage_worker`, `documents`/`document_chunks`/`document_jobs`). |
| **Stage 2 (Pilot & Market Launch)** | **NOT STARTED** | Blocked on WS-3..WS-5, `O-04`/`O-05`/`O-06`/`O-07`, hosted Supabase/Vercel provisioning, OpenAI DPA/ZDR/pricing verification, Git init/CI, Playwright E2E. |

---

## 3. Owner Gate Status (`O-01` through `O-08`)

- **`O-01` (Core 16 entities & roles):** **APPROVED** (Owner/Admin/Member; Member sees only own expenses and zero cost/margin/budget fields).
- **`O-02` (AI Provider & Budget):** **APPROVED — Option A1** (OpenAI `gpt-5-mini` Responses API + `text-embedding-3-small` 1536 dims, USD 25/mo, 70% warn, `429 AI_BUDGET_EXCEEDED`, Overrun Policy 1). *External OpenAI pricing, DPA, ZDR, and billing reconciliation remain unverified.*
- **`O-03` (Version Pins):** **RESOLVED** for local baseline (Node `22.23.3` pinned; running on Node `v24.15.0` locally).
- **`O-04` (Worker Infrastructure & Storage Principal):** **DEFERRED — OPEN — BLOCKED.** Do NOT implement worker roles, `/api/internal/worker/drain`, `documents`, `document_chunks`, `document_jobs`, or Storage worker principals without explicit `O-04` approval.
- **`O-05` (Privacy & Retention):** **APPROVED FOR SYNTHETIC / STAGING ONLY.** Real customer data, external pilot, and production remain prohibited.
- **`O-06` (External Pilot):** **OPEN / NOT APPROVED.**
- **`O-07` (Hosted Email / Recovery / MFA):** **OPEN / NOT APPROVED.**
- **`O-08` (PDF Parser):** **APPROVED — Option A FOR SYNTHETIC / STAGING ONLY** (`unpdf` in isolated OS container/microVM; Node `worker_threads` strictly prohibited).

---

## 4. Non-Negotiable Architecture & Security Rules (Must Preserve)

1. **Zero `service_role` shortcut:** `src/server/session.ts` rejects secret/service-role keys. Normal APIs use `sb_publishable_` + user JWT (`authenticated`). Privileged budget RPCs (`app_private.*_ai_budget`) run via `src/server/ai/db.ts` using `SET LOCAL ROLE bizpilot_command` + `set_config('request.jwt.claims', ...)` (fail-closed in production when `BIZPILOT_DATABASE_URL` is unset).
2. **Database schemas:** `bizpilot_api` is the only exposed schema; `app_private` holds internal tables with `FORCE ROW LEVEL SECURITY`.
3. **Role isolation:** Members cannot see `unit_cost`, margins, `ai_monthly_budgets`, `ai_usage_events`, or `ai_budget` attention items, and cannot mutate shared business memory or financial corrections.
4. **Money math:** Exact decimals only (`NUMERIC(19,2)` in SQL, `BigInt` cents/micro-USD in TS). Never use JS floating-point for money or AI cost.
5. **AI & RAG boundaries:** Every LLM/embedding call MUST go through `callLlmWithBudget` / `callEmbeddingWithBudget` (`src/server/ai/index.ts`). LLMs may request allowlisted read tools only (no arbitrary SQL, no unapproved mutations). Never convert conversation text into confirmed memory automatically.
6. **No Git or Cloud mutations without approval:** `.git` is intentionally not initialized inside `bizpilot-ai`; no hosted Supabase/Vercel provisioning has occurred.

---

## 5. Recommended Next Steps (Tell the User How to Proceed)

### Step 1: Authorize & Build **WS-3 (Conversations, Memory, Attention & Grounded Assistant)**
- **Why first:** Completely unblocked by `O-04`; all DB tables (`conversations`, `messages`, `memory_items`, `attention_items`) and AI/budget adapters (`src/server/ai/`) are already built and accepted.
- **Deliverables for WS-3:**
  1. Gateway updates (`DELETE` route support `202`/`204`, `X-Idempotency-Replayed`, error codes `INSUFFICIENT_DATA`, `RATE_LIMITED`).
  2. `/conversations` & `/messages` APIs (owner-private RLS).
  3. `/memories` CRUD + `pending_confirmation` $\to$ `active` approval + `204` tombstone scrub.
  4. `/attention` read/dismiss/resolve APIs.
  5. `POST /api/businesses/:businessId/assistant/questions` (allowlisted Stage 1 read tools, `memory_items` hybrid `pgvector`+FTS search, citation validation, prompt-injection defense, Member cost-field stripping).
  6. Assistant/Memory/Attention UI + `ai-eval-v1` (50+ question evaluation) + adversarial tests.

### Step 2: Decide **`O-04`** (Worker & Storage Architecture) + Execute **WS-4** (`unpdf` Sandbox) & **WS-5** (Document Ingestion/Purge)
- Approve `O-04` (separate worker container, `bizpilot_worker_session` / `bizpilot_drain_session`, `bizpilot_storage_worker`, `/api/internal/worker/drain`).
- Build & test `unpdf` isolated container (`256 MiB`, `30s`, RO-FS, zero egress) against hostile PDFs (`CH-B3`).
- Implement `documents`, `document_chunks`, `document_jobs`, Storage upload/purge lifecycle, and wire document-chunk RAG into the assistant.

### Step 3: Stage 2 — Market & Production Readiness
- Verify OpenAI DPA, Zero Data Retention (ZDR), live pricing, and billing reconciliation (`O-02`).
- Upgrade `O-05` from staging-only to production privacy/retention policy; approve `O-07` (email, password recovery, Owner/Admin MFA) and `O-06` (service-first pilot).
- Initialize Git + Linux/PostgreSQL 15 CI (`pnpm run test:database`), provision hosted Supabase + Vercel, schedule `app_private.cleanup_expired_idempotency`, add Playwright browser E2E tests, and run full `G1`–`G4` release gates.

---

## 6. Key Files Included in This Zip

- `README.md`, `AGENTS.md`, `package.json`, `tsconfig.json`, `next.config.ts`
- `docs/` — 18 authoritative specification, architecture, security, data model, API, roadmap, and decision docs
- `supabase/migrations/` — all 11 migrations (`202610240001`–`0007`, `202611260001`–`0002`, `202611270001`–`0002`)
- `src/` — complete Next.js App Router frontend (14 pages), modular backend (`src/modules/*`), server gateway/DAL (`src/server/*`), and WS-2 AI/budget engine (`src/server/ai/*`)
- `tests/` — unit (`32/32`), database (`ws1-database-foundation.test.ts` `10/10`), WS-2 adversarial (`ws2-ai-adapters.test.ts` `28/28`), and authenticated E2E (`16/16`) suites
- `scripts/` — `check-workspace.mjs`, `smoke-server.mjs`, `test-database.mjs`, `cleanup-idempotency.mjs`, `verify-health.mjs`
- `BIZPILOT_STAGE3_WS2_FINAL_CLOSURE_REPORT.md` & `BIZPILOT_STAGE3_WS2_FINAL_CLOSURE_EVIDENCE.md` — latest accepted WS-2 closure state

*(Secrets excluded: `.env.local`, `node_modules`, `.next`, `.backups`, and `.claude` are intentionally omitted from this handoff archive.)*
