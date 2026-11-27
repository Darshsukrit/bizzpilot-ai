# MVP Implementation Backlog — BizPilot AI

**Generated:** 2026-11-18  
**Scope:** Phase 0 (Baseline) + Phase 1 (Frontend Architecture)  
**Sources:** `MVP_EXECUTION_BASELINE.md`, `MVP_FRONTEND_ARCHITECTURE.md`, `docs/`

---

## How to Read This Backlog

Each item has: **ID**, **Priority** (P0=blocker, P1=high, P2=medium), **Title**, **Description**, **Dependencies**, **Acceptance Criteria**, **Estimated Effort** (human team / Claude Code).

Priority order: Fix P0 blockers first (they prevent all other work), then P1 infrastructure, then feature pages in vertical slices.

---

## Phase 0 — Baseline (P0 Blockers First)

### P0-01: Create Next.js API route entry point
**Priority:** P0 (blocker)  
**Description:** The project has no `src/app/` or `pages/` directory, so `pnpm build` and `pnpm run typecheck` fail. Create `src/app/api/[...segments]/route.ts` that bridges Next.js Request/Response to `createHandler` from `src/server/http.ts`.  
**Dependencies:** None  
**Acceptance Criteria:**
- `src/app/api/[...segments]/route.ts` exists and exports GET/POST/PATCH handlers
- Each handler calls `createHandler({ authenticate, cursorSecret, denial })`
- `authenticate` wraps `src/server/session.ts`'s `authenticate`
- `cursorSecret` returns `process.env.BIZPILOT_CURSOR_SECRET` (validates >= 32 chars)
- `denial` calls `buildSecurityDenialEvent` with request context
- `pnpm run typecheck` passes (exit code 0)
- `pnpm build` passes (exit code 0)
**Estimated:** Human: ~2 hours / Claude: ~15 min

### P0-02: Add next.config.ts
**Priority:** P0 (blocker)  
**Description:** Next.js requires configuration for `outputFileTracingRoot` and to suppress the home-directory package-lock warning.  
**Dependencies:** P0-01  
**Acceptance Criteria:**
- `next.config.ts` exists at project root
- `outputFileTracingRoot` set to project directory
- `pnpm build` completes without the package-lock warning
**Estimated:** Human: ~30 min / Claude: ~5 min

