# BIZPILOT AI — STAGE 4 MASTER PRODUCTION READINESS REPORT

**Date:** 2026-11-27  
**Assessment Type:** Read-Only End-to-End Production Readiness Assessment (No Code/Infra/Git Mutations)  
**Target:** Transitioning BizPilot AI from Local/Synthetic Acceptance (Stages 1, 2, 3, O-08, O-04, WS-4) to Live Pilot & Production Operation

---

## 1. Executive Assessment

BizPilot AI has a **strong, security-hardened local engineering foundation** across its database schema (`13` migrations, `30` tables, `FORCE RLS`, `bizpilot_api` schema isolation), backend APIs (Stage 1 operations, WS-1/2/3 AI budget & grounded assistant, O-04/WS-4 document pipeline & RAG), and Stage 2 frontend (`/`, `/analytics`, `/assistant`, `/memory`, `/attention`, plus Stage 1 operational routes).

However, **BizPilot AI is NOT production-ready today** (`NO-GO` for immediate launch). Direct inspection of the actual codebase and configs identified **8 concrete production gaps** — the most critical being:

1. **Isolated PDF Parser Runtime Mismatch (`CRITICAL`):** [parser-client.ts](src/server/documents/parser-client.ts#L52-L73) invokes `spawn('docker', ['run', ...])`, which **cannot run inside Vercel serverless functions** (no Docker daemon on Vercel).
2. **AI Cost Under-Accounting (`HIGH`):** [pricing.ts](src/server/ai/pricing.ts#L8-L17) prices `gpt-5-mini` at `$0.15/1M` input and `$0.60/1M` output (old `gpt-4o-mini` rates), whereas current official OpenAI `gpt-5-mini` pricing is **`$0.25/1M` input and `$2.00/1M` output** (3.33× higher output cost), causing the `$25/mo` budget ledger to under-count real spend.
3. **Missing Pilot User Flows (`HIGH`):** No `/documents` upload/management UI page, no Sign-Up / Password-Reset / Email-Verification / MFA UI on `/login`, and no Member Invite flow on `/members`.
4. **Unprovisioned Cloud Infrastructure & Secrets (`HIGH`):** No hosted Supabase, Vercel, OpenAI key (`503 AI_CONFIG_ERROR` locally), container registry/runtime for `services/pdf-parser`, custom SMTP, scheduled worker drain (`POST /api/internal/worker/drain`), or CI/CD (`.github/workflows` absent).

---

## 2. Verified Architecture & Technology Inventory

| Layer                     | Verified Technology & Version                                                                                                                                                                                                                                 | Source / Evidence                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Framework & UI**        | Next.js `16.4.5` (App Router, `--webpack` build), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `3.4.19`, `lucide-react` `1.74.0`, `recharts` `3.11.2`                                                                                                     | [package.json](package.json), [next.config.ts](next.config.ts)                                                                                   |
| **Database & Auth**       | PostgreSQL `15` (`pgvector(1536)` + FTS), Supabase Auth & Storage (`@supabase/supabase-js` `2.118.0`), `pg` `8.23.1`, `13` migrations, `30` `app_private` tables, `bizpilot_api` schema                                                                       | [supabase/migrations/](supabase/migrations), [supabase/config.toml](supabase/config.toml)                                                        |
| **Validation & Security** | Zod `4.6.7`, `server-only`, `FORCE RLS`, `4` `NOBYPASSRLS` O-04 worker roles, HMAC worker drain auth, encrypted cursor pagination                                                                                                                             | [src/server/http.ts](src/server/http.ts), [src/server/dal.ts](src/server/dal.ts), [src/server/session.ts](src/server/session.ts)                 |
| **AI & RAG**              | OpenAI `Responses` + `Embeddings` adapter (`gpt-5-mini`, `text-embedding-3-small`), atomic micro-USD reservation/settlement RPCs, hybrid RRF (`k=60`)                                                                                                         | [src/server/ai/openai-adapter.ts](src/server/ai/openai-adapter.ts), [src/server/ai/pricing.ts](src/server/ai/pricing.ts)                         |
| **Document Parser**       | `services/pdf-parser` (`node:22-alpine`, `unpdf@2.2.3`, non-root UID `1000`, `256 MiB`, `30s` `SIGKILL`, `--network=none`, `--read-only`)                                                                                                                     | [services/pdf-parser/Dockerfile](services/pdf-parser/Dockerfile), [src/server/documents/parser-client.ts](src/server/documents/parser-client.ts) |
| **Frontend Routes**       | `22` static App Router pages (`/`, `/login`, `/analytics`, `/assistant`, `/memory`, `/attention`, `/contacts`, `/expenses`, `/products`, `/sales`, `/inventory`, `/services`, `/invoices`, `/payments`, `/settings`, `/members`, `/audit`, `/workspaces/new`) | `pnpm build` output                                                                                                                              |

---

## 3. Complete Production Readiness Matrix

| Area                         | Current State                                                                                                                                                       | Required Production State                                                                                                                                         | Status                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **1. App Readiness**         | Core Stage 1 + Stage 2 pages built & E2E verified; `/documents` UI missing; `dev-demo-creds` gated on `NODE_ENV === 'development'`                                  | Add `/documents` UI (if PDF upload is in pilot); verify `NODE_ENV=production` builds & env validation                                                             | **IMPLEMENTED BUT UNVERIFIED** _(missing `/documents` UI)_ |
| **2. Live AI Integration**   | `OpenAIAdapter` implemented; mocked in tests; `pricing.ts` uses `$0.15/$0.60` instead of `$0.25/$2.00`                                                              | Funded `BIZPILOT_OPENAI_API_KEY`, updated `pricing.ts` rates, live smoke tests for chat + embeddings + RAG                                                        | **BLOCKED / REQUIRES FIX**                                 |
| **3. Authentication**        | Email/password Sign-In only; `enable_confirmations = false`; no Forgot Password, Sign-Up, or MFA UI                                                                 | Enable email confirmations, custom SMTP, Password Reset flow, Sign-Up/Invite flow, redirect URLs                                                                  | **MISSING**                                                |
| **4. Security**              | `FORCE RLS`, `NOBYPASSRLS` roles, `sb_publishable_` guard, HMAC drain, `BIZPILOT_CURSOR_SECRET`; local dev fallback secrets active when `NODE_ENV !== 'production'` | Rotate all secrets (`BIZPILOT_CURSOR_SECRET`, `BIZPILOT_WORKER_SECRET`, `BIZPILOT_SUPABASE_JWT_SECRET`, DB worker passwords); enable Supabase CAPTCHA/rate limits | **VERIFIED LOCALLY / UNPROVISIONED IN PROD**               |
| **5. Data & Privacy**        | Tombstone/purge pipeline implemented for memories & documents; audit log implemented                                                                                | Published Privacy Policy & Terms, data export & account/business deletion policy, DPDP/GDPR retention schedule                                                    | **MISSING**                                                |
| **6. Database**              | `13` migrations verified on local Postgres `15.20`; `pgbouncer` disabled locally (`[db.pooler] enabled = false`)                                                    | Hosted Supabase Pro Postgres with Supavisor transaction pooling (`workerPool` compatible), daily backups, `13` migrations applied                                 | **UNPROVISIONED**                                          |
| **7. Infrastructure**        | Local Docker only; no `vercel.json`, no DNS/SSL, no container host for `services/pdf-parser`                                                                        | Vercel Pro + Supabase Pro + Cloud Run (or Fly.io) private container for `services/pdf-parser` + custom domain/SSL                                                 | **MISSING**                                                |
| **8. Document Intelligence** | `parser-client.ts` calls `spawn('docker', ...)` locally; `worker.ts` drains via `POST /api/internal/worker/drain`                                                   | HTTP transport mode in `parser-client.ts` calling isolated Cloud Run/Fly container + scheduled cron calling `/api/internal/worker/drain`                          | **BLOCKED ON VERCEL** _(Code Change Required)_             |
| **9. Reliability**           | Structured `security_denial` JSON stdout logs; `15s`/`30s` timeouts; no external log sink, alerting, or `/api/health`                                               | `/api/health` endpoint, Vercel/Supabase log drain + error alerting (Sentry/Axiom), incident & rollback runbook                                                    | **MISSING**                                                |
| **10. Performance & Scale**  | `workerPool` `max: 4`; frontend lists capped at `25`–`100` rows with truncation banner                                                                              | Load-test concurrent uploads/chat, tune Supavisor pooling, add server-side pagination/date-filtering for `/analytics` if businesses exceed `100` records/month    | **PARTIAL**                                                |
| **11. Financial Ops**        | `$25/mo` per-business AI cap in DB (`25_000_000` micro-USD); `pricing.ts` rates stale                                                                               | Update `pricing.ts` to `$0.25/$2.00`, set OpenAI hard monthly org spend limit, track SaaS hosting vs AI COGS                                                      | **REQUIRES FIX**                                           |
| **12. Deployment & Ops**     | No `.github/` directory; no Git commits/CI/CD; manual `pnpm` scripts                                                                                                | Git repo initialized, GitHub Actions CI (`typecheck`, `lint`, `test`, `build`), staging + production environments                                                 | **MISSING**                                                |
| **13. Pilot Readiness**      | `/workspaces/new` + `/members` role edit exist; no member email invite or onboarding checklist                                                                      | Member invitation flow (Supabase Admin/Invite or Edge Function), pilot support channel, seeded onboarding guide                                                   | **MISSING**                                                |

---

## 4. Missing Work & Blocker Register

| ID       | Gap & Evidence                                                                                                                                                 | Severity     | Code Change?                       | External / Money / Auth Required                           | Recommended Solution                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G-01** | **Docker CLI dependency in [parser-client.ts](src/server/documents/parser-client.ts#L73)** (`spawn('docker', ...)` unavailable on Vercel)                      | **CRITICAL** | **Yes**                            | Container host (Cloud Run / Fly.io), Owner auth            | Add authenticated HTTP transport mode (`BIZPILOT_PARSER_URL` + HMAC) in `parser-client.ts`; deploy `services/pdf-parser` as isolated egress-disabled container |
| **G-02** | **Stale `gpt-5-mini` rates in [pricing.ts](src/server/ai/pricing.ts#L8-L17)** (`$0.15/$0.60` vs official `$0.25/$2.00`)                                        | **HIGH**     | **Yes**                            | Owner auth                                                 | Update `RATES['gpt-5-mini']` to `inputPer1k: 250n`, `outputPer1k: 2000n` and bump `DEFAULT_PRICING_VERSION`                                                    |
| **G-03** | **No live OpenAI API key or live smoke test** ([openai-adapter.ts](src/server/ai/openai-adapter.ts#L20-L23))                                                   | **HIGH**     | No                                 | OpenAI account + billing (`$`), Owner auth                 | Provision OpenAI API key, set org spend cap, run live smoke test for chat + embeddings + RAG                                                                   |
| **G-04** | **No `/documents` frontend page** (only `/api/businesses/:id/documents/*` exists)                                                                              | **HIGH**     | **Yes** _(if doc upload in pilot)_ | Owner decision                                             | Build `/documents` upload, status polling, reprocess, and delete UI using existing APIs                                                                        |
| **G-05** | **No worker drain cron/scheduler** (`POST /api/internal/worker/drain` has no `vercel.json` cron or caller)                                                     | **HIGH**     | **Yes**                            | Vercel / GitHub / Cloud Scheduler, Owner auth              | Add authenticated scheduled trigger (e.g., Vercel Cron / Cloud Scheduler signing HMAC `BIZPILOT_WORKER_SECRET`) every 1–2 min                                  |
| **G-06** | **Auth UX & Member Invite gaps** ([login/page.tsx](src/app/login/page.tsx), [members/page.tsx](src/app/members/page.tsx), [config.toml](supabase/config.toml)) | **HIGH**     | **Yes**                            | Custom SMTP (Resend/Postmark), Owner auth                  | Add Sign-Up, Forgot/Reset Password, Email Verification gate, and Owner Member-Invite endpoint/UI; configure production SMTP                                    |
| **G-07** | **No CI/CD, Git repo, health check, or monitoring** (`.github/` absent)                                                                                        | **MEDIUM**   | **Yes**                            | GitHub repo, Sentry/Axiom (optional free tier), Owner auth | Initialize Git, add `.github/workflows/ci.yml`, `/api/health`, and log/error alerting                                                                          |
| **G-08** | **No Privacy Policy, Terms, or Data Export/Deletion workflow**                                                                                                 | **MEDIUM**   | **Yes** _(static pages + export)_  | Legal review / Owner decision                              | Publish `/privacy` & `/terms`, define retention/backup policy, add business data export                                                                        |
| **G-09** | **Analytics pagination cap (`limit=100`)** ([analytics/page.tsx](src/app/analytics/page.tsx#L118-L169))                                                        | **LOW**      | **Yes** _(post-pilot)_             | Owner decision                                             | Acceptable for early pilot (`<100` txns/module); add cursor aggregation or server summary RPC before high-volume scale                                         |

---

## 5. Security, Privacy & Reliability Assessment

- **Strengths Already Verified:**
  - `FORCE RLS` across all `30` `app_private` tables; `bizpilot_api` is the sole exposed PostgREST schema; `validateSupabaseConfig` rejects `service_role` keys and non-HTTPS origins in `NODE_ENV === 'production'`.
  - `4` least-privilege `NOBYPASSRLS` worker roles (`bizpilot_worker`, `bizpilot_worker_session`, `bizpilot_drain_session`, `bizpilot_storage_worker`).
  - `BIZPILOT_WORKER_SECRET`, `BIZPILOT_WORKER_DATABASE_URL`, and `BIZPILOT_SUPABASE_JWT_SECRET` all fail closed in `NODE_ENV === 'production'` if omitted.
  - Exact `BigInt` decimal money arithmetic on backend and frontend KPIs.
- **Production Hardening Required:**
  - Rotate **all** local-dev credentials (`bizpilot_worker_local_dev`, `bizpilot_drain_local_dev`, `BIZPILOT_CURSOR_SECRET`, `BIZPILOT_WORKER_SECRET`, `BIZPILOT_SUPABASE_JWT_SECRET`).
  - Enable `enable_confirmations = true` in hosted Supabase Auth and configure custom SMTP (Supabase's built-in SMTP is limited to `2` emails/hr).
  - Lock `services/pdf-parser` container in Cloud Run/Fly with internal/IAM auth + VPC egress restriction (`--egress=private-ranges-only` or zero public egress) so it matches local `--network=none` isolation.

---

## 6. Infrastructure Recommendations & Cost Estimates

### Recommended Architecture (Zero Unnecessary New Tech)

1. **Frontend & API Gateway:** **Vercel Pro** (Next.js App Router, automatic SSL/CDN, preview deployments).
2. **Database, Auth & Private Storage:** **Supabase Pro** (PostgreSQL 15 + `pgvector`, Supavisor pooling, Auth, `bizpilot-documents` private bucket, 7-day daily backups).
3. **Isolated PDF Parser Container (`services/pdf-parser`):** **Google Cloud Run** (request-based billing, scales to zero, generous Always Free tier, IAM-authenticated `--no-allow-unauthenticated` + egress restricted). _(Alternative: Fly.io 256 MB Machine at ~$2.19/mo)._
4. **AI Provider:** **OpenAI API** (`gpt-5-mini` + `text-embedding-3-small`), metered per-token with `$25/mo` per-business cap in DB.
5. **Transactional Auth Email (SMTP):** **Resend** (Free tier: 3,000 emails/mo, 100/day) or Postmark.
6. **Domain & DNS:** Custom domain (`~$12/yr`, e.g., Cloudflare Registrar) + Cloudflare/Vercel DNS (free).

### Monthly Cost Estimates (Assumed FX: `1 USD ≈ ₹85 INR`)

_Note: All figures are estimates based on current official published provider rates; actual AI and overage costs scale with pilot usage._

| Service                                                  | Plan / Usage Assumption                                                         | Monthly USD                                     | Monthly INR (approx.)   | Free-Tier / Scaling Notes                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Vercel**                                               | Pro (1 deploying seat, 1 TB bandwidth, 10M edge reqs)                           | **\$20.00**                                     | **₹1,700**              | Hobby is non-commercial only; Pro required for SaaS pilot. Overages: \$0.15/GB bandwidth.                              |
| **Supabase**                                             | Pro (8 GB DB, 100k MAUs, 100 GB Storage, 250 GB egress, \$10 compute credit)    | **\$25.00**                                     | **₹2,125**              | Free tier pauses after 7 days of inactivity — **unsuitable for production**. Additional DB: \$0.125/GB.                |
| **Google Cloud Run** (`services/pdf-parser`)             | Scale-to-zero (`256 MiB`, `<180k` vCPU-sec/mo, `<2M` reqs/mo)                   | **\$0.00** _(Always Free)_                      | **₹0**                  | Beyond free tier: ~\$0.000024/vCPU-sec. (Fly.io alt: ~\$2.19/mo / ₹186).                                               |
| **OpenAI API** (`gpt-5-mini` + `text-embedding-3-small`) | Pilot: ~10 active businesses, ~500 Q&As + 50 PDFs/mo (~2M in / 0.5M out tokens) | **\$1.50 – \$10.00** _(capped at \$25/biz max)_ | **₹128 – ₹850**         | `gpt-5-mini`: \$0.25/1M in, \$2.00/1M out. `text-embedding-3-small`: \$0.02/1M in.                                     |
| **Resend (SMTP)**                                        | Free tier (up to 3,000 auth emails/mo)                                          | **\$0.00**                                      | **₹0**                  | Pro starts at \$20/mo if >3,000 emails/mo.                                                                             |
| **Domain**                                               | `.com` / `.in` amortized monthly (~ \$12/yr)                                    | **~\$1.00**                                     | **~₹85**                | Paid annually.                                                                                                         |
| **TOTAL (Controlled Pilot)**                             | **Base fixed infra + light pilot AI**                                           | **~\$47.50 – \$56.00/mo**                       | **~₹4,038 – ₹4,760/mo** | Scales primarily with OpenAI usage (up to \$25/biz cap) and Supabase compute upgrades if DB >8 GB or high concurrency. |

---

## 7. External Accounts, Credentials & Subscriptions Required

1. **GitHub Account & Private Repository** (Free) — source control & CI/CD.
2. **Vercel Account (Pro — \$20/mo)** — Next.js hosting, env vars, domain/SSL, optional Cron.
3. **Supabase Account (Pro — \$25/mo)** — Production Postgres, Auth, Storage, `BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY`, `BIZPILOT_SUPABASE_JWT_SECRET`, `BIZPILOT_WORKER_DATABASE_URL`.
4. **OpenAI Platform Account (Pay-as-you-go + Hard Spend Limit)** — `BIZPILOT_OPENAI_API_KEY`.
5. **Google Cloud Account (Cloud Run — Always Free tier)** — `services/pdf-parser` container + `BIZPILOT_PARSER_URL` + service/HMAC secret.
6. **Resend (or Postmark) Account (Free tier)** — Custom SMTP credentials for Supabase Auth emails.
7. **Domain Registrar** — Custom production domain (e.g., `app.bizpilot.in` / `bizpilotai.com`).
8. **Generated Production Secrets (32+ chars):** `BIZPILOT_CURSOR_SECRET`, `BIZPILOT_WORKER_SECRET`, `bizpilot_worker` / `bizpilot_drain_session` / `bizpilot_storage_worker` strong DB passwords.

---

## 8. Consolidated Execution Roadmap

| Workstream                                     | Objectives & Exact Tasks                                                                                                                                                                                                                                                                                                                                                                                                                              | Dependencies                               | Effort       | Can Run Without External Accounts?      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------ | --------------------------------------- |
| **WS-P1: Pre-Cloud Code Fixes**                | 1. Add HTTP transport (`BIZPILOT_PARSER_URL` + HMAC) + HTTP server entrypoint to `services/pdf-parser` & `parser-client.ts` (keep local Docker mode).<br>2. Update `pricing.ts` (`250n`/`2000n`).<br>3. Add `/documents` UI page (if in pilot scope).<br>4. Add Sign-Up, Forgot/Reset Password, Email Verification notice, Member Invite flow, `/api/health`, `/privacy`, `/terms`.<br>5. Add `.github/workflows/ci.yml` + `vercel.json` cron config. | Owner approval of code scope               | **3–5 days** | **Yes** (100% local)                    |
| **WS-P2: Cloud Provisioning & Secrets**        | 1. Initialize Git repo & push to GitHub.<br>2. Provision Supabase Pro, apply `13` migrations, create `bizpilot-documents` bucket, rotate worker DB role passwords.<br>3. Provision Cloud Run service for `services/pdf-parser` (no-egress/IAM).<br>4. Configure Resend SMTP & OpenAI API key + spend cap.<br>5. Provision Vercel Pro project, env vars, domain/SSL.                                                                                   | External accounts & billing (`\$47.50/mo`) | **1–2 days** | **No** (Requires accounts & Owner auth) |
| **WS-P3: Staging Verification & Pilot Launch** | 1. Deploy to staging.<br>2. Run live OpenAI smoke tests (`/assistant/questions`, `/memories`, PDF upload $\to$ Cloud Run parser $\to$ RAG $\to$ delete/purge).<br>3. Verify auth emails, password reset, RLS isolation, and worker drain cron.<br>4. Onboard 2–5 controlled pilot businesses.                                                                                                                                                         | WS-P1 + WS-P2                              | **1–2 days** | **No** (Requires staging)               |

**Critical Path:** `Owner Approval` $\to$ `WS-P1 (Parser HTTP transport + Auth/Invite + Pricing fix)` $\to$ `WS-P2 (Supabase Pro + Cloud Run + Vercel Pro + OpenAI Key)` $\to$ `WS-P3 (Live Staging Smoke & Pilot Onboarding)`.

---

## 9. Critical Dependencies & Risks

- **Cloud Run Cold Starts / 30s Timeout:** First PDF parse after scale-to-zero may take 1–3s cold start; `parser-client.ts` `30s` timeout accommodates this, and `document_jobs` retries up to `5` attempts.
- **OpenAI Cost Spike Risk:** Mitigated by `25_000_000` micro-USD (`$25/mo`) per-business DB cap **once `pricing.ts` is updated to `$0.25/$2.00`**, plus OpenAI org-level hard cap.
- **Supabase Built-in SMTP Limit:** Default `2` emails/hr will immediately block pilot sign-ups/resets unless custom SMTP (Resend) is wired before launch.

---

## 10. Explicit Authorization Decisions Required From Owner

1. **Approve WS-P1 Code Changes:** Authorize updating `parser-client.ts` + `services/pdf-parser` for HTTP container mode, fixing `pricing.ts` (`gpt-5-mini` `$0.25/$2.00`), adding `/api/health`, and adding Auth (`Sign-Up` / `Reset Password`) + `Member Invite` UI.
2. **Pilot Document Upload Scope:** Confirm whether to include a `/documents` upload/management UI page in the initial pilot or keep document ingestion API-only initially.
3. **Approve Infrastructure & Spend (~₹4,000–₹4,800/mo):** Authorize creating/paying for Vercel Pro (`$20/mo`), Supabase Pro (`$25/mo`), OpenAI API (`$5–$25` cap), Google Cloud Run (free tier), Resend (free tier), and domain registration.
4. **Approve Git Initialization & CI/CD:** Authorize `git init`, `.github/workflows/ci.yml`, and pushing to a private GitHub repository.
5. **Confirm Legal/Privacy Policies:** Provide or approve business entity name, support email, and data retention terms for `/privacy` and `/terms`.

---

## 11. Objective Production Go / No-Go Criteria

Launch is **GO** only when **every** item below is verified on **staging** with zero failures:

1. `typecheck`, `lint`, `pnpm test`, `pnpm build`, and `ws1`–`ws4` + `authenticated-workflows` pass on CI.
2. `parser-client.ts` successfully parses a real PDF via the deployed isolated Cloud Run container (with egress disabled and `30s` timeout enforced).
3. `pricing.ts` reflects `$0.25/1M` input and `$2.00/1M` output for `gpt-5-mini`, and live OpenAI `/assistant/questions`, `/memories` embedding, and document RAG pass end-to-end.
4. Email verification, password reset, and member invitation work end-to-end via custom SMTP.
5. Zero local-dev secrets or `NODE_ENV !== 'production'` fallbacks are active; `BIZPILOT_CURSOR_SECRET`, `BIZPILOT_WORKER_SECRET`, `BIZPILOT_SUPABASE_JWT_SECRET`, and worker DB passwords are rotated.
6. Scheduled worker drain processes queued uploads and purges deleted documents automatically, and external error/health alerting is active.
