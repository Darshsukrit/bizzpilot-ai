# MVP Frontend Architecture — BizPilot AI

**Generated:** 2026-11-18  
**Scope:** Phase 1 — Frontend Architecture (architecture/design only, no implementation)  
**Backend source:** `src/server/http.ts`, `src/shared/contracts.ts`, `src/modules/*/public.ts`  
**Target stack:** Next.js App Router, React 19.3.1, TypeScript 5.9.3, Tailwind CSS, shadcn/ui, Recharts (per AGENTS.md locked direction)

---

## 1. Architecture Principles

Per AGENTS.md locked direction:
- Keep UI thin. Entry points validate with Zod, call public module services, return minimal typed DTOs.
- Server-only modules must not enter client bundles.
- Modules expose public interfaces; do not import another module's repositories/internal implementation.
- Strict TypeScript; bounded arrays/strings/pagination; explicit error unions and timeouts.
- Never trust client tenant IDs — resolve membership and role in the server DAL.
- Monetary values are exact decimals; API money is a decimal string. Never calculate authoritative money with JavaScript floating point.

---

## 2. Next.js Entry Point (P0 Blocker)

### Problem
The project has `next` 16.4.3 as a dependency and a `build` script (`next build --webpack`), but **no `src/app/` or `pages/` directory exists**. The API handler lives at `src/server/http.ts` as a standalone HTTP handler, not wired into Next.js.

### Required Fix (P0)
Create `src/app/api/[...segments]/route.ts` that bridges Next.js Request/Response to `createHandler`:

```ts
// src/app/api/[...segments]/route.ts
import { createHandler } from '../../../server/http';
import { authenticate } from '../../../server/session';
import { buildSecurityDenialEvent } from '../../../server/security-events';

const cursorSecret = () => {
  const s = process.env.BIZPILOT_CURSOR_SECRET;
  if (!s || s.length < 32) throw new Error('BIZPILOT_CURSOR_SECRET must be >= 32 chars');
  return s;
};

export const GET = createHandler({
  authenticate: (request) => authenticate(request),
  cursorSecret,
  denial: (event) => buildSecurityDenialEvent(request, event.requestId, event),
});

export const POST = createHandler({ ...same deps... });
export const PATCH = createHandler({ ...same deps... });
```

The handler's `Dependencies` interface:
- `authenticate: (request: Request) => Promise<Session>` — wraps `src/server/session.ts`
- `cursorSecret: () => string` — returns `BIZPILOT_CURSOR_SECRET` env var (>= 32 chars)
- `denial: (event: SecurityDenialEvent) => void` — emits structured denial event

