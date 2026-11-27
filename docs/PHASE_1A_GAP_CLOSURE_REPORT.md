# Phase 1A gap-closure and forensic verification report

Date: October 24, 2026. Scope: authorized Phase 1A backend integrity, local verification, idempotency retention and pre-database denial telemetry. Historical Phase 0.2 evidence is preserved and was not rewritten.

## A. Executive result

**PARTIAL — code-level gaps were closed where safely possible, but real Supabase Auth/PostgREST and production operations remain unverified.**

The current repository was inspected independently. The existing Phase 1A implementation still existed, the historical test claims were rerun, and the code-level portions of the two locally actionable gaps were repaired:

- A bounded, maintenance-only idempotency cleanup operation now redacts committed response/request data and leaves a minimal replay-blocking tombstone. It does not delete the row because row deletion would allow the same idempotency UUID to execute a financial command again.
- Pre-database denials now generate structured, redacted security events with category, stable code, correlation ID, method, path, status and environment. No durable external sink or alerting system was configured.

The real local Supabase Auth/PostgREST path remains **BLOCKED / NOT VERIFIED** because the environment has no Supabase CLI, no Docker executable, no `supabase/config.toml`, and no running local Supabase stack. No remote or production target was contacted.

This result is not production-ready and does not approve O-02, O-04, O-05, O-07 or O-08.

## B. Previously reported results independently checked

Environment: Debian Linux container; Node `v22.23.3`; npm `10.9.9`; pnpm `10.28.2`; PostgreSQL `15.19`; Next `16.4.3`; synthetic fixture `phase1a-synthetic-v1`; fresh private Unix-socket PostgreSQL cluster for every database run; no remote database or provider credentials.

| Historical claim | Current verification | Evidence |
|---|---|---|
| Type checking passed | **Rerun and passed** | `pnpm run typecheck`, exit 0 |
| Lint passed | **Rerun and passed** | `pnpm run lint`, exit 0 |
| Unit tests 17/17 | **Rerun and expanded: 19/19 passed** | `pnpm test`; two structured-denial tests were added |
| Database integration 16 | **Rerun and expanded: 17/17 passed** | `pnpm run test:integration`; one retention-cleanup test was added |
| Database security 18 | **Rerun and expanded: 19/19 passed** | `pnpm run test:security`; one maintenance-boundary test was added |
| Combined database 34/34 | **Rerun and expanded: 36/36 passed** | `pnpm run test:database`; 17 integration + 19 security |
| Next.js build passed | **Rerun and passed** | `NEXT_TELEMETRY_DISABLED=1 pnpm build` |
| Local HTTP smoke 6/6 | **Rerun and passed** | `pnpm run test:smoke`; six unauthenticated loopback checks |
| Dependency audit clean | **Rerun and passed** | `pnpm audit`; no known vulnerabilities found |
| Workspace validation | **Rerun and passed** | `pnpm run check:workspace`; 20 Markdown files, 42 relative links, balanced fences, 7 migrations, exactly 16 application tables |
| Six migrations applied | **Current state is seven migrations** | `node scripts/test-database.mjs migrate` runs all seven on a fresh cluster; migration 007 is additive retention/security repair |

The historical 17/34 counts remain accurate for the earlier implementation state. They are superseded for the current source by the expanded 19/36 test counts, not erased.

## C. Gap-by-gap results

### Gap A — real local Supabase Auth/PostgREST integration

| Gap | Existing state | Change made | Test evidence | Remaining limitation |
|---|---|---|---|---|
| Auth/PostgREST integration | Existing tests used a synthetic `auth.uid()` fixture and an injected server transport. No local Supabase stack was present. | No external integration change was made. The existing synthetic tests were preserved and the real server adapter remains fail-closed. | `pnpm run test:database` passed with ordinary SQL sessions; `pnpm run test:smoke` passed six unauthenticated loopback requests; these are not Auth/PostgREST evidence. | **BLOCKED / NOT VERIFIED.** `command -v supabase` and `command -v docker` returned no executable; `supabase/config.toml` is missing; `pg_lsclusters` showed only the inactive package-created PostgreSQL cluster. No disposable Auth users, JWTs or PostgREST requests could be created safely. |

The repository did not contain a Supabase local configuration or an approved local Auth/PostgREST runner. I did not install a global CLI, start an unconfigured service, use the inactive default cluster as a Supabase substitute, or connect to a remote URL. The existing tests continue to state their synthetic boundary explicitly.

### Gap B — physical idempotency retention cleanup

