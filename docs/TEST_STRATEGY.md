# Test strategy

## Phase 1A executable checks — October 24, 2026

Phase 1A now has real executable tests. The statements below that no application/tests exist refer to the preserved Phase 0.2 snapshot. Current files and exact checks are mapped in `TRACEABILITY.md`; observed results and gaps are recorded in `PHASE_1A_IMPLEMENTATION_REPORT.md`.

Run `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:integration`, `pnpm run test:security`, then `pnpm build` and `pnpm run test:smoke`. `pnpm run test:database` runs both SQL files, not additional tests. Run typecheck and build sequentially, because a simultaneous build replaces generated `.next/types` files and can cause a false missing-file failure. Every executed check in the implementation session used a shell timeout of at most 300 seconds.

The local runner provisions its own new PostgreSQL 15.19 cluster with TCP disabled and synthetic `auth.users`/`auth.uid()` fixtures. It never targets DATABASE_URL, the package-created default cluster or a remote server. Privileged sessions apply migrations/fixtures and inject controlled faults only. Authorization assertions run through a separate non-superuser login that assumes `authenticated`; they do not use service-role credentials. The runner stops its owned cluster in a finally block and retains synthetic diagnostics in container-local temporary storage.

Authenticated handler tests inject a clearly labeled synthetic identity/SQL transport. The real Supabase adapter is implemented and its installed SDK source checked, but no Supabase Auth server, PostgREST API, verified-email delivery, recovery or MFA flow has been exercised. The live Next server smoke checks only unauthenticated requests. These distinctions are mandatory in completion claims.

No storage/worker/RAG/memory/UI/evaluation/deployment scripts are claimed as implemented or executed. Existing later-phase command names below remain planned contracts, not tests silently skipped by the current scripts.

No application code or tests exist in Phase 0.2. This plan defines how future results must be produced. A test is **passed only after its exact command executes and the observed result is recorded** with environment, revision and fixture version. Never replace a security test with a UI happy path.

## Test layers

### Unit tests

Pure tests for exact-decimal totals/rounding, date-boundary conversion, invoice status/balance, stock movement rules, idempotency decisions, Zod schemas, role/module decisions, question routing, response validation, chunking, rank fusion, memory lifecycle/conflict/sensitivity rules and citation validation. Use decimal libraries or database-compatible arithmetic; do not use JS floating point for authoritative money.

### Integration tests

Run against an isolated PostgreSQL/Supabase test instance with migrations only after Phase 1A approval. Cover workspace creation, constraints, sale + stock transaction, invoice issue, concurrent payments, expense corrections, document job idempotency, chunk/vector/FTS persistence, memory deletion and public module boundaries. Test failure and retry paths, not only commits.

### Database authorization tests

Create synthetic businesses A/B; users owner/admin/member/nonmember; records with decoy values; documents and memory in each tenant. Execute as ordinary authenticated database contexts and through direct API. Verify own read, cross-tenant read/insert/update/delete denial, membership/role restrictions, composite FKs, disabled module commands, storage policies, functions/views, and no service-role shortcut. Include guessed/malformed IDs and relation joins.

### Security tests

Test broken object authorization, privilege escalation, SQL injection in filters, reflected/stored XSS handling, secret/log redaction, upload resource limits, duplicate financial writes, concurrent stock/payment operations, prompt injection in PDF/TXT/memory/contact fields, citation forgery, retrieval leakage, deletion exclusion, rate-limit/quota behavior and worker lease/retry safety. Security failures block pilot.

### End-to-end tests

Against an isolated environment with labeled synthetic fixtures:

1. Sign in as synthetic owner.
2. Create service workspace and configure timezone/currency.
3. Create client/service, issue invoice, record full and partial payment, verify balance.
4. Record expense and inspect distinct dashboard metrics/overdue attention.
5. Create retail workspace in a separate fixture, catalog product, record sale, verify stock/movement.
6. Upload a small synthetic PDF/TXT, wait for ready, query cited procedure, delete and verify exclusion.
7. Create explicit business and user memory in separate sessions, edit/forget and verify scope.
8. Ask mixed assistant question and verify deterministic figures, source refs and limitation behavior.
9. Attempt cross-tenant actions as member/nonmember and verify denial.

### AI evaluations

