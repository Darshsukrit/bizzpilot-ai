# Implementation Pack 1: database and security

Date: October 24, 2026. Authority: the owner's **PHASE 1A — EXPLICIT OWNER AUTHORIZATION**, recorded in DECISIONS. This pack is written before project installation/bootstrap. Design is not executed evidence; see PHASE_1A_IMPLEMENTATION_REPORT for results.

## O-03 local baseline, selected before installation

Registry metadata was queried with `npm view <package>@<version> version engines peerDependencies --json`; Debian candidates were queried after `apt-get update -qq`. Exact selections:

| Component | Pin | Selection evidence |
|---|---|---|
| Node | 22.23.3 | Existing `node --version`; satisfies Next >=20.9 and Supabase >=22 |
| npm (bootstrap only) | 10.9.9 | Existing `npm --version` |
| pnpm | 10.28.2 | Registry engines >=18.12; project-local invocation avoids global config |
| Next | 16.4.3 | Registry version/engines; official installation page confirms Node >=20.9 |
| React / React DOM | 19.3.1 / 19.3.1 | Registry versions and matching DOM peer; Next permits React 19 |
| TypeScript | 5.9.3 | Explicit conservative pin; Zod supports TS >=5.5; selected lint peer >=4.8.4 <6.1 |
| Supabase JS | 2.118.0 | Registry Node >=22; user JWT only, never service-role |
| Zod | 4.6.7 | Registry version; official Zod 4.6 documentation |
| server-only | 0.0.1 | Registry version; server module import guard |
| tsx | 4.23.15 | Registry Node >=18; Node built-in test runner |
| pg (tests only) | 8.23.1 | Registry Node >=16; no production direct-DB credential path |
| ESLint / typescript-eslint | 10.13.0 / 8.72.0 | Registry engines accept Node 22.23.3; adapter accepts ESLint ^10 and TypeScript >=4.8.4 <6.1 |
| @types/node / pg | 22.19.15 / 8.15.6 | Explicit registry versions |
| @types/react / react-dom | 19.2.14 / 19.2.3 | Explicit registry versions; verify by typecheck/build |
| PostgreSQL server/client | 15.19-0+deb12u1 | Debian bookworm-security candidates; local test baseline only |

No pgvector, UI/chart libraries, AI SDK, parser or worker packages are needed or installed for this slice. PostgreSQL 15 is a local compatibility target, not a claim about an unprovisioned Supabase project. Transitive packages must be locked in pnpm-lock.yaml. Registry peer checks are preliminary; installation, audit, typecheck, build and executable tests remain mandatory. No automatic upgrades.

Official documentation retrieved for this selection: Next installation (Node/runtime and App Router); PostgreSQL 15 `CREATE FUNCTION` and row-security (definer ownership/search_path/default execution and table-owner bypass); Zod requirements (TS >=5.5). Supabase `auth.getUser` page retrieval failed the tool's 5 MB limit; inspect the pinned SDK's source/types before using its authentication API. Exact source URLs and limitations are in TECHNICAL_RESOURCES. gstack browser executables were unavailable in this container; web retrieval was used, not a claimed browser flow. Earlier reconnaissance downloaded a pnpm 12.15.0 launcher; it is not this project's selected package manager and no global configuration is changed.

## Scope and observable acceptance

Bootstrap observation: the first pnpm install exceeded 300 seconds while linking packages on the mounted filesystem; it did not complete. ESLint 9.39.2 emitted an unsupported-version warning. Before retrying installation, the local tooling pins were explicitly revised to ESLint 10.13.0 / typescript-eslint 8.72.0 after querying their compatible engine/peer metadata. No application contract changed. Debian installed PostgreSQL 15.19; its package-created default cluster was not started (policy-rc.d denial). Tests will create their own temporary cluster instead.

Exactly 16 application tables. An authenticated actor can create an owner-safe workspace, perform permitted operational commands, and read only authorized records. A Member cannot read someone else's expenses or catalog cost, change stock manually, perform corrections or change security. Cross-business references, direct DML, disabled modules, stale versions and tampered retries must fail. Financial writes, audit and idempotency commit together or not at all. Racing stock/payment requests cannot exceed availability/balance.

