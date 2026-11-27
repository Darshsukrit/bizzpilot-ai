# BizPilot AI — Development Environment Setup & E2E Testing Guide

**Project:** BizPilot AI  
**Workspace:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 19, 2026  
**Audience:** Developers, QA Engineers, Operations  
**Status:** READY FOR STAGING / DEV SUPABASE BINDING

---

## 1. Overview & Purpose

This document provides a comprehensive operational setup guide for configuring an isolated development environment for **BizPilot AI**, enabling authenticated end-to-end testing, local feature verification, and safe database execution.

The setup strictly enforces tenant isolation, zero floating-point financial precision, and row-level security without requiring or accepting production credentials.

---

## 2. Environment Variables Inventory

The application relies on 5 environment variables partitioned between client bundles and server-side runtimes.

| Variable Name | Scope | Purpose | Required Format & Validation | Example Value (Placeholder) |
| :--- | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_BIZPILOT_SUPABASE_URL` | **Browser-safe** | Target Supabase API gateway URL used by the browser Supabase client. | Valid HTTPS URL string matching `https://*.supabase.co` or local HTTPS proxy. | `https://your-dev-project.supabase.co` |
| `NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY` | **Browser-safe** | Public anonymous/publishable key used for unprivileged client auth calls. | String with prefix `sb_publishable_` (or legacy anon JWT format). Never use service-role key. | `sb_publishable_sample_dev_key` |
| `BIZPILOT_SUPABASE_URL` | **Server-only** | Backend Supabase endpoint used by `/api/*` route handlers. | Valid HTTPS URL (`new URL(url).protocol === 'https:'`). | `https://your-dev-project.supabase.co` |
| `BIZPILOT_SUPABASE_PUBLISHABLE_KEY` | **Server-only** | Backend publishable key used to initialize server-side PostgREST client. | String starting with `sb_publishable_`. Explicitly rejects service-role keys. | `sb_publishable_sample_dev_key` |
| `BIZPILOT_CURSOR_SECRET` | **Server-only** | HMAC-SHA256 symmetric secret for signing and verifying paginated list cursors. | Minimum 32-character high-entropy secret string (`length >= 32`). | `dev-cursor-secret-at-least-32-chars-long` |

### Key Architectural Environment Rules:
1. **No Service-Role Key:** `src/server/session.ts` strictly validates that the key begins with `sb_publishable_`. Passing an administrative service-role key is rejected with `TEMPORARY_FAILURE`.
2. **Strict HTTPS Protocol:** `src/server/session.ts` rejects non-HTTPS URLs (`new URL(url).protocol !== 'https:'`). For local environments, an HTTPS reverse proxy (or remote free-tier dev Supabase instance) must be used.
3. **Cursor Signing Security:** `src/app/api/[...segments]/route.ts` throws an unhandled server error if `BIZPILOT_CURSOR_SECRET` is shorter than 32 characters, preventing cursor tampering across tenants.

---

## 3. Local Supabase & Docker Status Assessment

### 3.1. Supabase CLI Local Configuration
- **Status:** **NOT INITIALIZED**
- **Inspection Finding:** The repository contains migration files in `supabase/migrations/` and client code in `supabase/client.ts`, but no `supabase/config.toml` exists. Standard Supabase CLI local scaffolding (`supabase init`) has not been run.

### 3.2. Docker-Based Local Supabase Support
- **Status:** **NOT CURRENTLY CONFIGURED**
- **Inspection Finding:** No `docker-compose.yml`, `Dockerfile`, or container orchestrators exist in the project tree.
- **Local Test Runner Discrepancy:** The repository includes `scripts/test-database.mjs`, which spins up an ephemeral socket-only PostgreSQL cluster. However, this script hardcodes the binary search path to `/usr/lib/postgresql/15/bin` (Linux CI container standard) and cannot run directly on Windows hosts without WSL or Docker.

---

## 4. Database Prerequisites & Migration Sequence

### 4.1. Prerequisites
- **PostgreSQL 15+** with `pgcrypto` and `uuid-ossp` extensions.
- **Supabase Auth Schema:** `auth.users` table with `id` (UUID) and `email_confirmed_at` (TIMESTAMPTZ), and `auth.uid()` function.
- **Database Roles:**
  - `anon`: Public unauthenticated role.
  - `authenticated`: Authenticated JWT bearer role.
  - `bizpilot_command`: Privileged definer role owning views and command functions in `bizpilot_api`.

### 4.2. Approved Migration Sequence
The 7 versioned migration files in `supabase/migrations/` must be executed sequentially:

1. `202610240001_core.sql`
   - Establishes `app_private` (internal data schema) and `bizpilot_api` (exposed schema).
   - Creates the 16 core tables: `businesses`, `business_memberships`, `business_settings`, `business_modules`, `contacts`, `products`, `services`, `expenses`, `sales`, `sale_items`, `inventory_movements`, `invoices`, `invoice_items`, `payments`, `audit_events`, and `idempotency_records`.
