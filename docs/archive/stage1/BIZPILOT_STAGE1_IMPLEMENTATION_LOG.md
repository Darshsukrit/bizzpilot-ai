# BIZPILOT AI — STAGE 1 IMPLEMENTATION LOG

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Authorization:** Owner-approved Stage 1 Corrective Backlog (`STG1-001` through `STG1-011`, with `STG1-005` doc-only and `STG1-009` guards-only)

---

## Implemented Corrections

### 1. `STG1-001` (P0) — Integration Test TypeScript & ESLint Remediation
- **Root Cause:** `tests/integration/authenticated-workflows.test.ts` used untyped `any` parameters, unguarded `rows[0]` array indexing, missing `replayed` property on `ApiResponse`, and reassigned `invRow` with incompatible query projections.
- **Files Changed:** `tests/integration/authenticated-workflows.test.ts`
- **Correction:** Replaced `any` with typed `ApiResponse`/`ApiResponseData` interfaces, added `queryOneDb<T>()` and `requireId()` helpers with runtime assertions, guarded `k` in `.env.local` parsing, and separated `issuedInvRow`.
- **Verification:** `pnpm run typecheck` (0 errors), `pnpm run lint` (0 errors), `pnpm build` (passed), `authenticated-workflows.test.ts` (16/16 passed).

### 2. `STG1-002` & `STG1-011` (P1/P3) — POS Monetary Parsing, `subtractMoney` Validation & HTTP Content-Type
- **Root Cause:** `src/app/sales/page.tsx` used `BigInt(str.replace('.', ''))`, mis-scaling 0-decimal (`"10"` $\to$ `10n` = ₹0.10) and 1-decimal (`"10.5"` $\to$ `105n` = ₹1.05) `MoneyInput` values; `computedSubtotal` used `sumMoney([computedTotal, computedDiscount])`; `subtractMoney` in `src/lib/money.ts` lacked `money.safeParse` validation; `src/server/http.ts:41` compared `Content-Type` case-sensitively.
- **Files Changed:** `src/lib/money.ts`, `src/app/sales/page.tsx`, `src/server/http.ts`, `tests/unit/client-infrastructure.test.ts`
- **Correction:** Added `moneyToCents()` and `centsToMoney()` in `src/lib/money.ts` (padding fractional digits to 2 places before `BigInt` conversion); reused them in `sumMoney`, `subtractMoney` (now validating inputs), and `src/app/sales/page.tsx` (computing subtotal directly from `lineTotalCents`); lowercased media type in `src/server/http.ts:41`; added unit regression tests in `tests/unit/client-infrastructure.test.ts`.
- **Verification:** `pnpm test` (32/32 passed including new `moneyToCents`/`centsToMoney`/`subtractMoney` assertions).

### 3. `STG1-003` (P1) — Workspace Switch Stale Closure & Role Fallback Removal
- **Root Cause:** `src/hooks/useWorkspace.tsx` included `selectedBusinessId` in `refetch`'s dependency array and called `refetch()` after `setSelectedBusinessId(businessId)` inside `selectWorkspace`, causing `refetch` to read the old `selectedBusinessId` closure; `membershipItems.find(...) ?? membershipItems[0]` could adopt another member's role.
- **Files Changed:** `src/hooks/useWorkspace.tsx`
- **Correction:** Added `selectedBusinessIdRef` and `fetchSeqRef` (sequence guard against out-of-order responses), updated `refetch(overrideBusinessId?: string | null)` to accept an explicit target ID, updated `selectWorkspace` to call `await refetch(businessId)`, and removed the `?? membershipItems[0]` fallback (`setRole(myMembership?.role ?? null)`).
- **Verification:** `pnpm run typecheck`, `pnpm run lint`, `pnpm build` passed.

### 4. `STG1-004` (P1) — Cross-Workspace React State Isolation
- **Root Cause:** `sales/page.tsx`, `inventory/page.tsx`, `invoices/page.tsx`, and `audit/page.tsx` did not reset workspace-scoped React state when `businessId` changed.
- **Files Changed:** `src/app/sales/page.tsx`, `src/app/inventory/page.tsx`, `src/app/invoices/page.tsx`, `src/app/audit/page.tsx`
- **Correction:** Reset cart, customer selection, selected product, movements, invoices/contacts/services, modal states, and audit events/cursor whenever `businessId` changes.
- **Verification:** `pnpm run typecheck`, `pnpm run lint`, `pnpm build` passed.

### 5. `STG1-005` (P1 — Documentation Only) — Idempotency Retention Cleanup Requirement
- **Action:** No database or migration changes made. Documented in `BIZPILOT_STAGE1_FINAL_VERIFICATION.md` and `BIZPILOT_MASTER_EXECUTION_PLAN.md` that `app_private.cleanup_expired_idempotency(integer)` (`202610240007_idempotency_retention.sql`) has no scheduled hosted job (`pg_cron` or external scheduler) and `scripts/cleanup-idempotency.mjs` is restricted to `/tmp/bizpilot-phase1a-` synthetic sockets. Scheduling this in hosted Supabase remains a Stage 2 / pre-pilot operational prerequisite.

