# BizPilot AI — Local Supabase Development Environment & Security Remediation Report

**Date:** November 19, 2026  
**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Execution Mode:** Controlled Local Infrastructure Setup & Security Verification  
**Status:** **COMPLETE & FULLY VERIFIED**

---

## Executive Summary

A fully isolated, local Docker-based Supabase development stack has been successfully established and verified for genuine authenticated integration testing. All seven approved SQL migrations applied cleanly without modifying a single migration file. Backend session configuration was updated and proven by 5 focused unit tests to strictly permit loopback HTTP origins (`127.0.0.1`, `localhost`, `::1`) in development while unconditionally enforcing HTTPS in production. The `minimatch` algorithmic complexity vulnerability (`GHSA-g3hv-75wg-m249`) was safely remediated via a clean override to `11.0.9`, resulting in `pnpm audit` reporting **0 vulnerabilities**. Next.js production build, TypeScript verification, linting, unit tests (32/32 passing), and live HTTP authentication smoke tests all executed with zero errors.

---

## 1. Environment Status

| Component | Target / Required | Detected & Active | Status |
| :--- | :--- | :--- | :--- |
| **Docker Desktop** | Active & Running | Desktop 4.83.0 (Windows / WSL2) | **Operational** |
| **Docker Engine** | >= 24.x | v29.6.2 (API v1.54, Linux AMD64) | **Operational** |
| **Node.js** | Supported LTS | v24.15.0 | **Operational** |
| **pnpm** | v10.x | v10.28.2 | **Operational** |
| **Next.js** | 16.4.5 (Patched LTS) | 16.4.5 (verified in `package.json` & build) | **Operational** |
| **Supabase CLI** | Local Stack Support | v3.2.0 (`pnpm dlx supabase`) | **Operational** |
| **Repository State** | Desktop Canonical Workspace | Clean, uncorrupted, no unauthorized pushes | **Verified** |

---

## 2. Local Supabase Setup Details

Local Supabase was initialized using the project configuration in `supabase/config.toml` bound strictly to loopback interfaces (`127.0.0.1` / `::1`).

### Container Topology & Port Allocation

| Service | Container Name | Host Port | Internal Port | Health Status |
| :--- | :--- | :--- | :--- | :--- |
| **PostgreSQL Database** | `supabase_db_bizpilot-ai` | `127.0.0.1:54322` | `5432` | **Healthy** |
| **Kong API Gateway** | `supabase_kong_bizpilot-ai` | `127.0.0.1:54321` | `8000` | **Healthy** |
| **PostgREST (Data API)** | `supabase_rest_bizpilot-ai` | Internal (via Kong) | `3000` | **Healthy** |
| **Supabase Auth (GoTrue)** | `supabase_auth_bizpilot-ai` | Internal (via Kong) | `9999` | **Healthy** |
| **Supabase Studio (UI)** | `supabase_studio_bizpilot-ai` | `127.0.0.1:54323` | `3000` | **Healthy** |
| **Mailpit (Inbucket)** | `supabase_inbucket_bizpilot-ai` | `127.0.0.1:54324` | `8025` | **Healthy** |
| **Storage API** | `supabase_storage_bizpilot-ai` | Internal (via Kong) | `5000` | **Healthy** |
| **Realtime** | `supabase_realtime_bizpilot-ai` | Internal (via Kong) | `4000` | **Healthy** |
| **Postgres Meta** | `supabase_pg_meta_bizpilot-ai` | Internal | `8080` | **Healthy** |

### Local Service Endpoints
- **API URL:** `http://127.0.0.1:54321`
- **REST URL:** `http://127.0.0.1:54321/rest/v1`
- **GraphQL URL:** `http://127.0.0.1:54321/graphql/v1`
- **Database Direct URL:** `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
- **Studio URL:** `http://127.0.0.1:54323`
- **Mailpit URL:** `http://127.0.0.1:54324`
- **Publishable Key:** `sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH`

*(No production or cloud credentials were used or touched.)*

---

## 3. Migration Execution & Schema Integrity