Also required: `.env.local` template with `BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, `BIZPILOT_CURSOR_SECRET`, `NEXT_TELEMETRY_DISABLED=1`.

---

## 3. Route Mapping — Backend to Frontend

### 3.1 Public read endpoints (GET)

| Route Pattern | Resource | Module Gate | Roles | Frontend Page |
|--------------|----------|-------------|-------|---------------|
| `/api/workspaces` | workspaces | none | all | Workspace selector, onboarding |
| `/api/businesses/:businessId/contacts` | contacts | contacts | all | Contacts list |
| `/api/businesses/:businessId/contacts/:id` | contacts | contacts | all | Contact detail |
| `/api/businesses/:businessId/products` | products | retail | all | Product catalog (retail) |
| `/api/businesses/:businessId/products/:id` | products | retail | all | Product detail |
| `/api/businesses/:businessId/services` | services | service | all | Service catalog (service) |
| `/api/businesses/:businessId/services/:id` | services | service | all | Service detail |
| `/api/businesses/:businessId/expenses` | expenses | expenses | all (own) / admin (all) | Expense list |
| `/api/businesses/:businessId/expenses/:id` | expenses | expenses | all (own) / admin (all) | Expense detail |
| `/api/businesses/:businessId/sales` | sales | retail | all | Sales list (retail) |
| `/api/businesses/:businessId/sales/:id` | sales | retail | all | Sale detail (retail) |
| `/api/businesses/:businessId/inventory-movements` | inventory_movements | retail | all | Stock movement log |
| `/api/businesses/:businessId/invoices` | invoices | service | all | Invoice list |
| `/api/businesses/:businessId/invoices/:id` | invoices | service | all | Invoice detail |
| `/api/businesses/:businessId/payments` | payments | service | all | Payment list |
| `/api/businesses/:businessId/payments/:id` | payments | service | all | Payment detail |
| `/api/businesses/:businessId/settings` | settings | none | admin/owner | Business settings |
| `/api/businesses/:businessId/modules` | modules | none | admin/owner | Module configuration |
| `/api/businesses/:businessId/memberships` | memberships | none | all (own) / owner (all) | Team management |
| `/api/businesses/:businessId/audit-events` | audit_events | none | owner/admin | Audit log |

### 3.2 Command endpoints (POST/PATCH)

| Route | Method | RPC | Module | Roles | Frontend Action |
|-------|--------|-----|--------|-------|-----------------|
| `/api/workspaces` | POST | create_business_workspace | workspace | all | Create business |
| `/api/businesses/:id/settings` | PATCH | update_business_settings | workspace | admin/owner | Edit settings |
| `/api/businesses/:id/modules/:moduleKey` | PATCH | configure_business_module | workspace | admin/owner | Toggle module |
| `/api/businesses/:id/memberships/:id` | PATCH | update_business_membership | workspace | owner | Manage member |
| `/api/businesses/:id/contacts` | POST | create_contact | contacts | all | New contact |
| `/api/businesses/:id/contacts/:id` | PATCH | update_contact | contacts | all | Edit contact |
| `/api/businesses/:id/contacts/:id/archive` | POST | archive_contact | contacts | all | Archive contact |
| `/api/businesses/:id/products` | POST | create_product | catalog | admin | New product |
| `/api/businesses/:id/products/:id` | PATCH | update_product | catalog | admin | Edit product |
| `/api/businesses/:id/products/:id/archive` | POST | archive_product | catalog | admin | Archive product |
| `/api/businesses/:id/services` | POST | create_service | catalog | admin | New service |
| `/api/businesses/:id/services/:id` | PATCH | update_service | catalog | admin | Edit service |
| `/api/businesses/:id/services/:id/archive` | POST | archive_service | catalog | admin | Archive service |
| `/api/businesses/:id/expenses` | POST | record_expense | expenses | all | New expense |
| `/api/businesses/:id/expenses/:id` | PATCH | update_expense | expenses | admin | Edit draft expense |
| `/api/businesses/:id/expenses/:id/post` | POST | post_expense | expenses | admin | Post expense |
| `/api/businesses/:id/expenses/:id/reverse` | POST | reverse_expense | expenses | admin | Reverse expense |
| `/api/businesses/:id/sales` | POST | post_retail_sale | retail | all | Record sale |
| `/api/businesses/:id/sales/:id/void` | POST | void_retail_sale | retail | admin | Void sale |
| `/api/businesses/:id/products/:id/opening-balance` | POST | opening_inventory | retail | admin | Set opening stock |
| `/api/businesses/:id/products/:id/adjustments` | POST | adjust_inventory | retail | admin | Adjust stock |
| `/api/businesses/:id/invoices` | POST | create_invoice_draft | service | all | New invoice draft |
| `/api/businesses/:id/invoices/:id` | PATCH | update_invoice_draft | service | all | Edit invoice draft |
| `/api/businesses/:id/invoices/:id/issue` | POST | issue_invoice | service | all | Issue invoice |
| `/api/businesses/:id/invoices/:id/void` | POST | void_invoice | service | admin | Void invoice |
| `/api/businesses/:id/invoices/:id/payments` | POST | record_payment | service | all | Record payment |
| `/api/businesses/:id/payments/:id/reverse` | POST | reverse_payment | service | admin | Reverse payment |

---

## 4. Frontend Directory Structure (Proposed)

```
src/app/
  layout.tsx              # Root layout with auth provider, error boundary
  page.tsx                # Landing / workspace selector
  (workspace)/
    layout.tsx            # Workspace-scoped layout (sidebar, business context)
    page.tsx              # Dashboard (read-only summary)
    settings/
      page.tsx            # Business settings (owner/admin)
      modules/
        page.tsx          # Module configuration (owner/admin)
    members/
      page.tsx            # Membership management (owner)
    contacts/
      page.tsx            # Contacts list
      [id]/
        page.tsx          # Contact detail
    (retail)/
      products/
        page.tsx          # Product catalog
        [id]/
          page.tsx        # Product detail
      sales/
        page.tsx          # Sales list
        new/
          page.tsx        # New sale (POS)
        [id]/
          page.tsx        # Sale detail
      inventory/
        page.tsx          # Stock movements
    (service)/
      services/
        page.tsx          # Service catalog
      invoices/
        page.tsx          # Invoice list
        new/
          page.tsx        # New invoice draft
        [id]/
          page.tsx        # Invoice detail
      payments/
        page.tsx          # Payment list
    expenses/
      page.tsx            # Expense list
      new/
        page.tsx          # New expense
