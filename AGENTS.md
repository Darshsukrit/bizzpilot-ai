# BizPilot AI: permanent coding-agent instructions

## Current authorization — October 24, 2026

The owner explicitly authorized Phase 1A by user message headed **PHASE 1A — EXPLICIT OWNER AUTHORIZATION**. See the dated record in `docs/DECISIONS.md` and `docs/OWNER_APPROVAL_PACKET.md`. This supersedes the historical documentation-only boundary below, not the security, stack, evidence or safety rules. Implement only the 16 core entities and their backend/security/financial operations and local tests. Document and verify exact versions before installing. Members may submit/read only their own permitted expenses; Owner/Admin may access their business ledger. AI/RAG, documents, memory, dashboards/UI, external provisioning, production access, deployment and Git initialization/commits/pushes remain unauthorized. Other approval gates stay open.

The Phase 0/0.2 documentation-only statements below are historical and remain for audit provenance. The current working phase is Phase 1A verification and bounded gap closure; do not interpret those historical lines as a prohibition on the already-authorized implementation.

## Mission and current boundary

Build a configurable small-business decision-support SaaS, not a generic chatbot, complete ERP, accounting system, tax product, or payment processor. Support retail and service templates through one shared platform. Trustworthy business data, tenant isolation, and evidence-backed recommendations take precedence over the 14-day pilot target.

**Current phase: Phase 0, documentation only.** Application code, dependencies, migrations, databases, external services, and deployments have not been created. Phase 1A requires separate explicit authorization. A written design is not evidence of a working or secure implementation.

## Read before changing anything

1. Read this file, `README.md`, `docs/DECISIONS.md`, and the specification relevant to the task.
2. Inspect existing files and Git scope. Preserve unrelated work, user data, configuration, and line endings.
3. Treat the charter-derived specifications as the design baseline. Locked decisions cannot change silently; proposed defaults are not user approvals. Record approved changes and update all affected contracts and tests.
4. Work on one bounded task at a time. Explain complex changes before editing. Use small, reviewable patches; avoid prompts that combine unrelated subsystems.
5. Resolve contradictions explicitly. Record uncertainty rather than inventing requirements or claiming missing choices were approved.

Phase 0.2 audit and hardening remains documentation-only. Use `docs/DECISIONS.md` as the authority for status: `LOCKED`, `PROPOSED`, `APPROVAL_REQUIRED`, or `DEFERRED`. Use `docs/PHASE_0_2_FINAL_AUDIT_REPORT.md` for the current requirement/audit status and `docs/OWNER_APPROVAL_PACKET.md` for pending owner decisions. A documented default is not owner approval.

Phase 0.1 hardening remains documentation-only. Use `docs/DECISIONS.md` as the authority for status: `LOCKED`, `PROPOSED`, `APPROVAL_REQUIRED`, or `DEFERRED`. A documented default is not owner approval.
This Phase 0.1 rule is historical. The current phase is Phase 0.2 audit and hardening; use `docs/PHASE_0_2_FINAL_AUDIT_REPORT.md` and `docs/OWNER_APPROVAL_PACKET.md` for current status and pending decisions.

## Locked technical direction

- Next.js App Router; React and TypeScript; Tailwind CSS and shadcn/ui; Recharts.
- Supabase Auth, PostgreSQL, reviewed Row-Level Security (RLS), private Supabase Storage.
- Zod boundary validation; PostgreSQL `pgvector` and full-text search.
- One initial server-side LLM provider through a thin adapter; a versioned embedding adapter. Provider and exact versions remain approval items.
- Modular monolith, one principal codebase; Vercel and Supabase hosting; Git.
- Unit, integration, database-authorization, end-to-end, and AI-evaluation tests.
- No silent stack replacements or package upgrades. No microservices, separate vector/graph database, Redis, Kubernetes, autonomous tools, unrestricted SQL generation, voice stack, or workflow builder in v1.

## Non-negotiable security and correctness

