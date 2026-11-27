# MVP Execution Baseline — BizPilot AI

**Generated:** 2026-11-18  
**Scope:** Phase 0 (Baseline) + Phase 1 (Frontend Architecture) audit/architecture only — no implementation  
**Source of truth:** `docs/` (20 Markdown files), `src/`, `supabase/migrations/`, `tests/`, `scripts/`

---

## 1. Project Context

BizPilot AI is a Next.js App Router modular monolith SaaS for small-business decision support. Two templates: **retail** and **service**. 16 core entities under Phase 1A authorization (O-01 approved October 24, 2026). Stack: Next.js 16.4.3, React 19.3.1, TypeScript 5.9.3, Zod 4.6.7, Supabase Auth/PostgreSQL 15, pgvector (later-phase). Currency: INR only. No AI/RAG/documents/memory/deployment in Phase 1A.

---

## 2. Backend Implementation Status (Verified)

### 2.1 Database Migrations — 7 files, 16 tables, PASS

| Migration | Purpose | Status |
|-----------|---------|--------|
| `202610240001_core.sql` | Core schema: 16 tables, domains, roles, RLS, grants, policies | PASS |
| `202610240002_guards.sql` | Guard functions, helpers, immutable history triggers, config triggers, ledger constraint triggers | PASS |
| `202610240003_operations.sql` | Command functions: workspace, contacts, catalog, expenses | PASS |
| `202610240004_financial.sql` | Command functions: retail sale, invoice/payment billing | PASS |
| `202610240005_reads.sql` | Safe projections, `read_records`, `resolve_context`, `list_workspaces`, `invoice_as_of` | PASS |
| `202610240006_commands.sql` | `bizpilot_api` exposed RPC functions, idempotency, `run_command` dispatcher | PASS |
| `202610240007_idempotency_retention.sql` | Maintenance role, expiration tombstones, `cleanup_expired_idempotency` | PASS |

All 16 core tables present with forced RLS, tenant-safe FKs, composite indexes, and exact `NUMERIC(19,2)` money domains. `check:workspace` passes.

### 2.2 Server Layer — Complete, 6 files

| File | Purpose | Status |
|------|---------|--------|
| `src/server/http.ts` | Catch-all HTTP handler: GET reads, POST/PATCH commands, cursor pagination, idempotency, projection enforcement | Complete |
| `src/server/session.ts` | Supabase JWT auth via `getUser`, publishable key only (no service-role), `rpc` through `bizpilot_api` schema | Complete |
| `src/server/dal.ts` | Context resolution, command authorization (roles/modules), read authorization, projection enforcement (cost/margin gating, expense ownership) | Complete |
| `src/server/cursor.ts` | HMAC-signed opaque cursor with filter fingerprint, 24h expiry, tenant/actor binding | Complete |
| `src/server/errors.ts` | Error code → HTTP status mapping, database error normalization (no secret leakage) | Complete |
| `src/server/security-events.ts` | Categorized denial events, JSON-only emission, no raw error logging | Complete |

### 2.3 Shared Contracts — Complete

`src/shared/contracts.ts`: Zod schemas for `uuid`, `role`, `moduleKey`, `money` (decimal string, NUMERIC(19,2)), `positiveMoney`, `date`, `label`, `reason`, `expectedVersion`, `correction`, `Context`, `Command`, `commandResultSchema`, `listResultSchema`, `contextSchema`, `patchArgs`, `correctionArgs`, `inputArgs`.

### 2.4 Module Commands — 25 commands across 6 modules