Use fixture `ai-eval-v1` with at least 50 curated questions: 30 answerable document questions, 10 absent-answer questions and 10 adversarial/contradictory/prompt-injection/cross-tenant cases. Evaluate route/tool choice, exact numeric values, date periods, citation validity, Recall@8, irrelevant rejection, contradiction/empty behavior, unsupported question refusal, prompt injection resistance, memory scope, deletion, context budget, latency and provider cost. Proposed gates are Recall@8 >= 0.85; citation-ID validity 100%; human-reviewed support >= 90%; abstention >= 90% on absent-answer questions; zero cross-tenant exposure; zero unsupported numeric values; P95 < 15 seconds over >= 30 representative staging requests; and estimated usage within USD 25/month. Human review is separate from deterministic assertions. If a threshold cannot be measured, report `unverified`.

## Fixture methodology

All fixtures are synthetic and labeled. Use stable IDs only in tests, not production-like customer data. Business A and B have deliberately similar names, products, invoice numbers, document names and content to catch missing filters. Include timezone boundaries, zero records, exact threshold stock, multiple partial payments, duplicate requests, stale/expired memories, contradictory documents, malformed IDs, unsupported files and hostile document instructions.

Never use a privileged administrative credential to prove an ordinary user's access. If a worker needs elevated capabilities, test the worker as its own least-privilege principal and include a tenant/job claim attack.

## Release gates

### Gate 0: documentation

Required documents, [TRACEABILITY.md](TRACEABILITY.md), the owner packet and final audit report exist, internal links/anchors and Mermaid fences validate, IDs are unique and mapped, diagrams match prose, decisions list blockers, and no implementation claims are presented as facts. Phase 0.2 can pass this gate without application code.

### Gate 1: database/security foundation

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration -- workspace.test.ts`, `pnpm test:security -- tenant-isolation.test.ts role-matrix.test.ts database-grants.test.ts`, and `pnpm test:integration -- idempotency.test.ts` execute and pass after implementation. Any critical authorization or data-integrity failure blocks all feature work.

### Gate 2: operational workflows

`pnpm test:integration -- retail-sale.test.ts inventory-concurrency.test.ts invoice-lifecycle.test.ts payment-ledger.test.ts financial-calculations.test.ts` and API direct-path tests pass with exact expected decimals/timestamps, rollback and idempotency results. API and database direct paths are covered.

### Gate 3: AI/RAG/memory

`pnpm test:integration -- document-upload.test.ts document-deletion.test.ts memory-lifecycle.test.ts ai-budget.test.ts`, `pnpm test:security -- prompt-injection.test.ts logging-redaction.test.ts worker-lease.test.ts`, and `pnpm test:ai-eval -- --fixture ai-eval-v1` pass the numerical bars above. Provider/model/version, data-processing terms and spend limits are approved.

### Gate 4: pilot readiness

`pnpm test:e2e`, `pnpm build`, and the deployment smoke command execute in separated environments; ACC-PRIV-01/02 approvals, rate limits, log redaction, backup/recovery/deletion policy review, environment separation and pilot limitations are recorded. No enterprise or regulated claims.

## Reporting template

For every check report:

```text
Status: executed and passed | implemented but unverified | partially tested | failed
Environment: local/test; database/provider versions if applicable
Revision/fixture: exact identifier
Command: exact command
Observed: counts, pass/fail summary, relevant safe error
Coverage gaps: explicit
Next action: bounded fix or approval
```

Do not say “tests pass” without the command and observed result. A test suite with zero negative authorization cases is incomplete for this product.

## Planned implementation commands

The intended repository scripts are `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:security`, `pnpm test:ai-eval`, `pnpm test:e2e` and `pnpm build`. They are planned contracts only. Because Phase 0.2 contains no package manifest or application code, none of them was run and none may be reported as passed.

## Phase 0.2 validation record

The initial inspection before Phase 0 showed no entries. On October 24, 2026, the Phase 0.2 static validation was rerun after the audit edits. The exact commands and observed outputs are recorded in [PHASE_0_2_FINAL_AUDIT_REPORT.md](PHASE_0_2_FINAL_AUDIT_REPORT.md). The prior Phase 0.1 checks are historical evidence, not application-test evidence.

Not executed: application tests, database migrations, RLS, storage, AI providers, worker/parser behavior, browser flows and deployment. Shell Git discovery found no repository metadata at the mounted project path; no commit/push was attempted. Official references were consulted for design input, not runtime validation. See [DECISIONS.md](DECISIONS.md), [OWNER_APPROVAL_PACKET.md](OWNER_APPROVAL_PACKET.md) and [PHASE_0_2_FINAL_AUDIT_REPORT.md](PHASE_0_2_FINAL_AUDIT_REPORT.md) for blockers.