api/
  [...segments]/
    route.ts              # HTTP handler bridge (P0 blocker fix)
src/lib/
  api.ts                  # Fetch wrapper with auth header, idempotency key, error parsing
  contracts.ts            # Client-side Zod schemas mirroring shared/contracts.ts
  money.ts                # Decimal string helpers (no float math)
  cursor.ts               # Client cursor encode/decode helpers
supabase/
  client.ts               # Browser Supabase client (auth only, no service role)
src/components/
  ui/                     # shadcn/ui primitives
  money-input.tsx         # Decimal string input (NUMERIC(19,2))
  date-input.tsx          # ISO date input (YYYY-MM-DD)
  cursor-pagination.tsx   # Reusable paginated list with HMAC cursor
  role-badge.tsx          # Owner/Admin/Member badge
  module-badge.tsx        # Module enabled/disabled badge
  audit-log.tsx           # Read-only audit event table
src/hooks/
  useApi.ts               # SWR/React Query wrapper for typed API calls
  useWorkspace.ts         # Workspace context from URL/businessId
  useRole.ts              # Current user role within workspace
```

---

## 5. API Client Layer

### 5.1 Fetch wrapper (`src/lib/api.ts`)

```ts
export async function bizpilotFetch(
  path: string,
  { method = 'GET', body, idempotencyKey }: { method?: 'GET'|'POST'|'PATCH'; body?: unknown; idempotencyKey?: string }
): Promise<{ ok: boolean; data?: unknown; error?: { code: string; message: string }; requestId: string }> {
  const headers: Record<string,string> = { 'Cache-Control': 'no-store' };
  if (body) { headers['Content-Type'] = 'application/json'; }
  if (idempotencyKey) { headers['Idempotency-Key'] = idempotencyKey; }
  
  const response = await fetch(`/api/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  });
  
  const json = await response.json();
  return {
    ok: response.ok,
    ...(json.data !== undefined ? { data: json.data } : {}),
    ...(json.error ? { error: json.error } : {}),
    requestId: json.requestId ?? '',
  };
}
```

Key behaviors:
- Every request includes `Authorization: Bearer <supabase-jwt>` (from browser Supabase client auth)
- `Idempotency-Key: <UUID>` on all POST/PATCH writes (client generates, stores for replay)
- Error responses parsed for `code` → mapped to user-facing messages
- `Cache-Control: no-store` on all responses (matches server headers)
- No raw SQL errors or diagnostics surfaced to client

### 5.2 Client-side contracts

Mirror `src/shared/contracts.ts` Zod schemas for client-side validation before sending:
- `money` — decimal string, no float
- `date` — ISO YYYY-MM-DD
- `positiveMoney` — > 0
- `label` — 1-200 chars
- `expectedVersion` — optimistic concurrency

---

## 6. Authentication Integration

### Flow
1. Browser Supabase client (`@supabase/supabase-js` 2.118.0) manages session via cookies
2. On each API request, extract JWT from Supabase session, send as `Authorization: Bearer <token>`
3. Server `session.ts` calls `supabase.auth.getUser(token)` → returns `userId`, `emailVerified`
4. Server `resolve_context` RPC returns role + enabled modules from `bizpilot_api`

### Constraints
- **No service-role key in browser** — only publishable key (`sb_publishable_...`)
- **No server-side service-role bypass** — all reads go through RLS-protected views
- **Session required at every protected entry point** — 401 on missing/invalid token
- **Email verified check** — required for workspace creation

---

## 7. Money Handling (Frontend)

### Rule
Never calculate authoritative money with JavaScript floating point. All monetary values arrive and depart as decimal strings (NUMERIC(19,2)).

### Patterns
- **Display**: Parse decimal string → format with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })` for display only
- **Input**: `money-input.tsx` accepts decimal string, validates against Zod `money` schema before send
- **Totals**: Sum on server (database `SUM`), never in frontend. Frontend displays server-computed `subtotal`, `discount`, `total`, `paid`, `outstanding`
- **Line items**: `quantity * unit_price - discount` computed server-side; frontend displays pre-computed `line_total`

---

## 8. Pagination & Cursors

### Pattern
- Server returns `nextCursor` (HMAC-signed, 24h expiry, filter-fingerprint bound)
- Client passes `cursor` back on next page request
- If filter changes, cursor is invalid → server returns 400 `INVALID_CURSOR` → client resets to page 1
- Limit: 1-100 items per page, default 25

### Component: `cursor-pagination.tsx`
Reusable hook that manages `cursor` state, detects filter changes, resets pagination on filter change.

---

## 9. Role-Based UI Behavior

### Member
- Can see: own expenses, contacts, products/services (public cost only), sales, invoices, payments
- Cannot see: `unit_cost`, `margin` fields (excluded from projections)
- Cannot: create products/services, adjust stock, void sales, reverse payments, update settings, manage memberships
- UI: Hide/Disable admin-only actions; expense list filtered to `submittedBy = me`

### Admin
- Can see: all business data except sensitive cost fields on products (unless owner)
- Can: create/edit/archive products/services, post expenses, record payments
- Cannot: change timezone/currency (owner-only), manage memberships (owner-only), view audit events (owner-only)

### Owner
- Can see: everything including cost/margin
- Can: all admin actions + settings timezone/currency, membership management, audit events

---

## 10. Error Handling Strategy

| Server Code | HTTP Status | Frontend Behavior |
|-------------|-------------|-------------------|
| `UNAUTHENTICATED` | 401 | Redirect to login, clear session |
| `FORBIDDEN` | 403 | Show "Not authorized" message, hide action |
| `NOT_FOUND` | 404 | Show "Not found" or 404 page |
| `MODULE_DISABLED` | 403 | Show "Module not enabled" message |
| `VALIDATION_ERROR` | 400 | Show field-level validation errors |
| `INVALID_CURSOR` | 400 | Reset pagination to page 1 |
| `CONFLICT` | 409 | Show "Record was modified by another user" (optimistic lock) |
| `IDEMPOTENCY_KEY_REUSE` | 409 | Show "Duplicate request detected" |
| `IDEMPOTENCY_EXPIRED` | 409 | Show "Request expired, please retry" |
| `COMMAND_IN_PROGRESS` | 409 | Show "Request in progress, please wait" + Retry-After |
| `INSUFFICIENT_STOCK` | 422 | Show "Insufficient stock available" |
| `INVALID_DISCOUNT` | 422 | Show "Discount exceeds line total" |
| `OVERPAYMENT` | 422 | Show "Payment exceeds outstanding balance" |
| `INVALID_DUE_DATE` | 422 | Show "Due date must be in the future" |
| `IMMUTABLE_RECORD` | 409 | Show "Posted records cannot be modified" |
| `TEMPORARY_FAILURE` | 503 | Show "Temporary error, please retry" |
| `TOO_LARGE` | 413 | Show "Request body too large" |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Show "Invalid content type" |

All error responses include `requestId` for support correlation. No raw database diagnostics surfaced.

---

## 11. Phase 1 Deliverables Checklist

### P0 — Blocker (must fix before any frontend work)
- [ ] Create `src/app/api/[...segments]/route.ts` bridging to `createHandler`
- [ ] Add `.env.example` with `BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, `BIZPILOT_CURSOR_SECRET`
- [ ] Add `next.config.ts` (minimal, with `outputFileTracingRoot`)
- [ ] Verify `pnpm run typecheck` and `pnpm build` pass

