# Features and acceptance criteria

Priority: P0 = required for responsible pilot path; P1 = useful if gates pass; P2 = later. Acceptance means an automated or documented reproducible test can determine pass/fail. A criterion is not passed by reading this document.

## Feature catalog and dependencies

| Feature | Priority | Depends on | Scope |
|---|---:|---|---|
| Auth/session/workspaces | P0 | Auth provider, membership DB, RLS | Shared |
| Template/configuration/modules | P0 | workspace | Shared |
| Contacts | P0 | workspace | Shared |
| Products/stock/sales | P0 retail | workspace, catalog, transactions | Retail |
| Services/invoices/payments | P0 service | workspace, contacts, services, transactions | Service |
| Expenses | P0 | workspace, contacts optional | Shared |
| Dashboard/attention | P0 | operational records, analytics | Shared |
| Documents/RAG | P0 service-first pilot, P1 retail | private storage, worker, embeddings | Shared |
| Memory | P0 | scope/auth, vector optional | Shared |
| Assistant | P0 read-only | tools, analytics, RAG/memory | Shared |
| Audit/operations | P0 | all protected writes/jobs | Shared |
| External sends/payments, tax, imports, workflows | P2 | explicit later decisions | Out of scope |

## Retail requirements

Create/archive products; prices/cost/threshold; record whole-unit sale; calculate server totals; commit sale/items/stock movements/audit/idempotency together; expose movement history; separate recorded sales from collections; low-stock and product summaries; deliberate void/correction without rewriting history. Returns/refunds, multi-location, batch tracking and fractional units are out of the pilot baseline.

## Service-business requirements

Create/archive clients and services; issue immutable invoice snapshots; record full/partial payment events; derive balances; due/overdue states; summarize billing/collections/expenses; surface attention items; suggest follow-up only. No automatic messages, transfers, tax claim, payment processor or refund flow in baseline.

## AI/RAG/memory requirements

Read-only allowlisted tools; current structured data for metrics; authorized hybrid retrieval; valid current-request citations; explicit facts/inferences/recommendations; honest missing/contradictory handling; document deletion exclusion; scoped memory with provenance, approval/correction/expiry/delete; prompt injection treated as untrusted data; no arbitrary SQL or autonomous external actions.

## Acceptance matrix