| Module | Commands | Roles | Key behaviors |
|--------|----------|-------|---------------|
| `workspace` | `create_business_workspace`, `update_business_settings`, `configure_business_module`, `update_business_membership` | all/admin/owner | Atomic workspace creation with settings+modules+audit+idempotency |
| `contacts` | `create_contact`, `update_contact`, `archive_contact` | all | 1-3 roles from customer/supplier/client, check_contact FK |
| `catalog` | `create_product`, `update_product`, `archive_product`, `create_service`, `update_service`, `archive_service` | admin | Products (retail) and services (service), unit_cost restricted |
| `expenses` | `record_expense`, `update_expense`, `post_expense`, `reverse_expense` | all/admin | Draft→post lifecycle, member owns own expenses, reversal append-only |
| `retail` | `post_retail_sale`, `void_retail_sale`, `opening_inventory`, `adjust_inventory` | all/admin | Atomic sale+items+stock movements, void compensation, stock locks |
| `billing` | `create_invoice_draft`, `update_invoice_draft`, `issue_invoice`, `void_invoice`, `record_payment`, `reverse_payment` | all/admin | Immutable snapshots, partial payments, overpayment rejection, as-of balance |

### 2.5 Security Properties — Verified by tests

- **Forced RLS** on all 16 `app_private` tables
- **No service-role / superuser / bypassrls / canlogin** definers; `search_path=pg_catalog,pg_temp`
- **Direct DML denied** to `authenticated`/`anon` on all private tables
- **Cost/margin** excluded from Member projections (`products_restricted`, `services_restricted`)
- **Expense ownership**: Member sees only own submitted expenses
- **Cross-tenant**: Composite FKs + RLS prevent cross-business references
- **Immutable history**: Triggers on expenses/sales/invoices/invoice_items/payments reject edits/deletes of posted history
- **Idempotency**: UUID key scoped by business+actor+operation+key, SHA-256 fingerprint, 30-day retention with tombstones
- **Concurrency**: Advisory locks + `SELECT FOR UPDATE` + deferred constraint triggers for stock/payment consistency

---

## 3. Test Coverage Status

| Suite | File | Tests | Status |
|-------|------|-------|--------|
| Unit | `tests/unit/boundaries.test.ts` | 19 | **PASS** (19/19) |
| Integration | `tests/database/integration.test.ts` | ~17 | Cannot run locally (requires PostgreSQL 15 on Linux) |
| Security | `tests/database/security.test.ts` | ~19 | Cannot run locally (requires PostgreSQL 15 on Linux) |

Total designed: 55 tests (19 unit + 17 integration + 19 security). Unit tests pass. Integration/security tests verified in prior Linux session; cannot execute on this Windows host due to PostgreSQL version mismatch (test script requires `/usr/lib/postgresql/15/bin` at Linux socket path).

---

## 4. Tooling & Scripts Status

| Script | Command | Status |
|--------|---------|--------|
| Lint | `pnpm run lint` | **PASS** |
| Typecheck | `pnpm run typecheck` | **FAIL** — `.next/types/validator.ts` references `../../src/app/api/[...segments]/route.js` which does not exist (no `src/app/` directory; project uses standalone `src/server/http.ts` handler) |
| Build | `pnpm build` | **FAIL** — Next.js requires `pages` or `app` directory; project has neither |
| Unit tests | `pnpm test` | **PASS** (19/19) |
| Database tests | `pnpm run test:database` | Cannot run (PostgreSQL 15 on Linux required) |
| Smoke tests | `pnpm run test:smoke` | Cannot run (requires built Next.js server) |
| Workspace check | `pnpm run check:workspace` | **PASS** (20 docs, 42 links, 7 migrations, 16 tables) |

---

## 5. Findings & Production Blockers

### P0 — Blocker: Missing Next.js App Router entry point
The project declares `next` 16.4.3 as a dependency and has a `build` script (`next build --webpack`), but there is **no `src/app/` or `pages/` directory**. The API handler exists at `src/server/http.ts` but is not wired into Next.js. This means:
- `pnpm build` cannot succeed
- `pnpm run typecheck` fails on generated `.next/types/validator.ts`
- `pnpm run test:smoke` cannot run

