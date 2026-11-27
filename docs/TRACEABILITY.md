# Phase 0.2 traceability matrix

## Current Phase 1A execution mapping

The historical matrix below is preserved. Its planned per-feature filenames were consolidated into the actual files listed here; do not report an old placeholder command as executed. Fixtures are `phase1a-synthetic-v1`, local PostgreSQL 15.19 with ordinary `authenticated` sessions. The implementation report records final counts and any failed attempts repaired.

| Actual file / command | Existing requirement IDs exercised | Evidence boundary |
|---|---|---|
| `tests/unit/boundaries.test.ts`; `pnpm test` | AUTH-01, SEC-02/04, API-02, FIN-06, OPS-01; ACC-API-01/02, ACC-EXPENSE-01 | Strict input/quantity/money/date schemas, role checks, cursor tamper/expiry/tenant/actor/filter binding, safe envelopes and denial logging |
| `tests/database/integration.test.ts`; `pnpm run test:integration` | AUTH-02, FIN-01..06, API-01; PHASE1A-01..05 | Fresh SQL migrations, atomic workspace/sales, immutable snapshots, invoice drafts/issue/as-of, partial payments/reversals, expense lifecycle, duplicate/expired/in-progress behavior and real two-connection stock/payment races |
| `tests/database/security.test.ts`; `pnpm run test:security` | AUTH-01, SEC-01..04, API-01/02, OPS-01; PHASE1A-05..08 | All 16 tables' RLS/ownership, grants, helper denial, cross-tenant/view/role/expense/cost tests, FK negative, fault rollback, revocation race and handler-to-SQL paths |
| `pnpm run test:database` | Union of the preceding two SQL suites | Same tests, not additional independent test count |
| `scripts/smoke-server.mjs`; `pnpm run test:smoke` after build | AUTH-01, DEP-01, ACC-API-02 | Six live unauthenticated HTTP checks; no Supabase authentication call or hosted deployment |
| `pnpm run typecheck`, `pnpm run lint`, `pnpm build` | DEP-01; PHASE1A-08 | Strict TypeScript, lint, local framework build; no deployment approval |
| `scripts/check-workspace.mjs`; `pnpm run check:workspace` | PHASE1A-08; historical structural DOC checks | Relative links/fences, exact 16 SQL tables, migration count, source fingerprint; not runtime security proof |

SEC-05, WORK-01, DOC/RAG/MEM/AI/UX and external-pilot checks remain later/excluded even where the historical G1 summary mentioned them. The test auth fixture is not Supabase Auth/PostgREST verification. Coverage is meaningful but not exhaustive; no blanket production-security PASS is assigned.

This is the canonical cross-reference from requirement/threat to test ID, acceptance ID, planned command/fixture and release gate. Commands are planned names only. No application code or test scripts exist, so none of these commands has passed in Phase 0.2. Historical requirement IDs are preserved in the audit matrix below.

