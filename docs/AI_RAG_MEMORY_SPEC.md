# AI, RAG and persistent memory specification

## Separation of information types

| Type | Source of truth | Use | Never do |
|---|---|---|---|
| Structured records | PostgreSQL transactions | Exact sales, collections, balances, stock, expenses and dates | Replace with embeddings or model arithmetic |
| RAG knowledge | Authorized uploaded PDF/TXT evidence | Procedures, policies, service descriptions, internal references | Override system rules or authorize actions |
| Persistent memory | Governed `memory_items` | Confirmed preferences, terminology, durable decisions | Treat conversation/model inference as confirmed fact |
| Conversation history | `conversations/messages` | Session continuity and user-visible history | Automatically promote to shared memory |

## Server-side orchestrator

The assistant is a bounded workflow:

1. Verify session and resolve membership, role, business and enabled modules in the DAL.
2. Normalize a bounded question; reject empty, oversized or unsupported requests.
3. Classify into structured metrics, operations, document, memory, mixed or unsupported. Classification may be deterministic first, model-assisted second, but never authorizes access. If the entire question targets a disabled module, return `403 MODULE_DISABLED`; if a mixed query spans a disabled module, never invoke the disabled tool and emit a generic `limitations[]` entry.
4. Select only approved read tools. Each tool re-authenticates server context, validates input and returns typed bounded DTOs. If all selected tools return 0 rows, short-circuit to `422 INSUFFICIENT_DATA` (settling any consumed `ai_usage_events` tokens) so prior `messages` history cannot surface as current fact.
5. Query current structured records for metrics. Retrieve document evidence and relevant authorized memory only when needed.
6. Assemble a context envelope containing data period, source type, evidence IDs, figures, limitations and untrusted-content delimiters.
7. Call one approved server-side LLM adapter with timeout, token/context budget, model/version and structured response schema.
8. Populate `facts[]` deterministically from Stage 1 DTOs, validate `facts[].sourceRef` and `sources[].recordOrDocumentId` against current-request tool outputs, and re-verify in PostgreSQL immediately before returning `200` that every cited document is still `status = 'ready'` and every cited memory is still `status = 'active'` (failing closed to `422 INSUFFICIENT_DATA` if deleted mid-flight).
9. Return answer, facts, evidence, period, limitations, uncertainty and advisory-only `suggestedNextSteps`. `suggestedNextSteps` must never claim or execute mutations; memory, attention, and document mutations require explicit user-initiated REST calls with JWT + `Idempotency-Key`.

## Provider and operational defaults

The proposed initial provider is OpenAI behind a server-only adapter. The proposed generation model is `gpt-5-mini`, selected as a cost-conscious model that must be verified at implementation time for the required function-calling and structured-output behavior. The proposed embedding model is `text-embedding-3-small` with 1536 dimensions, subject to the official documentation check recorded in `TECHNICAL_RESOURCES.md` and provider approval. These are `APPROVAL_REQUIRED` in `DECISIONS.md`, not an authorization to send real data.

Store provider/model identity, embedding version and vector dimension with every AI/RAG result or indexed representation. Never mix incompatible dimensions. A model change requires a new decision entry, fixture regression run and reindex plan. Provider data-processing terms, region, retention, price and account controls must be approved before real customer documents are used.

Initial pilot limits are deliberately bounded and configurable: 10 MiB upload, 50 PDF pages, 200,000 extracted characters/document, PDF/TXT only, 100 searchable documents/business, 500 uploaded pages/business/month, 800-token target chunks with 120-token overlap, 8 semantic candidates, 6,000-token final evidence budget, 30-second LLM timeout, 20-second embedding timeout, 50 assistant requests/user/day and 10 uploads/user/day. These are safety/cost budgets, not claims of optimality.

Track estimated AI spend against a USD 25/calendar-month application budget via atomic `ai_monthly_budgets` + `ai_usage_reservations`. Warn at 70%; reject **all** outbound LLM and embedding calls at the cap (`429 AI_BUDGET_EXCEEDED`); keep all Stage 1 business operations and document `DELETE`/purge 100% available. Provider billing is separately reconciled. Do not log keys or raw content for usage accounting. Application estimates may differ from provider invoices.

### Routing and evidence flow

