# Decision register

Status: Phase 1A explicitly authorized on October 24, 2026; implementation evidence is tracked separately. **LOCKED** means required by the charter or explicitly approved by the owner; **PROPOSED** means a default, not approval; **APPROVAL_REQUIRED** blocks the affected work; **DEFERRED** is postponed. The dated Phase 1A authorization below supersedes historical pending O-01 and documentation-only statements. Earlier Phase 0/0.2 tables remain historical records.

## Phase 1A owner authorization — October 24, 2026

Source: the owner's user message headed **PHASE 1A — EXPLICIT OWNER AUTHORIZATION**, effective October 24, 2026, in the implementation session. This is a recorded instruction, not a signature or externally verified identity. An earlier assistant summary was not authorization and is not the source of this decision.

- **O-01: RESOLVED_WITH_EVIDENCE for the bounded core only.** The owner authorizes the 16 entities in `OWNER_APPROVAL_PACKET.md`, backend operations, tenant/role security, grants/RLS/commands, financial integrity, audit, idempotency, concurrency and applicable local tests. D-030 through D-039 and D-049 are LOCKED for this core scope, subject to the expense restriction below. D-021's existing-member-only management remains the boundary; no invitations or ownership transfer are authorized.
- **Expense restriction:** Members may submit and view only their own permitted expense submissions; Owner/Admin may access the complete authorized ledger for their business. Enforce ownership through server checks, database policies and projections, including lists, counts, filters and alternate access paths. A Member cannot edit another user's expense or perform privileged corrections. The documented Owner/Admin draft-edit/correction policy is preserved.
- **O-03: technical selection authorized; verification pending.** The owner authorizes selecting compatible exact versions and recording the technical baseline before installation. This is not a claim of compatibility, a completed baseline or deployment approval. Record actual metadata and executable checks in Implementation Pack 1.
- **Exclusions remain:** AI/RAG, memory, documents/workers/storage, dashboards/UI, external provisioning, production DB access, deployment, and Git initialization/commits/pushes. No extra application entities or services are authorized.
- **O-02, O-04, O-05, O-07 and O-08 remain OPEN.** O-06 pilot selection is unchanged. Local synthetic testing is not production authentication, privacy, hosting or pilot approval.
- Affected criteria: PHASE1A-01..08; ACC-AUTH-02/03; ACC-SEC-01/02/03/06/07/08; ACC-EXPENSE-01; ACC-RETAIL-01..05; ACC-SERVICE-01..04; ACC-API-01..03. Results require actual execution and are recorded separately from authorization.

### O-03 local baseline selection

The exact local baseline is selected and its registry engine/peer requirements and official guidance checked before installation in `IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md`. O-03 is **RESOLVED_WITH_EVIDENCE for local bootstrap selection only**, not deployment or runtime validation. Build/typecheck/tests/advisories remain evidence gates. PostgreSQL 15.19 is the isolated local SQL target; Supabase-hosted version/configuration is unverified. No pgvector or future-scope dependency is selected. Implementation-level resolutions (expense draft/post/reversal, same-table payment reversal, confirmation, workspace replay, lock order and retention) are documented in the pack under the existing approved decisions, not additional product entities or permissions.

### Phase 1A execution record

The core implementation and local test results now exist; see `PHASE_1A_IMPLEMENTATION_REPORT.md` for exact commands, counts, source fingerprint and limits. This does not change any historical Phase 0.2 audit result. O-01 remains approved for core scope and O-03 remains resolved for the selected local baseline only. O-02/O-04/O-05/O-07/O-08 remain OPEN; no pilot, account-security configuration, production or deployment approval is inferred from green local tests.

Qualification remains partial where explicitly stated: real Supabase JWT/PostgREST behavior was not executed; the 30-day idempotency replay window is implemented but physical cleanup is not scheduled; pre-DAL denial collection is local operational logging, not an externally durable audit sink. These are not hidden completion claims or approvals of later workers/services.

## Locked decisions