| Requirement / threat | Test ID | Acceptance ID | Planned command and fixture | Gate |
|---|---|---|---|---|
| Session required at every protected entry point | AUTH-01 | ACC-AUTH-01, ACC-PRIV-01 | `pnpm test:security -- auth/session.test.ts` | G1 |
| Safe workspace creation and owner assignment | AUTH-02 | ACC-AUTH-02/03 | `pnpm test:integration -- workspace.test.ts` | G1 |
| Cross-tenant RLS read/insert/update/delete | SEC-01 | ACC-SEC-01/02 | `pnpm test:security -- tenant-isolation.test.ts` fixture `tenant-a-b-v1` | G1 |
| Membership and Owner/Admin/Member action roles | SEC-02 | ACC-SEC-03, ACC-SEC-06 | `pnpm test:security -- role-matrix.test.ts` fixture `roles-v1` | G1 |
| Direct DML revoked; function grants and search_path safe | SEC-03 | ACC-SEC-06 | `pnpm test:security -- database-grants.test.ts` | G1 |
| Cost/margin columns unavailable to Member | SEC-04 | ACC-SEC-06/07 | `pnpm test:security -- restricted-projection.test.ts` | G1 |
| Storage path and signed access isolation | SEC-05 | ACC-SEC-04/07 | `pnpm test:security -- storage-policy.test.ts` fixture `docs-a-b-v1` | G1 |
| Worker forged tenant/job/lease claim | WORK-01 | ACC-SEC-08 | `pnpm test:security -- worker-lease.test.ts` fixture `jobs-v1` | G1/G3 |
| Retail sale and stock atomicity | FIN-01 | ACC-RETAIL-01/02/03 | `pnpm test:integration -- retail-sale.test.ts` fixture `retail-v1` | G2 |
| Concurrent stock operations | FIN-02 | ACC-RETAIL-03/05, ACC-SEC-08 | `pnpm test:integration -- inventory-concurrency.test.ts` | G2 |
| Sale void and compensating movement | FIN-03 | ACC-RETAIL-04 | `pnpm test:integration -- sale-void.test.ts` | G2 |
| Invoice draft/issue lifecycle and snapshots | FIN-04 | ACC-SERVICE-01 | `pnpm test:integration -- invoice-lifecycle.test.ts` fixture `service-v1` | G2 |
| Payment partial balance, overpayment rejection and reversal | FIN-05 | ACC-SERVICE-02/03/04 | `pnpm test:integration -- payment-ledger.test.ts` | G2 |
| Duplicate idempotency and request-fingerprint conflict | API-01 | ACC-API-03, ACC-SEC-08 | `pnpm test:integration -- idempotency.test.ts` fixture `commands-v1` | G1/G2 |
| Opaque HMAC cursor binding and expiry | API-02 | ACC-API-01/02 | `pnpm test:integration -- pagination-cursor.test.ts` | G2 |
| Exact money, rounding, INR-only and server timestamps | FIN-06 | ACC-EXPENSE-01, ACC-ANALYTICS-01, ACC-API-02 | `pnpm test -- financial-calculations.test.ts` fixture `money-v1` | G2 |
| Document type/signature/size/page/parser limits | DOC-01 | ACC-DOC-01 | `pnpm test:integration -- document-upload.test.ts` fixture `documents-v1` | G3 |
| Ready-only RAG and citation grounding | RAG-01 | ACC-DOC-02/03, ACC-AI-02 | `pnpm test:ai-eval -- --fixture ai-eval-v1` | G3 |
| Document deletion exclusion and purge states | DOC-02 | ACC-DOC-04, ACC-SEC-10 | `pnpm test:integration -- document-deletion.test.ts` | G3 |
| Prompt injection and unsafe tool arguments | AI-SEC-01 | ACC-SEC-05, ACC-AI-04 | `pnpm test:security -- prompt-injection.test.ts` fixture `ai-eval-v1` | G3 |
| Memory scope, provenance, conflict, expiry and deletion | MEM-01 | ACC-MEM-01/02/03/04 | `pnpm test:integration -- memory-lifecycle.test.ts` fixture `memory-v1` | G3 |
| Log and audit redaction | OPS-01 | ACC-OPS-01, ACC-SEC-09 | `pnpm test:security -- logging-redaction.test.ts` | G3/G4 |
| AI retrieval/grounding bars | AI-EVAL-01 | AI-EVAL-01 through AI-EVAL-08 | `pnpm test:ai-eval -- --fixture ai-eval-v1 --report reports/ai-eval.json` | G3 |
| Usage budget warning/pause | OPS-02 | ACC-OPS-02, AI-EVAL-08 | `pnpm test:integration -- ai-budget.test.ts` fixture `usage-v1` | G3 |
| Responsive and core user flows | E2E-01 | ACC-UX-01 | `pnpm test:e2e` fixture `synthetic-pilot-v1` | G4 |
| Environment separation, secret injection and build | DEP-01 | ACC-DEPLOY-01 | `pnpm lint && pnpm typecheck && pnpm build` | G4 |
| Provider/privacy/MFA pilot prerequisites | PRIV-01 | ACC-PRIV-01/02 | Manual approval record plus `pnpm test:security -- auth-policy.test.ts` | G4 |

## Release gate definitions

- **G1 Foundation:** AUTH-01/02, SEC-01 through SEC-05, WORK-01 and API-01/02 execute and pass in an isolated test database/storage context. Any critical cross-tenant, grant, role or worker-claim failure blocks.
- **G2 Transactions:** FIN-01 through FIN-06 and API-01/02 pass, including concurrency and rollback. All money/timestamp assertions use exact expected values.
- **G3 AI/RAG:** DOC-01/02, RAG-01, AI-SEC-01, MEM-01, OPS-01/02 and AI-EVAL-01 through 08 pass the thresholds in `AI_RAG_MEMORY_SPEC.md`; otherwise report `unverified` or `failed`.
- **G4 Pilot:** E2E-01, DEP-01 and PRIV-01 pass; provider terms, retention, MFA, parser/security and deployment approvals are recorded. No pilot uses real documents before PRIV-01 is complete.

