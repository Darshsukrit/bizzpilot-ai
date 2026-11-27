# BIZPILOT AI — MASTER EXECUTION PLAN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Authoritative Control Document:** Stage 1 Stabilization & Verification

---

## 1. Locked Project Execution Sequence

The owner has permanently locked this execution sequence:

1. **STAGE 1 — COMPLETE & STABILIZE** *(Implementation & Local Verification Complete — Pending Final Owner Acceptance)*
2. **STAGE 3 — BUILD INTELLIGENCE** *(Deferred until Stage 1 acceptance)*
3. **STAGE 2 — PILOT & VALIDATE** *(Deferred until Stage 3 completion)*

---

## 2. Product Baseline & Scope Boundary

BizPilot AI is a commercial SaaS business-management and decision-support assistant for small businesses in **Retail** and **Services** segments.

### Stage 1 In-Scope Baseline
- **Stack:** Next.js `16.4.5` (App Router), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `3.4.19`, Zod `4.6.7`, `@supabase/supabase-js` `2.118.0`, PostgreSQL (Supabase local stack), `pg` `8.23.1`.
- **Architecture:** Modular monolith (`src/modules/{billing,catalog,contacts,expenses,retail,workspace}`), server-only DAL (`src/server/`), thin client UI (`src/app/`, `src/components/`, `src/hooks/`, `src/lib/`).
- **Database:** `app_private` (16 core tables, 16/16 RLS + FORCE RLS, 30 policies) and `bizpilot_api` (4 read/projection functions, 27 command functions, 15 security-barrier views, 1 `command_result` domain).
- **Financial Rules:** INR only, `NUMERIC(19,2)` domain (`app_private.money`), fixed per-line discounts, retail whole units, service quantities to 3 decimals, no GST/tax calculation, server-posted timestamps, append-only payment reversals, zero-balance voids (no refunds/returns/credit notes per D-013/D-037).
- **Roles:** Owner, Administrator, Member (D-030/D-031/D-032). No public invitations or ownership transfer (D-021).

### Explicitly Deferred (Out of Stage 1 Scope)
- **Stage 3 (Intelligence):** AI/RAG, `pgvector`, document ingestion/OCR/storage workers, persistent memory (`memory_items`), conversations/messages, LLM provider integration (O-02/O-08).
- **Stage 2 (Pilot & Validation):** Production hosting/deployment (O-04), hosted auth email/MFA/recovery (O-07), privacy/retention legal sign-off (O-05), external pilot onboarding (O-06), refunds/returns/credit notes, GST/tax filing.

---

## 3. Actual Repository & Environment Status

| Item | Verified Status | Evidence |
|---|---|---|
| **Canonical Repo** | `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai` | Contains Next.js 16.4.5, 14 frontend routes, 7 migrations, local Supabase config, integration tests |
| **OneDrive Copy** | `C:\Users\DARSH SUKRIT G\OneDrive\Desktop\bizpilot-ai` | Older Phase 1A snapshot (no frontend routes, no `tests/integration/`) — **untouched** |
| **Git Status** | No `.git` inside `bizpilot-ai` | `git rev-parse --show-toplevel` resolves to `C:\Users\DARSH SUKRIT G` |
| **Node / pnpm** | Node `v24.15.0` (engine warning: wanted `22.23.3`), pnpm `10.28.2` | `package.json:7-9` |
| **Vulnerabilities** | 0 vulnerabilities across 280 dependencies | `pnpm audit --json` |
| **Typecheck** | **PASSED** (0 errors) | `pnpm run typecheck` |
| **Lint** | **PASSED** (0 errors, 0 warnings) | `pnpm run lint` |
| **Production Build** | **PASSED** (17/17 routes) | `pnpm build` (`next build --webpack`, Next.js 16.4.5) |
| **Unit Tests** | **PASSED** (32/32) | `pnpm test` (`boundaries.test.ts`, `client-infrastructure.test.ts`) |
| **Auth Integration** | **PASSED** (16/16) | `authenticated-workflows.test.ts` against local Supabase + Next.js |
| **Bundle Credential Scan** | **PASSED** (0 leaks / 40 chunks) | `.next/static/**/*.js` scan |
| **HTTP Smoke** | **PASSED** (6/6) | `pnpm run test:smoke` |
| **Workspace Check** | **PASSED** | `pnpm run check:workspace` (20 docs, 42 links, 7 migrations, 16 tables) |
| **DB Test Runner** | **BLOCKED on Windows** | `scripts/test-database.mjs` requires `/usr/lib/postgresql/15/bin` |

---

## 4. Approved vs. Unresolved Decisions

- **Approved (October 24, 2026):** `O-01` (bounded 16-entity core, D-030–D-039, D-049, Member-own-expense restriction), `O-03` (local baseline selection).
- **Open / Deferred Gates:** `O-02` (AI provider), `O-04` (hosting/worker runtime), `O-05` (privacy/retention), `O-06` (service-first pilot), `O-07` (production email/MFA/recovery), `O-08` (parser/upload security).

---

## 5. Stage 1 Corrective Backlog — Completion Status