| ID | Decision | Rationale / rejected alternative |
|---|---|---|
| D-001 | Phase 0 produces only the 14 Markdown deliverables; no implementation or migrations | Review the foundation before creating infrastructure |
| D-002 | Locked stack in AGENTS.md; modular monolith, Vercel + Supabase | Solo-developer overhead rules out microservices |
| D-003 | Two templates, shared modules; Level 1 configuration only initially | Avoid separate customer codebases and a workflow engine |
| D-004 | Authenticated tenant context, RLS, private storage, permission-filtered AI retrieval | Tenant isolation is a release gate |
| D-005 | Exact decimal money; atomic sales/stock; event payments; deliberate corrections; idempotency | No floating-point totals, silent history rewriting, or duplicate financial records |
| D-006 | Structured data, RAG, memory, conversation history are distinct | Embeddings are not an accounting ledger or permanent memory by default |
| D-007 | Read-only initial assistant; approved tools; validated evidence | No arbitrary SQL, autonomous external actions, or permission bypass |
| D-008 | Governed persistent memory and hybrid private-document RAG are required capabilities | Neither is replaced by a chat transcript |
| D-009 | Tests must execute before being called passed; security/correctness outrank deadlines | No invented test results or enterprise-readiness claims |

## Proposed baseline choices

| ID | Proposed choice | Trade-off / alternative | Approval gate |
|---|---|---|---|
| D-010 | Service firms with simple collections workflows are the first pilot; retail remains designed and separately gated | Less inventory/concurrency scope than simultaneous two-template rollout | Before pilot commitment |
| D-011 | One currency per workspace: initial allowlist USD/EUR/GBP/INR, all 2-decimal; no FX, tax calculation, or formal tax invoices | Narrow support; other currencies require scale-aware arithmetic/schema review | Before Phase 1A schema |
| D-012 | Retail whole units; service quantities to 3 decimals; per-line fixed discounts; no percentage discounts | Simpler exact rounding; fractional retail later | Before Phase 1A schema |
| D-013 | Financial corrections use full payment reversal and zero-balance void; no genuine returns/refunds/credit notes | Incorrect entries can be corrected, but common real commerce cases need later work | Before Phase 1A and pilot eligibility |
| D-014 | Owner controls membership/settings/modules; admin manages shared knowledge and corrections; member performs routine operations | All members can see business operational data and cost fields; not granular confidentiality | Before Phase 1A policies |
| D-015 | DB command functions own all writes; direct authenticated DML revoked; authenticated scoped reads use RLS | More SQL function review; avoids API-only integrity rules | Before Phase 1A privileges |
| D-016 | OpenAI is a candidate, not selected; evaluate `text-embedding-3-small` with 1536 dimensions if selected | One initial provider only; provider privacy, model cost, region, and quality need approval | Before vector DDL / external AI use |
| D-017 | PostgreSQL durable job queue; bounded same-codebase worker invoked by authenticated scheduler | No Redis or separate service; runtime limits and scheduling tier unverified | Before ingestion implementation |
| D-018 | Documents shared workspace-wide; conversations private; memory private or business-shared with explicit approval | No per-document ACL yet; confidential departmental documents not suitable | Before pilot data upload |
| D-019 | Immediate retrieval exclusion, coordinated live-store deletion, proposed retention schedule in AI spec | Backups/providers cannot be promised instant erasure; legal and vendor terms unverified | Before real customer data |
| D-020 | Manual data entry and server-posted transaction timestamps; no historical import/backdating | Limits onboarding/history; avoids ambiguous as-of reports | Before financial implementation |
| D-021 | Single owner; no public invitations initially; audited role-change/deactivate functions for existing members | Multi-user onboarding postponed; test fixtures still cover every role | Before membership implementation |
| D-022 | Exact tenant-filtered vector search first; full-text + reciprocal-rank fusion | Simpler recall baseline; approximate indexes only after measurement | Before retrieval implementation |
| D-023 | Quotas, file/context limits, review periods and eval bars are proposed engineering budgets | Must be calibrated on synthetic fixtures and approved hosting plan | Before pilot release |
| D-024 | Persist derived attention items with source type/id, condition fingerprint, status and dismissal audit; never treat them as financial truth | Adds a small operational table but makes queue/dismissal replayable | Before analytics implementation |
| D-025 | Use a dedicated tenant-scoped idempotency record for retryable commands, storing request hash, operation, status and safe result reference | More schema and retention work than only per-table keys; supports workspace/document/memory replay | Before transaction implementation |
| D-026 | Document jobs use an authenticated worker principal plus tenant-bound claim token, lease expiry, attempt/backoff and terminal poison state | Requires worker credentials/claim review; avoids trusting a job's tenant ID | Before ingestion implementation |
| D-027 | External API DTOs use camelCase; internal SQL/status names may use snake_case; assistant `sources` is the canonical evidence field | One translation boundary avoids client/API drift | Before API implementation |
| D-028 | Memory status includes candidate, pending_approval, confirmed, rejected, superseded, expired and deleted; scope/owner constraints are explicit | More states to test; reflects governed lifecycle | Before memory schema |
| D-029 | Initial financial event timestamps are server-posted; client-supplied historical `occurredAt`/`receivedAt` are rejected unless a later approved import policy exists | Reduces as-of ambiguity; limits onboarding history | Before financial API implementation |