## Planned repository checks

The intended implementation scripts are `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:security`, `pnpm test:ai-eval`, `pnpm test:e2e` and `pnpm build`. They are not available in Phase 0.2 because no package manifest or application code exists. A later implementation session must make these scripts real before reporting them as executed.

## Historical requirement audit linkage

Status means documentation/specification status after the Phase 0.2 repair, not application-test status. `PASS` means the requirement is represented consistently in the audited documents. `PARTIAL` means a proposed design exists but an approval or external verification remains. `NOT_VERIFIABLE` means runtime evidence cannot exist in a documentation-only repository.

| Historical requirement | Requirement summary | Authoritative document/section | Acceptance / test linkage | Gate | Status |
|---|---|---|---|---|---|
| CHARTER-01 | Product vision, target users, differentiation and honest hypotheses | `PRODUCT_STRATEGY.md` Product thesis, Validation protocol | H-01..H-06; DOC-01 | G0 | PASS |
| CHARTER-02 | Retail template workflows and stock integrity | `PRODUCT_STRATEGY.md` Retail; `DATA_MODEL.md` Retail records | ACC-RETAIL-01..05; FIN-01..03 | G2 | PASS |
| CHARTER-03 | Service template invoices, partial payments and collections | `PRODUCT_STRATEGY.md` Service; `DATA_MODEL.md` Billing | ACC-SERVICE-01..04; FIN-04..05 | G2 | PASS |
| CHARTER-04 | Shared platform and Level 1 configuration | `PRODUCT_STRATEGY.md` Initial scope; `SYSTEM_ARCHITECTURE.md` Modules | ACC-CONFIG-01/02 | G1/G2 | PASS |
| CHARTER-05 | Required modules 1-4: auth, onboarding, contacts, catalog/inventory | `FEATURES_AND_ACCEPTANCE.md` Feature catalog | ACC-AUTH, ACC-CONFIG, ACC-CONTACT, ACC-RETAIL | G1/G2 | PASS |
| CHARTER-06 | Required modules 5-8: sales/invoices, expenses, analytics, attention | `API_CONTRACTS.md`; `DATA_MODEL.md`; acceptance matrix | ACC-RETAIL, ACC-SERVICE, ACC-EXPENSE, ACC-ANALYTICS, ACC-ALERT | G2 | PASS |
| CHARTER-07 | Required modules 9-12: assistant, RAG, memory, audit | `AI_RAG_MEMORY_SPEC.md`; `SECURITY_MODEL.md` | ACC-AI, ACC-DOC, ACC-MEM, ACC-OPS | G3/G4 | PASS |
| CHARTER-08 | Locked technology stack and modular monolith | `AGENTS.md`; `SYSTEM_ARCHITECTURE.md` | DEP-01; DOC-01 | G0/G4 | PASS |
| CHARTER-09 | Seven required architecture diagrams and database relationships | `DIAGRAMS.md`; Mermaid blocks in architecture/data/security/AI docs | DOC-01 | G0 | PASS |
| CHARTER-10 | Proposed relational data model and tenant-safe relationships | `DATA_MODEL.md` Common conventions, tables, ER diagram | SEC-01/03; FIN-01..06 | G1/G2 | PASS |
| CHARTER-11 | Authentication, tenant isolation, RLS, grants and secrets | `SECURITY_MODEL.md` Identity, RLS/grants, secrets | SEC-01..05; ACC-SEC-01..07 | G1 | PASS |
| CHARTER-12 | API route groups, validation, statuses, pagination and idempotency | `API_CONTRACTS.md` Common envelopes, route table, cursors | API-01/02; ACC-API-01..03 | G1/G2 | PASS |
| CHARTER-13 | Structured data/RAG/memory/conversation separation | `AI_RAG_MEMORY_SPEC.md` Separation of information types | RAG-01, MEM-01, ACC-AI-01 | G3 | PASS |
| CHARTER-14 | RAG ingestion, hybrid retrieval, citations, permissions and deletion | `AI_RAG_MEMORY_SPEC.md` RAG ingestion/retrieval/deletion | DOC-01/02, RAG-01, AI-EVAL-01/02 | G3 | PASS |
| CHARTER-15 | Memory scope, provenance, approval, conflicts, expiry and deletion | `AI_RAG_MEMORY_SPEC.md` Persistent memory; `DATA_MODEL.md` | MEM-01; ACC-MEM-01..04 | G3 | PASS |
| CHARTER-16 | Unit, integration, security, E2E and AI evaluation strategy | `TEST_STRATEGY.md`; `TRACEABILITY.md` | All planned test IDs | G1-G4 | PASS |
| CHARTER-17 | Dependency-aware 14-day roadmap and scope reduction | `14_DAY_ROADMAP.md` | Gate references and daily plan | G0-G4 | PASS |
| CHARTER-18 | Official technical resources and current verification limits | `TECHNICAL_RESOURCES.md` | O-02/O-03/O-04/O-08 | G0/G3/G4 | PARTIAL |
| CHARTER-19 | Permanent coding-agent operating rules | `AGENTS.md` | DOC-01; all future gates | G0 | PASS |
| CHARTER-20 | Documentation-only Phase 0 boundary and truthful evidence | `README.md`; this report; `TEST_STRATEGY.md` | DOC-01 | G0 | PASS |
| P01-01 | Explicit Owner/Admin/Member matrix and sensitive-column controls | `SECURITY_MODEL.md` Initial role and authorization policy | ACC-SEC-03/06/07 | G1 | PASS |
| P01-02 | `bizpilot_api`/`app_private` and command-function boundary | `SECURITY_MODEL.md` Database command-function blueprint; `SYSTEM_ARCHITECTURE.md` | SEC-03; ACC-SEC-06 | G1 | PASS |
| P01-03 | Definer/invoker, search_path, grants and no BYPASSRLS shortcut | `SECURITY_MODEL.md` Schema, ownership and execution rules | SEC-03; ACC-SEC-06 | G1 | PASS |
| P01-04 | Direct transactional DML restrictions and safe projections | `DATA_MODEL.md` Planned read boundary; `SECURITY_MODEL.md` | SEC-03/04; ACC-SEC-06/07 | G1 | PASS |
| P01-05 | Worker principal, claims, leases, retries and recovery | `SYSTEM_ARCHITECTURE.md` Worker boundary; `SECURITY_MODEL.md` private functions | WORK-01; ACC-SEC-08 | G3 later | PASS |
| P01-06 | Document state/deletion/scanned-PDF behavior | `DATA_MODEL.md`; `AI_RAG_MEMORY_SPEC.md`; `API_CONTRACTS.md` | DOC-01/02; ACC-DOC-01/04 | G3 later | PASS |
| P01-07 | Memory scope, provenance, authorization, conflicts and deletion | `DATA_MODEL.md`; `AI_RAG_MEMORY_SPEC.md` | MEM-01; ACC-MEM-01..04 | G3 later | PASS |
| P01-08 | Canonical API routes, DTOs, status/error mapping | `API_CONTRACTS.md` Route table and DTO conventions | API-01/02; ACC-API-01/02 | G1/G2 | PASS |
| P01-09 | Financial rounding, INR, timestamps, invoice/payment transitions | `DATA_MODEL.md` Derived values; `API_CONTRACTS.md` financial routes | FIN-01..06 | G2 | PASS |
| P01-10 | Cursor signing/expiry and idempotency replay/fingerprint | `API_CONTRACTS.md`; `DECISIONS.md` D-038/D-039 | API-01/02; ACC-API-01/03 | G1/G2 | PASS |
| P01-11 | Security threat-to-test mapping | `SECURITY_MODEL.md` Threat model; `TRACEABILITY.md` | SEC-01..05; ACC-SEC-01..10 | G1/G3 | PASS |
| P01-12 | Measurable AI/RAG gates and budget | `AI_RAG_MEMORY_SPEC.md` Provider/defaults/evaluation | AI-EVAL-01..08; OPS-02 | G3 later | PARTIAL |
| P01-13 | Static validation evidence and no implementation artifacts | `TEST_STRATEGY.md` validation record; this report | DOC-01 | G0 | PASS |
| P01-14 | Explicit proposed/approval status and decision change control | `DECISIONS.md` status/addendum | O-01..O-08 | G0 | PASS |
| P02-01 | Audit complete Charter/Phase 0 history | This report and historical matrix | CHARTER-01..20 | G0 | PASS |
| P02-02 | Audit complete Phase 0.1 requirements | This report and historical matrix | P01-01..14 | G0 | PASS |
| P02-03 | Audit complete Phase 0.2 execution requirements | This report and owner packet | P02-01..15 | G0 | PASS |
| P02-04 | Approval gates classified by dependency | `DECISIONS.md` Phase 0.2 approval-gate classification | O-01..O-08 | G0/G1/G3/G4 | PASS |
| P02-05 | Precise Phase 1A boundary excludes worker/RAG/memory implementation | `DATA_MODEL.md` Phase boundary; `SYSTEM_ARCHITECTURE.md`; `DECISIONS.md` D-049; `OWNER_APPROVAL_PACKET.md` | PHASE1A-01..08 | G1 | PASS |
| P02-06 | Owner approval packet with pending form | `OWNER_APPROVAL_PACKET.md` | O-01..O-08 | G0/G1 | PASS |
| P02-07 | Canonical historical traceability and final audit report | `TRACEABILITY.md`; this report | CHARTER/P01/P02 IDs | G0 | PASS |
| P02-08 | Actual repository/Git status validation without initialization | this report; `TEST_STRATEGY.md` | DOC-01 | G0 | PASS |
| P02-09 | Financial, API and lifecycle consistency after repair | `DATA_MODEL.md`, `API_CONTRACTS.md`, `AI_RAG_MEMORY_SPEC.md` | FIN/API/DOC/MEM tests | G0/G1/G2/G3 | PASS |
| P02-10 | Remaining external/provider/legal choices remain approval-gated | `DECISIONS.md`; `TECHNICAL_RESOURCES.md` | O-02/O-04/O-05/O-07/O-08 | G3/G4 | PASS |
| P02-11 | Repository remains documentation-only | file/artifact validation and Git result | DOC-01 | G0 | PASS |
| P02-12 | Implementation readiness decision is truthful | `OWNER_APPROVAL_PACKET.md`; this report | O-01 and Phase 1A checklist | G1 | PARTIAL |
| P02-13 | Runtime implementation, database, security, provider and deployment behavior is evidenced only after implementation | No application exists; future commands are planned in `TEST_STRATEGY.md` | All runtime gates | NOT_VERIFIABLE |

