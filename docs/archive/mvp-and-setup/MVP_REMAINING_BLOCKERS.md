# BizPilot AI — Master MVP Remaining Blockers & Next Actions

**Project:** BizPilot AI  
**Workspace:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 18, 2026  
**Status:** MVP Frontend Implementation Complete; Environment & Operational Gates Documented for Owner Approval

---

## 1. Overview

The MVP frontend build for BizPilot AI is complete, fully integrated with all backend contracts, and all local release verification gates (TypeScript, ESLint, Unit Tests, Workspace Integrity, Production Build, and HTTP Smoke Server) pass with zero errors.

In accordance with `AGENTS.md` ("Never claim a test passed without running it. Report remaining blockers and the next bounded task"), this document identifies external gates, environment constraints, and pending owner decisions required before production release.

---

## 2. Identified Blockers & Approval Gates

### 2.1. Next.js Dependency Security Advisory (Approval Required)
- **Observation:** During `next build`, Next.js emits an advisory regarding known security advisories on `next@16.4.3` (`https://registry.npmjs.org/-/npm/v1/security/advisories/bulk`).
- **Policy Enforcement:** Per `AGENTS.md` ("No silent stack replacements or package upgrades... Dependencies and SDK versions must be pinned after approval"), automated upgrades (`next upgrade --agent=security` or `pnpm update next`) were not executed autonomously.
- **Recommended Action for Owner:** Review the advisory and authorize pinning Next.js to an approved patched version (e.g., `16.4.4` or the latest stable Next.js release) in an isolated, reviewable package update patch.

---

### 2.2. Database Integration Test Environment Limitation (Host OS Constraint)
- **Observation:** The backend integration test harness (`tests/integration/*.test.ts`) is designed for Linux CI environments with local PostgreSQL 15 binaries located at `/usr/lib/postgresql/15/bin` and Unix domain socket IPC (`/tmp/.s.PGSQL.5432`). On native Windows host environments without WSL or Docker Desktop active, direct execution of the database integration test suite fails due to path resolution and POSIX socket semantics.
- **Mitigation Completed:** All 27 unit tests (`tests/unit/*.test.ts`), client contracts, and the live local HTTP server smoke tests (`pnpm run test:smoke`) run natively on Windows and pass with 100% success.
- **Recommended Action for Owner:** Execute the full database integration test suite inside a Linux Docker container or GitHub Actions CI runner where PostgreSQL 15 is installed at the expected path.

---

### 2.3. Live Supabase Project Provisioning & Auth Provider Binding
- **Observation:** The frontend safely degrades and displays actionable configuration errors when Supabase environment variables are unconfigured. For live, persistent, multi-tenant operation with actual users:
  1. A Supabase project (cloud or self-hosted) must be provisioned.
  2. The 7 versioned migrations (`supabase/migrations/202610240001_core.sql` through `202610240007_idempotency_retention.sql`) must be executed against the Supabase database.
  3. `.env.local` must be populated with:
     ```env
     NEXT_PUBLIC_BIZPILOT_SUPABASE_URL=https://<your-project>.supabase.co
     NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-key>
     BIZPILOT_SUPABASE_URL=https://<your-project>.supabase.co
     BIZPILOT_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-key>
     BIZPILOT_CURSOR_SECRET=<secure-random-32-char-secret>
     ```
- **Policy Enforcement:** No external production infrastructure, database connections, or cloud accounts were provisioned or modified.

---

### 2.4. Git Scope & Version Control
- **Observation:** `git init`, `git commit`, and `git push` remain strictly unauthorized under `AGENTS.md` ("Never commit, push, deploy, initialize infrastructure, or change accounts without explicit authorization").
- **Current State:** All implemented work, UI components, tests, and reports reside safely in the working workspace `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai` with `.bak` backups preserved for modified baseline files.
- **Recommended Action for Owner:** Review the implemented frontend diff and provide explicit authorization to initialize Git or create the initial MVP frontend commit.

---

## 3. Explicit Out-of-Scope Capabilities (Charter Boundaries)

To preserve product focus and adhere to `AGENTS.md` and `DECISIONS.md`, the following capabilities remain intentionally deferred to later authorized phases:
1. **AI / RAG Decision Assistant:** Conversational query interface, vector embeddings (`pgvector`), and LLM provider integration are strictly deferred until Phase 1B/Phase 2 authorization.
2. **Document OCR & Storage Uploads:** Supabase storage bucket security policies are defined in SQL, but file ingestion UI is deferred.
3. **Statutory Tax & Accounting Filing:** BizPilot AI is an operational SaaS decision-support system, not an ERP or statutory tax compliance tool.
4. **Third-Party Payment Gateways:** Payments are recorded as inward collections for accounts receivable ledgering; direct payment processing is not part of the v1 scope.

---

## 4. Immediate Recommended Next Steps

1. **Owner Review:** Review the three deliverable reports:
   - `MVP_FRONTEND_IMPLEMENTATION_REPORT.md`
   - `MVP_FRONTEND_VERIFICATION_REPORT.md`
   - `MVP_REMAINING_BLOCKERS.md`
2. **Local Preview:** Launch the interactive Next.js application locally for demonstration:
   ```bash
   pnpm run dev
   ```
   Navigate to `http://localhost:3000` to review the dashboard, navigation shell, and operational workflows.
3. **Authorize CI / Docker Execution:** Run the PostgreSQL integration test suite in a Linux/Docker environment.
4. **Authorize Git Commit:** Issue explicit approval to commit the verified MVP frontend implementation into version control.