## Unresolved approvals and explicit blockers

| ID | Question / recommended resolution | Blocks | Evidence required |
|---|---|---|---|
| O-01 | Approve D-011 through D-015, D-020, D-021, D-024 through D-029 and table/policy blueprint | Actual Phase 1A schema and policy implementation | Owner review of financial examples, roles, RPC privileges, queue/idempotency/worker semantics |
| O-02 | Select provider, model, embedding profile, data-processing terms and spend ceiling | Vector dimension finalization and external AI processing | Official current models/terms, fixture evaluation, regional availability; no key requested in Phase 0 |
| O-03 | Pin framework, runtime, SDK, PostgreSQL/pgvector versions and test tooling | Reproducible bootstrap and SQL compatibility | Compatibility checks in separately authorized implementation |
| O-04 | Select Supabase/Vercel regions/plans and validate bounded worker execution | Upload/processing deployment | Actual plan limits, concurrency, retry and recovery tests |
| O-05 | Approve privacy/retention/deletion and financial retention requirements | Any real customer data | Jurisdiction and customer obligations; provider backup/retention disclosures |
| O-06 | Approve service-first fallback and no-tax/no-refund limitations | Pilot claims and participant selection | Interviews and explicit scope acceptance |
| O-07 | Authentication email delivery, password reset, redirect domains and owner MFA policy | External pilot authentication | Approved account configuration and recovery tests |
| O-08 | Validate parser isolation and upload malware handling | Private document pilot | Resource-exhaustion fixtures and dependency/security review; no unverified scanner claims |

## Phase 0.2 authoritative decision addendum

When an earlier summary row conflicts with this addendum, this addendum is authoritative. `PROPOSED` means the selected implementation default is ready for owner review. `APPROVAL_REQUIRED` means implementation may document interfaces but must not treat the choice as approved for a real pilot.

### Status and traceability for charter decisions D-001 through D-029