### 6. `STG1-006` (P2) — Missing-Workspace (`businessId === null`) Loading & Empty States
- **Root Cause:** Dashboard (`/`), `/members`, `/inventory`, `/audit`, and `/settings` remained in infinite loading spinners or displayed "Your current role is [blank]" when `businessId === null`.
- **Files Changed:** `src/app/page.tsx`, `src/app/members/page.tsx`, `src/app/inventory/page.tsx`, `src/app/audit/page.tsx`, `src/app/settings/page.tsx`
- **Correction:** Cleared loading state when `!businessId` and rendered explicit "No Workspace Selected" empty states.
- **Verification:** `pnpm run typecheck`, `pnpm run lint`, `pnpm build` passed.

### 7. `STG1-007` (P2) — Modal Error-State Reset on Cancel
- **Root Cause:** Clicking "Cancel" on confirmation/action dialogs closed the modal without clearing `*Error` state.
- **Files Changed:** `src/app/contacts/page.tsx`, `src/app/expenses/page.tsx`, `src/app/invoices/page.tsx`, `src/app/products/page.tsx`, `src/app/sales/page.tsx`, `src/app/services/page.tsx`, `src/app/payments/page.tsx`
- **Correction:** Cleared corresponding `*Error` states in Cancel button `onClick` handlers.
- **Verification:** `pnpm run typecheck`, `pnpm run lint`, `pnpm build` passed.

### 8. `STG1-008` (P2) — Settings Propagation & Dashboard Error/Truncation Reporting
- **Root Cause:** `SettingsPage` did not call `refreshWorkspaces()` after saving settings or module config; `ExpensesPage` ignored `settings.preferences.expenseCategories`; Dashboard (`src/app/page.tsx`) ignored `!res.ok` errors and did not warn when `limit=25/50` truncated KPI totals.
- **Files Changed:** `src/app/settings/page.tsx`, `src/app/expenses/page.tsx`, `src/app/page.tsx`
- **Correction:** Added `await refreshWorkspaces()` after settings/module config saves; merged `settings.preferences.expenseCategories` into `ExpensesPage` category options; added `fetchError` alert and `isTruncated` banner to Dashboard (`src/app/page.tsx`).
- **Verification:** `pnpm run typecheck`, `pnpm run lint`, `pnpm build` passed.

### 9. `STG1-009` (P2 — Guards Only; Separate Report on Draft Invoice Edit UI)
- **Files Changed:** `src/app/products/page.tsx`, `src/app/sales/page.tsx`, `src/app/services/page.tsx`, `src/app/invoices/page.tsx`, `src/app/payments/page.tsx`
- **Correction:** Added page-level `!businessId` and `!hasModule('retail' | 'service')` guards matching `inventory/page.tsx`.
- **Separate Finding on Draft Invoice Editing UI:** Per owner instruction, draft invoice editing UI was **NOT** implemented. Contract check: `update_invoice_draft` IS implemented in the backend (`src/modules/billing/public.ts:13`, `202610240004_financial.sql:107-118`) and listed in `docs/OWNER_APPROVAL_PACKET.md:74` ("Invoice draft/update/issue lifecycle"). However, `docs/FEATURES_AND_ACCEPTANCE.md` (`ACC-SERVICE-01`..`ACC-SERVICE-04`, line 28) specifies creating/issuing/recording payments without explicitly mandating a draft-edit UI screen. Left unimplemented pending separate owner direction.

### 10. `STG1-010` (P2 — Windows DB Test Execution Procedure)
- **Investigation:** `scripts/test-database.mjs` and `tests/database/helpers.ts` enforce a fresh, TCP-disabled, Unix-socket-only PostgreSQL 15 cluster at `/tmp/bizpilot-phase1a-*` using `/usr/lib/postgresql/15/bin`. Modifying it to connect over TCP to the existing Dockerized Supabase DB would weaken test isolation and conflict with `helpers.ts:8-10`.
- **Reproducible Docker / WSL Procedure:** Run `pnpm run test:database` inside WSL2 (Ubuntu with `postgresql-15` and Node 22) or a Linux container with PostgreSQL 15 + Node 22 (`initdb`, `pg_ctl`, `psql` on `/usr/lib/postgresql/15/bin`), preserving full Unix-socket isolation.

### 11. `STG1-011` (P3) — Double-Submit Prevention
- **Files Changed:** `src/app/invoices/page.tsx`, `src/app/sales/page.tsx`
- **Correction:** Added `disabled={submitting}` to the table row "Issue" button in `invoices/page.tsx` and blocked `addToCart` clicks while `submittingSale` is true in `sales/page.tsx`.
