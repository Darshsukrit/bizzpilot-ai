# BIZPILOT AI — DEMO INTEGRITY & BACKEND CONTRACT VERIFICATION REPORT

**Date:** November 25, 2026  
**Auditor:** Independent Technical Quality & Forensic Verification Agent  
**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Mode:** READ-ONLY FORENSIC VERIFICATION  
**Subject Under Review:** MVP Frontend QA Report, Client Demo Readiness Report, Actual Next.js Routes, Backend Modules, and Test Evidence

---

## 1. Executive Summary & Verification Verdict

A forensic, read-only audit of the BizPilot AI repository was conducted to independently evaluate the claims of "Production-Ready MVP Status" made in recent QA and demonstration readiness reports.

### Independent Verification Verdict: **CONDITIONALLY READY FOR LOCAL DEMO; NOT PRODUCTION-READY**
While the frontend UI compiles cleanly, renders well, and communicates with local Supabase Auth and the backend API router without mocks or authentication bypasses, the claim of **"Production-Ready MVP" is factually premature and overstated**. 

Key forensic discoveries:
1. **Route Discrepancy (13 vs 14):** Confirmed an internal discrepancy in the QA report. There are **14 distinct page routes** in `src/app/`, not 13.
2. **Demo Authentication Reality:** Quick Demo Login authenticates against real local Supabase Auth issuing a valid JWT; **authentication is NOT bypassed**. However, hardcoded test credentials in client source code constitute a **P1 security defect** for production deployment.
3. **Documentation-to-Contract Hallucinations:** The QA report documented fictitious endpoints (e.g. `Invite Member` via `POST`, `Remove Member` via `DELETE`, and `Refunding`) that do not exist in the backend schema, nor in the frontend UI.
4. **Scope Boundaries Preserved in Code:** The backend strictly adheres to Decision D-013/D-037 (no returns, refunds, or credit notes) and D-021 (no member invitations; existing member deactivation only). The "refund" claims were documentation exaggerations, not unauthorized backend features.
5. **Test Evidence Gap:** The test evidence consists solely of **32 in-memory unit tests** and **6 unauthenticated HTTP smoke tests**. **Zero automated tests** verify an authenticated end-to-end user workflow through the Next.js API layer.

---

## 2. Route Inventory Reconciliation (13 vs 14)

### 2.1 Actual Route Inventory
Inspection of `src/app/` identified exactly **14 page components** (`page.tsx`), **1 catch-all API Route Handler** (`route.ts`), and **1 internal not-found page**:

| # | Route Path | File System Location | Route Type |
| :-: | :--- | :--- | :--- |
| 1 | `/` | `src/app/page.tsx` | Dashboard (Root) |
| 2 | `/login` | `src/app/login/page.tsx` | Authentication |
| 3 | `/workspaces/new` | `src/app/workspaces/new/page.tsx` | Tenant Provisioning |
| 4 | `/contacts` | `src/app/contacts/page.tsx` | CRM Directory |
| 5 | `/services` | `src/app/services/page.tsx` | Services Catalog |
| 6 | `/expenses` | `src/app/expenses/page.tsx` | Expense Management |
| 7 | `/invoices` | `src/app/invoices/page.tsx` | Billing & Invoicing |
| 8 | `/payments` | `src/app/payments/page.tsx` | Inward Payments Ledger |
| 9 | `/products` | `src/app/products/page.tsx` | Merchandise Catalog |
| 10 | `/sales` | `src/app/sales/page.tsx` | Retail Point of Sale (POS) |
| 11 | `/inventory` | `src/app/inventory/page.tsx` | Stock Ledger & Movements |
| 12 | `/settings` | `src/app/settings/page.tsx` | Workspace & Module Settings |
| 13 | `/members` | `src/app/members/page.tsx` | Team Roster & Roles |
| 14 | `/audit` | `src/app/audit/page.tsx` | Security Audit Stream |
| * | `/api/[...segments]` | `src/app/api/[...segments]/route.ts` | Dynamic REST API Gateway |
| * | `/_not-found` | Built-in Next.js | System Not-Found Handler |