### P1 — Core infrastructure
- [ ] `src/lib/api.ts` — fetch wrapper with auth, idempotency, error parsing
- [ ] `src/lib/contracts.ts` — client Zod schemas (money, date, label, expectedVersion)
- [ ] `src/lib/money.ts` — decimal string helpers
- [ ] `src/hooks/useApi.ts` — typed API call hook
- [ ] `src/hooks/useWorkspace.ts` — workspace context
- [ ] `src/hooks/useRole.ts` — role-based access hook
- [ ] `supabase/client.ts` — browser Supabase auth client

### P1 — UI components
- [ ] `src/components/ui/` — shadcn/ui primitives (button, input, dialog, table, badge, etc.)
- [ ] `src/components/money-input.tsx` — decimal input
- [ ] `src/components/date-input.tsx` — ISO date input
- [ ] `src/components/cursor-pagination.tsx` — paginated list
- [ ] `src/components/role-badge.tsx`, `module-badge.tsx`
- [ ] `src/components/audit-log.tsx`

### P1 — Pages (workspace-scoped)
- [ ] Dashboard (read-only summary, module-aware)
- [ ] Contacts list + detail
- [ ] Expenses list + new (member sees own only)
- [ ] Retail: Products catalog + sales + inventory (if retail module enabled)
- [ ] Service: Services catalog + invoices + payments (if service module enabled)
- [ ] Settings (owner/admin) — timezone, preferences, module toggles
- [ ] Memberships (owner) — add/remove members, role changes
- [ ] Audit log (owner/admin)