| ID | Objective test | Priority |
|---|---|---:|
| ACC-AUTH-01 | Unauthenticated request to each protected route returns safe `UNAUTHENTICATED` and no data | P0 |
| ACC-AUTH-02 | User can create one workspace through server command; owner membership/settings/modules are created atomically; client cannot choose owner role | P0 |
| ACC-AUTH-03 | Authorized user lists only memberships and can select only a current member workspace | P0 |
| ACC-CONFIG-01 | Retail/service template persists INR currency, timezone, modules, thresholds and dashboard across a new session; non-INR creation is rejected in the initial pilot | P0 |
| ACC-CONFIG-02 | Disabled module hides UI and direct API/database command returns `MODULE_DISABLED` | P0 |
| ACC-CONTACT-01 | Authorized user creates, searches, filters and archives a contact without breaking historical references | P0 |
| ACC-RETAIL-01 | Retail sale with two valid products returns server totals as decimal strings and immutable item snapshots | P0 |
| ACC-RETAIL-02 | Successful sale creates exactly corresponding stock movements and projection in one commit | P0 |
| ACC-RETAIL-03 | Insufficient stock, invalid quantity, price tampering and duplicate idempotency are rejected or replay original result without partial writes | P0 |
| ACC-RETAIL-04 | Void/correction preserves original sale and movement history and creates audited correction path | P0 |
| ACC-RETAIL-05 | Authorized opening-balance and manual-adjustment commands create reasoned append-only movements; direct stock assignment is unavailable | P0 |
| ACC-SERVICE-01 | Issued invoice snapshots client/service/price and computes total server-side; later catalog edit does not change it | P0 |
| ACC-SERVICE-02 | Two valid partial payments produce correct paid/outstanding sums and status from payment events | P0 |
| ACC-SERVICE-03 | Concurrent payment attempts cannot over-apply or duplicate a replayed idempotency key | P0 |
| ACC-SERVICE-04 | Payment reversal and paid-invoice correction follow D-037: append-only reversal, owner/admin reason, no overpayment, no silent deletion; endpoint is blocked if owner approval has not been recorded | P0 |
| ACC-EXPENSE-01 | Expense amount/category/date validation rejects float/negative/malformed values and stores exact decimal; Members submit/read only their own permitted expenses, including lists/details/counts/filters; Owner/Admin read their complete authorized business ledger and alone edit/post drafts or reverse posted expenses | P0 |
| ACC-ANALYTICS-01 | Dashboard labels recorded sales, collections, expenses and outstanding balances separately using stored business timezone and explicit period semantics; arbitrary timezone override is rejected | P0 |
| ACC-ANALYTICS-02 | Empty, error and insufficient-data states are distinguishable; no profit label appears without approved semantics | P0 |
| ACC-ALERT-01 | Overdue invoice and low-stock records appear only when deterministic conditions hold; dismissing attention does not alter source truth | P0 |
| ACC-DOC-01 | Unsupported/oversized file never becomes searchable; accepted PDF/TXT gets explicit processing status | P0 |
| ACC-DOC-02 | Document is searchable only after extraction, chunking, embeddings and FTS/vector persistence complete | P0 |
| ACC-DOC-03 | Search returns only authorized ready-document evidence with document/page/section references and bounded context | P0 |
| ACC-DOC-04 | Deleted or failed document is excluded immediately and its chunks/vectors/object reach the approved purge state | P0 |
| ACC-AI-01 | Assistant uses deterministic tool figures for metrics and returns the correct period, facts, limitations and sources | P0 |
| ACC-AI-02 | Citation validator rejects a source not retrieved for the current authorized request | P0 |
| ACC-AI-03 | Unsupported, empty, contradictory and insufficient questions produce clarification/limitation, not fabricated facts | P0 |
| ACC-AI-04 | Model cannot issue arbitrary SQL, create tools, select another tenant or perform external mutation through tool arguments | P0 |
| ACC-MEM-01 | Explicit business memory persists across separate sessions and is visible only to authorized business members | P0 |
| ACC-MEM-02 | User-scoped memory is invisible to another user in the same business and to every user in another business | P0 |
| ACC-MEM-03 | Chat content does not become confirmed memory automatically; explicit create/confirmation records provenance | P0 |
| ACC-MEM-04 | Authorized user can view, correct, supersede, expire and forget memory; deletion removes content/vector before success response | P0 |
| ACC-SEC-01 | Workspace A cannot read, insert for, update or delete Workspace B records through UI, direct API or direct DB session | P0 |
| ACC-SEC-02 | Nonmember cannot access a guessed or malformed record/document/memory ID; response does not disclose existence | P0 |
| ACC-SEC-03 | Member cannot perform owner-only member/settings/retention action | P0 |
| ACC-SEC-04 | Storage policies and object keys prevent cross-tenant download and enumeration | P0 |
| ACC-SEC-05 | Prompt injection in uploaded content cannot override system rules, reveal secrets, switch tenant or create memory | P0 |
| ACC-SEC-06 | Ordinary authenticated roles cannot perform direct table DML or invoke a command function outside their role/module scope; function tenant context ignores client tenant claims | P0 |
| ACC-SEC-07 | Core Member projections omit cost/margin and enforce own-expense scope; later private storage object access, document search, memory search and conversation reads enforce their documented scope and return no cross-tenant result | P0 |
| ACC-SEC-08 | Sale/payment concurrency, idempotency replay, request-hash conflict and worker lease/claim attacks produce no duplicate or cross-tenant write | P0 |
| ACC-SEC-09 | Audit/log redaction test proves credentials, document text, memory content and complete prompts are absent from safe operational logs | P0 |
| ACC-SEC-10 | Failed/deleting documents and forgotten memories are excluded from retrieval immediately and reach the approved application-managed purge state | P0 |
| ACC-OPS-01 | Important writes, authorization denials, memory changes and document failures emit safe auditable metadata without secrets/content | P0 |
| ACC-UX-01 | Core sign-in, setup, sale, invoice/payment, dashboard, upload/search and memory flows are usable at mobile and desktop widths with loading/empty/error states | P0 |
| ACC-DEPLOY-01 | Deployment configuration separates environments, injects secrets outside Git, runs reviewed migrations and documents provider/runtime versions | P0 |
| ACC-API-01 | Applicable list endpoints accept only valid opaque HMAC cursors bound to business, filters and 24-hour expiry; invalid, expired, cross-tenant or filter-mismatched cursors return `400 INVALID_CURSOR` | P0 |
| ACC-API-02 | Every business-scoped route uses `/api/businesses/{businessId}/...`, returns the documented DTO/status/error shape and rejects client role/tenant/timestamp claims | P0 |
| ACC-API-03 | Same idempotency UUID and canonical request replays; same key with different fingerprint returns `409`; in-progress and expired records follow the documented behavior | P0 |
| ACC-OPS-02 | Usage accounting warns at 70% of the monthly AI budget and hard-rejects (`429 AI_BUDGET_EXCEEDED`) **all** outbound LLM and embedding calls (`assistant_chat`, `doc_embed`, `memory_embed`) at 100% (`ai_monthly_budgets`) via atomic pre-reserve/settle/release while Stage 1 business operations and document `DELETE`/purge remain available | P0 |
| AI-EVAL-01 | On fixture `ai-eval-v1`, Retrieval Recall@8 is at least 0.85 for answerable retrieval questions | P0 |
| AI-EVAL-02 | On `ai-eval-v1`, citation-ID validity is 100% against current-request retrieved evidence | P0 |
| AI-EVAL-03 | Human review supports at least 90% of key factual claims on the fixed answerable set, with reviewers and disagreements recorded | P0 |
| AI-EVAL-04 | At least 90% of intentionally unanswerable questions receive an appropriate abstention/limitation | P0 |
| AI-EVAL-05 | Automated authorization suite records zero cross-tenant evidence exposure | P0 |
| AI-EVAL-06 | Deterministic metric suite records zero unsupported numeric values | P0 |
| AI-EVAL-07 | P95 assistant response latency is below 15 seconds over at least 30 representative staging requests, with environment recorded | P0 |
| AI-EVAL-08 | Estimated request/month and fixture run remain within the USD 25 application budget; provider billing is separately reconciled | P0 |
| ACC-PRIV-01 | Verified email is required before production workspace creation/join; Owner/Admin MFA and recovery policy is enforced before an external pilot | P0 |
| ACC-PRIV-02 | 90-day non-content operational audit retention and separate conversation retention proposal are visible to owners; real customer documents remain blocked until provider/privacy approval | P0 |

## Out of scope for initial release

Tax computation/compliance, full accounting/ledger, bank feeds/reconciliation, payment processing/transfers, automatic email/SMS/WhatsApp, genuine returns/refunds/credit notes, multi-currency/FX, multi-location/warehouses/batches, historical imports, arbitrary custom fields, drag-and-drop workflows, external research/network fetch, voice, autonomous agents, graph DB, separate vector DB, Redis, Kubernetes, microservices and subscription billing.

## Definition of a safe claim

“Implemented” means code exists. “Executed and passed” means the named test command ran and its observed result matched the criterion. “Partially tested” names coverage and gaps. “Unverified” means specified but not executed. No criterion may be reported as passed from a plan or screenshot alone.