Excluded tables, APIs and services in D-049 remain excluded. No application data or credentials are taken from `.env`; no production or remote database is contacted. Supabase Auth stays the production identity architecture; the SQL test harness supplies a clearly labeled local `auth.uid()` fixture, not a replacement authentication product.

## Implementation-level resolutions of existing contracts

These fill representation gaps, not new product capabilities; original D/ACC IDs remain unchanged.

- Expenses: existing contracts require draft edit and posted correction but omit explicit posting. `record_expense` records a posted submission by default; a validated `draft` option permits the existing draft workflow. Owner/Admin alone update drafts and invoke explicit `post_expense`; Owner/Admin reverse posted expenses. Members can submit, read their own, and cannot edit/correct. Reversal rows in `expenses` reference the original via `(business_id, reverses_id)`, copy the original submitter, have positive amount with negative ledger effect, and cannot be reversed again. No new reversal table.
- Payments: positive amounts with `kind=payment|reversal`, unique original reversal link in the same `payments` table. Reversals have negative balance effect, never negative amount. Invoice status derives from net ledger balance; amounts/snapshots are immutable after issue. `void_invoice` implements the already documented zero-net-paid void path.
- Sale void: retain immutable sale/items, mark status voided once, append compensating stock movements and audit. An original cannot be voided twice. No deletion or refund representation.
- Membership: Owner can change role/status only for an existing non-owner membership. No public invitation, arbitrary user enrollment, owner transfer or last-owner deactivation. Additional local test memberships are synthetic fixture setup only.
- Confirmation tokens: for direct API/RPC correction calls require the exact target UUID as an explicit confirmation value. This is deliberate confirmation, not an authorization credential; role/membership checks remain mandatory.
- Amounts use up to 17 integral digits and 2 decimals; retail units <=100000 per line; service quantity <=10000 with <=3 decimals; 1..100 lines. Decimal strings reject exponent/NaN/Infinity. PostgreSQL numeric rounding (ties away from zero) computes gross/net per line, then sums; discount cannot exceed the exact unrounded gross. Duplicate retail products in one sale are rejected rather than introducing ambiguous line locking.
- Idempotency fingerprints use validated JSONB with canonical object key order plus operation/target/version; monetary string spellings remain explicit input fields and correlation IDs do not affect fingerprints. Actor+business+operation+UUID locking prevents concurrent retries. Workspace retries use a deterministic actor+key workspace UUID because the business does not yet exist. Same key after 30 days is rejected as expired, not silently reposted; automatic deletion/retention jobs are not installed. The protected result stores the original permitted response DTO for exact replay, not the raw request.
- Same-business writes acquire a transaction advisory lock before authorization, then row locks as required. Configuration/membership mutation uses the same lock, preventing revocation/module-disable races. This deliberately trades per-business write throughput for simple correctness in the local foundation. Different tenants do not serialize together. Pending identical idempotency attempts receive COMMAND_IN_PROGRESS via a nonblocking actor/key lock.
- Public names follow the existing command catalogue. Additional posting/correction/membership functions complete documented workflows. No generic arbitrary-SQL or unrestricted table CRUD API is exposed.

## Database ownership and grants

Migration owner creates tables and is not used for application requests. `bizpilot_command` is NOLOGIN, NOSUPERUSER, NOBYPASSRLS and not table owner; it owns audited command functions/read projections. `bizpilot_authz` is a separate NOLOGIN minimal membership/module reader used only by private authorization helpers to avoid recursive membership RLS. Neither role is granted to authenticated callers.

All 16 application tables enable and force RLS. PUBLIC/anon/authenticated get no private table privileges or private schema usage. Default PUBLIC function EXECUTE is revoked in both application schemas. Authenticated gets only explicit safe views and named commands; commands fix search_path to pg_catalog, qualify references and recheck auth.uid/membership/role/module/target. The authz helper does not accept a caller-selected actor. No service-role, login or BYPASSRLS helper is created. SQL test setup is separately privileged solely to provision synthetic identities and apply migrations.