| Gap | Existing state | Change made | Test evidence | Remaining limitation |
|---|---|---|---|---|
| Idempotency cleanup | Expiry was checked on replay, but no maintenance operation existed. Deleting rows would make old UUIDs reusable. | Added `supabase/migrations/202610240007_idempotency_retention.sql`, a `bizpilot_maintenance` NOLOGIN/NOBYPASSRLS role and `app_private.cleanup_expired_idempotency(limit)`. It redacts the response and request fingerprint, marks the row `expired`, and retains a minimal tombstone. It also scopes the previous `idempotency_actor` policy to `bizpilot_command`. Added `scripts/cleanup-idempotency.mjs`, which refuses any non-owned/non-synthetic target. | `pnpm run test:integration`: retention test passed. It proves eligible committed data is redacted, the same key still returns `IDEMPOTENCY_EXPIRED`, and an in-progress row is preserved. `pnpm run test:security`: ordinary authenticated callers cannot execute cleanup; maintenance role is non-login and non-BYPASSRLS. | `pnpm run maintenance:cleanup-idempotency` was intentionally **BLOCKED** without `BIZPILOT_MAINTENANCE_SOCKET` and `BIZPILOT_TEST_DATABASE=bizpilot_synthetic`. No scheduler, pg_cron, cloud job or production retention operation was configured. Tombstone rows remain by design to preserve duplicate protection. |

This is a safe code-level remedy, not proof of scheduled operational retention. A future approved maintenance environment must invoke the bounded function using an explicitly local/test or reviewed internal maintenance identity, then observe counts and failures without deleting financial history.

### Gap C — pre-database authorization denial telemetry

| Gap | Existing state | Change made | Test evidence | Remaining limitation |
|---|---|---|---|---|
| Early denial events | The route passed `{requestId, code}` to an ad hoc `console.warn`; categories, method/path/status and redaction were not explicit. | Added `src/server/security-events.ts`; `createHandler` now builds a structured `security_denial` event. The route emits only JSON-safe fields: category, code, request ID, method, pathname, status and environment. No headers, token, cookie, body, query string, reason, SQL or financial payload is emitted. | `pnpm test`: 19/19 passed. Tests cover authentication, validation, allowed requests producing no denial event, sink failure safety and payload redaction. `pnpm run test:security`: audit/event redaction suite passed. | Event generation and local observation are verified. There is no durable log store, retention policy, alerting, SIEM, or production collection. `console.warn` is an event sink, not durable operational evidence. |

The event boundary deliberately does not claim an actor ID when authentication has not been safely established. Business IDs are also omitted from the event payload; the pathname may contain only the bounded request path and no query string.

## D. Forensic security review findings

### Finding F-01 — maintenance policy conflict blocked cleanup

**Severity:** High operational correctness issue within the new maintenance path; fixed and retested.

The original `idempotency_actor` RLS policy had no explicit role qualifier, so it applied to the maintenance role and blocked the cleanup update. Migration 007 now scopes it to `bizpilot_command` and gives the NOLOGIN maintenance role its own internal policy. The retention test passed after this repair. This finding did not expose tenant data or change ordinary user access, but it prevented the authorized cleanup operation from functioning.

### Finding F-02 — early denial telemetry was underspecified

**Severity:** Medium observability/security-evidence issue; fixed and retested.

The prior event shape could not distinguish authentication, validation, routing and dependency failures and did not carry method/path/status. The new structured event generator fixes the shape and tests redaction. Durable persistence remains intentionally unconfigured.

### No unresolved critical/high tenant or financial finding from this pass

The fresh-cluster suites passed tenant isolation, forced RLS/grant denial, Member expense ownership, cost omission, composite foreign keys, sale/stock atomicity, payment concurrency, invoice snapshots, replay conflicts, fault rollback and maintenance authorization. This is local evidence, not an independent security review or production-security claim.

Signed cursors were also exercised by the existing unit and handler tests for tampering, expiry, actor/business/resource/filter mismatch and secret-length failure. No cursor-signing material is returned in the HTTP response or telemetry event.

## E. Test evidence and environment classification