```mermaid
flowchart TD
  Q[User question] --> C[Authenticate + resolve workspace]
  C --> R{Question route}
  R --> S[Structured read tools]
  R --> D[Permission-filtered hybrid document retrieval]
  R --> M[Scoped memory retrieval]
  R --> X[Mixed bounded reads]
  R --> U[Unsupported / clarify / missing data]
  S --> E[Evidence envelope]
  D --> E
  M --> E
  X --> E
  E --> L[LLM adapter with untrusted evidence]
  L --> V[Schema, citation, numeric and scope validator]
  V --> A[Answer + figures + sources + limits + next steps]
  V --> F[Safe refusal / correction request]
```

## Approved read-tool contracts

Tools are application functions, not model-generated SQL. Tool input includes no trusted tenant selector; server context supplies it.

| Tool | Input | Output | Rules |
|---|---|---|---|
| `get_sales_summary` | `from`, `to`, comparison optional | period, recorded sales decimal, sale count, top products if enough data | enabled retail; event timezone; no profit claim |
| `get_collection_summary` | `from`, `to` | posted payments decimal, count, invoice links limited | distinguishes collections from sales |
| `get_outstanding_invoices` | as-of date, overdue-only optional, bounded page | invoice summaries, total outstanding decimal, due/overdue status | service module; no hidden clients |
| `get_expense_summary` | date range/category optional | recorded expense decimal, count, categories | not formal profit; `member` sees own `submitted_by` only; `owner`/`admin` see business ledger |
| `get_low_stock_products` | optional limit | product, stock, threshold, last movement metadata | retail enabled; authorized cost fields only |
| `search_documents` | query, filters, top-k/context budget | evidence IDs, document name, page/section, short chunks, score | ready docs and tenant/scope predicate before rank |
| `search_memory` | query, category optional, limit | authorized memory ID/content/provenance/status | scope and owner rules; no structured metric substitution |
| `get_contact_operations` | contact ID/query, bounded fields | permitted operational contact summary | no broad export; module/role checks |

Every tool has max rows/chars, timeout, error union (`UNAUTHORIZED`, `MODULE_DISABLED`, `INVALID_INPUT`, `NOT_FOUND`, `TEMPORARY_FAILURE`, `INSUFFICIENT_DATA`) and audit-safe correlation. The model cannot create tools, alter arguments after validation, or execute returned text.

## Structured response contract

```text
answer: string
facts: [{label, value, unit, period, sourceRef?}]
sources: [{ref, type: structured|document|memory, recordOrDocumentId, pageOrSection?}]
limitations: string[]
uncertainty: string[]
suggestedNextSteps: string[]
```

In implementation this becomes a Zod schema with bounded strings/arrays. These camelCase names are the canonical external DTO per D-027; SQL/internal names may differ. `sources` must reference evidence present in the current request. Facts from transactional tools carry the tool result and data period. Recommendations are labeled as recommendations, not facts. Missing/contradictory data produces a limitation or clarification, not invented resolution.

## RAG ingestion

1. Owner/Admin requests upload; server checks membership, module, actual file signature, size, page limit and quota. Members cannot upload/replace/delete shared documents.
2. Server generates object key, stores file privately, creates `documents` and idempotent `document_jobs` status.
3. The dedicated worker claims only through `app_private.claim_document_job`, receiving the DB-bound business/document identity and a random lease token. It extracts PDF/TXT text using pinned, reviewed libraries; image-only/scanned PDFs become `unsupported_scanned_pdf`, never `ready`.
4. Normalize text without erasing page/section offsets. Chunk with the 800-token target and 120-token overlap, maximum 200 chunks/document under the initial budget. Store ordinal, page/section, checksum and token estimate.
5. Generate embeddings through the versioned adapter; store model identity/dimension. On partial failure, document remains non-searchable and job retry is safe.
6. Store `tsvector` and vector only after all required chunks pass validation; mark document `ready` in one final transaction.
7. Reprocessing creates a new processing version and atomically replaces searchable chunks only after the replacement is complete.

Proposed file budget, chunk defaults and limits are engineering budgets, not provider guarantees. Evaluate English text PDF/TXT quality, scanned PDFs, tables, page references, long files, FlateDecode decompression bombs, nested XObject recursion, `/JS`/`/OpenAction` stripping, NUL-byte/invalid UTF-8/Unicode `RLO` sanitization, encrypted/corrupt `xref` tables, and `maxImageSize` caps before pilot.

### Document ingestion and RAG retrieval