Executed refinement: direct view tests showed that policy-helper EXECUTE is checked as the invoking caller. Rather than expose private helpers, the public views now delegate to a tightly allowlisted read-only `bizpilot_api.projection_rows` definer. It selects explicit private projections under the non-table-owner command role and therefore still enforces RLS. Direct view counts/joins/cost/expense tests pass without granting authenticated callers private schema/helper access. The authz role also has column-limited Auth identity access for `verified_identity`; it cannot write identities.

| Tables | Read policy through approved projection | Command mutation | Delete |
|---|---|---|---|
| businesses | active own membership | owner-safe creation; no hard deletion | none |
| business_memberships | self, or same-business Owner/Admin | creation self-owner; Owner existing non-owner role/status | none |
| business_settings, business_modules | active members | Owner boundary; Admin allowlisted non-security preferences only | none |
| contacts | active member + contacts module | Member+, tenant-safe/versioned | archive only |
| products | active member + retail; cost only Owner/Admin | Owner/Admin; stock via movement only | archive only |
| services | active member + service; cost only Owner/Admin | Owner/Admin, versioned | archive only |
| expenses | expenses module AND (Owner/Admin OR own submitted_by) | own submission; draft/post/reverse Owner/Admin | none |
| sales, sale_items | retail module | atomic Member+ sale; Owner/Admin void | none |
| inventory_movements | retail module | sale or privileged adjustment/void only | none |
| invoices, invoice_items | service module | Member+ drafts/issue; privileged void | draft item replacement only |
| payments | service module | Member+ positive payments; Owner/Admin full reversal | none |
| audit_events | Owner/Admin | append safe action/object/outcome metadata | none |
| idempotency_records | actor-only internal, not public | command-owned result/hash; 30-day replay window | none |

Append-only and posted-snapshot triggers defend privileged accidental mutations as well as API denial. Composite FKs include business on contacts, catalog, items, movements, invoice/payment, reversal and creator/membership relationships. UUID source IDs are not free-form cross-table references. Unique indexes defend active SKU, invoice number and one full reversal.

## Core ERD

```mermaid
erDiagram
  businesses ||--o{ business_memberships : authorizes
  businesses ||--|| business_settings : configures
  businesses ||--o{ business_modules : enables
  businesses ||--o{ contacts : owns
  businesses ||--o{ products : owns
  businesses ||--o{ services : owns
  businesses ||--o{ expenses : owns
  business_memberships ||--o{ expenses : submits
  contacts |o--o{ expenses : associates
  expenses |o--o| expenses : reverses
  businesses ||--o{ sales : records
  contacts |o--o{ sales : purchases
  sales ||--|{ sale_items : snapshots
  products ||--o{ sale_items : references
  products ||--o{ inventory_movements : tracks
  sales |o--o{ inventory_movements : causes
  businesses ||--o{ invoices : records
  contacts ||--o{ invoices : bills
  invoices ||--|{ invoice_items : snapshots
  services |o--o{ invoice_items : references
  invoices ||--o{ payments : collects
  payments |o--o| payments : reverses
  businesses ||--o{ audit_events : audits
  businesses ||--o{ idempotency_records : deduplicates
```

## Backend contract and reads

Next App Router API handlers only: no dashboard or frontend pages. A server-only Supabase adapter validates the bearer token with `auth.getUser(token)` and forwards that same token using a public/publishable key. The DAL re-resolves membership/modules and role for every call; database commands repeat it. Missing configuration fails closed; local tests inject a transport, not a production test-auth switch. Strict bounded Zod contracts precede named RPCs; no client owner/role/timestamp assignment. JSON money is text on every projection and response.

List reads use bounded safe projections and a 24-hour HMAC cursor scoped to actor, business, resource, filters and sort boundary. Revalidate membership before reading. Invalid/tampered/expired cursors fail; no cursor grants access. No exports, aggregate dashboard or alternate unscoped expense read endpoints are created. Direct view counts and filters see the same expense ownership policy. Costs are omitted, not null-masked, from Member catalog DTOs.

Audit successes share the transaction. A command exception rolls back its success writes in a subtransaction; the handler returns a safe error result and attempts an append-only denial audit for a currently authorized business/member. That denial can commit with the outer request, but disappears if the caller rolls back the entire transaction. Anonymous/nonmember or failed-audit-sink requests do not claim a durable tenant audit. Pre-DAL server denials emit only request ID and safe code through a non-content sink; durable external collection remains unconfigured. No raw request, reference, reason, token or SQL is logged.