| Exact command | Result | Environment/classification |
|---|---|---|
| `pnpm run typecheck` | Passed, exit 0 | Local TypeScript; no external service |
| `pnpm run lint` | Passed, exit 0 | Local ESLint 10.13.0 |
| `pnpm test` | 19 passed, 0 failed | Unit and injected-handler tests; synthetic transport |
| `pnpm run test:integration` | 17 passed, 0 failed | Fresh local PostgreSQL 15.19; ordinary SQL roles; synthetic Auth fixture |
| `pnpm run test:security` | 19 passed, 0 failed | Fresh local PostgreSQL 15.19; direct grants/RLS/role tests; synthetic Auth fixture |
| `pnpm run test:database` | 36 passed, 0 failed | Union of the two fresh-cluster suites; migration 007 included |
| `NEXT_TELEMETRY_DISABLED=1 pnpm build` | Passed | Local Next webpack build; no deployment |
| `pnpm run test:smoke` | 6 passed | Live local built Next server on loopback; unauthenticated requests only |
| `pnpm audit` | No known vulnerabilities | Time-specific npm advisory query; not application-security proof |
| `pnpm run check:workspace` | Passed: 20 Markdown, 42 links, 7 migrations, 16 tables | Static workspace consistency |
| `pnpm run maintenance:cleanup-idempotency` | Blocked, exit 2 by design | Safe guard refused missing owned local socket/database; no remote fallback |
| `command -v supabase; command -v docker; test -f supabase/config.toml` | CLI absent; Docker absent; config missing | Local Auth/PostgREST prerequisite check; blocked |

Distinct current automated counts: **19 unit tests + 17 integration tests + 19 security tests = 55 unit/database tests**, plus six live HTTP smoke checks. The combined command reports 36 because it runs the 17 + 19 SQL suites, not 36 additional tests.

## F. Change inventory

### Created

- `docs/PHASE_1A_GAP_CLOSURE_REPORT.md` — this forensic closeout.
- `src/server/security-events.ts` — structured, redacted pre-database denial event generation.
- `supabase/migrations/202610240007_idempotency_retention.sql` — bounded maintenance/tombstone cleanup and role-scoped idempotency policy repair.
- `scripts/cleanup-idempotency.mjs` — local-only maintenance invocation with target safety checks.

### Modified

- `src/server/http.ts`, `src/app/api/[...segments]/route.ts` — structured denial event wiring.
- `tests/unit/boundaries.test.ts` — event classification/redaction/allowed-operation tests.
- `tests/database/integration.test.ts` — physical response redaction, tombstone replay protection and in-progress preservation.
- `tests/database/security.test.ts` — maintenance function access and maintenance-role restrictions.
- `docs/PHASE_1A_IMPLEMENTATION_REPORT.md` — current counts, migration 007, gap state and final evidence.
- `docs/IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md` — retention/tombstone and telemetry design evidence.
- `docs/TRACEABILITY.md`, `docs/TEST_STRATEGY.md`, `README.md`, `AGENTS.md`, `docs/DECISIONS.md` — current verification commands, scope and limitations.

No files were deleted. No Phase 0.2 historical audit file was rewritten.

## G. Operational readiness

| Area | Current status |
|---|---|
| Core SQL/backend implementation | Implemented; fresh local migrations and tests pass |
| Financial and tenant behavior | Locally tested with synthetic identities and ordinary SQL sessions |
| Idempotency redaction/tombstone cleanup | Implemented and locally tested; manual invocation guard exists |
| Early denial event generation | Implemented and unit-tested; local console sink only |
| Real local Supabase Auth/PostgREST | Blocked/not verified; no CLI/Docker/config/stack |
| Production Auth, email, recovery, MFA | Not configured; O-07 remains open |
| Production log persistence/retention/alerting | Not configured; O-04/O-05 remain open |
| Cleanup scheduling | Not configured; O-04 remains open |
| Load, backup/restore, deployment and migration rehearsal | Not run |
| AI/RAG, documents, memory, UI, deployment | Excluded and not started |

## H. Approval gates and exclusions

O-02, O-04, O-05, O-07 and O-08 remain OPEN. Local synthetic Auth does not approve external account security. The cleanup function does not approve a production scheduler or retention policy. Structured events do not approve production log storage or legal retention. No external provider, production database, Supabase project, Vercel project or Git operation was used.

No frontend, AI/RAG, memory, document worker, storage, deployment or other excluded work was started. The project directory is not a Git repository; no initialization, branch, commit, merge, push or remote operation occurred.

## I. Next bounded step

To close Gap A, an explicitly approved isolated local Supabase environment is required: install/use a pinned Supabase CLI, run Docker, create a local `supabase/config.toml`, start only the local stack, create disposable Auth users, exercise the actual JWT/PostgREST path, and clean up the synthetic business. Until that prerequisite is authorized and available, the current qualification remains **PARTIAL**.
