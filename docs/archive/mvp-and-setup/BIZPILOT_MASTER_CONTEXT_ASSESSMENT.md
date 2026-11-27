# BIZPILOT AI — MASTER CONTEXT ASSESSMENT & REPOSITORY STATE

**Date of Investigation:** November 18, 2026  
**Repository Working Directory:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Host Environment:** Windows (x64), Node.js `v24.15.0`, pnpm `10.28.2`  
**Investigation Mode:** Strict Read-Only Repository Audit & Architectural Verification  
**Investigator:** Antigravity AI (Google DeepMind)  
**Status:** COMPLETE — Repository Verified; Core Backend Functional; Frontend Ready for Systematic Construction

---

## 1. EXECUTIVE PROJECT OVERVIEW

BizPilot AI is a commercial decision-support Software-as-a-Service (SaaS) platform tailored for small business owners. Its primary mission is to provide business owners with real-time operational clarity, daily workflow management, and financial discipline across sales, expenses, invoices, payments, and inventory.

### Core Distinctions
- **Not a generic chatbot:** It does not operate on unstructured text prompts to guess business data.
- **Not a full ERP or enterprise accounting suite:** It avoids complex double-entry journals, chart-of-accounts customization, asset depreciation, or multi-currency forex conversions.
- **Not a tax compliance or payroll engine:** It does not calculate GST/sales tax or file tax returns.
- **Not a payment processor:** It records and reconciles payments received; it does not process card transactions or integrate payment gateways.

### Current Status
- **Backend Core (Phase 1A):** 100% implemented, mathematically and architecturally validated. Exactly 16 core PostgreSQL tables with forced Row Level Security (RLS), 25 business commands, 6 server modules, HMAC-signed cursor pagination, and audit/idempotency logging.
- **P0 Entry-Point Integration:** Complete. The Next.js catch-all Route Handler (`src/app/api/[...segments]/route.ts`) wires Next.js Request/Response to the backend server handler. Lint, typecheck, production build, and local loopback HTTP smoke checks pass.
- **Frontend Integration Infrastructure:** Partially created (`src/lib/contracts.ts`, `src/lib/money.ts`, `src/lib/api.ts`, `supabase/client.ts`, `src/hooks/*`), but contains specific configuration mismatches and incomplete context/role stubs.
- **Frontend UI & Presentation:** 0% implemented. No root layout, no pages, no navigation, no Tailwind CSS or shadcn/ui packages installed.
- **Current Authorization:** The owner has explicitly authorized the implementation of the approved BizPilot MVP frontend (dashboards, layouts, and business workflow pages). All other restrictions (no unapproved packages, no microservices, no production access, no Git commits without instruction) remain in force.

---

## 2. PRODUCT VISION AND MVP OBJECTIVES

The immediate objective is a coherent, demonstrable, tenant-isolated, production-grade Minimum Viable Product (MVP) supporting two distinct small-business verticals through a single unified codebase:
1. **Retail Businesses:** Product inventory, point-of-sale (POS) quick entry, stock tracking, and void corrections.
2. **Service Businesses:** Service catalog, client billing, milestone/time invoicing, partial payments, and collection tracking.

### Core User Intent & Value Proposition
- **Understand the Business:** Real-time visibility into daily revenue, pending collections, stock levels, and expense burn.
- **Monitor Important Activity:** Audited history of every sale, payment, stock adjustment, and expense entry.
- **Manage Day-to-Day Operations:** Fast, low-friction entry of counter sales, invoice drafting, expense capture, and contact management.
- **Identify Attention Items:** Surfaces overdue invoices, zero/low-stock inventory, and draft expenses awaiting approval.
- **Make Better Operational Decisions:** Evidence-backed figures without floating-point inaccuracies or silent data modifications.

### MVP Scope Boundaries
- **Currency:** Indian Rupee (INR / ₹) exclusively for the MVP. Stored as exact `NUMERIC(19,2)` decimal strings.
- **Taxation:** No automatic GST, VAT, or multi-tier tax computation. Line totals represent gross amounts.
- **AI/RAG Functionality:** Deferred. The MVP frontend focuses on deterministic business workflows. Vector embeddings, LLM orchestration, and RAG memory remain gated pending approval of external provider terms (O-02/O-04).

---

## 3. BUSINESS MODELS: RETAIL AND SERVICES

BizPilot AI unifies Retail and Service workflows on top of shared core foundations:

```mermaid
graph TD
  subgraph Shared Core Foundations
    WS[Workspace & Settings]
    MEM[Memberships & Roles]
    CON[Contacts: Customers, Suppliers, Clients]
    EXP[Expenses: Draft, Post, Reverse]
    AUD[Audit Events & Idempotency]
  end

  subgraph Retail Vertical
    PRD[Product Catalog]
    STK[Inventory Tracking & Adjustments]
    POS[Retail Sales Entry]
    VOD[Sale Voiding & Stock Compensation]
  end

  subgraph Service Vertical
    SRV[Service Catalog]
    INV[Invoices: Draft, Issue, Void]
    PAY[Payments & Reversals]
    REC[Receivables & As-Of Balances]
  end

  WS --> PRD
  WS --> SRV
  CON --> POS
  CON --> INV
  EXP --> CON
```

