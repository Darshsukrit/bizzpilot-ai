# BizPilot AI

A proposed configurable small-business operations and decision-support SaaS. Help owners understand recorded activity, identify outstanding payments or stock risks, consult private business knowledge, and choose evidence-backed next steps.

## Current status

**Phase 1A: core backend implemented and locally tested, authorized October 24, 2026.** Six migrations define the 16 approved entities; Next.js API handlers, strict validation, tenant/role boundaries and SQL financial commands are implemented. There is no dashboard/UI, AI integration, externally provisioned Supabase project or deployment. Local tests are not proof of hosted authentication, PostgREST configuration or production security. See [the implementation report](docs/PHASE_1A_IMPLEMENTATION_REPORT.md) for actual results and remaining limits.

Historical context: the directory was empty before Phase 0. Phase 0.2 produced 17 Markdown files and no implementation. Its audit report remains unchanged; its no-code checks describe that historical snapshot, not Phase 1A. Shell Git discovery still did not find repository metadata in the mounted project; no repository was initialized and no files were staged, committed or pushed.

Both retail and service core workflows are implemented. A **service-first external pilot remains proposed**, not approved. O-01 is approved for the bounded core, including Member-own-expense access; O-03 is resolved for the documented local baseline. O-02/O-04/O-05/O-07/O-08 remain open.

## Documentation index

| File | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Permanent coding-agent boundaries and working rules |
| [docs/PRODUCT_STRATEGY.md](docs/PRODUCT_STRATEGY.md) | Customers, problems, hypotheses, scope and validation |
| [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | Modules, boundaries, hosting and transaction flows |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Proposed table contracts, invariants and ER diagram |
| [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) | Roles, grants, RLS, storage, workers and threats |
| [docs/AI_RAG_MEMORY_SPEC.md](docs/AI_RAG_MEMORY_SPEC.md) | Tools, retrieval, evidence, memory and deletion |
| [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md) | Preliminary validated request/response contracts |
| [docs/FEATURES_AND_ACCEPTANCE.md](docs/FEATURES_AND_ACCEPTANCE.md) | Module catalog and testable acceptance IDs |
| [docs/TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | Test layers, synthetic fixtures and release gates |
| [docs/14_DAY_ROADMAP.md](docs/14_DAY_ROADMAP.md) | Day-by-day gates, critical path and fallback |
| [docs/TECHNICAL_RESOURCES.md](docs/TECHNICAL_RESOURCES.md) | Official sources checked and unresolved checks |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Locked requirements, proposed defaults and approvals |
| [docs/DIAGRAMS.md](docs/DIAGRAMS.md) | Nine Mermaid diagram locations and flow explanations |
| [docs/TRACEABILITY.md](docs/TRACEABILITY.md) | Requirement, test, acceptance, command and release-gate matrix |
| [docs/OWNER_APPROVAL_PACKET.md](docs/OWNER_APPROVAL_PACKET.md) | Recorded core approval and still-open external/later gates |
| [docs/PHASE_0_2_FINAL_AUDIT_REPORT.md](docs/PHASE_0_2_FINAL_AUDIT_REPORT.md) | Historical requirement audit and final validation report |
| [docs/IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md](docs/IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md) | Exact pins, 16-entity design, privilege matrix, migrations and rollback boundary |
| [docs/PHASE_1A_IMPLEMENTATION_REPORT.md](docs/PHASE_1A_IMPLEMENTATION_REPORT.md) | Actual changes, checks, failures repaired and verification gaps |

Recommended reading: decisions → architecture → data + security → API + acceptance → tests. For AI work, read the AI specification before any integration.

## Intended stack and future prerequisites

Next.js App Router, React/TypeScript, Tailwind/shadcn/ui, Supabase Auth/PostgreSQL/RLS/private Storage, Zod, pgvector/full-text search, Recharts, one server-side LLM provider and versioned embedding adapter. One modular monolith deployed on Vercel and Supabase.

The local baseline is Node 22.23.3, pnpm 10.28.2, Next 16.4.3 and PostgreSQL 15.19. Exact dependencies are in `package.json`/`pnpm-lock.yaml`; verification and container-specific installation notes are in Implementation Pack 1. No Git setup, hosting setup or external provider configuration is authorized by this implementation.

## Local verification

After installing the pinned dependencies, run these commands from the project directory:

```sh
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run test:database
pnpm build
pnpm run test:smoke
pnpm run check:workspace
```

Run typecheck and build **sequentially**: both use Next's generated `.next/types`. `test:database` requires the PostgreSQL 15 binaries at `/usr/lib/postgresql/15/bin` in this Debian container. It creates a fresh private Unix-socket cluster, disables TCP, supplies synthetic auth fixtures, applies migrations, runs ordinary-role tests and stops the cluster. It never uses `DATABASE_URL` or an existing database. `test:integration` and `test:security` run their respective subsets. `pnpm test` runs unit/boundary tests only; database tests are not silently skipped inside it.

`test:smoke` starts/stops the built backend on an ephemeral loopback port and checks unauthenticated HTTP responses. Authenticated handler tests use real SQL role sessions with an injected synthetic authentication transport, not a verified Supabase JWT flow.

## Backend entry point

`src/app/api/[...segments]/route.ts` dispatches only the approved core routes through public module contracts in `src/modules/`, server-only authentication/DAL in `src/server/`, and named commands in `supabase/migrations/`. No arbitrary query/mutation endpoint is provided.

The real adapter requires externally injected `BIZPILOT_SUPABASE_URL`, `BIZPILOT_SUPABASE_PUBLISHABLE_KEY` and `BIZPILOT_CURSOR_SECRET` (at least 32 bytes), plus the user's bearer access token. No values are supplied here and no `.env` file was created or modified. A secret/service-role key is not accepted. Missing authentication/configuration fails closed. Do not configure or connect an external project without separate authorization.

## Next task

Review the Phase 1A implementation report and its local qualification limits. Do not start AI/RAG, documents, memory, dashboards, external provisioning, production access, deployment or Git initialization/commits/pushes. A future Supabase transport/configuration check needs an explicitly approved isolated target, not production credentials.