| ID | Status | Topic | Affected documents | Verification |
|---|---|---|---|---|
| Charter D-001 | LOCKED | Documentation-only Phase 0 boundary | README, AGENTS, TEST_STRATEGY | DOC-01 |
| Charter D-002 | LOCKED | Approved technology direction/modular monolith | AGENTS, SYSTEM_ARCHITECTURE | DOC-01, DEP-01 |
| Charter D-003 | LOCKED | Two templates, shared modules, Level 1 configuration | PRODUCT_STRATEGY, FEATURES_AND_ACCEPTANCE | ACC-CONFIG-01 |
| Charter D-004 | LOCKED | Authenticated tenant context/RLS/private storage/retrieval filters | SECURITY_MODEL, SYSTEM_ARCHITECTURE | ACC-SEC-01/04/07 |
| Charter D-005 | LOCKED | Exact money, atomic stock, event payments, corrections/idempotency | DATA_MODEL, API_CONTRACTS | FIN-01 through FIN-06 |
| Charter D-006 | LOCKED | Structured/RAG/memory/conversation separation | DATA_MODEL, AI_RAG_MEMORY_SPEC | ACC-AI-01, ACC-MEM-03 |
| Charter D-007 | LOCKED | Read-only allowlisted assistant/evidence validation | AI_RAG_MEMORY_SPEC, SECURITY_MODEL | ACC-AI-02/04, AI-SEC-01 |
| Charter D-008 | LOCKED | Governed memory and hybrid RAG are required capabilities | AI_RAG_MEMORY_SPEC, FEATURES_AND_ACCEPTANCE | RAG-01, MEM-01 |
| Charter D-009 | LOCKED | Executed tests only; security/correctness outrank deadline | AGENTS, TEST_STRATEGY | DOC-01, all release gates |
| Charter D-010 | PROPOSED | Service-first pilot | PRODUCT_STRATEGY, ROADMAP | O-06, ACC-DEPLOY-01 |
| Charter D-011 | PROPOSED | Currency policy, superseded by D-035 | DATA_MODEL, API_CONTRACTS | ACC-CONFIG-01, FIN-06 |
| Charter D-012 | PROPOSED | Quantity/discount policy, superseded by D-035 | DATA_MODEL, API_CONTRACTS | ACC-RETAIL-01, ACC-SERVICE-01 |
| Charter D-013 | PROPOSED | Correction policy, superseded by D-037 | DATA_MODEL, API_CONTRACTS | ACC-RETAIL-04, ACC-SERVICE-04 |
| Charter D-014 | PROPOSED | Role policy, superseded by D-030/031/032 | SECURITY_MODEL, API_CONTRACTS | ACC-SEC-03/06/07 |
| Charter D-015 | PROPOSED | Command-function write boundary, superseded by D-033/034 | SECURITY_MODEL, SYSTEM_ARCHITECTURE | ACC-SEC-06 |
| Charter D-016 | APPROVAL_REQUIRED | AI provider candidate, superseded by D-041 | TECHNICAL_RESOURCES, AI_RAG_MEMORY_SPEC | O-02, AI-EVAL |
| Charter D-017 | PROPOSED | Worker queue model, superseded by D-040 | SYSTEM_ARCHITECTURE, DATA_MODEL | WORK-01 |
| Charter D-018 | PROPOSED | Document/conversation/memory sharing, superseded by D-044 | SECURITY_MODEL, AI_RAG_MEMORY_SPEC | ACC-DOC-03, ACC-MEM-02 |
| Charter D-019 | APPROVAL_REQUIRED | Deletion/retention policy, superseded by D-045/048 | SECURITY_MODEL, AI_RAG_MEMORY_SPEC | ACC-DOC-04, ACC-PRIV-02 |
| Charter D-020 | PROPOSED | Server-posted timestamps, superseded by D-036 | DATA_MODEL, API_CONTRACTS | ACC-ANALYTICS-01, ACC-API-02 |
| Charter D-021 | PROPOSED | Single owner/no public invitations | SECURITY_MODEL, API_CONTRACTS | ACC-AUTH-02/03 |
| Charter D-022 | PROPOSED | Exact filtered vector search first | AI_RAG_MEMORY_SPEC | AI-EVAL-01 |
| Charter D-023 | PROPOSED | RAG limits and budget, superseded by D-042/043 | AI_RAG_MEMORY_SPEC, TEST_STRATEGY | AI-EVAL-07/08, ACC-OPS-02 |
| Charter D-024 | PROPOSED | Attention item persistence | DATA_MODEL, API_CONTRACTS | ACC-ALERT-01 |
| Charter D-025 | PROPOSED | Durable idempotency, superseded by D-038 | DATA_MODEL, API_CONTRACTS | ACC-API-03, ACC-SEC-08 |
| Charter D-026 | PROPOSED | Worker claims/leases, superseded by D-040 | DATA_MODEL, SECURITY_MODEL | WORK-01, ACC-SEC-08 |
| Charter D-027 | PROPOSED | Canonical external camelCase DTOs | API_CONTRACTS, AI_RAG_MEMORY_SPEC | ACC-API-02 |
| Charter D-028 | PROPOSED | Memory statuses/scope, superseded by D-046 | DATA_MODEL, AI_RAG_MEMORY_SPEC | MEM-01 |
| Charter D-029 | PROPOSED | Financial timestamp rejection, superseded by D-036 | API_CONTRACTS, DATA_MODEL | ACC-API-02 |