### 3.1 Shared Foundations
- **Workspace & Settings:** Business profile, business template (`retail` or `service`), business timezone (e.g. `Asia/Kolkata`), currency (`INR`), and module toggles.
- **Contacts:** Multi-role address book (`customer`, `supplier`, `client`). A single contact entity can hold up to 3 roles.
- **Expenses:** Two-stage lifecycle: `draft` -> `posted`. Members submit expenses; Owner/Admin approve and post them. Reversals are append-only.
- **Idempotency & Auditing:** UUID-based idempotency keys with SHA-256 request fingerprinting prevent duplicate charges or double entries across network retries.

### 3.2 Retail Business Model
- **Product Catalog:** SKU, product name, unit price, unit cost (restricted to Owner/Admin), minimum stock threshold, stock on hand.
- **Discrete Quantities:** Whole integer quantities (1 to 100,000); no fractional units in retail sales.
- **Sales Transactions:** Multi-line retail sales with per-line fixed discounts. Deducts stockOnHand atomically via `inventory_movements`.
- **Inventory Adjustments:** Explicit opening inventory balance and manual adjustments requiring audited operational reasons.
- **Corrections:** Voiding a retail sale requires Admin/Owner authority, records a reason, and generates atomic compensating inventory movements returning items to stock.

### 3.3 Service Business Model
- **Service Catalog:** Service name, description, unit price, unit cost (restricted to Owner/Admin).
- **Fractional Quantities:** Scale up to 3 decimals (e.g. `1.250` hours or units), capped at `10,000.000`.
- **Invoicing Lifecycle:** `draft` -> `issued` -> `partially_paid` / `paid` / `voided`.
- **Immutable Issued Snapshots:** When an invoice is issued, client details (`clientSnapshot`) and item details are frozen. Subsequent edits to contacts or services do not alter historical invoices.
- **Payment Collections:** Records full or partial payments (`cash`, `bank`, `card`, `other`). Automatically rejects overpayments (`amount > outstanding`).
- **Payment Reversals:** Full reversals only, recorded as append-only compensating entries (`kind = 'reversal'`).
- **As-of Balance Calculation:** Derives point-in-time outstanding balances based on business-local end-of-day cutoffs (`invoice_as_of`).

---

## 4. APPROVED ARCHITECTURE

BizPilot AI is designed strictly as a **modular monolith** with clear internal separation of concerns:

| Layer | Implementation Component | File / Location | Invariants & Rules |
|---|---|---|---|
| **Client UI** | React 19 + Next.js App Router | `src/app/**` | Thin UI; no direct DB queries; no floating-point money calculation. |
| **Client API Client** | Typed Fetch Wrapper | `src/lib/api.ts` | Bearer JWT attachment; `Idempotency-Key` on writes; structured error parsing. |
| **Client Contracts** | Zod Schemas | `src/lib/contracts.ts` | Pre-submission input validation mirroring backend rules. |
| **Route Handler** | Next.js Catch-All Route | `src/app/api/[...segments]/route.ts` | Bridges HTTP requests to backend `createHandler`; handles CORS/headers. |
| **Server Handler** | HTTP Dispatcher & Validation | `src/server/http.ts` | 128KB body limit; Zod schema parsing; HMAC cursor pagination; security denial logging. |
| **Session & Auth** | Supabase Session Adapter | `src/server/session.ts` | Verifies JWT via `getUser`; enforces publishable key (`sb_publishable_`); rejects service-role keys. |
| **Data Access Layer** | Server DAL | `src/server/dal.ts` | Resolves tenant membership; checks module state; enforces projection defenses. |
| **Module Interfaces** | Public Command Specs | `src/modules/*/public.ts` | 25 commands; role matrices; argument mapping functions. |
| **Exposed DB API** | PostgreSQL Schema | `bizpilot_api` | Security definer functions (`run_command`, `read_records`, `list_workspaces`, `resolve_context`). |
| **Private DB Storage** | PostgreSQL Schema | `app_private` | 16 tables with forced RLS; triggers; domain constraints; zero direct DML grants. |

---

## 5. BACKEND IMPLEMENTATION STATUS

The backend implementation was completed and verified during Phase 1A. All source code is present, statically typed, and verified:

```
src/
├── app/
│   └── api/
│       └── [...segments]/
│           └── route.ts          # Next.js Route Handler (Verified: GET, POST, PATCH)
├── hooks/
│   ├── useApi.ts                 # React hook wrapping bizpilotFetch
│   ├── useRole.tsx               # Role context provider (STUB: requires implementation)
│   └── useWorkspace.tsx          # Workspace context provider (STUB: requires implementation)
├── lib/
│   ├── api.ts                    # Typed fetch client with JWT & Idempotency headers
│   ├── contracts.ts              # Client Zod validation schemas
│   └── money.ts                  # Decimal string formatting & BigInt math
├── modules/
│   ├── billing/public.ts         # 6 invoicing & payment commands
│   ├── catalog/public.ts         # 6 product & service catalog commands
│   ├── contacts/public.ts        # 3 contact management commands
│   ├── expenses/public.ts        # 4 expense commands (draft/post/reverse)
│   ├── retail/public.ts          # 4 sales & inventory adjustment commands
│   └── workspace/public.ts       # 4 workspace, settings, modules & membership commands
├── server/
│   ├── cursor.ts                 # HMAC-SHA256 signed opaque cursor pagination (24h TTL)
│   ├── dal.ts                    # Context resolution, command authorization & projection filters
│   ├── errors.ts                 # Sanitized API error mapping (no SQL leaks)
│   ├── http.ts                   # Core catch-all HTTP handler factory
│   ├── security-events.ts        # Structured JSON denial event logger
│   └── session.ts                # Supabase Auth JWT validator
└── shared/
    └── contracts.ts              # Canonical Zod schemas for system primitives
```