### Execution Sequence
All 7 approved charter migrations were applied strictly in chronological order without editing any existing migration SQL file:
1. `202610240001_core.sql` — Core schemas (`app_private`, `bizpilot_api`), application roles (`bizpilot_command`, `bizpilot_authz`), base entities, money domain, actor role functions.
2. `202610240002_guards.sql` — Mutation security guards, constraint defenses, tenancy boundaries, authorization triggers.
3. `202610240003_operations.sql` — Operational catalog, contacts, products, services, inventory movements.
4. `202610240004_financial.sql` — Billing, sales, invoices, line items, payments, expenses, ledger consistency.
5. `202610240005_reads.sql` — Read-only RPCs (`list_workspaces`, `read_records`, `projection_rows`, `resolve_context`), public projections.
6. `202610240006_commands.sql` — 27 business command RPCs with strict tenancy, optimistic concurrency, and idempotency guarantees.
7. `202610240007_idempotency_retention.sql` — Durable idempotency retention and automated maintenance functions.

### Table Verification (16 Base Tables in `app_private`)
Querying PostgreSQL catalog confirmed that all 16 base tables exist with Row-Level Security (RLS) active:
1. `app_private.businesses` (RLS: **ENABLED**)
2. `app_private.business_memberships` (RLS: **ENABLED**)
3. `app_private.business_settings` (RLS: **ENABLED**)
4. `app_private.business_modules` (RLS: **ENABLED**)
5. `app_private.contacts` (RLS: **ENABLED**)
6. `app_private.products` (RLS: **ENABLED**)
7. `app_private.services` (RLS: **ENABLED**)
8. `app_private.inventory_movements` (RLS: **ENABLED**)
9. `app_private.sales` (RLS: **ENABLED**)
10. `app_private.sale_items` (RLS: **ENABLED**)
11. `app_private.invoices` (RLS: **ENABLED**)
12. `app_private.invoice_items` (RLS: **ENABLED**)
13. `app_private.payments` (RLS: **ENABLED**)
14. `app_private.expenses` (RLS: **ENABLED**)
15. `app_private.audit_events` (RLS: **ENABLED**)
16. `app_private.idempotency_records` (RLS: **ENABLED**)

In addition, 15 projection views (`projection_contacts`, `projection_expenses`, `projection_sales`, etc.) and public API schema definitions were verified.

---

## 4. HTTP Validation Changes

### Code Changes in `src/server/session.ts`
To permit local development over loopback HTTP while preserving ironclad production security, `src/server/session.ts` was enhanced with `isAllowedSupabaseOrigin` and `validateSupabaseConfig`:

```typescript
export function isAllowedSupabaseOrigin(urlStr: string, isProduction: boolean): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && !isProduction) {
      const hostname = parsed.hostname;
      return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

export function validateSupabaseConfig(
  url?: string,
  key?: string,
  nodeEnv: string = process.env.NODE_ENV || 'development'
): { url: string; key: string } {
  // A secret/service-role key is intentionally not an accepted configuration.
  if (!url || !key || !key.startsWith('sb_publishable_')) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  const isProd = nodeEnv === 'production';
  if (!isAllowedSupabaseOrigin(url, isProd)) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  return { url, key };
}
```

### Security Guarantees
1. **Loopback HTTP in Development Only:** `http://127.0.0.1`, `http://localhost`, and `http://[::1]` are accepted exclusively when `NODE_ENV !== 'production'`.
2. **External HTTP Rejected:** Any non-loopback HTTP endpoint (e.g. `http://api.supabase.example.com` or `http://192.168.1.10`) throws `TEMPORARY_FAILURE`.
3. **Strict Production Enforcement:** In production (`NODE_ENV === 'production'`), HTTPS is unconditionally required; loopback HTTP is explicitly rejected.
4. **Service-Role Key Rejection:** Keys without the `sb_publishable_` prefix (including `sb_secret_` or raw JWT service-role strings) are rejected at the boundary.

---

## 5. Unit Test Results

The suite in `tests/unit/boundaries.test.ts` was expanded with 5 dedicated tests verifying all edge cases of the configuration boundary:

```
✔ supabase config validation: dev loopback HTTP accepted (0.5144ms)
✔ supabase config validation: dev external HTTP rejected (0.402ms)
✔ supabase config validation: prod loopback HTTP rejected (0.5193ms)
✔ supabase config validation: prod HTTPS accepted (0.2756ms)
✔ supabase config validation: service-role keys rejected (0.4861ms)
```

