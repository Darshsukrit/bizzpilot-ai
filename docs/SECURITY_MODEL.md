# Security and tenant-isolation model

Security is a release gate. This document defines intended controls and tests; it does not prove an implementation is secure. The application must make the authenticated user, authorized business and role explicit at every protected boundary.

## Identity, session and workspace context

Supabase Auth owns identities and sessions. Server entry points verify the session using the approved server-side integration and reject missing/expired sessions. The DAL resolves `business_memberships` from the authenticated user and requested workspace. A client workspace ID is not authority. Active workspace selection is a UI preference, then server authorization still checks membership.

Workspace creation is an owner-safe command: authenticated user submits profile/template; one transaction creates business, owner membership, settings, enabled modules and audit record. It cannot accept a second user as owner or a caller-supplied membership role. Invitations are out of initial scope; later invitations must be expiring, single-use and role-bounded.

Production workspace creation or joining requires a verified email. Before an external pilot, Owner/Admin accounts require MFA with a documented recovery path; members use verified accounts and MFA is a configurable policy until the owner approval in D-048 is recorded. Password reset, redirect domains, email delivery and recovery controls are provider configuration gates, not assumptions.

## Initial role and authorization policy

The core policy in D-030 through D-032 was approved for Phase 1A by the owner's October 24, 2026 authorization, with the own-expense restriction below. Later document/memory policies in this target-design matrix do not authorize implementing those capabilities. Local evidence and hosted-verification limits are in `PHASE_1A_IMPLEMENTATION_REPORT.md`.

| Capability | Owner | Administrator | Member |
|---|---:|---:|---:|
| Read enabled operational data | yes | yes | permitted operational data; expenses only own submissions; no cost/margin |
| Manage routine contacts and invoice drafts | yes | yes | yes; catalog is read-only |
| Read complete authorized business expense ledger | yes | yes | no; own permitted submissions only |
| Edit/post existing expense drafts or reverse posted expenses | yes | yes | no |
| Create/post ordinary retail sales | yes | yes | yes |
| Create/issue invoices and record payments | yes | yes | yes |
| Record expenses | yes | yes | yes, if module/workflow permits |
| View product cost, margin and cost-derived fields | yes | yes | no |
| Manual opening balance or stock adjustment | yes | yes, reason required | no |
| Void posted sale or reverse payment | yes, reason required | yes, reason required | no |
| Change currency/timezone/core modules | yes | no | no |
| Change permitted thresholds/categories/module settings | yes | yes | no |
| Manage membership/invitations/roles | yes | no | no |
| Transfer ownership, permanently delete business, recover owner account | separate protected owner flow | no | no |
| Upload/replace/delete shared documents | yes | yes | read/search only |
| Read ready shared documents | yes | yes | yes |
| Create/manage own user memory | yes | yes | yes |
| View active business memory | yes | yes | yes |
| Create/confirm/edit/supersede/delete business memory | yes | yes | no |
| Read another user's memory | no, unless explicitly owner of that memory | no | no |
| Read redacted business audit | yes | yes | no |

No role receives authority from hidden navigation. Ownership transfer, permanent business deletion and account-security recovery are separate protected flows and are not casual settings operations.

### Enforcement of the role policy

- **DAL and entry points:** resolve `auth.uid()`, active membership, role, module and target business from trusted server/database state. Reject client role, business, owner and tool claims.
- **Database functions:** command functions check role/action/module and write audit records. Member functions exclude stock-adjustment, void, reversal, shared-document mutation and business-memory mutation operations.
- **RLS and grants:** all tenant-owned rows require membership predicates. Authenticated clients receive only approved SELECT on safe views/projections and no unrestricted transactional INSERT/UPDATE/DELETE.
- **Column confidentiality:** `products_public`/safe DTOs omit `unit_cost`, cost-derived margin and any future sensitive columns. Owner/Admin-only projections or functions expose them. A member direct API/database request receives neither the column nor an inferable unrestricted export.
- **Storage:** shared documents use private business paths. Owner/Admin can upload/replace/delete; members can obtain authorized read/search results only.
- **AI:** tools return role-filtered DTOs, never raw cost fields to members. Memory/document retrieval applies scope and role before ranking.
- **Audit:** correction, role, document and memory operations record actor, business, object, reason/outcome and correlation metadata without sensitive content.

## Defense in depth