| ID | Status / topic | Selected rule | Rationale | Alternative considered | Consequence | Affected documents | Verification |
|---|---|---|---|---|---|---|---|
| D-030 | PROPOSED / roles | Owner and Administrator may post ordinary sales/invoices/payments/expenses; Owner/Admin may adjust stock, void sales and reverse payments with reason; Member may post ordinary sales/invoices/payments/expenses but cannot see cost/margin, adjust stock, void, reverse, mutate shared documents or manage business memory | Matches the charter while making Member restrictions enforceable | Restrict all financial posting to admins, or expose costs to all members | Requires projections/views and role-specific command grants | SECURITY_MODEL, API_CONTRACTS, DATA_MODEL, FEATURES_AND_ACCEPTANCE | ACC-SEC-03, ACC-SEC-06, ACC-SEC-07 |
| D-031 | PROPOSED / administrator scope | Owner changes currency/timezone/modules and membership; Administrator changes permitted thresholds/categories and module settings that do not alter permissions; no membership/ownership management | Enables ordinary operations without delegated control of the business boundary | Let administrators manage membership | Lower admin power; owner remains required for membership/config boundary | SECURITY_MODEL, API_CONTRACTS | ACC-CONFIG-02, ACC-SEC-03 |
| D-032 | PROPOSED / sensitive fields | Cost, margin and cost-derived projections are exposed only to Owner/Admin through restricted projections or server DTOs; Member-facing projections omit columns | RLS is row-level, not column-level confidentiality | UI-only hiding or separate database per role | More view/DTO maintenance; direct API tests required | SECURITY_MODEL, DATA_MODEL, API_CONTRACTS | ACC-SEC-06, ACC-SEC-07 |
| D-033 | PROPOSED / database boundary | Exposed schema is `bizpilot_api`; internal schema is `app_private`; transactional writes use narrowly granted command functions; ordinary authenticated table INSERT/UPDATE/DELETE is revoked | Prevents bypass of invariants and keeps helpers private | Broad table DML with application-only validation | More SQL review and function contracts | SYSTEM_ARCHITECTURE, SECURITY_MODEL, DATA_MODEL | ACC-SEC-06 |
| D-034 | PROPOSED / command functions | Function names/signatures/roles in SECURITY_MODEL are the Phase 1A catalogue; `SECURITY DEFINER` is permitted only for dedicated non-login owner roles without superuser/BYPASSRLS, fixed search_path and schema-qualified references; invoker is preferred where sufficient | Limits privilege escalation | Service-role or broad definer shortcut | Function owner/grant setup is a prerequisite and must be tested | SECURITY_MODEL, DATA_MODEL | ACC-SEC-06 |
| D-035 | PROPOSED / financial money | Initial pilot supports INR only, `numeric(19,2)`, fixed per-line discounts, retail whole quantities and service quantities to 3 decimals; no GST/tax-compliance calculations | Initial pilot is intended for Indian businesses and needs one deterministic scale | Earlier USD/EUR/GBP/INR allowlist or multi-currency | Existing non-INR proposal is superseded; currency expansion requires new decision | PRODUCT_STRATEGY, DATA_MODEL, API_CONTRACTS, FEATURES_AND_ACCEPTANCE | ACC-EXPENSE-01, ACC-RETAIL-01, ACC-SERVICE-01 |
| D-036 | PROPOSED / financial timestamps | Server/database generates posted sale, issue and payment timestamps; client historical `occurredAt`/`receivedAt` are rejected; workspace timezone controls report boundaries | Eliminates ambiguous backdating in the pilot | Allow client dates or import history | Manual historical entry is deferred | DATA_MODEL, API_CONTRACTS | ACC-ANALYTICS-01, ACC-RETAIL-03, ACC-SERVICE-02 |
| D-037 | PROPOSED / financial corrections | Insufficient stock and overpayments are rejected; posted sale void creates audited compensating stock movement; payment reversal is an append-only reversing event; paid invoices cannot be voided until payment reversal is completed; no returns/refunds/credit notes | Keeps balances and stock traceable without pretending to implement refunds | Silent edits or broad refund support | Some real workflows are deferred; correction paths need owner/admin | DATA_MODEL, API_CONTRACTS, SECURITY_MODEL | ACC-RETAIL-04, ACC-SERVICE-03, ACC-SERVICE-04 |
| D-038 | PROPOSED / idempotency | UUID `Idempotency-Key`, scoped by business+actor+operation+key, canonical request fingerprint, 30-day retention; same fingerprint replays, mismatch is 409, in-progress is 409/Retry-After, failed transaction leaves no committed command result | Covers financial retry and async commands consistently | Per-table keys only | Adds `idempotency_records` and retention job | DATA_MODEL, API_CONTRACTS | ACC-SEC-08 |
| D-039 | PROPOSED / pagination | Opaque HMAC cursor includes version, business_id, sort boundary, filter fingerprint and expiry; 24-hour expiry; tenant/filter/signature mismatch is rejected | Prevents cursor tampering and cross-tenant reuse | Plain base64 cursor | Requires secret outside Git and cursor tests | API_CONTRACTS | ACC-API-01, ACC-SEC-02 |
| D-040 | PROPOSED / worker | Dedicated worker principal uses only private claim/renew/complete/fail functions; no superuser/BYPASSRLS/direct table DML; job tenant/document binding comes from DB; lease 5 minutes, max 5 attempts, exponential backoff 1 minute to 1 hour with jitter | Makes asynchronous processing recoverable without a broad service key | Supabase service-role key | Worker deployment and function privileges require review | SECURITY_MODEL, SYSTEM_ARCHITECTURE, DATA_MODEL, AI_RAG_MEMORY_SPEC | ACC-SEC-08, ACC-DOC-01, ACC-DOC-04 |
| D-041 | APPROVAL_REQUIRED / AI provider | Proposed initial provider is OpenAI; proposed generation model is `gpt-5-mini`; proposed embedding is `text-embedding-3-small` at 1536 dimensions, subject to official verification, terms and eval | One cost-conscious provider/adapter keeps implementation bounded | Another provider/model or multi-provider routing | No real data until model, region, data terms and spend are approved | TECHNICAL_RESOURCES, AI_RAG_MEMORY_SPEC | ACC-AI-01 through ACC-AI-04; AI-EVAL-01 through AI-EVAL-08 |
| D-042 | PROPOSED / RAG limits | 10 MiB, 50 PDF pages, 200k extracted chars, PDF/TXT only, 100 docs/business, 500 pages/business/month, 800-token chunks, 120 overlap, 8 semantic candidates, 6k context, 30s LLM timeout, 20s embedding timeout, 50 AI requests/user/day, 10 uploads/user/day | Explicit bounded pilot budget and abuse limits | Unbounded uploads/context | Limits are configurable and must be measured, not called optimal | AI_RAG_MEMORY_SPEC, SECURITY_MODEL | ACC-DOC-01 through ACC-DOC-04, AI-EVAL-01 through AI-EVAL-08 |
| D-043 | PROPOSED / AI budget | Track actual AI spend against USD 25/calendar-month application budget via atomic `ai_monthly_budgets` + `ai_usage_reservations` (unclamped `actual_provider_microusd`, `settled_late` support); warn at 70%, reject **all** outbound LLM and embedding calls (`429 AI_BUDGET_EXCEEDED`) at cap, keep Stage 1 core operations and document `DELETE`/purge available; provider billing is separately reconciled | Prevents runaway spend and silent under-reporting while stating estimate limitations | No application cap or hard provider dependency | Requires usage/reservation tables and safe rejection behavior | AI_RAG_MEMORY_SPEC, TEST_STRATEGY | ACC-OPS-02, AI-EVAL-08 |
| D-044 | PROPOSED / document sharing | Documents are business-shared; Owner/Admin upload, replace and delete; Member searches/reads ready documents; personal documents are out of scope | Matches initial knowledge-base model and Member restrictions | Per-document ACL or private user docs | Confidential departmental content is not suitable for pilot | SECURITY_MODEL, API_CONTRACTS, AI_RAG_MEMORY_SPEC | ACC-DOC-03, ACC-SEC-07 |
| D-045 | PROPOSED / document deletion | States include upload_pending, processing, ready, processing_failed, unsupported_scanned_pdf, deletion_pending, deletion_failed, deleted. Delete returns 202 while pending, excludes retrieval immediately, purges source/extracted/chunks/vectors (with `no-store` DB reads and no cross-request application cache), marks deleted only after application-managed verification; failure remains unavailable and is retryable | Separates accepted request from completed purge | Synchronous delete or retrieval-only flag | No instant external backup/provider erasure claim | DATA_MODEL, API_CONTRACTS, SECURITY_MODEL, AI_RAG_MEMORY_SPEC | ACC-DOC-04, ACC-SEC-10 |
| D-046 | PROPOSED / memory | Scope constraint: business => owner_user_id NULL; user => non-null same-business owner. Provenance closed set: user_explicit, business_admin_confirmed, system_derived_candidate, approved_import. Statuses: pending_confirmation, active, superseded, expired, deleted; generated candidates never shared truth | Makes scope, provenance and lifecycle testable | Free-form scope/status or automatic promotion | Requires CHECK constraints and explicit actions | DATA_MODEL, API_CONTRACTS, AI_RAG_MEMORY_SPEC | ACC-MEM-01 through ACC-MEM-04 |
| D-047 | PROPOSED / memory authorization | User manages own user memory; Owner/Admin manage business memory; Member reads active confirmed business memory only; lexical fallback is allowed only with identical scope filters; deletion physically removes content/vector via synchronous tombstone scrub before success (`no-store` DB reads; no cross-request cache) | Protects private context and supports degraded retrieval | Shared memory editable by all members or semantic-only failure | More role checks and deletion work | SECURITY_MODEL, API_CONTRACTS, AI_RAG_MEMORY_SPEC | ACC-MEM-02, ACC-MEM-04, ACC-SEC-07 |
| D-048 | APPROVAL_REQUIRED / privacy and retention | Verified email before production workspace creation/join; Owner/Admin MFA before external pilot; provisional 90-day non-content operational audit retention; conversation retention separately proposed; provider data terms and backup/legal retention require approval | Sets a safe pilot gate without inventing legal compliance | Anonymous workspace, optional MFA or indefinite logs | Real customer documents remain blocked until approval | SECURITY_MODEL, AI_RAG_MEMORY_SPEC, TEST_STRATEGY | ACC-AUTH-01, ACC-AUTH-02, ACC-OPS-01 |
| D-049 | PROPOSED / Phase 1A boundary | Phase 1A includes only core business/security tables and operations; documents, workers, RAG, conversations, memory, UI and deployment remain later phases | Prevents long-term architecture from silently expanding the first migration/security task | Implement all target tables together or split by business template | Requires later-phase migrations and approvals to be separate | DATA_MODEL, SYSTEM_ARCHITECTURE, TRACEABILITY, OWNER_APPROVAL_PACKET | P02-05, PHASE1A-01..08 |