## Phase 1A boundary trace

Included core entities: `businesses`, `business_memberships`, `business_settings`, `business_modules`, `contacts`, `products`, `services`, `expenses`, `sales`, `sale_items`, `inventory_movements`, `invoices`, `invoice_items`, `payments`, `audit_events`, `idempotency_records`.

Excluded later entities/operations: `documents`, `document_chunks`, `document_jobs`, storage/parser work, embeddings/vector indexes, `conversations`, `messages`, `memory_items`, AI orchestration, dashboards/UI, deployment and provider provisioning. The target architecture may describe them, but Phase 1A must not implement them without a separate authorized scope change.

| Phase 1A criterion | Included boundary | Planned verification | Status |
|---|---|---|---|
| PHASE1A-01 | Core identity, business, membership, settings and modules | `AUTH-01/02`; `SEC-01/02/03` | IMPLEMENTED; local tests passed; hosted Auth unverified |
| PHASE1A-02 | Contacts, products, services and expenses | `FIN-06`; `ACC-CONTACT-01`, `ACC-EXPENSE-01` | IMPLEMENTED; local lifecycle/ownership tests passed |
| PHASE1A-03 | Retail sale, sale items, stock movements and atomic projection | `FIN-01/02/03`; `ACC-RETAIL-01..05` | IMPLEMENTED; local atomicity/void/race tests passed |
| PHASE1A-04 | Invoice draft/issue, items, partial payments and balance derivation | `FIN-04/05`; `ACC-SERVICE-01..04` | IMPLEMENTED; local exact-money/snapshot/payment/as-of tests passed |
| PHASE1A-05 | Audit and durable idempotency | `API-01`, `OPS-01`; `ACC-API-03`, `ACC-OPS-01` | PARTIAL operational qualification: commit/replay/denial/expiry tested; physical retention cleanup and durable pre-DAL denial sink not configured |
| PHASE1A-06 | RLS, grants, restricted projections and command functions | `SEC-03/04`; `ACC-SEC-06/07` | IMPLEMENTED; direct local SQL/view negatives passed; hosted grant configuration unverified |
| PHASE1A-07 | Direct API/database authorization and concurrency negatives | `SEC-01/02`, `FIN-02`; `ACC-SEC-01/02/08` | PARTIAL transport qualification: real SQL, injected-auth HTTP handler and live unauthenticated smoke passed; real Supabase JWT/PostgREST flow unverified |
| PHASE1A-08 | Migration review, rollback boundary and no later AI/worker tables | `DEP-01`; static scope validation | IMPLEMENTED; fresh local migrations/build and 16-table assertion passed; no production rollback/restore claim |