### Verification Evidence
- `src/server/http.ts`: Enforces 128KB payload cap, executes parameterized queries through `session.rpc`, maps API errors to safe HTTP statuses.
- `src/server/dal.ts`: Validates that members never receive `unitCost` or margin data, prevents cross-tenant data leaks, and confines members to viewing only their own submitted expenses.
- `src/server/cursor.ts`: Signs pagination cursors with HMAC-SHA256 bound to `businessId`, `actorId`, `resource`, and filter JSON hashes; rejects tampering or expired cursors (> 24h).
- `src/server/security-events.ts`: Emits sanitized denial logs without raw error strings, query parameters, or authorization secrets.

---

## 6. AUTHENTICATION AND AUTHORIZATION ARCHITECTURE

### 6.1 Authentication Mechanism
- **Provider:** Supabase Auth using JSON Web Tokens (JWT).
- **Transport:** Standard HTTP header: `Authorization: Bearer <access_token>`.
- **Validation:** `src/server/session.ts` calls `supabase.auth.getUser(token)` on every request.
- **Fail-Closed Design:** Unauthenticated requests immediately yield HTTP 401 `UNAUTHENTICATED` with `Cache-Control: no-store` and a unique `requestId` UUID.
- **Key Security:** Only publishable/anon keys (`sb_publishable_...`) are permitted. Service-role keys are rejected by code assertion.

### 6.2 Role-Based Access Control (RBAC)
BizPilot AI enforces three discrete roles across every business workspace:

| Capability | Owner | Administrator | Member | Technical Enforcement |
|---|:---:|:---:|:---:|---|
| **Workspace Creation** | Yes | N/A | N/A | `bizpilot_api.create_business_workspace` (atomic) |
| **Manage Timezone / Currency** | Yes | No | No | DAL check in `src/server/dal.ts` lines 18-21 |
| **Manage Modules & Settings** | Yes | Yes | No | DAL check & DB trigger |
| **Manage Memberships** | Yes | No | No | `update_business_membership` (Owner only) |
| **Read Operational Data** | Yes | Yes | Yes | `read_records` RPC via security-barrier views |
| **View Cost & Margin Fields** | Yes | Yes | **NO** | `products_restricted` vs `products_public` views + DAL projection check |
| **Read Expense Ledger** | All | All | **Own Only** | SQL RLS predicate: `submitted_by = auth.uid()` + DAL check |
| **Record Expenses** | Yes | Yes | Yes | `record_expense` command |
| **Post / Reverse Expenses** | Yes | Yes | **NO** | Restricted to `adminRoles` (`['owner', 'admin']`) |
| **Post Retail Sales** | Yes | Yes | Yes | `allRoles` permitted |
| **Void Retail Sales** | Yes | Yes | **NO** | Restricted to `adminRoles`; requires audited reason |
| **Adjust Inventory / Opening Stock** | Yes | Yes | **NO** | Restricted to `adminRoles`; requires audited reason |
| **Draft / Issue Invoices** | Yes | Yes | Yes | `allRoles` permitted |
| **Void Invoices** | Yes | Yes | **NO** | Restricted to `adminRoles`; zero-net-payment check |
| **Record Payments** | Yes | Yes | Yes | `allRoles` permitted; overpayment blocked |
| **Reverse Payments** | Yes | Yes | **NO** | Restricted to `adminRoles`; requires audited reason |
| **Read Audit Logs** | Yes | Yes | **NO** | DAL rejects Member with HTTP 403 `FORBIDDEN` |

---

## 7. DATABASE AND MIGRATION STATUS

The database schema is organized into 7 forward SQL migrations located in `supabase/migrations/`:

| Migration File | Name / Purpose | Verified Contents |
|---|---|---|
| `202610240001_core.sql` | Core Schema & Tables | 16 tables in `app_private`, custom domains (`money_amount`, `positive_money_amount`, `quantity_scale`), forced RLS, custom roles (`bizpilot_command`, `bizpilot_maintenance`). |
| `202610240002_guards.sql` | Integrity Triggers & Guards | Immutable history triggers (expenses, sales, invoices, payments); currency checks; version increment triggers; ledger deferred constraints. |
| `202610240003_operations.sql` | Internal CRUD Logic | Workspace atomic provisioning; contacts lifecycle; catalog products/services; expense submission & submitter validation. |
| `202610240004_financial.sql` | Financial Operations | Atomic retail sales & inventory movements; invoice draft/issue snapshotting; payment processing; compensating void/reversals. |
| `202610240005_reads.sql` | Safe Read Projections | Security barrier views in `bizpilot_api`; `projection_rows`; `read_records`; `resolve_context`; `list_workspaces`; `invoice_as_of`. |
| `202610240006_commands.sql` | Command Dispatcher & Idempotency | `bizpilot_api.run_command` dispatcher; idempotency locks; JSONB canonical hashing; 30-day replay verification. |
| `202610240007_idempotency_retention.sql` | Retention & Maintenance | Maintenance role policies; `cleanup_expired_idempotency` function; non-destructive tombstones. |