**Full Unit Test Suite:**
- Total tests: **32** (27 existing + 5 new)
- Passed: **32**
- Failed: **0**
- Duration: 2.3s

---

## 6. Minimatch Security Remediation (`GHSA-g3hv-75wg-m249`)

### Advisory Details
- **Advisory:** `GHSA-g3hv-75wg-m249` (Potential denial of service via globparts amplification).
- **Vulnerable Range:** `>=7.0.0 <11.0.1` (moderate severity).
- **Origin:** Transitive dependency through `eslint 10.13.0` and `@typescript-eslint 8.72.0` (`@eslint/config-array` -> `minimatch 10.2.6`).

### Remediation Strategy
1. Configured top-level override in `package.json`:
   ```json
   "overrides": {
     "minimatch": "^11.0.9"
   }
   ```
2. Ran `pnpm install` which resolved and pinned all transitive instances of `minimatch` to version `11.0.9`.
3. Validated that `eslint` and `typescript-eslint` operate cleanly without API incompatibilities:
   - `pnpm run lint` exited with code 0 (0 errors, 0 warnings).
   - `pnpm run typecheck` exited with code 0.
   - `pnpm run build` completed successfully.
4. Ran `pnpm audit`:
   ```
   No known vulnerabilities found
   ```
   **Audit Exit Code: 0** (Completely clean).

---

## 7. Database Verification & RPC Reconciliation

### 27 Database Command RPCs vs 27 HTTP Command Endpoints
A detailed audit was conducted to reconcile the 27 database command RPCs in `bizpilot_api` with the registered HTTP commands in `src/server/http.ts`:

| Subsystem | DB RPC Name (`bizpilot_api`) | HTTP Route & Method | Status |
| :--- | :--- | :--- | :--- |
| **Workspace** | `create_business_workspace` | `POST /api/workspaces` | **Reconciled (1:1)** |
| **Workspace** | `update_business_settings` | `PATCH /api/businesses/:id/settings` | **Reconciled (1:1)** |
| **Workspace** | `configure_business_module` | `PATCH /api/businesses/:id/modules` | **Reconciled (1:1)** |
| **Workspace** | `update_business_membership` | `PATCH /api/businesses/:id/memberships` | **Reconciled (1:1)** |
| **Contacts** | `create_contact` | `POST /api/businesses/:id/contacts` | **Reconciled (1:1)** |
| **Contacts** | `update_contact` | `PATCH /api/businesses/:id/contacts/:contactId` | **Reconciled (1:1)** |
| **Contacts** | `archive_contact` | `DELETE /api/businesses/:id/contacts/:contactId` | **Reconciled (1:1)** |
| **Catalog** | `create_product` | `POST /api/businesses/:id/products` | **Reconciled (1:1)** |
| **Catalog** | `update_product` | `PATCH /api/businesses/:id/products/:productId` | **Reconciled (1:1)** |
| **Catalog** | `archive_product` | `DELETE /api/businesses/:id/products/:productId` | **Reconciled (1:1)** |
| **Catalog** | `create_service` | `POST /api/businesses/:id/services` | **Reconciled (1:1)** |
| **Catalog** | `update_service` | `PATCH /api/businesses/:id/services/:serviceId` | **Reconciled (1:1)** |
| **Catalog** | `archive_service` | `DELETE /api/businesses/:id/services/:serviceId` | **Reconciled (1:1)** |
| **Expenses** | `record_expense` | `POST /api/businesses/:id/expenses` | **Reconciled (1:1)** |
| **Expenses** | `update_expense` | `PATCH /api/businesses/:id/expenses/:expenseId` | **Reconciled (1:1)** |
| **Expenses** | `post_expense` | `POST /api/businesses/:id/expenses/:expenseId/post` | **Reconciled (1:1)** |
| **Expenses** | `reverse_expense` | `POST /api/businesses/:id/expenses/:expenseId/reverse` | **Reconciled (1:1)** |
| **Retail** | `post_retail_sale` | `POST /api/businesses/:id/sales` | **Reconciled (1:1)** |
| **Retail** | `void_retail_sale` | `POST /api/businesses/:id/sales/:saleId/void` | **Reconciled (1:1)** |
| **Retail** | `opening_inventory` | `POST /api/businesses/:id/inventory/opening` | **Reconciled (1:1)** |
| **Retail** | `adjust_inventory` | `POST /api/businesses/:id/inventory/adjust` | **Reconciled (1:1)** |
| **Billing** | `create_invoice_draft` | `POST /api/businesses/:id/invoices` | **Reconciled (1:1)** |
| **Billing** | `update_invoice_draft` | `PATCH /api/businesses/:id/invoices/:invoiceId` | **Reconciled (1:1)** |
| **Billing** | `issue_invoice` | `POST /api/businesses/:id/invoices/:invoiceId/issue` | **Reconciled (1:1)** |
| **Billing** | `void_invoice` | `POST /api/businesses/:id/invoices/:invoiceId/void` | **Reconciled (1:1)** |
| **Billing** | `record_payment` | `POST /api/businesses/:id/payments` | **Reconciled (1:1)** |
| **Billing** | `reverse_payment` | `POST /api/businesses/:id/payments/:paymentId/reverse` | **Reconciled (1:1)** |

