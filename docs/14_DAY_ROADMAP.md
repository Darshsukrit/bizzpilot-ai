# 14-day implementation roadmap

This is an aggressive pilot hypothesis, not a promise. The exit gate for every day is evidence from the named check, not elapsed time. Security, authorization, exact money and transaction correctness outrank the calendar.

## Critical path

Identity/membership/RLS → exact core schema and transaction primitives → one complete service workflow → deterministic analytics → later document/RAG phase → memory → assistant → security/E2E. Provider selection, runtime pins, database permissions and deletion policy are upstream blockers. Phase 1A stops after the core database/security foundation; document workers, RAG, memory and AI are later phases. If any foundation slips, cut surface area, not controls.

## Daily plan

| Day | Deliverables | Dependencies | Exit gate |
|---:|---|---|---|
| 1 | Authorized bootstrap, repo conventions, pinned runtime/package/test plan, local test environment plan | D-002/O-03 | `pnpm lint`/`typecheck` scripts exist; version and secret policy recorded; no untracked credentials |
| 2 | Auth session boundary, `businesses`/memberships/settings blueprint to migrations, safe workspace command | O-01/O-03/O-07 | ACC-AUTH-01/02 execute; `pnpm test:integration -- workspace.test.ts` passes; owner creation is atomic |
| 3 | Grants, RLS, composite tenant constraints, role/module checks, cross-tenant fixtures | Day 2, O-01 | ACC-SEC-01/02/03/06 and SEC-01 through SEC-05 execute; `pnpm test:security -- tenant-isolation.test.ts role-matrix.test.ts database-grants.test.ts` passes |
| 4 | Contacts, expenses, services/products, archive semantics, INR/exact decimal boundaries | Day 3, D-035/D-036 owner review | ACC-CONTACT-01/ACC-EXPENSE-01; `pnpm test -- financial-calculations.test.ts` passes; no direct stock assignment |
| 5 | Service invoice drafts/issue, immutable snapshots, invoice balance queries, idempotency | Day 4, D-037 | ACC-SERVICE-01/ACC-API-03; `pnpm test:integration -- invoice-lifecycle.test.ts idempotency.test.ts` passes |
| 6 | Payments with locks, partial/concurrent/reversal tests; retail sale/items/movements transaction | Day 4, D-037 | ACC-RETAIL-01/02/03/04 and ACC-SERVICE-02/03/04; `pnpm test:integration -- retail-sale.test.ts payment-ledger.test.ts inventory-concurrency.test.ts` passes |
| 7 | Dashboard metric read interfaces, stored timezone periods, low-stock/overdue attention queue | Days 5-6 | ACC-ANALYTICS-01/02 and ACC-ALERT-01; deterministic fixture values match exact expected decimals |
| 8 | Template configuration, module enforcement, safe projections, empty/error/loading UI states, responsive core screens | Day 7, D-030/D-031/D-032 | ACC-CONFIG-01/02, ACC-SEC-06/07 and ACC-UX-01 smoke checks execute |
| 9 | Later phase: private upload intent, document records/jobs, parser limits, scanned-PDF state and retry/lease state | O-02/O-04/O-05/O-08, D-040/D-042/D-044/D-045 | Later RAG gate only; not Phase 1A |
| 10 | Chunking, embedding adapter, FTS/vector persistence, filtered hybrid retrieval and citations | Day 9, O-02 provider terms/model | ACC-DOC-02/03/04, ACC-SEC-07, AI-EVAL-01/02; `pnpm test:ai-eval -- --fixture ai-eval-v1` meets Recall@8/citation thresholds |
| 11 | Scoped memory CRUD, provenance/approval/conflict/expiry/forget, vector deletion and lexical fallback | Day 3, O-05, D-046/D-047 | ACC-MEM-01/02/03/04; `pnpm test:integration -- memory-lifecycle.test.ts` passes |
| 12 | Assistant routing, allowlisted read tools, evidence envelope, structured response/citation validation and budget pause | Days 7,10,11, D-041/D-043 | ACC-AI-01/02/03/04, ACC-SEC-05, ACC-OPS-02; `pnpm test:security -- prompt-injection.test.ts` and AI eval thresholds pass |
| 13 | Full E2E, security/concurrency, log-redaction, accessibility/responsive and AI regression suite | All prior gates, O-05/O-07/O-08 | ACC-SEC-08/09/10, ACC-PRIV-01/02, ACC-UX-01; `pnpm test:e2e` plus security/eval suites execute with no release blockers |
| 14 | Stabilization, deployment smoke, docs/runbook, pilot demo with synthetic data, scope/known limits | Day 13, O-02/O-04/O-05/O-07/O-08 | ACC-DEPLOY-01 and Gate 4; `pnpm build` and approved smoke command pass, approvals/rollback/incident steps recorded |

## Likely bottlenecks

RLS/grants/function behavior; payment and stock concurrency; decimal/date semantics; PDF extraction and hostile files; filtered vector retrieval; provider/runtime compatibility; Vercel worker limits; privacy/deletion expectations; testing two templates at once. These are reasons to reduce features, not skip review.

## Scope reduction ladder

1. Keep the shared auth/DAL/database security foundation.
2. Choose service-first pilot; defer retail UI while retaining schema interfaces and tests only if approved.
3. Keep manual entry; defer imports, integrations, charts and custom fields.
4. Keep PDF/TXT metadata/search and citations; defer reprocessing polish or large-file support, never permission filtering/deletion.
5. Keep explicit memory list/edit/forget; defer semantic memory retrieval if it cannot meet scope/eval bars.
6. Keep read-only assistant with a smaller tool set; defer mixed questions and streaming.
7. Do not cut tenant isolation, deterministic financial calculations, idempotency, concurrency tests, audit safety, deletion exclusion or prompt-injection controls.

If Day 3 security gate fails, stop feature expansion. If Day 10 RAG is not safe, ship a service pilot without AI document claims. If Day 12 AI eval fails, ship deterministic dashboards and a clearly labeled assistant-disabled pilot. An incomplete feature is not production-ready.

## Mandatory pre-pilot review gates

1. Owner reviews D-030 through D-040 and the database command-function privilege model.
2. Owner approves worker identity/lease/recovery and parser/upload-security test evidence.
3. Privacy/retention approval records D-045/D-047/D-048; verified email and Owner/Admin MFA recovery are tested.
4. Provider/model, data-processing terms, region, USD 25 budget and AI limits are approved; `ai-eval-v1` meets its fixed thresholds.
5. G1 through G4 in `TRACEABILITY.md` are closed with commands, fixture versions and observed results. No qualitative “works” statement substitutes for a gate.

## Pilot demonstration boundary

Use synthetic or explicitly consented redacted data. Show one service invoice/payment/overdue flow, one dashboard period, one cited PDF/TXT procedure, one confirmed memory across sessions, and one blocked cross-tenant attempt in a test environment. Do not demonstrate real external sending, money transfer, tax compliance or unverified security claims.