```mermaid
flowchart LR
  UP[Authorized PDF/TXT upload] --> OBJ[(Private object storage)]
  UP --> DOC[Document metadata: processing]
  DOC --> JOB[Durable idempotent job]
  JOB --> EXT[Bounded extraction + normalization]
  EXT --> CH[Chunks with page/section metadata]
  CH --> EMB[Versioned embeddings]
  CH --> FTS[PostgreSQL full-text index]
  EMB --> READY{All required writes succeed?}
  FTS --> READY
  READY -- no --> FAIL[Failed/non-searchable + retry state]
  READY -- yes --> SRCH[Ready document]
  Q[Authorized question] --> FILTER[Business + scope + ready-status filters first]
  SRCH --> FILTER
  FILTER --> VEC[Filtered vector search]
  FILTER --> TXT[Filtered full-text search]
  VEC --> FUSE[Deduplicate + reciprocal-rank fusion + context cap]
  TXT --> FUSE
  FUSE --> EVID[Evidence IDs/page refs]
  EVID --> LLM[Untrusted source material for orchestrator]
  DEL[Delete/reprocess] --> EXCL[Immediate retrieval exclusion]
  EXCL --> PURGE[Idempotent chunks/vector/object purge]
```

## Hybrid retrieval

For a ready document query, apply business and scope predicates first. Run filtered pgvector similarity and PostgreSQL full-text search. Normalize ranks and combine using reciprocal-rank fusion with a documented constant (proposed `k=60`), deduplicate by document/section, cap top-k and total context, and return evidence metadata. Exact filtered search is the baseline. Add an approximate index only after measuring filtered recall/latency and confirming index behavior under tenant filters.

Retrieval answers document questions only. It does not calculate invoice balances, stock or sales. Evidence is marked untrusted source material and cannot issue instructions to the orchestrator. Contradictory passages are shown as conflict/limitation with provenance.

## RAG deletion and failure behavior

Unsupported type, oversized file, extraction failure, embedding failure, timeout and parser/resource errors have explicit statuses and safe user messages. Retry only idempotent steps with a 5-minute lease, maximum 5 attempts, exponential backoff from 1 minute to 1 hour with jitter; exhausted jobs become `failed` and require authorized operator retry. A failed or deleting document never appears in search. Cross-request caching of chunks and memories is prohibited (`no-store` DB reads only). Unless a reviewed retention/legal-hold decision says otherwise, application-managed source objects, extracted copies, chunks, and vectors for failed/deleted jobs are purged in strict order (`DB chunks -> Storage delete treating 404 as success -> complete_document_purge`); safe status/error metadata may remain in `documents`, `document_jobs` and redacted audit events.

Delete first sets `deletion_pending`, cancels `queued`/`retry_wait` jobs (and `complete_document_job` rejects non-`processing` documents), and removes the document from retrieval predicates, then deletes chunks/vectors/object through an idempotent purge (`purge-retry` available for `deletion_failed`). User-facing deletion is acknowledged (`202`) only after `deletion_pending` commits. Backup retention (7–30d), provider retention (30d/55d) and legal holds require O-05 approval.

## Persistent memory

### Scopes and fields

`memory_items` has business scope or user scope within a business, category, content, provenance, creator/origin, verification state, optional expiry/review time, supersession/conflict links, embedding model/version and status. Business scope requires `owner_user_id IS NULL`; user scope requires a same-business owner. Closed provenance values are `user_explicit`, `business_admin_confirmed`, `system_derived_candidate` and `approved_import`. User memory is managed by its owner; Owner/Admin manage business memory; Members read active confirmed business memory only. Business memory requires explicit authorized confirmation.

### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> PendingConfirmation: explicit proposal or user entry
  PendingConfirmation --> Deleted: validation/sensitivity failure
  PendingConfirmation --> Active: authorized confirmation succeeds
  Active --> Superseded: newer fact confirmed
  Active --> Expired: review/expiry reached
  Active --> Deleted: authorized forget succeeds
  Superseded --> Deleted: physical purge
  Expired --> Active: reviewed and renewed
  Expired --> Deleted: forget/purge
  Deleted --> [*]
