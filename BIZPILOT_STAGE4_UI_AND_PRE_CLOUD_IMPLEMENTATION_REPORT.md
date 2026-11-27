# BIZPILOT AI — STAGE 4 UI COMPLETION & PRE-CLOUD IMPLEMENTATION REPORT

**Date:** 2026-11-27  
**Scope:** Local-Development & Synthetic/Staging Implementation Only (No Cloud Provisioning, No Production Secrets, No Git Mutations)

---

## 1. What Was Inspected
- **Governance & Baseline:** `AGENTS.md`, `README.md`, `BIZPILOT_STAGE4_MASTER_PRODUCTION_READINESS_REPORT.md`, `supabase/config.toml`, `supabase/migrations/*.sql`.
- **Backend Contracts & Services:** `src/modules/*/public.ts`, `src/server/http.ts`, `src/server/dal.ts`, `src/server/session.ts`, `src/server/ai/pricing.ts`, `src/server/ai/types.ts`, `src/server/documents/parser-client.ts`, `services/pdf-parser/parse.mjs`, `services/pdf-parser/Dockerfile`.
- **Frontend:** `src/components/layout/app-shell.tsx`, `src/lib/api.ts`, `src/app/login/page.tsx`, `src/app/members/page.tsx`, `src/app/invoices/page.tsx`, `src/app/settings/page.tsx`, `src/app/assistant/page.tsx`, `src/app/memory/page.tsx`, `src/app/attention/page.tsx`, `src/app/analytics/page.tsx`.

---

## 2. What Was Already Implemented
- Complete Stage 1 operational backend & UI (`/contacts`, `/expenses`, `/products`, `/inventory`, `/sales`, `/services`, `/invoices` create/issue/pay/void, `/payments`, `/settings`, `/members` role/status edit, `/audit`, `/workspaces/new`).
- Complete Stage 2 & 3 intelligence backend & UI (`/assistant`, `/memory`, `/attention`, `/analytics` with Recharts).
- Complete O-08, O-04, WS-4, and Document-Backed RAG backend (`/api/businesses/:id/documents/*`, `bizpilot-pdf-parser:1.0.0`, Storage bucket, worker drain).

---

## 3. What Was Changed

### A. Screens & Routes Added or Modified
| Route / File | Change Summary |
|---|---|
| [src/app/documents/page.tsx](src/app/documents/page.tsx) *(New)* | Full Document Intelligence UI: 3-step upload (`upload-intent` $\to$ `content` $\to$ `complete`), PDF/TXT & 10 MiB validation, duplicate-submit guard, bounded polling for in-flight jobs, inspect details & job history modal, `Reprocess`, `Delete` confirmation dialog, `Purge Retry`, Owner/Admin vs Member RBAC, and `?highlight=<documentId>` support. |
| [src/app/login/page.tsx](src/app/login/page.tsx) *(Modified)* | Complete Supabase Auth lifecycle: Sign In, Sign Up (email verification notice), Forgot Password (`resetPasswordForEmail`), Password Reset (`PASSWORD_RECOVERY` + `updateUser`), unverified-account / session-expiry notices, safe relative redirect validation, `?invite=<token>` acceptance, and links to `/privacy` and `/terms`. *(MFA is NOT implemented/verified.)* |
| [src/app/members/page.tsx](src/app/members/page.tsx) *(Modified)* | Added Owner/Admin **Invite Member** modal (`POST .../invitations`), **Workspace Invitations** table (`pending`, `accepted`, `expired`, `revoked`), **Resend**, **Revoke**, and copyable invite link (`/login?invite=<token>`), preserving existing membership role/status editing. |
| [src/app/invoices/page.tsx](src/app/invoices/page.tsx) *(Modified)* | Added **Edit** button on `draft` invoices (`PATCH .../invoices/:id` with `expectedVersion`) while preserving issued/paid/voided immutability; added `aria-label="View Invoice"` on view action. |
| [src/app/settings/page.tsx](src/app/settings/page.tsx) *(Modified)* | Rendered `ai` and `documents` modules as read-only status cards (`Managed by platform provisioning`) without inventing unsupported toggles. |
| [src/app/assistant/page.tsx](src/app/assistant/page.tsx) *(Modified)* | Linked `document` citations to `/documents?highlight=<documentId>`. |
| [src/components/layout/app-shell.tsx](src/components/layout/app-shell.tsx) *(Modified)* | Added `Documents` (`/documents`, `module: 'documents'`) to navigation; allowed unauthenticated access to `/privacy` and `/terms` without redirecting to `/login`. |
| [src/app/privacy/page.tsx](src/app/privacy/page.tsx), [src/app/terms/page.tsx](src/app/terms/page.tsx) *(New)* | Static legal page structures with explicit `[PENDING OWNER LEGAL REVIEW]` placeholders. |