- Authenticate every protected entry point, including Server Actions, Route Handlers, RPCs, retrieval, and file access. Navigation visibility is not authorization.
- Resolve current membership and role in the server data-access layer (DAL); enforce tenant, scope, role, and module restrictions again in database policies/functions. Never trust client or model tenant IDs.
- Every tenant-owned relationship must prevent cross-business foreign keys. Review RLS **and** grants, functions, views, storage policies, and privileged paths.
- Treat `bizpilot_api` as the only planned exposed database API schema and `app_private` as the planned internal schema. Do not expose internal helpers, worker functions, or broad table DML by accident.
- The initial role policy is Owner, Administrator, Member. Members cannot see cost/margin fields, adjust stock, void sales, reverse payments, mutate shared documents, or manage business memory. Enforce this through grants, views/projections, DAL checks, command functions and tests, not UI hiding.
- Normal operations use the authenticated user's context. Never use an administrative database credential as a shortcut. Worker privileges must match `docs/SECURITY_MODEL.md`.
- Never expose secrets or copy private notes, credentials, logs, or sensitive payloads into source-controlled documents. Use placeholders. Do not log complete prompts, documents, memory content, or credentials.
- Monetary values are exact decimals; API money is a decimal string. Never calculate authoritative money with JavaScript floating point. Distinguish recorded sales, billing, collections, expenses, outstanding balances, and profit.
- Financial correction events are append-only. Stock changes require movements. Sale/items/stock/audit/idempotency writes commit together. Partial payments and concurrent payment attempts must preserve balances.
- LLMs may request allowlisted reads only. No arbitrary SQL, new tools, unapproved mutations, external messages, transfers, or network fetches from document instructions.
- Structured records, document evidence, durable memory, and conversation history remain separate. Never turn conversation content into confirmed memory automatically.
- Validate citations against evidence retrieved for the current authorized request. Say when evidence is missing; do not invent results, customers, interviews, or financial projections.
- Never acknowledge a save/delete until the persistent operation succeeds. Distinguish immediate retrieval exclusion from pending physical purge.

## Architecture and coding standards for later phases

- Keep UI thin. Entry points validate with Zod, call public module services, and return minimal typed DTOs. Server-only modules must not enter client bundles.
- Modules expose public interfaces; do not import another module's repositories/internal implementation. Analytics and AI call approved read interfaces, never mutate base tables.
- Strict TypeScript; bounded arrays/strings/pagination; explicit error unions and timeouts; immutable snapshots for issued financial records. Use UUIDs and timezone-aware instants consistently.
- Database constraints defend invariants even when API validation is bypassed. Use versioned migrations; review migration privileges and lock behavior.
- Use optimistic versions for mutable records, row locks for stock/payments, and durable idempotency for retryable financial commands.
- Financial timestamps are server/database posted in the pilot. Business timezone controls presentation and report boundaries; clients cannot override it through query parameters.
- Dependencies and SDK versions must be pinned after approval and checked against current official guidance. Do not assume documentation proves compatibility.

## Authority and operational safety

- Never connect to production databases without explicit authorization.
- Never apply destructive migrations without explicit review and approval. Explain data loss, backups, and rollback limitations.
- Never commit, push, deploy, initialize infrastructure, or change accounts without explicit authorization.
- Do not overwrite user data or configuration casually; never fabricate production-like sample data as real customer data. Label synthetic fixtures.
- Keep behavior memory in shareable project docs; keep secrets and private operational memory outside Git.

## Testing and completion

Read `docs/TEST_STRATEGY.md`. Run the smallest meaningful tests for each change, then the appropriate release gates. Add negative authorization tests whenever a protected data path changes. Test concurrent operations and direct API/database paths, not only UI happy paths.

Review diffs before reporting completion. Report exact commands, observed counts/results, and environment. Clearly label **implemented**, **executed and passed**, **partially tested**, **failed**, and **unverified**. Never claim a test passed without running it. A permission check or RLS policy alone is not proof of security. Document remaining blockers and the next bounded task.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
