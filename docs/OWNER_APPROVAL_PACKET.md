# Owner approval packet

Status: **O-01 APPROVED FOR BOUNDED PHASE 1A**, effective October 24, 2026. Source: the owner's user message headed **PHASE 1A — EXPLICIT OWNER AUTHORIZATION**. No signature or external identity verification is claimed. See the dated authorization in `DECISIONS.md`; it supersedes the historical pending labels and blank approval form below, which are preserved as the original packet.

The owner authorizes the 16 entities in section B, backend operations/security/financial integrity and local testing. Members may submit and read only their own permitted expenses; Owner/Admin may read the complete authorized business ledger. Enforce this in the server and database, not UI hiding. O-03 version selection/verification is authorized, but the baseline must be documented before installation. O-02/O-04/O-05/O-07/O-08 remain open. No AI/RAG, memory, documents, dashboards, external provisioning, production access, deployment or Git initialization/commits/pushes are authorized.

Implementation follow-up: the local O-03 baseline was documented before installation, and core source/migrations/tests now exist. See `IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md` and `PHASE_1A_IMPLEMENTATION_REPORT.md` for exact evidence. Historical pending labels below are not new approval requests. They also do not imply that unrelated gates or external pilot use were approved.

## How to read this packet

- **PROPOSED:** engineering default selected for review.
- **APPROVAL_REQUIRED:** no real customer data, production flow or external provisioning may rely on it until approved.
- **PHASE_1A_BLOCKER:** must be approved before the corresponding database/security foundation is implemented.
- Later-phase AI/RAG and worker decisions do not expand Phase 1A.

## A. O-01 summary: core roles, money and database security

| Decision area | Proposed rule | Consequence | Affected files | Status |
|---|---|---|---|---|
| Roles | Owner controls the business boundary; Administrator runs ordinary operations and audited corrections; Member runs ordinary sales/invoices/payments/expenses but cannot change business security or sensitive data | Requires action-level function grants and negative tests, not UI hiding | `SECURITY_MODEL.md`, `API_CONTRACTS.md`, `DATA_MODEL.md`, `FEATURES_AND_ACCEPTANCE.md` | **PENDING APPROVAL** |
| Sensitive fields | `unit_cost`, margin and cost-derived projections are available only to Owner/Admin safe projections; Member DTOs/views omit them | Requires restricted projections and direct API/database tests | `SECURITY_MODEL.md`, `DATA_MODEL.md` | **PENDING APPROVAL** |
| Financial posting | Member+ may post ordinary retail sales, issue invoices and record payments/expenses; Owner/Admin may adjust stock, void sales and reverse payments with reason | Enables routine work while protecting high-impact corrections | `SECURITY_MODEL.md`, `API_CONTRACTS.md` | **PENDING APPROVAL** |
| Currency | INR only in initial pilot; `NUMERIC(19,2)`; no GST/tax-compliance calculation | Non-INR businesses and tax claims are out of scope | `DECISIONS.md` D-035, `DATA_MODEL.md`, `API_CONTRACTS.md` | **PENDING APPROVAL** |
| Rounding | Fixed line discounts; positive bounded quantities; retail whole units; service quantities max scale 3; round each line to 2 decimals, then sum rounded lines | Deterministic totals; catalog price changes do not rewrite posted snapshots | `DATA_MODEL.md`, `API_CONTRACTS.md` | **PENDING APPROVAL** |
| Financial timestamps | Sale posting, invoice issue and payment receipt timestamps are server/database generated; report dates use stored business timezone | No ordinary backdating/import behavior in the pilot | `DATA_MODEL.md`, `API_CONTRACTS.md` | **PENDING APPROVAL** |
| Corrections | Insufficient stock and overpayment rejected; sale void creates compensating stock movement; payment reversal is append-only; no physical financial deletion | Returns/refunds/credit notes remain later scope | `DATA_MODEL.md`, `API_CONTRACTS.md`, `FEATURES_AND_ACCEPTANCE.md` | **PENDING APPROVAL** |
| Database schemas | `bizpilot_api` is the planned exposed schema; `app_private` is internal for helpers and later worker functions | Internal helpers and broad DML are not public API | `SYSTEM_ARCHITECTURE.md`, `SECURITY_MODEL.md` | **PENDING APPROVAL** |
| Command functions | Named functions validate trusted `auth.uid()`, membership, role, module and tenant-safe IDs; atomic financial/stock writes commit with audit/idempotency | Requires reviewed grants and SQL security review | `SECURITY_MODEL.md` command catalogue | **PENDING APPROVAL** |
| Definer security | If `SECURITY DEFINER` is used: dedicated non-login owner, no superuser/BYPASSRLS, minimum privileges, fixed safe search path, schema-qualified references, restricted execute | Invoker is preferred where grants/RLS suffice | `SECURITY_MODEL.md`, `SYSTEM_ARCHITECTURE.md` | **PENDING APPROVAL** |
| Direct DML | Authenticated clients receive safe SELECT projections only; transactional INSERT/UPDATE/DELETE is revoked or unavailable; commands are the write boundary | Bypass tests are required before implementation is called secure | `DATA_MODEL.md`, `SECURITY_MODEL.md` | **PENDING APPROVAL** |
| Idempotency | UUID key scoped by business+actor+operation+key; canonical request fingerprint; same request replays, mismatch is `409`, in-progress is retryable conflict, 30-day retention | Adds durable `idempotency_records` and replay tests | `DATA_MODEL.md`, `API_CONTRACTS.md` | **PENDING APPROVAL** |