### P0-03: Add .env.example
**Priority:** P0 (blocker)  
**Description:** No environment variable template exists. Required for local development and CI.  
**Dependencies:** None  
**Acceptance Criteria:**
- `.env.example` exists with `BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, `BIZPILOT_CURSOR_SECRET`, `NEXT_TELEMETRY_DISABLED=1`
- `.gitignore` includes `.env.local`, `.env.development.local`, etc.
**Estimated:** Human: ~30 min / Claude: ~5 min

### P0-04: Fix typecheck failures
**Priority:** P0 (blocker)  
**Description:** After P0-01 and P0-02, re-run `pnpm run typecheck` and fix any remaining TypeScript errors.  
**Dependencies:** P0-01, P0-02  
**Acceptance Criteria:**
- `pnpm run typecheck` exits with code 0
- No errors in `src/` or `tests/`
**Estimated:** Human: ~1 hour / Claude: ~10 min

### P0-05: Run smoke tests
**Priority:** P0 (blocker)  
**Description:** Verify the live HTTP handler returns 401 UNAUTHENTICATED on all 6 routes with no-store cache headers.  
**Dependencies:** P0-01, P0-02, P0-04 (build must pass first)  
**Acceptance Criteria:**
- `pnpm run test:smoke` passes: 6/6 live HTTP checks return 401 with `UNAUTHENTICATED`
- All responses have `cache-control: no-store`
- All responses include valid `requestId` UUID
**Estimated:** Human: ~30 min / Claude: ~5 min

---

## Phase 1 — Frontend Infrastructure (P1)

### P1-01: Install UI stack (Tailwind + shadcn/ui)
**Priority:** P1  
**Description:** AGENTS.md locks Tailwind CSS and shadcn/ui. Not yet installed.  
**Dependencies:** P0-04 (typecheck passing)  
**Acceptance Criteria:**
- `tailwindcss`, `postcss`, `autoprefixer` installed
- `tailwind.config.ts` and `postcss.config.mjs` exist
- `shadcn/ui` components initialize without errors
- `pnpm run lint` passes
**Estimated:** Human: ~2 hours / Claude: ~10 min

### P1-02: API client layer (`src/lib/api.ts`)
**Priority:** P1  
**Description:** Fetch wrapper with Supabase JWT auth header, idempotency key support, error parsing, and request ID tracking.  
**Dependencies:** P0-01  
**Acceptance Criteria:**
- `bizpilotFetch(path, {method, body, idempotencyKey})` function exists
- Includes `Authorization: Bearer <jwt>` from Supabase session
- Includes `Idempotency-Key` on POST/PATCH
- Parses error responses into `{ code, message, requestId }`
- Throws on non-2xx with structured error
**Estimated:** Human: ~2 hours / Claude: ~15 min

### P1-03: Client-side contracts (`src/lib/contracts.ts`)
**Priority:** P1  
**Description:** Mirror `src/shared/contracts.ts` Zod schemas for client-side validation before sending to API.  
**Dependencies:** P1-02  
**Acceptance Criteria:**
- `money`, `positiveMoney`, `date`, `label`, `expectedVersion` schemas exported
- Client validation catches invalid input before API call
- Server and client schemas produce identical validation results for same inputs
**Estimated:** Human: ~1 hour / Claude: ~10 min

### P1-04: Money utilities (`src/lib/money.ts`)
**Priority:** P1  
**Description:** Decimal string helpers. No JavaScript floating point for authoritative money.  
**Dependencies:** P1-03  
**Acceptance Criteria:**
- `formatInr(decimalString)` → formatted INR string for display only
- `parseMoney(input)` → validated decimal string or null
- No `parseFloat`, `Number()`, or `*` on money values for calculations
**Estimated:** Human: ~1 hour / Claude: ~5 min

### P1-05: Supabase browser client (`supabase/client.ts`)
**Priority:** P1  
**Description:** Browser Supabase client using publishable key only. No service-role key in client bundle.  
**Dependencies:** P0-03 (env vars)  
**Acceptance Criteria:**
- Client created with `BIZPILOT_SUPABASE_URL` and `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`
- `auth.getSession()` returns session or null
- No `service_role` key referenced anywhere in client code
**Estimated:** Human: ~1 hour / Claude: ~5 min

### P1-06: Auth hooks (`src/hooks/useAuth.ts`, `src/hooks/useWorkspace.ts`, `src/hooks/useRole.ts`)
**Priority:** P1  
**Description:** React hooks for session, workspace context, and role-based access.  
**Dependencies:** P1-05  
**Acceptance Criteria:**
- `useAuth()` returns `{ user, session, loading, signOut }`
- `useWorkspace(businessId)` resolves workspace context from server
- `useRole()` returns `'owner' | 'admin' | 'member' | null`
- Components re-render on session change
**Estimated:** Human: ~3 hours / Claude: ~20 min

### P1-07: Shared UI components
**Priority:** P1  
**Description:** Reusable components: money input, date input, cursor pagination, role badge, module badge, audit log.  
**Dependencies:** P1-01, P1-04  
**Acceptance Criteria:**
- `money-input.tsx`: accepts decimal string, validates against `money` schema, formats INR for display
- `date-input.tsx`: ISO YYYY-MM-DD input with validation
- `cursor-pagination.tsx`: manages cursor state, resets on filter change, handles INVALID_CURSOR
- `role-badge.tsx`: displays Owner/Admin/Member with appropriate styling
- `module-badge.tsx`: displays enabled/disabled module status
- `audit-log.tsx`: read-only table of audit events (owner/admin only)
**Estimated:** Human: ~4 hours / Claude: ~30 min

---

## Phase 1 — Feature Pages (P1/P2)

### P1-08: Workspace layout & navigation
**Priority:** P1  
**Description:** Root layout with sidebar, business context switcher, and workspace-scoped routes.  
**Dependencies:** P1-06  
**Acceptance Criteria:**
- Sidebar shows current business name and module status
- Workspace switcher lists user's businesses
- Navigation highlights active section
- Unauthenticated users redirected to login
**Estimated:** Human: ~3 hours / Claude: ~20 min

### P1-09: Dashboard page
**Priority:** P1  
**Description:** Read-only summary dashboard, module-aware (shows retail or service widgets based on enabled modules).  
**Dependencies:** P1-08, P1-02  
**Acceptance Criteria:**
- Displays business name, template, status
- Shows module-enabled widgets (retail: low stock, recent sales; service: outstanding invoices, recent payments)
- Data fetched via `read_records` RPC
- No cost/margin data shown to Member role
**Estimated:** Human: ~4 hours / Claude: ~30 min

### P1-10: Contacts management (CRUD)
**Priority:** P1  
**Description:** Create, read, update, archive contacts with 1-3 roles (customer/supplier/client).  
**Dependencies:** P1-08, P1-02, P1-07  
**Acceptance Criteria:**
- Contact list with search, status filter, role filter
- Create contact with validated name, roles, email, phone, address
- Edit contact with optimistic version (expectedVersion)
- Archive contact with optional reason
- Member can read all contacts (module-enabled)
**Estimated:** Human: ~4 hours / Claude: ~30 min

### P1-11: Expense management
**Priority:** P1  
**Description:** Record, view, post, reverse expenses. Member sees own expenses only; Admin sees all.  
**Dependencies:** P1-08, P1-02, P1-07  
**Acceptance Criteria:**
- Expense list with member filter (admin) or self-filter (member)
- Create expense with amount, category, occurredOn, description, contactId
- Member can create own expenses; cannot edit others'
- Admin can post/edit/reverse expenses
- Cost/margin fields hidden from Member
**Estimated:** Human: ~5 hours / Claude: ~30 min

### P1-12: Retail vertical (products + sales + inventory)
**Priority:** P1 (if retail template) / P2 (if service-first)  
**Description:** Product catalog, POS sales entry, stock movements, void sale.  
**Dependencies:** P1-08, P1-02, P1-07, retail module enabled  
**Acceptance Criteria:**
- Product list with name, SKU, unitPrice, stockOnHand, minimumStock
- Create product with validation (admin only)
- POS sale entry with multiple line items, quantity, discount
- Stock validation: cannot sell more than available
- Void sale creates compensating stock movement (admin only)
- Member cannot create products or adjust stock
**Estimated:** Human: ~6 hours / Claude: ~40 min

### P1-13: Service vertical (services + invoices + payments)
**Priority:** P1 (if service-first) / P2 (if retail-first)  
**Description:** Service catalog, invoice drafts/issue, payments, void invoice.  
**Dependencies:** P1-08, P1-02, P1-07, service module enabled  
**Acceptance Criteria:**
- Service list with name, description, unitPrice, unitCost (owner/admin only for cost)
- Create service (admin only)
- Invoice draft with line items, dueDate, notes
- Issue invoice generates invoice number and client snapshot
- Record payment with amount, method, reference
- Overpayment rejected (amount > outstanding)
- Void invoice (admin only, only if no payments)
- Immutable issued snapshots (contact/service edits don't change issued invoice)
**Estimated:** Human: ~6 hours / Claude: ~40 min

### P1-14: Settings & module configuration
**Priority:** P1  
**Description:** Business settings (timezone, currency, preferences) and module toggles.  
**Dependencies:** P1-08, P1-02  
**Acceptance Criteria:**
- Settings page: timezone (validated), currency (INR only), preferences JSON
- Module configuration: enable/disable contacts, expenses, retail, service
- Owner can change timezone/currency; Admin cannot
- Optimistic version conflict handling (CONFLICT → show "modified by another user")
**Estimated:** Human: ~3 hours / Claude: ~20 min

### P1-15: Membership management
**Priority:** P1  
**Description:** Owner-only: add/remove members, change roles (admin/member), activate/deactivate.  
**Dependencies:** P1-08, P1-02  
**Acceptance Criteria:**
- Membership list showing all members with roles and status
- Owner can add member (email → invite flow or direct UUID)
- Owner can change role (admin/member) and status (active/inactive)
- Cannot demote self or change owner role
- Version conflict handling
**Estimated:** Human: ~3 hours / Claude: ~20 min

### P1-16: Audit log
**Priority:** P2  
**Description:** Read-only audit events table (owner/admin only).  
**Dependencies:** P1-08, P1-02  
**Acceptance Criteria:**
- Table of audit events: action, objectType, objectId, outcome, actor, timestamp
- Owner/Admin can view; Member gets 403 FORBIDDEN
- No sensitive payloads displayed (descriptions, reasons, references excluded)
- Paginated with cursor
**Estimated:** Human: ~2 hours / Claude: ~15 min

---

## Phase 1 — Verification (P1)

### P1-17: Lint and typecheck
**Priority:** P1  
**Description:** Ensure all new frontend code passes lint and typecheck.  
**Dependencies:** All P1 items  
**Acceptance Criteria:**
- `pnpm run lint` exits 0
- `pnpm run typecheck` exits 0
**Estimated:** Human: ~30 min / Claude: ~5 min

### P1-18: Build and smoke
**Priority:** P1  
**Description:** Full Next.js build and smoke test.  
**Dependencies:** P1-17  
**Acceptance Criteria:**
- `pnpm build` exits 0
- `pnpm run test:smoke` passes 6/6
**Estimated:** Human: ~30 min / Claude: ~5 min

---

## Critical Path Summary

```
P0-01 (route.ts) → P0-02 (next.config) → P0-04 (typecheck) → P0-05 (smoke)
                                              ↓
                                    P1-01 (UI stack) → P1-02 (API client)
                                                          ↓
                                                  P1-06 (auth hooks) → P1-08 (layout)
                                                                       ↓
                                                           Feature pages (P1-09 to P1-16)
                                                                       ↓
                                                           P1-17 (lint/typecheck) → P1-18 (build/smoke)
```

**Estimated total:** Human: ~2-3 weeks / Claude Code: ~4-6 hours (across multiple sessions)

---

## Open Decisions Needed

1. **State management library:** React Query/SWR vs. plain fetch + useState — needed before building data-heavy pages (P1-09+)
2. **Form library:** React Hook Form + Zod resolver vs. controlled components — needed before P1-10+
3. **Auth persistence:** Cookie-based Next.js middleware vs. Supabase client-side auth — impacts P1-05/P1-06
4. **Deployment target:** Vercel vs. self-hosted (O-04 still open) — impacts infrastructure, not frontend code
5. **Template-first vertical:** Service-first (recommended per D-010) or retail-first — determines P1-12 vs P1-13 order