### Required owner approvals before Phase 1A

O-01 must cover D-030 through D-039 and the core Phase 1A table/policy blueprint. It does **not** approve later worker, document, RAG, conversation or memory implementation. O-02 covers D-041 through D-043 and provider terms. O-04 covers D-040 and actual worker/runtime limits, but is not a Phase 1A blocker. O-05 covers D-045, D-047, D-048, backup/legal retention and financial retention before external pilot or affected later-phase data. O-07 covers verified email, password recovery, redirect domains and MFA recovery before account-security implementation/pilot. O-08 covers parser isolation, signatures, upload limits and scanned-PDF behavior before document ingestion. D-035 through D-039 may be implemented only after owner review because they define financial behavior.

## Phase 0.2 approval-gate classification

| Gate | Current status | Classification | Earliest required phase | Proceeding without approval | Owner approval required? | Evidence / affected criteria |
|---|---|---|---|---|---|---|
| O-01 | OPEN, proposed core policy | `PHASE_1A_BLOCKER` | Before Phase 1A schema, grants, RLS and financial functions | Risks implementing the wrong roles, money semantics or authorization boundary | Yes | OWNER_APPROVAL_PACKET; ACC-SEC-03/06/07, ACC-RETAIL-01/04, ACC-SERVICE-01/04 |
| O-02 | OPEN, provider/model/terms not approved | `LATER_AI_RAG_BLOCKER` and `EXTERNAL_PILOT_BLOCKER` | Before AI/RAG code or real customer documents | No provider/data boundary or reproducible vector dimension; core Phase 1A may proceed without AI | Yes | D-041/D-042/D-043; AI-EVAL-01 through 08 |
| O-03 | OPEN, versions not pinned | `PHASE_1A_BLOCKER` for bootstrap, `DEPLOYMENT_BLOCKER` for setup | Before package install/framework/database setup | Reproducibility and compatibility cannot be claimed; no installation authorized now | Yes/technical owner review | ACC-DEPLOY-01; planned `pnpm` checks |
| O-04 | OPEN, hosting/region/worker runtime unverified | `DEPLOYMENT_BLOCKER` and `LATER_AI_RAG_BLOCKER` | Before provisioning, worker scheduling or external storage/RAG | Do not provision or promise worker/runtime behavior; core local schema design may proceed after O-01 | Yes for hosting/provisioning | D-040; ACC-SEC-08, ACC-DOC-01/04, ACC-DEPLOY-01 |
| O-05 | OPEN, policy/legal/provider retention not approved | `EXTERNAL_PILOT_BLOCKER` and later deletion/retention blocker | Before real customer data, retention behavior or pilot | Synthetic/local documentation may proceed; customer data and pilot claims are blocked | Yes plus appropriate privacy/legal review | D-045/D-047/D-048; ACC-DOC-04, ACC-MEM-04, ACC-PRIV-02 |
| O-07 | OPEN, account email/recovery/MFA configuration unverified | `PHASE_1A_BLOCKER` for production account-security flow and `EXTERNAL_PILOT_BLOCKER` | Before external auth flows or pilot | Documentation/core test design may proceed; production auth/pilot cannot be approved | Yes | ACC-AUTH-01/02, ACC-PRIV-01 |
| O-08 | OPEN, parser/upload security not tested | `LATER_AI_RAG_BLOCKER` and `EXTERNAL_PILOT_BLOCKER` for documents | Before document ingestion or customer uploads | Core Phase 1A may proceed; document uploads and RAG claims are blocked | Yes for pilot scope | ACC-DOC-01/04, ACC-SEC-08/10 |