**Finding:** The 25 commands mentioned in earlier documentation referred to the business operations excluding inventory opening/adjustment commands. In the current implementation, all **27 command RPCs** are matched 1:1 by registered HTTP command routes.

### Read RPCs in `bizpilot_api`
1. `list_workspaces` — Lists businesses where actor has active membership.
2. `read_records` — Projection reading for business resources.
3. `projection_rows` — Raw projection querying for allowed modules.
4. `resolve_context` — Resolves actor tenancy, active role, and enabled modules.

---

## 8. Service Health Status

Live diagnostic requests verified that all loopback services respond correctly:
- **PostgREST Root (`http://127.0.0.1:54321/rest/v1/`):** HTTP 200 OK.
- **Supabase Studio (`http://127.0.0.1:54323`):** HTTP 200 OK.
- **Supabase Auth Health (`http://127.0.0.1:54321/auth/v1/health`):** HTTP 200 OK.
- **PostgreSQL Connection (`127.0.0.1:54322`):** Accepting connections; all tables and functions responsive.
- **Next.js Smoke Test (`scripts/smoke-server.mjs`):** PASS (6 live local HTTP authentication checks; no provider contacted).

---

## 9. Security Guardrails Observed

- **No Production Access:** Zero connections to remote or hosted Supabase instances.
- **No Credentials Exposed:** All secrets in reports and templates use sanitized placeholders.
- **Preserved Migrations:** Strictly zero edits made to `supabase/migrations/*.sql`.
- **Untracked Local Config:** `.env.local` remains uncommitted and untracked. Only `.env.local.template` was created.
- **Bounded Scope:** No new product features, no schema modifications, no unapproved packages installed.

---

## 10. Local Environment Template (`.env.local.template`)

Created `.env.local.template` with the following structure:

```bash
# Browser-safe client variables (prefixed with NEXT_PUBLIC_)
NEXT_PUBLIC_BIZPILOT_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH

# Server-only environment variables (never bundled to browser)
BIZPILOT_SUPABASE_URL=http://127.0.0.1:54321
BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH
BIZPILOT_CURSOR_SECRET=local-dev-cursor-secret-at-least-32-chars-long-123456
NEXT_TELEMETRY_DISABLED=1
```

---

## 11. Next Recommended Steps for Authenticated E2E Testing

1. **User Provisioning:** Create a synthetic test user in local Supabase Auth via GoTrue API or Supabase Studio (`http://127.0.0.1:54323`).
2. **Local Environment Activation:** Copy `.env.local.template` to `.env.local`.
3. **First End-to-End Workflow Execution:**
   - Sign in via `/login`.
   - Create the initial workspace via `/workspaces/new`.
   - Configure modules in `/settings`.
   - Execute the first real transactional workflow (e.g. record an expense or post a sale).
4. **Integration Test Suite Execution:** Run `pnpm run test:smoke` and integration tests against the live local database.