All approved items (`STG1-001` through `STG1-011`) are completed and documented in [BIZPILOT_STAGE1_IMPLEMENTATION_LOG.md](file:///C:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/BIZPILOT_STAGE1_IMPLEMENTATION_LOG.md) and [BIZPILOT_STAGE1_FINAL_VERIFICATION.md](file:///C:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/BIZPILOT_STAGE1_FINAL_VERIFICATION.md) (with `STG1-005` documented only, `STG1-009` guards implemented and draft-invoice-edit UI withheld pending owner decision, and `STG1-010` WSL2/Docker procedure documented).

Full evidence for every item is recorded in [BIZPILOT_STAGE1_AUDIT_REPORT.md](file:///C:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/BIZPILOT_STAGE1_AUDIT_REPORT.md).

### P0 — Build / Gate Blockers
- **STG1-001 (P0):** Fix 36 TypeScript errors and 8 ESLint errors in `tests/integration/authenticated-workflows.test.ts` that currently break `pnpm run typecheck`, `pnpm run lint`, and `pnpm build`.

### P1 — Major Workflow, Security & Data-Integrity Defects
- **STG1-002 (P1):** Fix POS cart `BigInt` 0- and 1-decimal parsing bug in `src/app/sales/page.tsx:178-180,453-455` (e.g., `"10"` becomes `10n` = ₹0.10 instead of ₹10.00; `"10.5"` becomes `105n` = ₹1.05) and subtotal/discount clamping mismatch at `sales/page.tsx:188-189`.
- **STG1-003 (P1):** Fix `useWorkspace.tsx` workspace-switch stale-closure race (`src/hooks/useWorkspace.tsx:68-204`) and unsafe `membershipItems[0]` role fallback (`src/hooks/useWorkspace.tsx:149-150`).
- **STG1-004 (P1):** Clear workspace-scoped React state on `businessId` change across `src/app/sales/page.tsx`, `src/app/inventory/page.tsx`, `src/app/invoices/page.tsx`, and `src/app/audit/page.tsx` to prevent cross-workspace UI state leakage.
- **STG1-005 (P1 — Operational/Approval-Gated):** Document/address unscheduled idempotency retention cleanup (`202610240007_idempotency_retention.sql` / `scripts/cleanup-idempotency.mjs` locked to `/tmp/bizpilot-phase1a-`). *(Note: any DB/migration change requires separate owner approval.)*

### P2 — Important Reliability & Usability Issues
- **STG1-006 (P2):** Handle `businessId === null` cleanly on `/` (`page.tsx`), `/members` (`members/page.tsx`), `/inventory` (`inventory/page.tsx`), `/audit`, `/settings`, and action pages (stop infinite spinners and misleading "role is [blank]" messages).
- **STG1-007 (P2):** Reset modal error states when `Dialog` closes via Cancel (`src/components/ui/dialog.tsx` and 7 consuming pages).
- **STG1-008 (P2):** Connect `SettingsPage` (`expenseCategories`, `lowStockThreshold`, `refreshWorkspaces()`) with `ExpensesPage`, `ProductsPage`, and `HomePage`, and surface Dashboard fetch errors + pagination/limit caveats on `/`.
- **STG1-009 (P2):** Add draft invoice editing UI on `/invoices` (`update_invoice_draft` backend command already exists) and enforce page-level module/role guards on `/products`, `/sales`, `/services`, `/invoices`, `/payments`, `/members`.
- **STG1-010 (P2 — Cross-Platform Test Gap):** Support local Supabase TCP connection in `scripts/test-database.mjs` (or document Docker/WSL execution) so `tests/database/*.test.ts` can run on Windows without weakening isolation.

### P3 — Minor Non-Blocking Improvements
- **STG1-011 (P3):** Add disabled states during submission on `/invoices` row "Issue" button and `/sales` product cards; add `money.safeParse` validation to `subtractMoney` in `src/lib/money.ts`; normalize `Content-Type` casing in `src/server/http.ts:41`; align optional empty-string/null handling in Zod schemas (`services`, `expenses`, `invoices`, `sales`, `archive`).

---

## 6. Stage 1 Acceptance Criteria & Risks

Stage 1 is complete only when:
1. `pnpm run typecheck`, `pnpm run lint`, `pnpm build`, `pnpm test`, `pnpm run test:smoke`, `pnpm run check:workspace`, and `tests/integration/authenticated-workflows.test.ts` all pass after final edits.
2. All approved P0/P1/P2 backlog items are implemented, regression-tested, and logged in `BIZPILOT_STAGE1_IMPLEMENTATION_LOG.md`.
3. Client bundle credential scan confirms 0 leaks.
4. `BIZPILOT_STAGE1_FINAL_VERIFICATION.md` records all reproducible evidence.

**Key Risks:**
- Node `v24.15.0` vs pinned `22.23.3` engine mismatch.
- `tests/database/*.test.ts` Unix-socket runner blocked natively on Windows.
- Hosted Supabase/Vercel environment remains unprovisioned (O-04/O-07), so hosted PostgREST/JWT behavior is verified only against local Supabase Docker stack.