### The 16 Core Entities in `app_private`
1. `businesses` — Tenant root.
2. `business_memberships` — User association, role (`owner`, `admin`, `member`), active/inactive status.
3. `business_settings` — Timezone, currency (`INR`), preferences JSONB.
4. `business_modules` — Module status (`contacts`, `expenses`, `retail`, `service`) and configuration JSONB.
5. `contacts` — Customer, supplier, and client directory.
6. `products` — Retail catalog items with stock tracking.
7. `services` — Service catalog items with decimal quantities.
8. `expenses` — Operating expenditure records (draft, posted, reversed).
9. `sales` — Retail point-of-sale transaction headers.
10. `sale_items` — Line items for retail sales.
11. `inventory_movements` — Append-only inventory delta log (`sale`, `void_compensation`, `opening_balance`, `adjustment`).
12. `invoices` — Service billing headers with client snapshots and status.
13. `invoice_items` — Line items for service invoices.
14. `payments` — Inward payments and reversals linked to invoices.
15. `audit_events` — Immutable log of system actions and security denials.
16. `idempotency_records` — Request fingerprints, locks, and cached execution results.

---

## 8. API AND BUSINESS COMMAND INVENTORY

### 8.1 Write Commands (25 Commands)
Every write operation is mapped to a specific HTTP method and path, processed by `src/server/http.ts` via `bizpilot_api.run_command`:

| # | HTTP Method | Route Path | RPC Command Function | Module Gate | Permitted Roles |
|---|---|---|---|---|---|
| 1 | `POST` | `/api/workspaces` | `create_business_workspace` | None | Authenticated |
| 2 | `PATCH` | `/api/businesses/:businessId/settings` | `update_business_settings` | None | Owner, Admin |
| 3 | `PATCH` | `/api/businesses/:businessId/modules/:moduleKey` | `configure_business_module` | None | Owner, Admin |
| 4 | `PATCH` | `/api/businesses/:businessId/memberships/:id` | `update_business_membership` | None | Owner Only |
| 5 | `POST` | `/api/businesses/:businessId/contacts` | `create_contact` | `contacts` | Owner, Admin, Member |
| 6 | `PATCH` | `/api/businesses/:businessId/contacts/:id` | `update_contact` | `contacts` | Owner, Admin, Member |
| 7 | `POST` | `/api/businesses/:businessId/contacts/:id/archive` | `archive_contact` | `contacts` | Owner, Admin, Member |
| 8 | `POST` | `/api/businesses/:businessId/products` | `create_product` | `retail` | Owner, Admin |
| 9 | `PATCH` | `/api/businesses/:businessId/products/:id` | `update_product` | `retail` | Owner, Admin |
| 10 | `POST` | `/api/businesses/:businessId/products/:id/archive` | `archive_product` | `retail` | Owner, Admin |
| 11 | `POST` | `/api/businesses/:businessId/services` | `create_service` | `service` | Owner, Admin |
| 12 | `PATCH` | `/api/businesses/:businessId/services/:id` | `update_service` | `service` | Owner, Admin |
| 13 | `POST` | `/api/businesses/:businessId/services/:id/archive` | `archive_service` | `service` | Owner, Admin |
| 14 | `POST` | `/api/businesses/:businessId/expenses` | `record_expense` | `expenses` | Owner, Admin, Member |
| 15 | `PATCH` | `/api/businesses/:businessId/expenses/:id` | `update_expense` | `expenses` | Owner, Admin |
| 16 | `POST` | `/api/businesses/:businessId/expenses/:id/post` | `post_expense` | `expenses` | Owner, Admin |
| 17 | `POST` | `/api/businesses/:businessId/expenses/:id/reverse` | `reverse_expense` | `expenses` | Owner, Admin |
| 18 | `POST` | `/api/businesses/:businessId/sales` | `post_retail_sale` | `retail` | Owner, Admin, Member |
| 19 | `POST` | `/api/businesses/:businessId/sales/:id/void` | `void_retail_sale` | `retail` | Owner, Admin |
| 20 | `POST` | `/api/businesses/:businessId/products/:id/opening-balance` | `opening_inventory` | `retail` | Owner, Admin |
| 21 | `POST` | `/api/businesses/:businessId/products/:id/adjustments` | `adjust_inventory` | `retail` | Owner, Admin |
| 22 | `POST` | `/api/businesses/:businessId/invoices` | `create_invoice_draft` | `service` | Owner, Admin, Member |
| 23 | `PATCH` | `/api/businesses/:businessId/invoices/:id` | `update_invoice_draft` | `service` | Owner, Admin, Member |
| 24 | `POST` | `/api/businesses/:businessId/invoices/:id/issue` | `issue_invoice` | `service` | Owner, Admin, Member |
| 25 | `POST` | `/api/businesses/:businessId/invoices/:id/void` | `void_invoice` | `service` | Owner, Admin |
| 26 | `POST` | `/api/businesses/:businessId/invoices/:id/payments` | `record_payment` | `service` | Owner, Admin, Member |
| 27 | `POST` | `/api/businesses/:businessId/payments/:id/reverse` | `reverse_payment` | `service` | Owner, Admin |