### O-01 approval statement

> I approve the proposed O-01 rules above for Phase 1A implementation: **YES / NO / NEEDS CHANGES**.
>
> Owner name: ____________________  Date: ____________________
>
> Required changes or conditions: ________________________________________________

Until this statement is completed outside this document and recorded in `DECISIONS.md`, O-01 remains open.

## B. Exact Phase 1A scope

### Included entities

1. `businesses`
2. `business_memberships`
3. `business_settings`
4. `business_modules`
5. `contacts`
6. `products`
7. `services`
8. `expenses`
9. `sales`
10. `sale_items`
11. `inventory_movements`
12. `invoices`
13. `invoice_items`
14. `payments`
15. `audit_events`
16. `idempotency_records`

### Included implementation work

- Versioned migrations for the included core tables only.
- Tenant-safe foreign keys, checks, indexes, status transitions and exact INR monetary fields.
- Safe workspace creation with owner membership/settings/modules in one transaction.
- Membership and Owner/Admin/Member action authorization.
- `bizpilot_api` safe read projections and reviewed command-function contracts.
- `app_private` only where needed for core implementation helpers, not document workers.
- RLS, grants, restricted cost/margin projections and direct-DML denial tests.
- Retail sale/items/inventory movement/stock projection atomicity.
- Invoice draft/update/issue lifecycle and immutable issued snapshots.
- Partial payment, balance derivation, overpayment rejection and audited reversal semantics.
- Expense draft/edit/correction behavior without destroying posted history.
- Durable idempotency and concurrent stock/payment protections.
- Audit events for important writes, denials and corrections without sensitive payloads.
- Unit, integration, database-authorization and security tests mapped in `TRACEABILITY.md`.

### Explicitly excluded from Phase 1A

- `documents`, `document_chunks`, `document_jobs`, private Storage operations and parser workers.
- Embedding generation, pgvector indexes, RAG retrieval and document citations.
- `conversations`, `messages`, `memory_items` and memory vectors.
- AI orchestration, LLM provider calls, assistant UI and AI budgets.
- Notifications/attention generation beyond documenting source/audit conventions.
- Frontend dashboards, mobile/desktop UI and charts.
- Deployment, Vercel/Supabase provisioning, provider accounts and external services.
- Tax/GST compliance, refunds, returns, credit notes, multi-currency, imports and payment processing.

These capabilities remain in the architecture and roadmap, but their presence does not authorize Phase 1A implementation.

## C. Deferred decisions and dependency classifications

| Gate | Classification | Earliest resolution | Current proposal | Approval required |
|---|---|---|---|---|
| O-02 provider/model/terms/budget | `LATER_AI_RAG_BLOCKER`, `EXTERNAL_PILOT_BLOCKER` | Before AI/RAG or real customer documents | OpenAI proposal: `gpt-5-mini` and `text-embedding-3-small`/1536 dimensions subject to verification | Owner/provider/privacy review |
| O-03 version pins | `PHASE_1A_BLOCKER` for bootstrap; `DEPLOYMENT_BLOCKER` | Before package/framework/database setup | Pin runtime, framework, SDK, database/extension and test tools | Technical owner review |
| O-04 hosting/region/worker runtime | `DEPLOYMENT_BLOCKER`, later RAG blocker | Before provisioning or worker scheduling | Dedicated later worker principal; no service-role shortcut | Owner/technical/hosting review |
| O-05 privacy/retention/backups/legal holds | `EXTERNAL_PILOT_BLOCKER`, later deletion blocker | Before real customer data or pilot | Verified email/MFA, proposed 90-day non-content audit retention, explicit deletion limits | Owner plus appropriate privacy/legal review |
| O-07 email/recovery/MFA | `PHASE_1A_BLOCKER` for production account-security flow; `EXTERNAL_PILOT_BLOCKER` | Before external auth/pilot | Verified email; Owner/Admin MFA with recovery path | Owner/provider review |
| O-08 parser/upload security | `LATER_AI_RAG_BLOCKER`, `EXTERNAL_PILOT_BLOCKER` for documents | Before document ingestion/customer uploads | PDF/TXT, signatures, 10 MiB/50 pages/200k chars, scanned PDF unsupported | Owner/technical review |

O-04, O-05 and O-08 do not block documentation or the core Phase 1A schema design after O-01, but they block their affected later capabilities.

## D. Unresolved uncertainties

- Exact framework/runtime/SDK versions and their compatibility are not selected.
- Provider data-processing terms, region, retention, pricing and billing safeguards are not approved.
- Supabase/Vercel plans, regions and worker runtime limits are not verified.
- Legal/privacy retention and financial record obligations are not determined by this engineering document.
- Password recovery, redirect domains, email delivery and MFA recovery configuration are not established.
- Parser library selection and hostile-file/resource-limit evidence do not exist.
- No live database, RLS policy, grants, storage policy, provider call or AI evaluation has executed.
- Commercial hypotheses remain unvalidated; no customer interview or willingness-to-pay evidence is claimed.

## E. Decision record

The original Phase 0.2 packet was unsigned and pending. On October 24, 2026 the owner explicitly authorized the bounded implementation by user message, recorded above and in `DECISIONS.md`. The blank form is historical, not a requirement for a fabricated signature. Implementation and test completion are separate evidence, not implied by this approval.