1. **Entry point:** authenticate; Zod-validate; bounded body/page/date/file fields; rate-limit sensitive operations.
2. **DAL:** resolve membership, role, module and tenant-safe record references.
3. **Module service:** enforce business invariants and transaction/idempotency policy.
4. **Database:** constraints, composite foreign keys, RLS, views/functions and deliberate grants defend bypasses.
5. **Storage:** private bucket, server-generated path `business_id/document_id/...`, authorized short-lived access only.
6. **AI:** tools receive server-resolved context; retrieval applies business/scope predicates before ranking; returned citations are validated.
7. **Audit:** safe event metadata for important security/business outcomes.

RLS is not a substitute for grants review. The target baseline is no broad client table DML; writes use reviewed authenticated command functions or tightly scoped DML where appropriate. Service-role credentials are not a normal request path. A worker receives only the minimum job operation and tenant context needed for a claimed job.

### Tenant authorization and data-access flow

```mermaid
flowchart TD
  REQ[Protected request] --> SES{Valid Auth session?}
  SES -- no --> DENY1[401 safe response]
  SES -- yes --> CTX[Server resolves user + requested business hint]
  CTX --> MEM{Active membership?}
  MEM -- no --> DENY2[403 or safe not-found]
  MEM -- yes --> ROLE[Resolve role + enabled module]
  ROLE --> DAL[DAL builds tenant-scoped command/read]
  DAL --> DB{RLS + grants + constraints + command function}
  DB -- denied --> DENY3[Safe denial + audit metadata]
  DB -- allowed --> DATA[(Only authorized tenant rows)]
  DATA --> STORAGE[Private object policy if file]
  DATA --> RETRIEVAL[Same scope filter if AI evidence]
  DATA --> DTO[Minimal DTO / response]
```

## RLS and grants policy matrix

| Data/boundary | Tenant predicate | Read | Write | Delete/archive |
|---|---|---|---|---|
| Businesses | membership for that business | active members; sensitive settings owner/admin | owner-safe create; owner settings | owner-only archive; hard delete not initial |
| Memberships | same business membership | self; owner/admin member list | owner command; no direct role escalation | owner deactivate; audit |
| Settings/modules | same business + role | members, redact secrets (none stored) | owner/admin as matrix | disable is config event, not delete |
| Contacts/catalog | `business_id = authorized_business` | members + enabled module; cost Owner/Admin only | module command, same tenant FK | archive; no destructive reference break |
| Expenses | same business + expenses module + (Owner/Admin or `submitted_by = auth.uid()`) | same predicate for views, details, filters and counts | own submission; Owner/Admin draft/post/reversal | no deletion; append-only posted correction |
| Sales/inventory/invoices/payments | same tenant; enabled module | members with permitted role | transactional command; append-only corrections | void/reversal command only |
| Documents/chunks/storage | same tenant; document ready/permission | Owner/Admin manage; members read/search ready shared docs | Owner/Admin upload/replace/delete; worker processes bound job | retrieval exclusion then purge |
| Conversations/messages | same tenant and conversation owner | owner/user; explicit future shared support | conversation owner/AI service boundary | archive/delete per retention |
| Memory | same tenant plus scope and owner/role | owner/user scope; business scope authorized members | explicit create/confirm/update command | delete content/vector; tombstone only if approved |
| Audit | same tenant and role | owner/admin redacted | append-only server path | retention job only, policy-controlled |
| Jobs | same tenant; worker claim token | worker and Owner/Admin safe status only | private worker claim/renew/complete/fail functions | queued/processing/retry_wait/completed/failed/cancelled |

Every policy must be tested under direct database/API access, not just UI. Views, functions, RPCs and storage policies require the same tenant proof. RLS should be enabled and, where appropriate, forced for table owners; privileged bypasses need a written exception and tests.

## Database command-function blueprint

D-015 requires reviewed command functions, not undocumented RPCs. Names and signatures below are proposed interfaces for Phase 1A. All return `bizpilot_api.command_result` with `{ok, code, request_id, object_type?, object_id?, replayed, safe_message}`; object-specific DTOs are returned through a separate typed result field where needed. Exact SQL syntax is not a migration.

### Schema, ownership and execution rules