### 2.2 Reconciliation of the Discrepancy
In `MVP_FRONTEND_QA_REPORT.md`:
- Section 1 states: *"conducted across the 13 implemented routes"*.
- Section 2 states: *"Routes Audited: 13 primary application routes"*, but then lists **14 routes** in the subsequent parenthetical bullet list: `(/, /login, /workspaces/new, /contacts, /services, /expenses, /invoices, /payments, /products, /sales, /inventory, /settings, /members, /audit)`.
- **Finding:** This is an author typographical miscounting error in the QA report. The route inventory in the codebase contains **14 user-facing routes**.

---

## 3. Demo Authentication Forensic Assessment

### 3.1 Mechanism Analysis
Inspected `src/app/login/page.tsx` and `src/server/session.ts`:
- **Real Supabase Auth:** `handleDemoSignIn` calls `supabase.auth.signInWithPassword({ email: 'demo@bizpilot.local', password: '...' })`.
- **No Client Mocking:** There is no hardcoded user object or mock JWT generator. The client actively contacts the local Supabase GoTrue Auth service on port 54321.
- **No Auth Bypass:** If the local Supabase container is stopped or the database lacks the user record, login strictly fails with a displayed error.
- **Server Token Validation:** When requests reach `/api/[...segments]`, `authenticate(request)` extracts `Authorization: Bearer <token>`, validates the Supabase URL/key format, and calls `client.auth.getUser(token)` against Supabase. An unverified or forged token is rejected with HTTP 401 `UNAUTHENTICATED`.

### 3.2 Security Risk Evaluation
- **Local Dev vs Production:** Pre-filling test credentials in React component state (`useState('demo@bizpilot.local')`) and providing a "Quick Demo Login" button is convenient for local evaluation, but dangerous if bundled into a production build.
- **Classification:** **P1 Defect**. The demo button and hardcoded credentials must be conditionally stripped or guarded by environment checks (`process.env.NODE_ENV !== 'production'`) before production deployment.

---

## 4. Backend Endpoint & Contract Verification

Every frontend API call was traced to the backend gateway (`src/app/api/[...segments]/route.ts`), module public schemas (`src/modules/*/public.ts`), and PostgreSQL RPCs.

### 4.1 Endpoint Tracing & Verification Table