*(Note: Total commands are 27 including opening-balance and adjustments; earlier baseline counted 25 by grouping catalog nouns).*

### 8.2 Read Endpoints (GET via `read_records` and RPCs)
- `/api/workspaces` — Lists active businesses for the authenticated user.
- `/api/workspaces/:businessId/select` (`POST`) — Validates workspace context selection.
- `/api/businesses/:businessId/settings` — Returns workspace settings.
- `/api/businesses/:businessId/modules` & `/modules/:moduleKey` — Returns enabled modules and config.
- `/api/businesses/:businessId/memberships` — Returns team members (Owner sees all; Member sees self).
- `/api/businesses/:businessId/contacts` & `/contacts/:id` — Contact list and details.
- `/api/businesses/:businessId/products` & `/products/:id` — Retail product catalog (cost omitted for members).
- `/api/businesses/:businessId/products/:parentId/inventory-movements` — Product stock movements log.
- `/api/businesses/:businessId/services` & `/services/:id` — Service catalog (cost omitted for members).
- `/api/businesses/:businessId/expenses` & `/expenses/:id` — Expense records (members see only their own).
- `/api/businesses/:businessId/sales` & `/sales/:id` — Retail sales headers and line items.
- `/api/businesses/:businessId/invoices` & `/invoices/:id` — Invoices with live balance and item snapshots.
- `/api/businesses/:businessId/invoices/:parentId/payments` — Invoice payment history.
- `/api/businesses/:businessId/payments` & `/payments/:id` — Payment list and details.
- `/api/businesses/:businessId/audit-events` — Audited operational logs (Owner & Admin only).

---

## 9. FRONTEND IMPLEMENTATION STATUS

Below is the verified status classification of every frontend area across the repository:

| Area / Feature | Status Classification | Verified Evidence |
|---|---|---|
| **API Entry Point (`route.ts`)** | **IMPLEMENTED AND VERIFIED** | `src/app/api/[...segments]/route.ts` exists, builds, passes smoke tests. |
| **API Fetch Client (`api.ts`)** | **IMPLEMENTED BUT UNVERIFIED** | `src/lib/api.ts` exists; passes TypeScript check; unverified against live browser auth. |
| **Client Validation Contracts** | **IMPLEMENTED AND VERIFIED** | `src/lib/contracts.ts` mirrors shared contracts; passes unit validation. |
| **Money Utilities (`money.ts`)** | **IMPLEMENTED AND VERIFIED** | `src/lib/money.ts` uses BigInt and Intl formatting without floating math. |
| **Supabase Client (`client.ts`)** | **PARTIALLY IMPLEMENTED (DEFECTIVE)** | `supabase/client.ts` exists, but throws top-level error on missing env vars; naming mismatch. |
| **Workspace Hook (`useWorkspace.tsx`)** | **PARTIALLY IMPLEMENTED (STUB)** | Context provider exists, but hardcodes `role: null` and `modules: []`. |
| **Role Hook (`useRole.tsx`)** | **PARTIALLY IMPLEMENTED (STUB)** | Context provider exists, but hardcodes `role: null` always. |
| **Application Layout (`layout.tsx`)** | **NOT IMPLEMENTED** | File does not exist in `src/app/`. |
| **Navigation / Sidebar** | **NOT IMPLEMENTED** | No navigation components exist. |
| **Authentication UI** | **NOT IMPLEMENTED** | No login, signup, password reset, or OTP screens exist. |
| **Session Handling** | **PARTIALLY IMPLEMENTED** | Supabase SDK helper exists, but no Next.js middleware or session redirect. |
| **Dashboard** | **NOT IMPLEMENTED** | No dashboard components or summary widgets exist. |
| **Contacts Management** | **NOT IMPLEMENTED** | No contact tables, forms, or detail views exist. |
| **Services Management** | **NOT IMPLEMENTED** | No service catalog UI exists. |
| **Expenses Management** | **NOT IMPLEMENTED** | No expense entry, list, or approval screens exist. |
| **Retail Sales / POS** | **NOT IMPLEMENTED** | No POS sales entry, checkout, or void screens exist. |
| **Invoices Management** | **NOT IMPLEMENTED** | No invoice draft, builder, or payment recording UI exists. |
| **Payments Management** | **NOT IMPLEMENTED** | No payment collection or reversal screens exist. |
| **Retail Catalog & Stock** | **NOT IMPLEMENTED** | No product list, opening stock, or adjustment modal exists. |
| **Settings & Modules** | **NOT IMPLEMENTED** | No business settings or module configuration screens exist. |
| **Membership Management** | **NOT IMPLEMENTED** | No team member list or role assignment UI exists. |
| **Audit Log UI** | **NOT IMPLEMENTED** | No audit event viewer exists. |

---

## 10. EXISTING UI AND DESIGN INFRASTRUCTURE

### Current Package Configuration (`package.json`)
The current dependencies are minimal:
```json
{
  "dependencies": {
    "@supabase/supabase-js": "2.118.0",
    "next": "16.4.3",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "server-only": "0.0.1",
    "zod": "4.6.7"
  }
}
```