2. `202610240002_guards.sql`
   - Defines invariant constraints, cross-tenant foreign key blocks, and business boundary triggers.
3. `202610240003_operations.sql`
   - Sets up operational state machine triggers and status transition enforcement.
4. `202610240004_financial.sql`
   - Establishes exact decimal calculations, payment balancing, line total checks, and rounding guards.
5. `202610240005_reads.sql`
   - Creates security-barrier projection views and RPCs: `list_workspaces`, `read_records`, `projection_rows`.
   - Shields sensitive cost/margin fields from Member roles.
6. `202610240006_commands.sql`
   - Registers all 27 command RPCs (`create_business_workspace`, `create_contact`, `create_service`, `create_invoice_draft`, `issue_invoice`, `record_payment`, `post_retail_sale`, etc.).
7. `202610240007_idempotency_retention.sql`
   - Establishes idempotency record expiration, 30-day retention pruning, and replay lookup handlers.

---

## 5. Next.js Version & Security Verification

- **Installed Version:** Next.js `16.4.5` (verified via `node_modules/next/package.json` and `pnpm list next`).
- **Target Achieved:** Fully upgraded to the official Active LTS security patch release.
- **Production Build:** `next build --webpack` completed with **zero security warnings or advisories**.

### Audit Output Analysis (`pnpm audit`):
```text
┌─────────────────────┬────────────────────────────────────────────────────────┐
│ moderate            │ minimatch has potential denial of service via          │
│                     │ globparts amplification                                │
├─────────────────────┼────────────────────────────────────────────────────────┤
│ Package             │ minimatch                                              │
├─────────────────────┼────────────────────────────────────────────────────────┤
│ Vulnerable versions │ >=7.0.0 <11.0.1                                        │
├─────────────────────┼────────────────────────────────────────────────────────┤
│ Patched versions    │ >=11.0.1                                               │
├─────────────────────┼────────────────────────────────────────────────────────┤
│ Paths               │ .>eslint>minimatch                                     │
├─────────────────────┼────────────────────────────────────────────────────────┤
│ More info           │ https://github.com/advisories/GHSA-g3hv-75wg-m249      │
└─────────────────────┴────────────────────────────────────────────────────────┘
1 vulnerabilities found
Severity: 1 moderate
```
- **Exit Code:** `1`
- **Explanation:** `pnpm audit` exits with code `1` whenever any advisory exists in the dependency tree.
- **Safety Determination:** The advisory resides strictly in developer tooling (`eslint@10.13.0` devDependency). It is **not** included in the client bundle or production server runtime. All Next.js core runtime vulnerabilities have been completely resolved.

---

## 6. Zero Production Credentials Guarantee

- **No Production Secrets Required:** Local development and testing are completely isolated.
- **Publishable Key Only:** All API requests and server-side RPC execution use the user's authenticated JWT bearer token. Administrative database passwords and service-role keys are explicitly prohibited.
- **Synthetic Testing:** Unit tests run entirely in-memory with pure arithmetic contracts. Smoke tests run against local ephemeral mock servers.

---

## 7. Step-by-Step Staging Setup Procedure

When ready to connect a live development or staging database for end-to-end testing:

### Step 1: Provision a Free Development Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a free development project (e.g., `bizpilot-dev-staging`).
2. Note your project URL and publishable `anon` key from Project Settings > API.

### Step 2: Apply Migrations
In the Supabase Project Dashboard SQL Editor, run the 7 migration files in order:
- `supabase/migrations/202610240001_core.sql`
- `supabase/migrations/202610240002_guards.sql`
- `supabase/migrations/202610240003_operations.sql`
- `supabase/migrations/202610240004_financial.sql`
- `supabase/migrations/202610240005_reads.sql`
- `supabase/migrations/202610240006_commands.sql`
- `supabase/migrations/202610240007_idempotency_retention.sql`

### Step 3: Configure `.env.local`
Create `.env.local` in the project root:
```env
NEXT_PUBLIC_BIZPILOT_SUPABASE_URL=https://<your-dev-project>.supabase.co
NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-dev-key>
BIZPILOT_SUPABASE_URL=https://<your-dev-project>.supabase.co
BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-dev-key>
BIZPILOT_CURSOR_SECRET=minimum-32-characters-random-secret-string-here
NEXT_TELEMETRY_DISABLED=1
```

### Step 4: Create a Test User
In Supabase Authentication > Users, click **Add user** (e.g. `owner@testbusiness.local` with your chosen test password) and confirm the email.

### Step 5: Start Frontend & Execute Workflow
```bash
pnpm run dev
```
1. Visit `http://localhost:3000/login` and log in with your test user credentials.
2. Complete the onboarding wizard at `/workspaces/new` to create a business workspace.
3. Perform the 9-step Services workflow: Contact → Service → Invoice Draft → Issue Invoice → Record Payment → Dashboard Verification.