### B. Backend, API & Pre-Cloud Engineering Fixes
| File | Change Summary |
|---|---|
| [supabase/migrations/202611280001_stage4_business_invitations.sql](supabase/migrations/202611280001_stage4_business_invitations.sql) *(New)* | Forward-only migration adding `app_private.business_invitations` (`FORCE RLS`), `list_business_invitations`, `create_business_invitation`, `revoke_business_invitation`, `resend_business_invitation`, `accept_business_invitation`, and `membership_accept_invite` RLS policy (zero service-role shortcuts). |
| [src/modules/workspace/public.ts](src/modules/workspace/public.ts), [src/app/api/businesses/[businessId]/invitations/route.ts](src/app/api/businesses/%5BbusinessId%5D/invitations/route.ts), [src/app/api/invitations/accept/route.ts](src/app/api/invitations/accept/route.ts) | Registered invitation commands & safe authenticated API endpoints. |
| [src/server/http.ts](src/server/http.ts) | Fixed `modules` read limit (`4` $\to$ `6`) so all 6 modules (`contacts`, `expenses`, `retail`, `service`, `ai`, `documents`) are returned to clients. |
| [src/lib/api.ts](src/lib/api.ts) | Added `bizpilotUploadBinary` helper for raw PDF/TXT uploads. |
| [src/server/ai/pricing.ts](src/server/ai/pricing.ts), [src/server/ai/types.ts](src/server/ai/types.ts) | Updated `gpt-5-mini` to verified official OpenAI pricing (`$0.25/1M` input = `250n`/1k; `$2.00/1M` output = `2000n`/1k) and bumped `DEFAULT_PRICING_VERSION` to `'2026-11-v2'`. |
| [services/pdf-parser/server.mjs](services/pdf-parser/server.mjs), [services/pdf-parser/Dockerfile](services/pdf-parser/Dockerfile), [src/server/documents/parser-client.ts](src/server/documents/parser-client.ts) | Added HMAC-authenticated HTTP server entrypoint (`server.mjs`) and `BIZPILOT_PARSER_URL` HTTP transport in `parser-client.ts`, while preserving local `docker run` isolation mode. Rebuilt `bizpilot-pdf-parser:1.0.0`. |
| [src/app/api/health/route.ts](src/app/api/health/route.ts), [vercel.json](vercel.json), [.github/workflows/ci.yml](.github/workflows/ci.yml), [scripts/check-workspace.mjs](scripts/check-workspace.mjs) | Added `/api/health` (`200`, `no-store`, zero secrets), Vercel cron schedule for `/api/internal/worker/drain`, GitHub Actions CI workflow, and registered `stage4Migrations` in `check-workspace.mjs`. |

---

## 4. Complete Frontend-to-Backend Coverage Matrix