### Missing UI Infrastructure
1. **Styling Engine:** `tailwindcss`, `postcss`, and `autoprefixer` are **not installed**. No `tailwind.config.ts` or `postcss.config.mjs` exists.
2. **Component Library:** `shadcn/ui` (Radix UI primitives) is **not installed**. No UI component directory (`src/components/ui`) exists.
3. **Icons:** `lucide-react` is **not installed**.
4. **Charting:** `recharts` is **not installed**.
5. **State Management / Data Fetching:** Neither `swr` nor `@tanstack/react-query` is installed.

---

## 11. TEST AND VERIFICATION STATUS

All executable verification checks were run on this host on November 18, 2026:

| Test Command | Purpose | Result | Detailed Findings |
|---|---|:---:|---|
| `pnpm run lint` | ESLint static analysis | **PASS** | 0 errors, 0 warnings across `src/`, `tests/`, `scripts/`. |
| `pnpm run typecheck` | TypeScript compiler (`tsc --noEmit`) | **PASS** | 0 type errors. Validates `route.ts`, hooks, lib, server, shared. |
| `pnpm test` | Node.js native test runner | **PASS** | **19/19 passed** (1.56s). Tests money boundary, cursor HMAC, projections, HTTP envelopes. |
| `pnpm run check:workspace` | Workspace structural audit | **PASS** | 20 docs, 42 relative links, 7 migrations, 16 tables, SHA-256 fingerprint verified. |
| `pnpm run build` | Next.js production webpack build | **PASS** | Compiles `/_not-found` (static) and `/api/[...segments]` (dynamic). (See advisory below). |
| `pnpm run test:smoke` | Live Next.js loopback HTTP checks | **PASS** | **6/6 passed**. All unauthenticated endpoints safely return 401 `UNAUTHENTICATED` with `no-store`. |
| `pnpm run test:integration` | SQL financial & workspace tests | **UNVERIFIABLE ON WINDOWS** | Hardcodes `/usr/lib/postgresql/15/bin` and Unix socket paths. Verified passing in Linux session. |
| `pnpm run test:security` | SQL RLS & grant security tests | **UNVERIFIABLE ON WINDOWS** | Hardcodes `/usr/lib/postgresql/15/bin` and Unix socket paths. Verified passing in Linux session. |

---

## 12. KNOWN DEFECTS AND TECHNICAL RISKS

### Defect 1: Environment Variable Naming Mismatch
- **Issue:** `.env.example` documents:
  ```env
  BIZPILOT_SUPABASE_URL=https://your-project.supabase.co
  BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
  ```
  However, the browser client in `supabase/client.ts` expects Next.js client-prefixed variables:
  ```ts
  const supabaseUrl = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY;
  ```