## Migrations, rollback and recovery

Versioned forward SQL migrations are transactional and ordered. Fresh local schema only; fail if unexpected schemas/tables already exist. The local runner creates a new temporary cluster with TCP disabled, private Unix socket, isolated PGDATA, and a known synthetic database name. It never reads DATABASE_URL or targets an existing server. Administrative fixture setup is separate from ordinary authenticated sessions. Stop the created cluster in a finally block; retain files under /tmp for diagnosis. Never drop a user database.

DDL locks are acceptable for fresh schema only; applying this to populated production needs separate lock/backfill review and authorization. No destructive down migration: financial history is not safely undone by DROP or rollback after committed business activity. Before any future real migration require verified backup/restore and reconciliation. Local recovery proof is a fresh-cluster migration plus rollback tests, not a production backup guarantee. SQL files do not change Supabase exposed schemas or hosted grants automatically.

## Planned verification trace

| Checks | Existing IDs | Planned evidence |
|---|---|---|
| Workspace defaults, self-owner, roles, inactive memberships | AUTH-01/02, SEC-01/02, PHASE1A-01 | real local role sessions; invalid/forged caller tests |
| Contacts/catalog/expense ownership and versions | SEC-04, FIN-06, PHASE1A-02 | own/other expense list/count/detail; draft restrictions; cross-FK negatives |
| Sale rollback, insufficient stock, sale void, stock race | FIN-01/02/03, PHASE1A-03 | exact ledger/projection comparisons and concurrent sessions |
| Invoice issue/snapshot, partial payments, reversal and payment race | FIN-04/05, PHASE1A-04 | decimal totals/status and immutable history assertions |
| Idempotency equal/mismatch/in-progress and failure rollback | API-01, PHASE1A-05 | duplicate requests and two-connection lock tests |
| Grants, role flags, RLS, helpers, projections, disabled modules | SEC-01/02/03/04, PHASE1A-06/07 | direct database bypass attempts and API-handler tests |
| Cursor/schema/error/no credential leakage, build/type/lint | API-02, OPS-01, DEP-01 | Node tests and pinned toolchain checks |
| Exact 16 tables, no excluded artifacts; fresh migrations | PHASE1A-08 | database catalogue assertions and scope inspection |

The fixture is `phase1a-synthetic-v1`. Supabase JWT verification/PostgREST configuration, email/MFA/recovery, hosted RLS behavior, production migration/backup and deployment remain unverified and approval-gated. Local SQL tests are not those services. Test counts/results will be recorded only after execution.

## Local installation and verification observations

The successful installation used the selected pnpm version with scripts disabled and container-local generated stores:

```sh
npm exec --yes --package=pnpm@10.28.2 -- pnpm install --ignore-scripts --reporter=append-only --virtual-store-dir=/tmp/bizpilot-phase1a-node --store-dir=/tmp/bizpilot-phase1a-store
```

The default pnpm store resolved inside the Windows-mounted project. Next's package has 8,705 files / 192,098,346 unpacked bytes; mounted-store extraction/copying caused repeated install timeouts. An offline retry correctly failed because Next's tarball was incomplete. Moving both generated stores to the container filesystem completed installation in 17.6 seconds. No global pnpm setting was changed. The stores/node_modules are generated local state, not portable deliverables; a normal filesystem can use `pnpm install --frozen-lockfile --ignore-scripts`. On this mount, retain the two container-local store flags. `.pnpm-store/`, node_modules and build output are ignored.

The PostgreSQL package installed local binaries and created an inactive default cluster; the test runner never uses that cluster. SDK `getUser(jwt)` source/types were inspected after the oversized documentation fetch failed. The Next build added standard generated type includes/incremental settings to tsconfig; strict mode remains enabled. Typecheck must not run concurrently with build because `.next/types` is replaced during build. A transient race was observed, then typecheck passed when run serially.

Current scopes, source paths, corrected failures and actual test totals are in `PHASE_1A_IMPLEMENTATION_REPORT.md`. No deployment, external database, Auth configuration, provider call, UI or Git operation was performed.