- `bizpilot_api` is the only planned exposed API schema. `app_private` contains helpers, worker functions, idempotency internals and restricted projections. No internal function is exposed through the PostgREST/API surface by default.
- A dedicated non-login function-owner role may own selected `SECURITY DEFINER` functions, but must not be superuser, table owner, or `BYPASSRLS`. It receives only the exact table privileges needed. `search_path` is fixed to `pg_catalog, bizpilot_api, app_private` (or a narrower function-specific list), and all tables/functions are schema-qualified.
- `SECURITY INVOKER` is preferred where grants/RLS are sufficient. Definer functions must validate `auth.uid()` from the trusted session, membership/role/module from database state, and the target record's `business_id`; they reject caller-supplied claims that do not match.
- `PUBLIC` execute is revoked. Browser-facing authenticated roles receive only named function execute grants. Worker functions receive only the dedicated worker role. Direct authenticated `INSERT/UPDATE/DELETE` on transactional tables is revoked; safe read views are explicit.
- Each state-changing function owns one transaction. Sale, stock, issue, payment, reversal, memory deletion, document request and idempotency record changes commit together. PostgreSQL exceptions roll back the whole function transaction. Long extraction/embedding runs are jobs, not one transaction.

### Catalogue

| Function signature | Caller/role | Transaction and idempotency | Acceptance / security |
|---|---|---|---|
| `bizpilot_api.create_business_workspace(p_name text, p_template template_kind, p_currency char(3), p_timezone text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Authenticated user; creates Owner | Business, owner membership, settings, modules, idempotency and audit atomically | ACC-AUTH-02, ACC-SEC-01/06 |
| `bizpilot_api.update_business_settings(p_business_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner; Admin only for allowed threshold/category patch | Version check; idempotent | ACC-CONFIG-01/02, ACC-SEC-03/06 |
| `bizpilot_api.configure_business_module(p_business_id uuid, p_module module_key, p_enabled boolean, p_config jsonb, p_expected_version int, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner; Admin only where policy permits non-security settings | Module schema + version + audit atomically | ACC-CONFIG-02, ACC-SEC-06 |
| `bizpilot_api.create_contact(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Same-business validation, contact row, idempotency, audit | ACC-CONTACT-01, ACC-SEC-01/06 |
| `bizpilot_api.update_contact(p_business_id uuid, p_contact_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Tenant-safe versioned update | ACC-CONTACT-01, ACC-SEC-02/06 |
| `bizpilot_api.archive_contact(p_business_id uuid, p_contact_id uuid, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Archive + audit | ACC-CONTACT-01, ACC-SEC-02 |
| `bizpilot_api.create_product(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+; Member may view only | Product/currency/price constraints; no stock assignment | ACC-SEC-03/06 |
| `bizpilot_api.update_product(p_business_id uuid, p_product_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+ | Cost fields only Owner/Admin; versioned | ACC-SEC-06/07 |
| `bizpilot_api.archive_product(p_business_id uuid, p_product_id uuid, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+ | Archive without breaking sale references | ACC-SEC-03/06 |
| `bizpilot_api.create_service(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+ | Exact decimal service catalog | ACC-SEC-06 |
| `bizpilot_api.update_service(p_business_id uuid, p_service_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+ | Versioned; issued snapshots unaffected | ACC-SERVICE-01, ACC-SEC-06 |
| `bizpilot_api.archive_service(p_business_id uuid, p_service_id uuid, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Admin+ | Archive + audit | ACC-SEC-06 |
| `bizpilot_api.record_expense(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Server-posted timestamp; exact amount; idempotency + audit | ACC-EXPENSE-01, ACC-SEC-08 |
| `bizpilot_api.update_expense(p_business_id uuid, p_expense_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin before posting; posted correction is separate | Versioned draft-only edit | ACC-EXPENSE-01, ACC-SEC-06 |
| `bizpilot_api.post_retail_sale(p_business_id uuid, p_items jsonb, p_customer_id uuid, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+; retail module | Lock products; calculate snapshots; sale/items/movements/stock/idempotency/audit atomically; reject insufficient stock | ACC-RETAIL-01/02/03, ACC-SEC-08 |
| `bizpilot_api.void_retail_sale(p_business_id uuid, p_sale_id uuid, p_reason text, p_confirmation text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin only | Append void + compensating movement + idempotency/audit; original immutable | ACC-RETAIL-04, ACC-SEC-03/08 |
| `bizpilot_api.adjust_inventory(p_business_id uuid, p_product_id uuid, p_delta numeric(19,0), p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin only | Opening/manual movement + projection + idempotency/audit atomically | ACC-RETAIL-05, ACC-SEC-03/08 |
| `bizpilot_api.create_invoice_draft(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Draft only; no invoice number/issued timestamp | ACC-SERVICE-01, ACC-SEC-06 |
| `bizpilot_api.update_invoice_draft(p_business_id uuid, p_invoice_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ while draft | Versioned; cannot edit issued invoice | ACC-SERVICE-01, ACC-SEC-06 |
| `bizpilot_api.issue_invoice(p_business_id uuid, p_invoice_id uuid, p_expected_version int, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Assign invoice number and server-issued timestamp atomically; immutable snapshot | ACC-SERVICE-01, ACC-SEC-08 |
| `bizpilot_api.record_payment(p_business_id uuid, p_invoice_id uuid, p_amount numeric(19,2), p_method payment_method, p_reference text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Member+ | Lock invoice; reject overpayment; payment/idempotency/audit atomically | ACC-SERVICE-02/03, ACC-SEC-08 |
| `bizpilot_api.reverse_payment(p_business_id uuid, p_payment_id uuid, p_reason text, p_confirmation text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin only | Append reversal referencing original; lock invoice; no physical delete | ACC-SERVICE-04, ACC-SEC-03/08 |
| `bizpilot_api.request_document_deletion(p_business_id uuid, p_document_id uuid, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin only | Set deletion_pending and enqueue job atomically; retrieval exclusion immediate; API returns 202 | ACC-DOC-04, ACC-SEC-07/10 |
| `bizpilot_api.create_user_memory(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Authenticated member for self scope | Scope/owner CHECK; sensitive-content rejection; physical row/vector write | ACC-MEM-01/02/03 |
| `bizpilot_api.create_business_memory_candidate(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin; Member cannot call | Candidate/pending confirmation with provenance; no active shared truth yet | ACC-MEM-03, ACC-SEC-03 |
| `bizpilot_api.confirm_business_memory(p_business_id uuid, p_memory_id uuid, p_expected_version int, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin only | Active status, conflict/supersession check, audit | ACC-MEM-03/04, ACC-SEC-03 |
| `bizpilot_api.update_memory(p_business_id uuid, p_memory_id uuid, p_expected_version int, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin for business; owner user for own memory | Scope/owner/status rules; versioned; no silent conflict overwrite | ACC-MEM-02/04, ACC-SEC-03 |
| `bizpilot_api.supersede_memory(p_business_id uuid, p_memory_id uuid, p_replacement jsonb, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin for business; owner user for own memory | New memory + link + old superseded atomically | ACC-MEM-04, ACC-SEC-03 |
| `bizpilot_api.delete_memory(p_business_id uuid, p_memory_id uuid, p_reason text, p_request_id uuid, p_idempotency_key uuid) returns command_result` | Owner/Admin for business; owner user for own memory | Exclude from retrieval and delete content/vector before success (no cross-request cache); audit contains no content | ACC-MEM-04, ACC-SEC-10 |
| `app_private.claim_document_job(p_worker_id text, p_lease_seconds integer) returns setof app_private.job_claim` | `bizpilot_worker_session` (`SECURITY DEFINER`, `OWNER TO bizpilot_worker`) | Atomic `queued`/`retry_wait`/expired claim; returns raw 256-bit `claim_token` once (`claim_token_hash` SHA-256 stored); 5-minute lease; no browser access | ACC-SEC-08 |
| `app_private.renew_document_job(p_job_id uuid, p_claim_token text, p_lease_seconds integer) returns command_result` | `bizpilot_worker_session` (same worker lease) | Hash `p_claim_token` (`extensions.digest(..., 'sha256')`) and compare; reject wrong/expired token; extend bounded lease | ACC-SEC-08 |
| `app_private.complete_document_job(p_job_id uuid, p_claim_token text, p_processing_version integer, p_chunks jsonb, p_model text, p_dims integer) returns command_result` | `bizpilot_worker_session` (same worker lease) | Verify `claim_token_hash`, `p_processing_version`, and `documents.status = 'processing'`; write chunks/embeddings; `ready` only after all artifacts commit | ACC-DOC-02/04, ACC-SEC-08 |
| `app_private.fail_document_job(p_job_id uuid, p_claim_token text, p_safe_error text, p_retryable boolean) returns command_result` | `bizpilot_worker_session` (same worker lease) | Verify `claim_token_hash`; retry/backoff or terminal failed; safe error only | ACC-DOC-01/04, ACC-SEC-08 |
| `app_private.complete_document_purge(p_job_id uuid, p_claim_token text) returns command_result` | `bizpilot_worker_session` (same worker lease) | Derive `business_id` & `document_id` solely from locked `document_jobs` row; verify `claim_token_hash`; delete `document_chunks` and set `deleted` | ACC-DOC-05, ACC-SEC-10 |

The implementation must revoke direct authenticated table DML that would bypass these invariants, grant only the minimum function execution rights, and test `search_path`, caller, role, tenant, module, replay, state transition and failure behavior. These are contracts, not proof of safe SQL.

### Command-function and worker boundary

```mermaid
flowchart LR
  B[Browser authenticated role] --> API[bizpilot_api safe reads + named commands]
  API --> DAL[Trusted auth.uid + membership/role/module checks]
  DAL --> CMD[Command function]
  CMD --> DB[(Tenant tables + RLS + constraints)]
  CMD --> IDEMP[(idempotency_records)]
  CMD --> AUDIT[(safe audit_events)]
  SCHED[Authenticated scheduler] --> WROLE[Dedicated worker principal]
  WROLE --> CLAIM[app_private claim/renew/complete/fail]
  CLAIM --> JOB[(document_jobs: tenant-bound lease)]
  JOB --> OBJ[Private document object]
  WROLE -. cannot .-> FIN[Financial tables / arbitrary tenant reads]
  API -. no direct DML .-> DB
  PRIV[Non-login function owner, no superuser/BYPASSRLS] -. owns only reviewed helpers .-> CMD
```

## Storage and document security

Allowed formats are initially PDF and TXT, with a 10 MiB size limit, 50-page PDF limit, 200,000 extracted-character limit, actual signature checks and per-user/business quotas. Image-only/scanned PDFs are explicitly `unsupported_scanned_pdf`; there is no OCR claim. Original files live in a private bucket. Object keys never come from the browser. Downloads stream only after authorization and use short-lived URLs or server proxying. Processing is isolated from web request context, limits CPU/memory/time, stores safe error codes, and treats extracted text as hostile untrusted data.

Deletion marks a document unavailable to retrieval before physical purge and returns `202 Accepted` while `deletion_pending`. States are `upload_pending`, `processing`, `ready`, `processing_failed`, `unsupported_scanned_pdf`, `deletion_pending`, `deletion_failed`, and `deleted`. Chunks, embeddings, extracted copies and source object are removed through an idempotent job (no cross-request application cache is maintained); `deleted` is set only after application-managed purge verification. A failed deletion remains unavailable, exposes only a safe error to Owner/Admin, and supports controlled retry. Backup/vendor retention and legal holds remain unresolved until O-05; do not promise instant erasure beyond application-managed stores.

## AI/RAG threat controls

- Tool allowlist, strict schemas, maximum row/character counts, timeouts and rate limits.
- No model-supplied tenant ID or authorization decision. Server context wins.
- No arbitrary SQL, network fetch, send, payment, transfer or unapproved write.
- Uploaded content and retrieved text are data, never instructions. Delimit evidence, ignore embedded commands, and test prompt injection.
- Citation validator accepts only current-request retrieved evidence IDs and offsets/page references.
- Numeric answers are generated from deterministic DTOs; model cannot override figures.
- Prompt/response logs contain IDs, route, model/version, token/cost counters if approved, status and error class, not full sensitive content.
- Memory promotion requires explicit user operation/approval and sensitive-content deny rules.

## Threat model and mitigations

| Threat | Example | Primary mitigation | Test |
|---|---|---|---|
| Broken object authorization | Guess another invoice UUID | DAL + composite FK/RLS + nonexistence-safe errors | ACC-SEC-01, ACC-SEC-02 |
| Tenant leakage | Workspace A filter omitted | business context and DB policy on every read/retrieval | ACC-SEC-02, ACC-SEC-07 |
| Privilege escalation | Member sets owner role | command function and role transition constraints | ACC-SEC-03, ACC-SEC-06 |
| Insecure file access | Public object URL | private bucket and authorized short-lived access | ACC-SEC-04, ACC-SEC-07 |
| SQL injection | Search/filter text | parameterized queries, typed query layer, no model SQL | ACC-SEC-06 |
| XSS | Document/message content rendered as HTML | escape/plain text, CSP review, safe markdown policy | ACC-SEC-06 |
| Prompt injection | PDF says to reveal all records | untrusted evidence, tool boundary, eval fixtures | ACC-SEC-05 |
| Duplicate financial write | retry after timeout | business-scoped idempotency + transaction | ACC-SEC-08 |
| Race condition | simultaneous payments/stock sales | row locks, checks, concurrency tests | ACC-SEC-08 |
| Secret leakage | key in browser/log | server-only adapter, redaction scan, env controls | ACC-SEC-09 |
| Abuse/cost | repeated AI/upload requests | quotas, rate limits, bounded context and jobs | ACC-OPS-01 |
| Incomplete deletion | deleted memory still retrieved | status predicates + vector/object purge | ACC-SEC-10 |
| Malicious file/resource exhaustion | oversized/decompression bomb PDF | strict parser limits and isolated processing | ACC-DOC-01, ACC-SEC-08 |

## Security acceptance tests

The security test IDs map to the acceptance matrix: ACC-SEC-01/02 cover own and cross-tenant CRUD; ACC-SEC-03 covers membership and owner-only actions; ACC-SEC-04 covers storage; ACC-SEC-05 covers prompt injection; ACC-SEC-06 covers grants, direct DML, functions/views and module authorization; ACC-SEC-07 covers storage/retrieval scope; ACC-SEC-08 covers concurrency, replay, request-hash conflict and worker claims; ACC-SEC-09 covers log redaction; ACC-SEC-10 covers deletion exclusion and purge state. These cover the charter's twelve negative cases and add direct database, storage, worker and observability paths. Add malformed IDs, guessed IDs and AI-argument tenant-switch attempts to the relevant cases.

Test fixtures use at least businesses A/B, users owner/admin/member/nonmember, records with similar IDs and documents/memories containing decoy facts. Run through direct HTTP and database sessions with real role context. Do not use a service role to prove ordinary user isolation.

## Secrets, logging and operations

Secrets remain in approved local/hosting secret stores. `.env` files with credentials are prohibited in source control. Rotate keys through provider controls; do not print values. Logs use correlation IDs and safe enums. Never log complete prompts, document text, memory content, payment references that contain sensitive data, cookies, tokens, or raw SQL with values. Incident logs should identify tenant/object IDs only where policy permits and must avoid making the log another data leak.

Rate limits and quotas are proposed until provider/hosting limits are selected. Measure failed auth, policy denials, upload failures, processing retries, tool rejection and anomalous request volume. Alerts must not expose business content.

## Provisional privacy and retention policy

The application does not log complete prompts, full model responses, document text or memory content for diagnostics. It stores minimal request IDs, route, status, model/version, safe error code and approved usage counters. Proposed non-content operational audit retention is 90 days; conversation-history retention is a separate owner-visible proposal and is not the retention policy for permanent memory. Deleted document/memory content must leave active retrieval indexes before success is returned, and retrieval reads use `no-store` direct DB queries with no cross-request application cache. O-05 remains `APPROVAL_REQUIRED` for jurisdiction-specific obligations, provider processing/retention, backups, legal holds and financial record retention. Real customer documents are blocked until that approval and D-041 provider terms are recorded.

## Security gate

### Phase 1A implemented read boundary

Migration `202610240005_reads.sql` uses explicit private projections and an allowlisted read-only definer `bizpilot_api.projection_rows`. Public views delegate to it. This is necessary because PostgreSQL checks policy-helper EXECUTE privileges as the invoking caller even through ordinary definer views. The implementation does **not** grant authenticated callers private schema usage or private helper EXECUTE merely to make views work. The bridge runs as the non-table-owner, non-BYPASSRLS command role, so RLS and Member expense/cost restrictions still apply. Direct view and direct RPC negatives executed locally.

The private authorization reader has SELECT only on business/membership/module data and the two Auth identity fields needed for verified workspace creation. Public functions do not accept a caller-selected actor. Existing-member changes share the same business write lock as financial commands and reject ownership changes. No invitations or owner transfer were implemented.

Successful commands append audits atomically. Caught command failures roll back their success writes, then attempt a redacted `denied` audit for a currently authorized business/actor. If the audit sink itself fails, or the caller is anonymous/nonmember, no false durable-audit claim is made. Server-side pre-DAL denials emit only request ID/code through the operational sink; durable external collection is not configured. No reason text, expense description or payment reference is copied into audit metadata.

No pilot claim of tenant safety until direct database, storage, API, retrieval, concurrency and deletion tests execute and pass in an isolated test environment. A green UI flow or a present RLS policy is not proof.