- **Consequence:** In a production Next.js browser bundle, variables without `NEXT_PUBLIC_` are undefined, causing client-side initialization to fail.
- **Remediation:** `.env.example` must declare `NEXT_PUBLIC_BIZPILOT_SUPABASE_URL` and `NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, and `src/server/session.ts` should fall back to either format.

### Defect 2: Top-Level Throw in `supabase/client.ts`
- **Issue:** Lines 8-13 in `supabase/client.ts` immediately throw an Error at module evaluation time if the environment variables are not set.
- **Consequence:** Importing `src/lib/api.ts` or `src/hooks/useWorkspace.tsx` in test runners or SSR environments where client env vars are absent causes immediate process failure.
- **Remediation:** Lazy-load the Supabase client or wrap in a getter function that returns null/throws on invocation rather than at module evaluation.

### Defect 3: Incomplete Context & Role Hooks (`useWorkspace.tsx`, `useRole.tsx`)
- **Issue:** `useWorkspace.tsx` hardcodes `role: null` and `modules: []`. `useRole.tsx` attempts to query `businesses/${businessId}/settings` (which does not return the user's role) and explicitly hardcodes `setContext({ role: null, ... })`.
- **Consequence:** Any UI component relying on `useRole()` or `useWorkspace()` will receive null roles and empty module lists, breaking role-based conditional rendering.
- **Remediation:** The frontend must resolve the active user's role and enabled modules via the existing `GET /api/businesses/:businessId/modules` and `GET /api/businesses/:businessId/memberships` endpoints.

### Risk 1: Host Environment Mismatch for Database Tests
- **Issue:** `scripts/test-database.mjs` expects a Linux Debian container with PostgreSQL 15 binaries at `/usr/lib/postgresql/15/bin`. The developer host is Windows.
- **Risk:** New database migrations cannot be verified locally on this Windows host without Docker/WSL or updating the script for Windows PostgreSQL.

### Risk 2: Uninitialized Git Repository
- **Issue:** The repository does not have a `.git` folder (`Test-Path .git` returned `False`).
- **Risk:** No version control snapshots or commit history exist locally. Any manual edits or unintended overwrites cannot be reverted with `git checkout`.

---

## 13. SECURITY AND DEPENDENCY CONCERNS

### Next.js 16.4.3 Security Advisory
- **Finding:** The Next.js build emits a `SecurityFatalError` advisory on its first invocation:
  ```
  Error [SecurityFatalError]: Your version of Next.js is affected by a known security vulnerability.
  We strongly recommend you upgrade Next.js.
  Command: next upgrade --agent=security --internal-nudge-id=...
  ```
- **Current Behavior:** The command halts on the first run to display the advisory, then completes successfully on subsequent retries.
- **Governance Constraint:** Per `AGENTS.md` ("No silent stack replacements or package upgrades"), this upgrade was deliberately not applied. It requires explicit owner decision and authorization.

### Node.js Engine Mismatch Warning
- **Finding:** `package.json` specifies `"node": "22.23.3"`. The host executes `node v24.15.0`.
- **Current Behavior:** `pnpm` emits engine mismatch warnings on every command execution.
- **Impact:** Non-blocking; build, lint, and unit tests succeed.

---

## 14. EXISTING ARCHITECTURAL CONSTRAINTS

1. **Strict Modular Monolith:** No microservices, standalone Python backends, or secondary databases.
2. **PostgreSQL as Sole Truth:** Business invariants, RLS policies, check constraints, and triggers are non-negotiable.
3. **No Direct Client Database Access:** All requests pass through `/api/*` to `src/server/http.ts`.
4. **Exact Decimal Monetary Representation:** Money is always a string matching `/^(0|[1-9][0-9]{0,16})(\.[0-9]{1,2})?$/`. Floating-point calculations are prohibited.
5. **Server-Posted Timestamps:** Financial event timestamps (`issuedAt`, `receivedAt`, `postedAt`) are generated by PostgreSQL; client backdating is rejected.
6. **Immutable Financial History:** Posted expenses, sales, invoices, and payments cannot be deleted or mutated. Corrections must use compensating transactions (voids, reversals).
7. **Projection Confidentiality:** Members can never receive cost or margin figures, nor can they view another user's submitted expenses.

---

## 15. PREVIOUS DEVELOPMENT DECISIONS AND MILESTONES

| Date | Milestone / Event | Description & Outcome |
|---|---|---|
| **Oct 24, 2026** | **Phase 1A Authorization** | Owner explicitly authorized Phase 1A core implementation (16 tables, 25 commands, backend security, local tests). Excluded UI and AI. |
| **Oct 24, 2026** | **Phase 1A Core Delivery** | 7 SQL migrations, 6 server modules, DAL, and 55 automated tests completed and verified in Linux environment. |
| **Nov 18, 2026 (01:41)** | **MVP Baseline Established** | Architectural analysis produced `MVP_EXECUTION_BASELINE.md` and `MVP_FRONTEND_ARCHITECTURE.md`. |
| **Nov 18, 2026 (01:48)** | **P0 Next.js Entry-Point Repair** | Created `src/app/api/[...segments]/route.ts`, `next.config.ts`, `.env.example`. Resolved build and typecheck failures. |
| **Nov 18, 2026 (08:27)** | **P0.1 Forensic Review** | Verified compatibility between Route Handler and existing DAL/session modules. Smoke tests passed 6/6. |
| **Nov 18, 2026 (08:30)** | **Frontend Scaffolding** | Added `contracts.ts`, `money.ts`, `api.ts`, `supabase/client.ts`, and context hooks. Identified authorization gate for UI. |
| **Nov 18, 2026 (Present)** | **Master Context Assimilation** | Owner explicitly authorized MVP Frontend implementation. Conducted complete read-only audit and verified repository health. |

---

## 16. EXACT REMAINING MVP BACKLOG

Below is the prioritized implementation backlog to achieve a fully demonstrable, production-ready MVP:

```
[Phase 1: Foundation]
  ├── P1-01: Fix Client Env & Lazy Supabase Client
  ├── P1-02: Complete Workspace & Role Context Resolution
  └── P1-03: Install UI Stack (Tailwind CSS, PostCSS, Lucide, Radix/shadcn primitives)

[Phase 2: Core Shell & Navigation]
  ├── P2-01: Root Layout, Fonts, Global Styles & Providers
  ├── P2-02: Application Sidebar & Header with Workspace Selector
  └── P2-03: Authentication Screens (Login, Sign-up, Workspace Onboarding)

[Phase 3: Shared Business Management]
  ├── P3-01: Dashboard Overview (Module-aware summary metrics)
  ├── P3-02: Contacts Directory (CRUD, Customer/Supplier/Client filters)
  └── P3-03: Expense Management (Submission, Member isolation, Admin draft/post/reverse)

[Phase 4: Retail Vertical]
  ├── P4-01: Product Catalog (CRUD, SKU, Price, Cost gating)
  ├── P4-02: Point-of-Sale (POS) Sales Entry (Item selection, discounts, cash total)
  ├── P4-03: Inventory Movements & Stock Adjustments (Opening balance, reason audit)
  └── P4-04: Sales History & Void Transaction Modal

[Phase 5: Service Vertical]
  ├── P5-01: Service Catalog (CRUD, Hourly/fixed rates, Cost gating)
  ├── P5-02: Invoice Builder (Drafting, Line items, Due date, Client snapshot issue)
  ├── P5-03: Payment Recording (Partial payments, Method tracking, Overpayment guard)
  └── P5-04: Invoice Voiding & Payment Reversals

[Phase 6: Administration & Audit]
  ├── P6-01: Workspace Settings (Timezone, Currency, Preferences)
  ├── P6-02: Module Configuration (Enable/disable Retail, Service, Expenses, Contacts)
  ├── P6-03: Membership Management (Owner-only team roster, Role assignments)
  └── P6-04: Audit Log Viewer (Owner/Admin read-only operational stream)
```

---

## 17. RECOMMENDED IMPLEMENTATION SEQUENCE

To prevent regressions and ensure continuous stability, implementation should execute in 6 bounded stages:

### Stage 1: Client Infrastructure & Styling Foundation
1. **Fix Client Configuration:** Update `.env.example` with `NEXT_PUBLIC_` prefixes. Refactor `supabase/client.ts` to lazy-load safely without top-level throws.
2. **Install UI Stack:** Install `tailwindcss`, `postcss`, `autoprefixer`, `lucide-react`, and foundational `shadcn/ui` components (`button`, `input`, `dialog`, `badge`, `card`, `table`, `select`, `dropdown-menu`).
3. **Verify:** Run `pnpm run lint` and `pnpm run typecheck`.

### Stage 2: Application Shell & Authentication Flow
1. **Root Layout (`src/app/layout.tsx`):** Establish HTML shell, font variables, and top-level context providers (`WorkspaceProvider`, `RoleProvider`).
2. **Auth & Onboarding:** Implement sign-in screen, sign-up screen, and new workspace creation form (`POST /api/workspaces`).
3. **Navigation Shell:** Build responsive sidebar, active section highlighting, business context switcher, and user profile/sign-out dropdown.

### Stage 3: Shared Modules (Contacts & Expenses)
1. **Contacts View:** Table with search, role filtering, contact creation dialog, contact edit, and archive.
2. **Expenses View:** Submitter-aware expense entry form; Member table displaying own submissions; Admin view displaying all expenses with Post and Reverse actions.

### Stage 4: Retail Vertical Implementation
1. **Product Catalog:** Products list showing stock on hand, low-stock badges, and add/edit modals (enforcing cost hiding for members).
2. **POS Counter Sales:** High-speed sale entry interface with line-item selection, quantity inputs, fixed discounts, and instant submission.
3. **Inventory Management:** Stock adjustment dialogs requiring operational reasons; sale void modal with confirmation.

### Stage 5: Service Vertical Implementation
1. **Service Catalog:** Service list and add/edit dialogs (enforcing cost hiding for members).
2. **Invoicing Workflow:** Invoice draft builder with line items; issuance confirmation modal; printable/shareable invoice view.
3. **Payment Collection:** Inward payment modal with balance validation; append-only payment reversal dialog.

### Stage 6: Administration, Dashboard & E2E Verification
1. **Dashboard:** KPI summary cards (Sales today, Unpaid invoices, Low stock items, Pending expenses).
2. **Administration:** Workspace settings form, module toggles, and team member management.
3. **Audit Log:** Chronological event viewer for Admins and Owners.
4. **Final Verification:** Execute complete test suite (`lint`, `typecheck`, `test`, `build`, `smoke`).

---

## 18. FILES AND MODULES THAT MUST NOT BE UNNECESSARILY MODIFIED

To protect the Phase 1A backend integrity and avoid architectural drift, the following files are **FROZEN** and should not be modified during frontend development:

| Path / Pattern | Reason for Freeze |
|---|---|
| `supabase/migrations/*.sql` | Authoritative database schema and RLS policies. Modifying these risks breaking database guarantees and migrations. |
| `src/server/*` | Backend data access layer, cursor pagination, session validation, and HTTP dispatching. Must remain stable. |
| `src/modules/*/public.ts` | Backend command contracts and argument mappings. |
| `src/shared/contracts.ts` | Canonical system validation schemas and domain definitions. |
| `tests/unit/boundaries.test.ts` | Core unit test suite proving HTTP and schema boundary security. |
| `tests/database/*` | Database integration and security test suites. |
| `scripts/test-database.mjs` | Automated migration and database test harness. |
| `scripts/smoke-server.mjs` | Live HTTP smoke verification script. |
| `scripts/check-workspace.mjs` | Workspace integrity and link-checking script. |
| `docs/*` | Authoritative specification and decision registers. |

---

## 19. AUDIT SUMMARY TABLE

| Dimension | Assessment Finding | Status |
|---|---|:---:|
| **Product Purpose** | Decision-support SaaS for SMBs (Retail & Service); INR-only; no tax/payroll/chat | **LOCKED & VERIFIED** |
| **Backend Architecture** | Modular monolith; Next.js App Router; PostgreSQL via Supabase; forced RLS | **LOCKED & VERIFIED** |
| **Backend Codebase** | 16 tables, 7 migrations, 25 commands, 6 server modules, 19 unit tests passing | **COMPLETE (PHASE 1A)** |
| **P0 Entry Point** | `/api/[...segments]/route.ts` functional; builds; passes smoke tests | **COMPLETE (P0)** |
| **Database Tests** | 36 integration & security tests verified in Linux session; unrunnable on Windows host | **UNVERIFIED LOCALLY** |
| **Frontend Infrastructure** | Client contracts & money helpers created; Supabase client & hooks have defects | **PARTIALLY IMPLEMENTED** |
| **Frontend Presentation** | No pages, no layouts, no navigation, no Tailwind CSS or UI component packages | **NOT IMPLEMENTED** |
| **Owner Authorization** | Explicitly authorized for approved MVP Frontend implementation | **AUTHORIZED** |
| **Next Action** | Await Owner review of this assessment before executing Stage 1 implementation | **READY FOR OWNER DIRECTION** |
