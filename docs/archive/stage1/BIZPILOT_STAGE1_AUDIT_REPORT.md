# BIZPILOT AI — STAGE 1 IMPLEMENTATION INTEGRITY AUDIT REPORT

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Audit Date:** November 25, 2026  
**Mode:** Read-Only Forensic Audit (Capabilities used: `egm-codebase-details`, `research`, `graphify` skill check, `code-review` skill check, direct CLI/build/test execution)

---

## 1. Repository & Environment Reconciliation

- **Canonical Repo:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai` (active workspace).
- **OneDrive Copy:** `C:\Users\DARSH SUKRIT G\OneDrive\Desktop\bizpilot-ai` exists as an older Phase 1A snapshot (lacks the 14 frontend pages and `tests/integration/`). Untouched.
- **Git Metadata:** No `.git` inside `bizpilot-ai`; `git rev-parse --show-toplevel` resolves to `C:\Users\DARSH SUKRIT G`.
- **Graphify:** `graphify-out/graph.json` does not exist in `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`.
- **Dependencies:** `next@16.4.5`, `react@19.3.1`, `react-dom@19.3.1`, `zod@4.6.7`, `@supabase/supabase-js@2.118.0`, `typescript@5.9.3`. `pnpm audit --json` reports **0 vulnerabilities** across 280 dependencies.
- **Engine Warning:** `package.json` specifies `node: "22.23.3"`, current host runs `node v24.15.0` / `pnpm 10.28.2`.

---

## 2. Database & Backend Audit (`egm-codebase-details`)

### Verified Inventory Counts
- **`app_private` Tables:** **16 / 16** (`businesses`, `business_memberships`, `business_settings`, `business_modules`, `contacts`, `products`, `services`, `expenses`, `sales`, `sale_items`, `inventory_movements`, `invoices`, `invoice_items`, `payments`, `audit_events`, `idempotency_records`) in `supabase/migrations/202610240001_core.sql:18-193`.
- **RLS & FORCE RLS:** **16 / 16** tables have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (`202610240001_core.sql:216-222`).
- **Active RLS Policies:** **30** policies total (29 in `0001_core.sql`, net +1 in `0007_idempotency_retention.sql`).
- **`bizpilot_api` Functions:** **31** total — **4** read/projection functions (`0005_reads.sql`) + **27** command functions (`0006_commands.sql`), plus **15** security-barrier views and **1** domain (`command_result`).
- **Monetary & Stock Integrity:** All money columns use `app_private.money` (`NUMERIC(19,2) >= 0`, `<> 'NaN'`); `stock_on_hand` is `NUMERIC(19,0) >= 0`; deferred constraint triggers `movement_consistency` and `stock_consistency` (`0002_guards.sql:145-146`) enforce ledger balance at commit; all tenant-owned FKs are composite `(business_id, ...)`.
- **Dynamic SQL Safety:** All runtime `format()` calls (`0005_reads.sql:60,83,129-151`) allowlist view names, quote identifiers with `%I`, and bind user inputs via `USING $1..$8`. Zero SQL injection vectors found.

---

## 3. Frontend Audit (`research`)

- **Routes:** **14** `'use client'` page routes under `src/app/`, plus `/api/[...segments]/route.ts` and `/api/dev-demo-creds/route.ts`. No Next.js `middleware.ts` or `proxy.ts`.
- **Client/Server Boundaries:** Clean. `server-only` is confined to `src/server/*` and `src/app/api/*`. `supabase/client.ts` enforces `sb_publishable_` key prefix and rejects service-role keys.
- **Critical Frontend Defects Found:**
  1. **POS Cart `BigInt` 0/1-Decimal Bug (`src/app/sales/page.tsx:178-180,453-455`):** `BigInt(str.replace('.', ''))` assumes 2 decimal digits, but `MoneyInput` / `contracts.ts` emit `"10"` or `"10.5"`. Typing `10` computes `10n` (₹0.10, **100x off**); typing `10.5` computes `105n` (₹1.05, **10x off**). Also `sales/page.tsx:188-189` inflates `computedSubtotal` when discount exceeds line total.
  2. **Workspace Switch Stale Closure Race (`src/hooks/useWorkspace.tsx:68-204`):** `selectWorkspace(businessId)` calls `setSelectedBusinessId(businessId)` then `await refetch()`, where `refetch` still closes over the old `selectedBusinessId` and can overwrite state back to the old workspace.
  3. **Unsafe Role Fallback (`src/hooks/useWorkspace.tsx:149-150`):** `membershipItems.find(...) ?? membershipItems[0]` can adopt another member's role if the current user's membership is missing from the list.
  4. **Cross-Workspace State Leakage:** `cartItems`/`selectedCustomerId` (`sales/page.tsx:59-61`), `selectedProductId` (`inventory/page.tsx:69`), `selectedInvoice`/`contacts`/`services` (`invoices/page.tsx:59-61`), and `events`/`nextCursor` (`audit/page.tsx:47,50`) are not reset on `businessId` change.

---

## 4. Reconfirmation of Previously Reported Test Results

| Check | Command | Observed Result | Classification |
|---|---|---|---|
| **Typecheck** | `pnpm run typecheck` | **FAILED** — 36 TS errors in `tests/integration/authenticated-workflows.test.ts` | **FAILED** |
| **Lint** | `pnpm run lint` | **FAILED** — 8 ESLint `no-explicit-any` errors in `tests/integration/authenticated-workflows.test.ts` | **FAILED** |
| **Production Build** | `pnpm build` | **FAILED** — Compiled JS in 6.0s, failed TypeScript step on `tests/integration/authenticated-workflows.test.ts` | **FAILED** |
| **Unit Tests** | `pnpm test` | **32 / 32 PASSED** (2.71s) | **VERIFIED COMPLETE** |
| **HTTP Smoke** | `pnpm run test:smoke` | **6 / 6 PASSED** | **VERIFIED COMPLETE** |
| **Workspace Check** | `pnpm run check:workspace` | **PASSED** (20 docs, 42 links, 7 migrations, 16 tables) | **VERIFIED COMPLETE** |
| **Dependency Audit** | `pnpm audit --json` | **PASSED** (0 vulnerabilities across 280 deps) | **VERIFIED COMPLETE** |
| **DB Test Suite** | `pnpm run test:database` | Not runnable natively on Windows (`/usr/lib/postgresql/15/bin` required) | **BLOCKED (OS)** |
| **Auth Integration** | `authenticated-workflows.test.ts` | Previously reported 16/16; currently blocked from clean build gate by TS/lint errors in the test file itself | **PARTIALLY COMPLETE** |

---

## 5. Evidence-Backed Corrective Backlog

| ID | Sev | Category | Target File / Object | Minimum Safe Correction |
|---|---|---|---|---|
| **STG1-001** | **P0** | Build / QA | `tests/integration/authenticated-workflows.test.ts` | Type all `queryDb`/`apiRequest` responses, add `replayed?: boolean`, guard array `[0]` indexing and env split keys to clear all 36 TS + 8 ESLint errors so `typecheck`, `lint`, and `build` pass. |
| **STG1-002** | **P1** | Financial / UI | `src/app/sales/page.tsx:178-189,453-455` | Use a shared decimal-padding `toCents(moneyStr)` helper (pad fraction to 2 digits before `BigInt`) and clamp line discount / compute subtotal directly from `quantity * unitPrice`. |
| **STG1-003** | **P1** | Auth / Session | `src/hooks/useWorkspace.tsx:68-204` | Pass target `businessId` explicitly to `refetch(overrideBusinessId?)` so `selectWorkspace` never uses a stale closure; remove `?? membershipItems[0]` fallback (default to `null` if unmatched). |
| **STG1-004** | **P1** | Tenant Isolation / UI | `src/app/sales/page.tsx`, `inventory/page.tsx`, `invoices/page.tsx`, `audit/page.tsx` | Reset workspace-scoped state (`cartItems`, `selectedCustomerId`, `selectedProductId`, `selectedInvoice`, `events`, `nextCursor`) in `useEffect` whenever `businessId` changes. |
| **STG1-005** | **P1** | Operations | `202610240007_idempotency_retention.sql`, `scripts/cleanup-idempotency.mjs` | Document hosted retention scheduling gap as a release prerequisite (no schema/migration change without separate approval). |
| **STG1-006** | **P2** | Reliability / UX | `src/app/page.tsx`, `members/page.tsx`, `inventory/page.tsx`, `audit/page.tsx`, `settings/page.tsx` | Clear loading spinners and render an explicit "Select or create a workspace" empty state when `businessId === null` instead of infinite loading or blank role text. |
| **STG1-007** | **P2** | UX / Modals | `src/components/ui/dialog.tsx` + 7 consuming pages | Clear modal error state when dialogs close (including Cancel button). |
| **STG1-008** | **P2** | Functional / UX | `src/app/settings/page.tsx`, `expenses/page.tsx`, `products/page.tsx`, `page.tsx` | Call `refreshWorkspaces()` after saving settings; consume `settings.preferences.expenseCategories` on `/expenses`; surface Dashboard fetch errors and `limit=25/50` truncation notice. |
| **STG1-009** | **P2** | Functional / Guards | `src/app/invoices/page.tsx`, `products`, `sales`, `services`, `payments`, `members` | Add draft invoice edit modal (`update_invoice_draft`) and consistent page-level module/role guards across all protected routes. |
| **STG1-010** | **P2** | Testing | `scripts/test-database.mjs` | Document Windows/Docker limitation or add opt-in local Supabase test mode (only if approved; no DB schema changes). |
| **STG1-011** | **P3** | Polish / Contracts | `invoices/page.tsx`, `sales/page.tsx`, `src/lib/money.ts`, `src/server/http.ts:41` | Disable Issue button / product cards while submitting; validate `subtractMoney` inputs; lowercase `Content-Type` header before comparison; omit empty optional strings on submit. |