`RESOLVED_WITH_EVIDENCE` is not assigned to any O-gate. The repository contains design evidence and static documentation validation, but no owner approvals, provider contract review, database/security execution, parser tests or deployment evidence.

## Assumptions, not evidence

- A solo developer can attempt the sequence, but 14 days is not an estimate with proven capacity.
- Customers can enter a small amount of useful data manually and accept operational rather than regulated accounting reports. No interviews, willingness-to-pay evidence, or projections exist.
- English text PDFs/TXT, small corpora, one stock location, and one currency are acceptable pilot boundaries.
- No existing code, database, service configuration, or deployment was present in the inspected project directory.
- Official references were read during Phase 0; no runtime integrations or security controls were tested.

## Change control

New decisions receive a new D/O ID, date, status, rationale, affected acceptance IDs, and approval reference. Supersede rather than silently edit locked decisions. An assistant recommendation cannot promote a proposal to approved. Specification corrections that preserve the charter should be reflected across data, API, security, diagrams, and tests together.

## Phase 0 review record

The final documentation consistency checks and their limitations are recorded in [TEST_STRATEGY.md](TEST_STRATEGY.md). Implementation remains blocked on separate Phase 1A authorization and O-01; unresolved AI/hosting choices do not authorize substitutions or skipped controls.

