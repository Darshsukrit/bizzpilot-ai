# Phase 1A implementation report

Date: October 24, 2026. Authorization: the owner's user message headed **PHASE 1A — EXPLICIT OWNER AUTHORIZATION**, recorded in `DECISIONS.md` and `OWNER_APPROVAL_PACKET.md`. No signature or external verification is claimed.

## Result

**Implemented and locally tested; overall qualification PARTIAL, not production/pilot-ready.** The authorized core database/backend now exists, rather than only a plan. Local unit, SQL authorization/integration and live unauthenticated HTTP checks execute. Bounded idempotency-retention redaction/tombstones and structured pre-database denial events are now implemented and tested. Hosted Supabase Auth/PostgREST, external operational configuration, durable log collection and scheduled cleanup remain unverified or unconfigured. See `PHASE_1A_GAP_CLOSURE_REPORT.md` for the forensic closeout.

No AI/RAG, document processing/storage, memory, dashboard/UI feature, external provisioning, production access, deployment or Git initialization/commit/push was performed. No `.env` file was created/modified and no credentials or private notes were copied into project artifacts. `docs/PHASE_0_2_FINAL_AUDIT_REPORT.md` was not edited.

## Implemented files and controls

| Paths | Actual implementation |
|---|---|
| `supabase/migrations/202610240001_core.sql` | Exactly 16 approved application tables, exact INR numerics, tenant-safe composite relationships, keys/indexes, RLS enabled/forced, least-privilege roles and explicit policies |
| `supabase/migrations/202610240002_guards.sql` | Bounded SQL validation, timestamp/date/config rules, immutable history and deferred ledger consistency triggers |
| `supabase/migrations/202610240003_operations.sql` | Safe workspace creation, existing-member/config changes, contacts/catalog lifecycle, expense submission/draft/post/reversal and submitter ownership |
| `supabase/migrations/202610240004_financial.sql` | Atomic sale/items/stock/movements, opening/manual stock, sale void, invoice drafts/issue/snapshots, partial payments, full reversals and zero-net-paid void |
| `supabase/migrations/202610240005_reads.sql` | Explicit safe/private projections, cost restrictions, Member-own-expense reads/counts/joins, context resolution, keyset lists, classification-date filters and invoice as-of balances |
| `supabase/migrations/202610240006_commands.sql` | Named hardened RPC wrappers, verified-email workspace guard, per-actor/business/operation retry locks, per-business write serialization, audit, SHA-256 JSONB fingerprints, exact replay and 30-day expiry rejection |
| `supabase/migrations/202610240007_idempotency_retention.sql` | Maintenance-only bounded idempotency redaction/tombstones, replay protection after cleanup, and role-scoped idempotency policy repair |
| `src/modules/*/public.ts`, `src/shared/contracts.ts` | Public module command contracts, strict Zod validation, exact decimal strings and bounded arrays/quantities |
| `src/server/{session,dal,cursor,errors,http,security-events}.ts` | Server-only verified-user adapter, re-resolved membership/module/role checks, defensive projection checks, HMAC cursors, safe errors, body caps, named-route dispatcher and structured redacted denial events |
| `src/app/api/[...segments]/route.ts` | Thin Next.js App Router GET/POST/PATCH entry point; no frontend feature |
| `tests/unit/boundaries.test.ts` | Unit/schema/cursor/authentication-boundary/error-redaction tests |
| `tests/database/{auth-fixture.sql,helpers.ts,integration.test.ts,security.test.ts}` | Clearly synthetic auth setup; ordinary-role SQL tests, controlled administrative fixture/fault setup, retention/financial/security/concurrency checks and injected-auth handler integration |
| `scripts/test-database.mjs`, `scripts/smoke-server.mjs`, `scripts/check-workspace.mjs`, `scripts/cleanup-idempotency.mjs` | Owned isolated cluster lifecycle, owned loopback Next server smoke, scope/link/fence checks, source fingerprint and local-only maintenance invocation |
| `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `eslint.config.mjs`, `.nvmrc`, `.gitignore`, `next-env.d.ts` | Pinned toolchain, actual scripts, strict TypeScript/lint/build and generated-artifact exclusions |

All existing decision/acceptance/traceability identifiers were preserved. README, current authorization, approval packet, data/security/API/acceptance specs, resources, test strategy and traceability were updated to distinguish historical design from implemented behavior. Implementation Pack 1 was created before bootstrap and includes the 16-entity ERD, privilege matrix, lifecycle choices, exact pins and migration/recovery boundaries.

### Expense rule

Members submit and read their own permitted expense rows only. This holds in SQL RLS, direct safe views, detail/list/count/sum/filter tests and server projection checks. Owner/Admin can read their authorized business ledger. Only Owner/Admin edit/post existing drafts or reverse posted expenses. Reversals preserve the original submitter and posted record. Neither UI hiding nor a service-role shortcut is used.

### Financial and retry behavior

PostgreSQL numeric arithmetic is authoritative. INR-only money is returned as decimal strings; retail quantities are whole and service quantities have up to three decimals. Issued financial snapshots remain immutable. Sale and stock effects commit with audit/idempotency, insufficient stock rolls back, partial payments lock invoices and reject overpayment, and reversals append compensating effects. Tested two-connection races cannot oversell or overpay.

Idempotency is scoped to business + actor + operation + UUID, with canonical JSONB object key order and request fingerprints. Equal requests replay the original protected DTO; mismatch and expired/in-progress attempts return safe conflicts. Replays repeat current permission/module checks. Migration 007 adds bounded maintenance redaction: committed records past expiry lose their result and original request fingerprint but remain as minimal `expired` tombstones, so the same UUID cannot be reused for a financial command. Active writes within a business deliberately serialize for correctness; throughput under load was not benchmarked.

## Executed checks and observed results

Environment: local Debian Linux container; Node 22.23.3; npm 10.9.9; pnpm 10.28.2; PostgreSQL 15.19 (`15.19-0+deb12u1`); Next 16.4.3; fixture `phase1a-synthetic-v1`. Exact direct dependency pins and the pre-install compatibility evidence are in Implementation Pack 1 and the lockfile. No remote database or provider credentials were needed for these checks.

| Exact command | Observed result | Status / scope |
|---|---|---|
| `node scripts/test-database.mjs migrate` | All seven forward SQL files applied to a fresh socket-only cluster | EXECUTED AND PASSED; repeated fresh migrations also run before each SQL suite |
| `pnpm run typecheck` | Exit 0, no TypeScript errors in the final serial/non-build-concurrent run | EXECUTED AND PASSED |
| `pnpm run lint` | Exit 0, no lint errors | EXECUTED AND PASSED |
| `pnpm test` | 19 tests, 19 passed, 0 failed, 0 skipped | EXECUTED AND PASSED; unit/boundary and structured-denial suite |
| `pnpm run test:integration` | 17 tests, 17 passed, 0 failed, 0 skipped | EXECUTED AND PASSED; financial/workspace plus retention-redaction suite |
| `pnpm run test:security` | 19 tests, 19 passed, 0 failed, 0 skipped | EXECUTED AND PASSED; direct-role security, maintenance-boundary and telemetry-redaction suite |
| `pnpm run test:database` | Final combined run: 36 tests, 36 passed, 0 failed, 0 skipped | EXECUTED AND PASSED; same 17 integration + 19 security tests, not 36 extra tests |
| `NEXT_TELEMETRY_DISABLED=1 pnpm build` | Successful webpack compilation, TypeScript, page collection and tracing; dynamic `/api/[...segments]` route | EXECUTED AND PASSED; local build, not deployment |
| `pnpm run test:smoke` | 6 live loopback HTTP checks passed; expected 401 safe envelopes/no-store for unauthenticated core routes | EXECUTED AND PASSED; owned Next server stopped afterward |
| `pnpm audit --prod` | No known vulnerabilities found | EXECUTED; time-specific production dependency advisory check |
| `pnpm audit` | No known vulnerabilities found | EXECUTED; time-specific full dependency advisory check |
| `pnpm run check:workspace` | 20 Markdown files, 42 relative links, balanced fences, 7 migrations, exactly 16 application tables | EXECUTED AND PASSED; static structure only |
| `pnpm run maintenance:cleanup-idempotency` | Blocked with safe exit 2 because no owned local maintenance socket/database was configured | EXECUTED; no remote fallback or production cleanup |

There are **55 distinct automated unit/database tests**: 19 unit + 17 integration + 19 security, plus **6 live HTTP smoke checks**. Repeated runs and subset commands do not inflate that count. Every check was bounded by a shell timeout of at most five minutes. Database/server processes created for successful checks were stopped; synthetic temporary diagnostic directories were retained outside the workspace.

### Source revision without Git

No Git repository was detected from the mounted project directory. No initialization, staging, commit, branch, remote or push was attempted; a Git diff/revision is therefore unavailable. Source files were inspected directly and verified through the checks above. `check:workspace` hashes sorted relative source paths and file bytes for 37 implementation/test/toolchain files, excluding docs and generated build/dependency output:

```text
7e3181efa0536a8d9f20632d8c8eaa3813c442aa8fb10738c47b40f580c1d794
```

This fingerprint identifies the checked source set; it is not a signature, a Git commit or proof of security. Documentation-only edits to this report do not change it.

## Failures encountered and repaired

- Dependency installation initially timed out while copying Next's thousands of files on the Windows-mounted filesystem. An offline retry failed with an incomplete Next tarball. The default pnpm store also lived on that mount; moving **both** the virtual store and package store into container-local `/tmp` completed installation. No package version was silently upgraded. The unsupported initial ESLint pin was explicitly reselected/documented before the successful install.
- Initial migration execution caught a PL/pgSQL CASE-expression parse error. It was corrected, then all six migrations applied successfully in a new cluster.
- First integration run: **7/12 passed, 5 failed**. A shared history trigger referenced columns absent from some row types; local variable labels were missing in three SQL functions. Table-specific branches and explicit labels fixed the causes. The original 12 tests then passed; coverage was subsequently expanded to 16.
- First security run: **11/16 passed, 5 failed**. Ordinary safe-view access could not execute private RLS helpers, and an owner-target membership guard was hidden by the UPDATE policy during SELECT FOR UPDATE. The solution kept private helpers inaccessible, introduced the allowlisted public read bridge, and used the existing serialization lock plus explicit owner guard. No security test was removed or weakened. Coverage later expanded to 18.
- First unit run: **13/14 passed, 1 failed**. Zod refinements still ran after a regex failure, so a malformed quantity reached BigInt parsing. Pipelining lexical validation before the numeric refinement fixed it; the same protection was applied to positive-money validation. Coverage later expanded to 17.
- An early lint invocation preceded creation of TypeScript test files and reported the tests directory as ignored; the completed test files are now linted successfully.
- One typecheck run overlapped a build replacing `.next/types`, causing a missing generated-file error. The build itself passed TypeScript; standalone typecheck was rerun after the build and passed. The runbook now explicitly forbids concurrent typecheck/build.
- The Supabase documentation fetch exceeded the tool's size limit. The pinned installed SDK source/TSDoc was read instead before using `getUser(jwt)`. No external Auth request was represented as verified.
- The first retention migration test exposed that the original unqualified `idempotency_actor` policy also applied to the maintenance role and blocked cleanup. Migration 007 scopes that policy to `bizpilot_command`; the maintenance redaction/tombstone and ordinary-caller denial tests then passed.

## Remaining gaps and unexecuted checks

1. **Supabase transport/configuration is unverified.** Local tests emulate `auth.uid()` through a clearly separated fixture; they do not validate JWT signatures, Auth revocation behavior, PostgREST schema exposure, hosted role ownership/grants, email/MFA/recovery or account configuration. This session confirmed no Supabase CLI, Docker executable or local Supabase config exists. O-07 and the relevant hosting gates remain open.
2. **Cleanup code is implemented, scheduling is not.** Committed idempotency response/request data is redacted after expiry and a replay-blocking tombstone remains. The safe local maintenance script refuses any non-owned target. No scheduled purge, pg_cron job, cloud job or production retention operation was installed; O-04/O-05 remain open.
3. **Denial event durability has explicit limits.** Early denials now produce structured redacted events, and authorized-business SQL command failures still attempt append-only denial records. There is no durable log store, retention policy, alerting or external collection. Caller rollback can also roll back a database denial audit.
4. **Operational readiness remains unverified.** No load/latency benchmark, comprehensive rate-limiting setup, hosted connection configuration, production migration lock rehearsal, backup/restore drill or disaster recovery test was run. Per-business serialization and the safe read bridge prioritize correctness, not a proven throughput target.
5. **Coverage is substantial, not exhaustive.** Tested cases include real stock/payment races, replay conflicts, fault rollback, role demotion/revocation, direct DML/helper denial, cross-tenant references, cost/expense projections and handler integration. This is not exhaustive fuzzing of every role/route/filter/financial edge or independent security review. The live server smoke checks unauthenticated behavior only; authenticated handler tests inject the synthetic SQL transport.
6. **Excluded phases were not tested or implemented.** No storage/parser/worker, AI/RAG/memory, UI/browser E2E, provider evaluation, external provisioning or deployment checks were attempted. Their absence is intentional scope control, not a skipped passing test.

O-02, O-04, O-05, O-07 and O-08 are unchanged and OPEN. O-06 pilot selection is unchanged. Local evidence must not be relabeled production security, compliance or external-pilot approval.

## Handoff

Use README's local commands to reproduce the foundation. The maintenance command requires `BIZPILOT_MAINTENANCE_SOCKET` matching an owned `/tmp/bizpilot-phase1a-*` socket and `BIZPILOT_TEST_DATABASE=bizpilot_synthetic`; it refuses remote fallback. Do not connect to production or provision a service to fill a test gap. The next bounded qualification work is, only with an approved isolated Supabase target, to verify the real Auth/PostgREST path. Stop at this Phase 1A boundary; do not start later product phases or Git/deployment work. See `PHASE_1A_GAP_CLOSURE_REPORT.md` for the forensic closeout.