### P1 — Verification
- [ ] `pnpm run lint` passes
- [ ] `pnpm run typecheck` passes
- [ ] `pnpm build` passes
- [ ] `pnpm run test:smoke` passes (6 live HTTP 401 checks)

---

## 12. Dependencies & Ordering

```
1. Fix Next.js entry point (P0 blocker) → enables build/typecheck/smoke
2. API client layer (api.ts, contracts.ts, money.ts, cursor.ts)
3. Supabase browser client + auth hook
4. Shared UI components (money-input, date-input, pagination, badges)
5. Workspace-scoped pages (dashboard, settings, contacts)
6. Module-specific pages (retail OR service first, then both)
7. Expense management (shared across both templates)
8. Audit log + membership management (owner-only)
```

**Recommended first vertical:** Service template (invoices + payments + contacts + expenses) — simpler than retail (no stock/inventory complexity), matches product strategy recommendation (D-010).

---

## 13. Open Questions

1. **State management:** React Query/SWR vs. plain fetch + useState? Decision needed before building data-heavy pages.
2. **CSS framework:** Tailwind CSS + shadcn/ui per AGENTS.md, but not yet installed.
3. **Form library:** React Hook Form + Zod resolver recommended but not decided.
4. **Deployment target:** Vercel vs. self-hosted — O-04 hosting approval still open.
5. **Auth persistence:** Cookie-based (Next.js middleware) vs. Supabase client-side auth — needs confirmation with `session.ts` JWT flow.