## Stage 3 contract-design reconciliation — November 25, 2026 (`PROPOSED` / `APPROVAL_REQUIRED`)

Stage 1 was accepted as **COMPLETE — Local Development Baseline** on November 25, 2026. The owner authorized **Stage 3 Contract Design & Specification Reconciliation ONLY** (no code, schema, migration, `pgvector`, dependency, or Git changes).

- **Open Gates Unchanged:** `O-02`, `O-04`, `O-05`, and `O-08` remain **OPEN** and block Stage 3 implementation. Proposed resolutions and trade-offs are compiled in [BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md](archive/stage3/BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md).
- **Enum Reconciliation (`D-028` vs `D-046`):** `D-028` (`pending_approval`, `confirmed`, `rejected`, `candidate`) is explicitly superseded by `D-046` (`pending_confirmation`, `active`, `superseded`, `expired`, `deleted`).
- **Proposed Stage 3 Additions:** `ai_usage_events` (for `D-042`/`D-043` spend/quota accounting), `worker_audit_events` (for `D-040` background worker attribution without altering `audit_events` membership FK), and `module_key` expansion (`documents`, `ai`) remain `PROPOSED` until Stage 3 implementation approval.

## Stage 3 Owner Decision Record — November 26, 2026

Source: the owner's **BIZPILOT AI — STAGE 3 OWNER DECISION RECORD** (November 26, 2026). See [BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md](archive/stage3/BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md) and [BIZPILOT_STAGE3_IMPLEMENTATION_BLOCKER_REPORT.md](archive/stage3/BIZPILOT_STAGE3_IMPLEMENTATION_BLOCKER_REPORT.md).

- **`O-02` — APPROVED — OPTION A1** *(subject to external verification)*: OpenAI `gpt-5-mini` (Responses API) + `text-embedding-3-small` (`1536` dims), USD 25.00/calendar-month, 70% warn, `429 AI_BUDGET_EXCEEDED` blocking all outbound LLM/embedding calls while Stage 1 ops and document `DELETE`/purge stay available, Overrun Policy 1 (strict `max_output_tokens` + 100% unclamped cost recording + `ai_budget` attention item at `>25%` overrun). External OpenAI pricing, DPA/ZDR, and billing reconciliation remain unverified.
- **`O-04` — DEFERRED — NOT APPROVED (OPEN):** Worker-role DB migrations, worker auth/drain, hosting/scheduling, private Storage worker principal (`bizpilot_storage_worker`), Storage JWT provisioning/rotation, and worker-based document purge integration remain **blocked / unauthorized**.
- **`O-05` — APPROVED FOR SYNTHETIC / STAGING ONLY:** Real customer documents, confidential business records, external pilot, and production use remain **prohibited**.
- **`O-08` — APPROVED — OPTION A FOR SYNTHETIC / STAGING ONLY:** `unpdf` inside an isolated OS container/microVM (`10 MiB`, `50` pages, `200k` chars, `256 MiB`, `30s` timeout, RO FS, zero egress/secrets; Node `worker_threads` prohibited; runtime hostile-PDF verification required).
- **Stage 2 Status:** Remains **NOT STARTED**.