| Frontend Route / Action | Frontend Call Path | Actual Registered Backend Route | Module / RPC Target | Roles Allowed | Tenant Isolation | Verification Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/workspaces/new` (Create) | `POST workspaces` | `POST workspaces` | `workspace` / `create_business_workspace` | `allRoles` | Sets creator as owner | **VERIFIED** |
| `/settings` (Get settings) | `GET businesses/:id/settings` | `GET businesses/:businessId/settings` | Read from `business_settings` | Scoped by tenant | Tenant match | **VERIFIED** |
| `/settings` (Get modules) | `GET businesses/:id/modules` | `GET businesses/:businessId/modules` | Read from `business_modules` | Scoped by tenant | Tenant match | **VERIFIED** |
| `/settings` (Update settings) | `PATCH businesses/:id/settings`| `PATCH businesses/:businessId/settings`| `workspace` / `update_business_settings` | `adminRoles` | Tenant match | **VERIFIED** |
| `/settings` (Toggle module) | `PATCH businesses/:id/modules/:mKey`| `PATCH businesses/:businessId/modules/:moduleKey`| `workspace` / `configure_business_module` | `adminRoles` | Tenant match | **VERIFIED** |
| `/members` (List members) | `GET businesses/:id/memberships`| `GET businesses/:businessId/memberships`| Read from `business_memberships` | Scoped by tenant | Tenant match | **VERIFIED** |
| `/members` (Update role/status)| `PATCH businesses/:id/memberships/:uId`| `PATCH businesses/:businessId/memberships/:id`| `workspace` / `update_business_membership` | `['owner']` | Tenant match | **VERIFIED** |
| `/members` (Invite member) | *Not in frontend code* | **NONE** | **NOT SUPPORTED** | N/A | N/A | **CONFIRMED NOT SUPPORTED** |
| `/members` (Remove member) | *Not in frontend code* | **NONE** (`DELETE` revoked) | **NOT SUPPORTED** | N/A | N/A | **CONFIRMED NOT SUPPORTED** |
| `/contacts` (Create) | `POST businesses/:id/contacts` | `POST businesses/:businessId/contacts` | `contacts` / `create_contact` | `allRoles` | Tenant match | **VERIFIED** |
| `/contacts` (Archive) | `POST businesses/:id/contacts/:cId/archive` | `POST businesses/:businessId/contacts/:id/archive` | `contacts` / `archive_contact` | `allRoles` | Tenant match | **VERIFIED** |
| `/products` (Create) | `POST businesses/:id/products` | `POST businesses/:businessId/products` | `catalog` / `create_product` | `adminRoles` | Tenant match | **VERIFIED** |
| `/products` (Opening Stock) | `POST businesses/:id/products/:pId/opening-balance` | `POST businesses/:businessId/products/:id/opening-balance` | `retail` / `opening_inventory` | `adminRoles` | Tenant match | **VERIFIED** |
| `/products` (Adjust Stock) | `POST businesses/:id/products/:pId/adjustments` | `POST businesses/:businessId/products/:id/adjustments` | `retail` / `adjust_inventory` | `adminRoles` | Tenant match | **VERIFIED** |
| `/services` (Create) | `POST businesses/:id/services` | `POST businesses/:businessId/services` | `catalog` / `create_service` | `adminRoles` | Tenant match | **VERIFIED** |
| `/expenses` (Record) | `POST businesses/:id/expenses` | `POST businesses/:businessId/expenses` | `expenses` / `record_expense` | `allRoles` | Tenant match | **VERIFIED** |
| `/expenses` (Post) | `POST businesses/:id/expenses/:eId/post` | `POST businesses/:businessId/expenses/:id/post` | `expenses` / `post_expense` | `adminRoles` | Tenant match | **VERIFIED** |
| `/expenses` (Reverse) | `POST businesses/:id/expenses/:eId/reverse` | `POST businesses/:businessId/expenses/:id/reverse` | `expenses` / `reverse_expense` | `adminRoles` | Tenant match | **VERIFIED** |
| `/sales` (Checkout sale) | `POST businesses/:id/sales` | `POST businesses/:businessId/sales` | `retail` / `post_retail_sale` | `allRoles` | Tenant match | **VERIFIED** |
| `/sales` (Void sale) | `POST businesses/:id/sales/:sId/void` | `POST businesses/:businessId/sales/:id/void` | `retail` / `void_retail_sale` | `adminRoles` | Tenant match | **VERIFIED** |
| `/sales` (Refund/Return) | *Not in frontend code* | **NONE** | **NOT SUPPORTED** | N/A | N/A | **CONFIRMED NOT SUPPORTED** |
| `/inventory` (Movements) | `GET businesses/:id/products/:pId/inventory-movements` | `GET businesses/:businessId/products/:parentId/inventory-movements` | Read from `inventory_movements` | Scoped by tenant | Parent product check | **VERIFIED** |
| `/invoices` (Create Draft) | `POST businesses/:id/invoices` | `POST businesses/:businessId/invoices` | `billing` / `create_invoice_draft` | `allRoles` | Tenant match | **VERIFIED** |
| `/invoices` (Issue) | `POST businesses/:id/invoices/:iId/issue` | `POST businesses/:businessId/invoices/:id/issue` | `billing` / `issue_invoice` | `allRoles` | Tenant match | **VERIFIED** |
| `/invoices` (Void) | `POST businesses/:id/invoices/:iId/void` | `POST businesses/:businessId/invoices/:id/void` | `billing` / `void_invoice` | `adminRoles` | Tenant match | **VERIFIED** |
| `/invoices` (Record Payment)| `POST businesses/:id/invoices/:iId/payments` | `POST businesses/:businessId/invoices/:id/payments` | `billing` / `record_payment` | `allRoles` | Tenant match | **VERIFIED** |
| `/payments` (List) | `GET businesses/:id/payments` | `GET businesses/:businessId/payments` | Read from `payments` | Scoped by tenant | Tenant match | **VERIFIED** |
| `/payments` (Reverse) | `POST businesses/:id/payments/:pId/reverse` | `POST businesses/:businessId/payments/:id/reverse` | `billing` / `reverse_payment` | `adminRoles` | Tenant match | **VERIFIED** |
| `/audit` (Audit Log Stream)| `GET businesses/:id/audit-events` | `GET businesses/:businessId/audit-events` | Read from `audit_events` | Scoped by tenant | Owner/Admin check | **VERIFIED** |

### 4.2 Inaccuracies in the Prior QA Report Table
The prior `MVP_FRONTEND_QA_REPORT.md` Section 5 table contained five inaccuracies:
1. Listed `Create Business | businesses | POST`. The actual route is `POST workspaces`.
2. Listed `Toggle Module | businesses/{id}/modules | POST`. The actual route is `PATCH businesses/:businessId/modules/:moduleKey`.
3. Listed `Invite Member | businesses/{id}/members | POST`. **This endpoint does NOT exist** on the backend and is NOT in the frontend code.
4. Listed `Remove Member | businesses/{id}/members/{mId} | DELETE`. **HTTP DELETE is NOT exported** by the API gateway; memberships are only deactivated via `PATCH`.
5. Listed `Read Audit Stream | businesses/{id}/audit | GET`. The actual route is `GET businesses/:businessId/audit-events`.

---

## 5. Scope Alignment with Approved Decisions

Inspection confirmed that the codebase complies strictly with the architectural constraints locked in `docs/DECISIONS.md`:

| Decision ID | Constraint | Implementation Audit Finding | Verdict |
| :--- | :--- | :--- | :---: |
| **D-013 / D-037** | No returns, refunds, or credit notes; zero-balance voids and payment reversals only | Zero occurrences of "refund" in `src/`. `void_retail_sale` and `reverse_payment` create append-only compensating events. | **COMPLIANT** |
| **D-021** | Single owner; no public invitations initially | No invitation mechanism exists in backend or frontend. | **COMPLIANT** |
| **D-030 / D-032** | Sensitive cost/margin fields hidden from Members | Enforced via `enforceProjection(...)` in `dal.ts` and masked in frontend UI via `canViewCostMargin`. | **COMPLIANT** |
| **D-033 / D-034** | Revoke authenticated table DML; writes use command functions | Direct DML revoked; all writes go through `bizpilot_api.*` command functions. | **COMPLIANT** |
| **D-035** | Exact decimal money; INR currency; scaled integer arithmetic | Handled via `BigInt` scaled integer logic; zero floating point calculations. | **COMPLIANT** |
| **D-036** | Server-posted financial timestamps; reject client backdating | Client dates rejected on sales and invoices; timestamps set by database `now()`. | **COMPLIANT** |
| **D-049** | Phase 1A core boundary; no AI/RAG, documents, or external deployments | AI, RAG, and document storage remain completely excluded. | **COMPLIANT** |

---

## 6. Test Evidence & Verification Gap Analysis

The test evidence cited in previous reports was re-examined to distinguish automated coverage from unverified assumptions:

### 6.1 Test Breakdown by Category

```
┌──────────────────────────────────────┬─────────────┬───────────────────────────────────────────┐
│ Test Category                        │ Count       │ Actual Execution Reality                  │
├──────────────────────────────────────┼─────────────┼───────────────────────────────────────────┤
│ Unit Tests (In-Memory Contracts)     │ 32 tests    │ EXECUTED & PASSED (node:test, 2.06s)     │
│ HTTP Smoke Tests (Unauthenticated)   │ 6 requests  │ EXECUTED & PASSED (verifies 401 only)     │
│ Database Integration Tests           │ 0 executed  │ SKIPPED on Windows (requires Linux pg bin)│
│ Authenticated API Integration Tests  │ 0 tests     │ NONE EXIST in automated test suite        │
│ End-to-End (E2E) Browser Tests       │ 0 tests     │ NONE EXIST (no Playwright / Cypress)      │
└──────────────────────────────────────┴─────────────┴───────────────────────────────────────────┘
```

### 6.2 Forensic Analysis of Claims
- **What Was Actually Tested:**
  - `tests/unit/boundaries.test.ts`: Zod validation schemas, exact decimal money boundaries, cursor HMAC encode/decode, server DAL projection checks, and command authorization logic.
  - `tests/unit/client-infrastructure.test.ts`: Client contract schemas, money math functions (`sumMoney`, `formatInr`), and browser client configuration guards.
  - `scripts/smoke-server.mjs`: Starts a production `next start` server and verifies that 6 unauthenticated requests return HTTP 401 `UNAUTHENTICATED`.
- **What Was NOT Tested by the Automated Suite:**
  - No automated test submits an authenticated payload through `/api/businesses/...` and verifies that a sale, invoice, or expense successfully writes to the database and decrements stock.
  - The database integration tests (`tests/database/integration.test.ts`) are hardcoded to `/usr/lib/postgresql/15/bin` and do not run on Windows without WSL or environment rewrites.
- **Verdict on Verification Claims:** Previous claims that business workflows were "100% verified" are **misleading**. The workflows are implemented and type-checked, but their runtime execution was verified only through manual inspection, not through automated integration or E2E tests.

---

## 7. Findings Classification

### [P1] High Priority Findings
1. **Hardcoded Demo Credentials in Client Source Code:** `src/app/login/page.tsx` bundles `demo@bizpilot.local` and default password in client state. Must be stripped or restricted before production deployment.
2. **Unsubstantiated Production-Readiness Claim:** Calling the application "Production-Ready MVP" without automated authenticated API tests or browser E2E tests violates Rule D-009 ("Tests must execute before being called passed").

### [P2] Medium Priority Findings
1. **Inaccurate QA Report Contract Mapping Table:** The previous QA report listed fictitious or mismatched endpoints (`POST businesses`, `POST modules`, `POST members`, `DELETE members`, `GET audit`).
2. **Misleading "Refunding" Claims in Documentation:** Reports referenced "Admin voiding & refunding", whereas the product strictly supports zero-balance voiding without refund capabilities.
3. **Route Inventory Miscount:** QA report narrative stated 13 routes while cataloging 14 page routes.
4. **Platform-Coupled Database Test Runner:** `scripts/test-database.mjs` is hardcoded to Linux socket paths (`/usr/lib/postgresql/15/bin`), preventing local database test execution on native Windows machines.

### [Informational] Verified Architecture Strengths
1. **Authentication Integrity:** Supabase GoTrue Auth is genuinely integrated; zero client-side mock identity or auth bypass exists.
2. **Strict Financial Representation:** Zero floating-point money math; all amounts are represented as decimal strings and computed via exact `BigInt` operations.
3. **Defense-in-Depth Projection:** Server-side DAL projection stripping guarantees that Members cannot inspect sensitive cost/margin fields even if client UI controls are tampered with.

---

## 8. Recommended Remediation Plan

1. **Gate Demo Credentials:** In `src/app/login/page.tsx`, ensure the demo button and pre-filled credentials render only when `process.env.NODE_ENV === 'development'`.
2. **Align Documentation:** Update all QA and client demo documents to eliminate references to "refunding", member invitation, and member deletion.
3. **Implement Authenticated API Test Suite:** Create an automated test runner (e.g. `tests/integration/api-workflow.test.ts`) that obtains a local Supabase token and tests genuine authenticated CRUD flows through the Next.js Route Handler.
4. **Make Database Test Runner Cross-Platform:** Update `scripts/test-database.mjs` to accept a standard PostgreSQL connection string (`DATABASE_URL`) or local Supabase connection rather than requiring `/usr/lib/postgresql/15/bin`.