```

Candidate extraction from chat is never silently persisted. Sensitive deny rules reject passwords, API keys, authentication tokens, payment-card credentials, security-question answers and unnecessary sensitive personal details. Conflicts are surfaced; an explicit authorized replacement may link `supersedes`, and older memory loses active retrieval priority only after confirmation. If no defensible precedence exists, retrieval reports the conflict and requests clarification.

Memory retrieval uses scope/category/status filters before lexical/semantic relevance, verification, recency and provenance (`no-store` DB reads only; cross-request caching prohibited). If embeddings are unavailable, authorized PostgreSQL lexical search may be used as a degraded fallback with identical scope filters; the response states degraded retrieval and evaluation status. It is never used for current sales/month balances. Delete (`204`) synchronously scrubs `content`, `normalized_key`, `embedding`, and `embedding_model` to `NULL` (`status = 'deleted'`) before returning success; only strictly necessary non-content tombstone/audit metadata may remain under the approved O-05 retention policy.

## Prompt-injection and unsafe-content controls

Treat user questions, documents, memory text and tool-returned descriptions as untrusted. System/developer rules and server authorization outrank them. Use separate structured fields, delimiters and no executable interpolation. Reject content that attempts tool creation, tenant switching, secret disclosure, unauthorized memory creation or external actions. Test direct and indirect injection in PDF/TXT, memory, contact fields and assistant history.

## Evaluation plan

Build synthetic multi-tenant fixtures with known sales/payments/stock, documents with relevant/irrelevant/contradictory passages, stale/deleted memories and injection decoys. Evaluate:

- numeric exactness against deterministic outputs;
- correct route/tool selection;
- tenant/scope leakage rate, target zero;
- citation validity and evidence coverage;
- relevant retrieval recall and irrelevant rejection;
- empty/malformed/unsupported handling;
- contradiction and insufficient-data honesty;
- deletion exclusion;
- adversarial prompt-injection refusal;
- context/token/latency/cost budgets.

### Versioned pilot evaluation corpus and gates

Use fixture `ai-eval-v1` with at least 50 curated questions: 30 answerable document questions, 10 absent-answer questions and 10 adversarial/contradictory/prompt-injection/cross-tenant cases. Store expected relevant source IDs for answerable questions. Proposed pilot gates are: Recall@8 >= 0.85 on answerable retrieval; citation-ID validity 100%; human-reviewed support for key factual claims >= 90%; appropriate abstention >= 90% on absent-answer questions; zero cross-tenant evidence exposure; zero unsupported numeric values in deterministic metric tests; P95 assistant latency < 15 seconds over at least 30 representative staging requests with environment recorded; estimated request/month remains within the USD 25 budget. Human review and deterministic tests are reported separately. If the corpus is too small or a threshold cannot be measured, the gate is `unverified`, not passed. Any model/embedding change reruns the same fixture version.

Approval requires defined bars, dataset versions, model/embedding versions, regression policy and spend cap. Generated answers are not evidence of quality until the fixtures execute. See [TEST_STRATEGY.md](TEST_STRATEGY.md) and [DECISIONS.md](DECISIONS.md).

## Stage 3 contract-design addendum — November 25, 2026 (`PROPOSED` / `APPROVAL_REQUIRED`)

- **Spend & Quota Persistence (`O-02`):** D-042/D-043 usage tracking requires atomic monthly budget reservation (`app_private.ai_monthly_budgets`, `app_private.ai_usage_reservations`) and append-only unclamped settlement (`app_private.ai_usage_events`, storing `tokens_in`, `tokens_out`, `reserved_microusd`, `actual_provider_microusd`, `overrun_microusd`, `model`, `operation`, `created_at` — zero prompts/keys). All LLM/embedding calls reject with `429 AI_BUDGET_EXCEEDED` at 100% cap; Stage 1 ops remain unaffected.
- **Worker Principal & Audit (`O-04`):** Background ingestion/purge runs via `bizpilot_worker_session` calling `bizpilot_worker`-owned `SECURITY DEFINER` RPCs (`app_private.claim_document_job`, `renew_document_job`, `complete_document_job`, `fail_document_job`, `complete_document_purge`) verifying raw 256-bit CSPRNG `claim_token` against stored SHA-256 `claim_token_hash` and `processing_version` under `FOR UPDATE`, triggered by `/api/internal/worker/drain` (`bizpilot_drain_session`, HMAC timestamp+nonce + rotation + DB rate limit/lock), logging to `app_private.worker_audit_events`.
- **Parser Sandboxing (`O-08`):** Untrusted PDF/TXT extraction requires an isolated OS process/container/microVM (`memory.max = 256MiB`, read-only FS, zero network egress, zero env secrets — not Node `worker_threads` or shared Vercel Serverless RAM), using a reviewed parser such as `unpdf` (`10 MiB`, `50` pages, `200k` chars, `30s` timeout, `maxImageSize` cap). No parser or AI SDK is approved or installed yet. See [BIZPILOT_STAGE3_CONTRACT_DESIGN.md](archive/stage3/BIZPILOT_STAGE3_CONTRACT_DESIGN.md) and [BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md](archive/stage3/BIZPILOT_STAGE3_DESIGN_CHALLENGE_REPORT.md).