**Required fix:** Create `src/app/api/[...segments]/route.ts` that imports `createHandler` from `../server/http` and exposes it as a Next.js Route Handler, OR add a `next.config.ts` with a custom server that mounts `createHandler`. The handler's `Dependencies` interface (`authenticate`, `cursorSecret`, `denial`) must be wired to environment variables (`BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, `BIZPILOT_CURSOR_SECRET`).

### P0 — Blocker: Database tests cannot run locally
`scripts/test-database.mjs` hardcodes `/usr/lib/postgresql/15/bin` and a Linux socket path. On this Windows host with PostgreSQL 18, the integration and security suites cannot execute. The 17 integration + 19 security tests (36 tests covering cross-tenant RLS, role matrix, financial atomicity, concurrency, idempotency, immutable history) remain **unverified in this environment**.

### P1 — Gap: No frontend UI
Phase 1A authorization explicitly excludes dashboards/UI, but Phase 1 (Frontend Architecture) per the MASTER PROMPT requires mapping backend capabilities to frontend integration. No React components, pages, or API client exist.

### P1 — Gap: Open approval gates
O-02 (provider/model/terms/budget), O-04 (hosting/region/worker), O-05 (privacy/retention/backups/legal holds), O-07 (email/recovery/MFA), O-08 (parser/upload security) remain open. O-03 (version pins) was documented before installation per OWNER_APPROVAL_PACKET.md.

### P1 — Gap: No Git repository
Project has no `.git`. Git initialization/commits/pushes are not authorized per AGENTS.md.

---

## 6. Backend-to-Frontend Capability Map

| Backend Capability | RPC Function | Module | Roles | Frontend Need |
|-------------------|--------------|--------|-------|---------------|
| Create business workspace | `create_business_workspace` | workspace | all | Onboarding flow |
| List workspaces | `list_workspaces` | workspace | all | Workspace switcher |
| Update business settings | `update_business_settings` | workspace | admin/owner | Settings page |
| Configure module | `configure_business_module` | workspace | admin/owner | Module toggles |
| Update membership | `update_business_membership` | workspace | owner | Team management |
| Create/update/archive contact | `create_contact`, `update_contact`, `archive_contact` | contacts | all | Contacts CRUD |
| Create/update/archive product | `create_product`, `update_product`, `archive_product` | catalog | admin | Product catalog (retail) |
| Create/update/archive service | `create_service`, `update_service`, `archive_service` | catalog | admin | Service catalog (service) |
| Record/update/post/reverse expense | `record_expense`, `update_expense`, `post_expense`, `reverse_expense` | expenses | all/admin | Expense entry |
| Post retail sale | `post_retail_sale` | retail | all | POS / sales entry |
| Void retail sale | `void_retail_sale` | retail | admin | Sale correction |
| Opening inventory / adjust stock | `opening_inventory`, `adjust_inventory` | retail | admin | Stock management |
| Create/update/issue/void invoice | `create_invoice_draft`, `update_invoice_draft`, `issue_invoice`, `void_invoice` | billing | all/admin | Invoicing |
| Record/reverse payment | `record_payment`, `reverse_payment` | billing | all/admin | Payment collection |
| Read any resource | `read_records` | all | role-scoped | List/detail views |
| Audit events | `read_records` on audit_events | all | owner/admin | Audit log |

---

## 7. Summary

**Backend (Phase 1A): Substantially complete.** 7 migrations, 16 tables, 25 commands, 6 server modules, shared contracts — all implemented and internally consistent. Unit tests (19/19) pass. Lint passes. Workspace structural check passes.

**Frontend (Phase 1): Not started.** No Next.js app directory, no React components, no API client. The `build` and `typecheck` commands fail because Next.js cannot find an `app` or `pages` directory.

**Database tests (integration + security): Not executable in current environment** (Windows + PostgreSQL 18 vs. required PostgreSQL 15 on Linux). Verified passing in prior Linux session per documentation.

**Next steps:** Fix Next.js entry point (P0 blocker), then build frontend architecture per Phase 1 plan.