| Domain / Operation | Classification | Notes |
|---|---|---|
| **Stage 1 Operations** (`/contacts`, `/products`, `/inventory`, `/sales`, `/services`, `/invoices` create/edit-draft/issue/pay/void, `/payments` reverse, `/expenses` create/edit/post/reverse, `/audit`, `/workspaces/new`) | **1. Fully implemented and verified in UI** | Draft invoice editing (`PATCH /invoices/:id`) added in Stage 4. |
| **Stage 2 Intelligence** (`/assistant`, `/memory` confirm/supersede/forget, `/attention` resolve/dismiss, `/analytics`) | **1. Fully implemented and verified in UI** | `PATCH /memories/:id` intentionally not exposed in UI to preserve `confirm` / `supersede` / `forget` lifecycle (**5. Not appropriate to expose**). |
| **Document Intelligence** (`/documents`: upload-intent, content, complete, list, jobs, reprocess, delete, purge-retry) | **1. Fully implemented and verified in UI** | Citation deep-links integrated in `/assistant`. |
| **Authentication** (`/login`: Sign In, Sign Up, Forgot Password, Password Reset, Invite accept) | **1. Fully implemented and verified in UI** | MFA is **not implemented** (Supabase TOTP enrollment not built). |
| **Member Administration** (`/members`: list, edit role/status, invite by email, resend, revoke, accept) | **1. Fully implemented and verified in UI** | Enforces Owner/Admin boundaries & email match on acceptance. |
| **Settings & Modules** (`/settings`: timezone, expense categories, Stage 1 module toggles, read-only `ai`/`documents` status) | **1. Fully implemented and verified in UI** | `configure_business_module` backend restricts toggling to `contacts`, `expenses`, `retail`, `service` (**4. Intentionally API/provisioning-only** for `ai`/`documents`). |
| **Internal Worker & Health** (`/api/internal/worker/drain`, `/api/health`, `/api/dev-demo-creds`) | **4. Intentionally API-only** | Scheduler/ops endpoints (`dev-demo-creds` disabled outside `development`). |

---

## 5. Verification & Test Results

| Check / Suite | Observed Result |
|---|---|
| **`pnpm run typecheck`** | **PASS** (`0` errors, exit `0`) |
| **`pnpm run lint`** | **PASS** (`0` errors, exit `0`) |
| **`pnpm test`** (Unit + Stage 4 Pre-Cloud tests) | **PASS** (`35/35` passed, exit `0`) |
| **`pnpm build`** | **PASS** (`27/27` static pages + all API routes, exit `0`) |
| **`pnpm run check:workspace -- --stage=latest`** | **PASS** (`14` migrations, `30` app tables + `business_invitations`) |
| **Stage 4 Headless Chromium Browser & A11y E2E (`verify-stage4-browser.mjs`)** | **PASS** (`0` exit): `/login` modes, `/privacy`, `/terms`, `/documents` upload/details/delete, `/invoices` draft create & edit, `/members` invite/resend, `390x844` mobile responsive & a11y (`0` overflow, `0` empty button names), invitee acceptance via `/login?invite=`, `0` uncaught exceptions, `0` HTTP 500s |
| **Backend Regression (`ws1`, `ws2`, `ws3`, `ws4`, `o08`, `authenticated-workflows`)** | **PASS**: `ws1` (`10/10` blocks), `ws2` (`28/28` blocks, updated for `$0.25/$2.00` pricing), `ws3` (`7/7` + `50/50`), `o08` (`9/9`), `authenticated-workflows` (`16/16` blocks), `ws4` (`4/4` blocks + `20/20` doc eval) |

---

## 6. Remaining Blockers, External Dependencies & Owner Approvals Needed

1. **External Accounts & Subscriptions Required:** Vercel Pro (`$20/mo`), Supabase Pro (`$25/mo`), Google Cloud Run (Always Free tier for `services/pdf-parser` HTTP container), OpenAI API key (`BIZPILOT_OPENAI_API_KEY` + billing), Resend SMTP (for verification/reset/invite emails), and custom domain.
2. **Worker Drain Signing:** `vercel.json` schedules `/api/internal/worker/drain` every 2 minutes, but production requires an external/edge caller signing requests with `BIZPILOT_WORKER_SECRET` HMAC.
3. **Legal & Compliance:** Owner must replace `[PENDING OWNER LEGAL REVIEW]` placeholders in `/privacy` and `/terms`.
4. **MFA:** Not implemented in v1; requires separate authorization if MFA enrollment/challenge UI is desired before pilot.
5. **Git & Cloud Deployment:** Git initialization, commits/pushes, secret rotation, and cloud deployment remain paused awaiting explicit owner approval.
