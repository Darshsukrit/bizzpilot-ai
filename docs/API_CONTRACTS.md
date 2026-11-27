# Preliminary API contracts

## Implemented Phase 1A core surface

As of October 24, 2026, `src/app/api/[...segments]/route.ts` dispatches the authorized core routes only, using strict module schemas, a server-only DAL and named SQL commands. The wider target contract below remains the baseline; document/AI/memory/dashboard routes are intentionally absent and do not imply implementation authority. See `PHASE_1A_IMPLEMENTATION_REPORT.md` for tested paths and gaps.

- Member expense lists/details are restricted to `submittedBy = authenticated user`; Owner/Admin see the authorized business ledger. Read permission applies to posted history too; only editing is draft-only (the earlier “GET/PATCH only for drafts” shorthand is superseded).
- Existing draft behavior is reachable by `POST .../expenses` with optional `draft: true`; omitted/false posts immediately. `POST .../expenses/{expenseId}/post` accepts `{expectedVersion}` and is Owner/Admin only. `PATCH` drafts and `POST .../reverse` remain Owner/Admin. Reversal requires `{reason, confirmationToken}`.
- `POST .../invoices/{invoiceId}/void` implements the documented zero-net-payment correction; Owner/Admin only. Correction `confirmationToken` is the exact target UUID as an explicit confirmation, never an authorization credential. No refund/return/credit-note operation exists.
- `PATCH .../memberships/{userId}` accepts `{expectedVersion, role: admin|member, status: active|inactive}` for an existing non-owner membership; Owner only. No public enrollment, invitation, ownership transfer or recovery endpoint exists.
- Workspace/settings/module/contact/catalog/expense/sale/invoice/payment writes require UUID idempotency keys. Versioned writes use body `expectedVersion`; no unsupported `If-Match` behavior is claimed. `Idempotency-Key` mismatches/expiry/in-progress are safe 409 errors; in-progress includes Retry-After.
- Business list cursors bind actor, business, resource, filters and ascending UUID boundary for 24 hours. Workspace listing supports `limit`/`cursor`, binding actor + `workspaces` resource with null business scope; it still re-reads current memberships. Cursors never grant access. A full last page may yield an additional empty final page.
- Expense `from`/`to` filters use its business-local classification date; invoice `asOf` uses payment/reversal event timestamps before the stored-timezone day-end and includes `asOf`/`balanceSemantics`. List money and event effects remain exact decimal strings. Dashboard/report generation remains excluded.
- Internal SQL signatures use checked `text` in place of proposed enum pseudo-types. Existing named command arguments are preserved; additional private implementation helpers are not RPC endpoints. Safe public read functions are `resolve_context`, `list_workspaces`, `read_records` and the allowlisted `projection_rows` used by safe views.

Authentication integration is bearer-token based: `auth.getUser(token)` verifies identity, then the same user token is forwarded with a publishable key. No password endpoint, browser session UI, SSR-cookie login flow, service-role path or externally configured Auth flow is claimed. Missing configuration fails closed. Production/external account-security gate O-07 remains open.

These are implementation contracts, not generated routes. All protected operations require a valid session and server-resolved membership/business context. Use Zod at the boundary, strict unknown-key handling where appropriate, bounded pagination and dates, UUID validation, and decimal-string money. Errors are typed and should not reveal another tenant's record existence.

## Common envelopes

Success responses are minimal DTOs, for example `{ data, requestId }`. List responses include `{ items, nextCursor, requestId }`. Errors are `{ error: { code, message, fieldErrors? }, requestId }`; codes are stable (`UNAUTHENTICATED`, `FORBIDDEN`, `MODULE_DISABLED`, `NOT_FOUND`, `CONFLICT`, `VALIDATION_ERROR`, `RATE_LIMITED`, `TEMPORARY_FAILURE`, `INSUFFICIENT_DATA`, `PURGE_PENDING`, `AI_BUDGET_EXCEEDED`). Internal tool errors such as `UNAUTHORIZED` and `INVALID_INPUT` map to this external vocabulary at the orchestrator boundary. Do not return stack traces, SQL, provider prompts, secrets or raw document text unless the endpoint is an authorized bounded search result.

Every mutating financial/stock/document/memory/workspace operation accepts `Idempotency-Key: UUID`. The key is scoped by `business_id`, authenticated actor, operation and key. The server canonicalizes validated input and stores a request fingerprint. Same key + same fingerprint replays the original committed result with `200` and `replayed: true` (or `204 No Content` empty body with `X-Idempotency-Replayed: true` for `204` endpoints); same key + different fingerprint returns `409 IDEMPOTENCY_KEY_REUSE`; an in-progress command returns `409 COMMAND_IN_PROGRESS` with `Retry-After`; a rolled-back transaction has no committed result and may be retried. Records are retained for 30 days. `If-Match`/version is required for mutable settings/catalog/draft edits where concurrent updates matter.

## Route groups

### Authentication and workspace selection

Supabase Auth owns sign-up/sign-in/sign-out/session refresh routes or server SDK flows. Application endpoints never accept passwords or provider tokens in ordinary JSON. `GET /api/workspaces` returns authorized memberships. `POST /api/workspaces` creates a workspace from `{name, template, currency, timezone}` and atomically creates owner/config/modules. No owner ID or role input. `POST /api/workspaces/{businessId}/select` may store a safe preference, but every later request rechecks membership.

### Settings and modules

`GET /api/businesses/{businessId}/settings` returns profile, currency, timezone and allowed preferences. `PATCH /api/businesses/{businessId}/settings` accepts changed fields with version and Owner authorization; currency is fixed to INR in the initial pilot. `GET /api/businesses/{businessId}/modules` returns allowlisted module states. `PATCH /api/businesses/{businessId}/modules/{moduleKey}` accepts `{enabled, config}` and validates the module schema; Owner or permitted Administrator settings only. Disabled module requests still fail server-side.

### Contacts

`GET /api/businesses/{businessId}/contacts?cursor&limit&q&type&status` returns bounded summaries. `POST /api/businesses/{businessId}/contacts` accepts name, role flags, and bounded contact fields. `GET/PATCH /api/businesses/{businessId}/contacts/{contactId}` uses tenant-safe lookup/version. `POST /api/businesses/{businessId}/contacts/{contactId}/archive` deactivates a record. Hard deletion is not offered when historical references exist. Contact association in expenses/invoices must prove same business.

### Products and services

`GET/POST /api/businesses/{businessId}/products`, `GET/PATCH /api/businesses/{businessId}/products/{productId}`, `POST /api/businesses/{businessId}/products/{productId}/archive`; product input includes name, SKU, price, cost, minimum threshold and version. Clients cannot set stock projection. `GET/POST /api/businesses/{businessId}/services`, `GET/PATCH /api/businesses/{businessId}/services/{serviceId}`, `POST /api/businesses/{businessId}/services/{serviceId}/archive` follow the same pattern. Catalog updates do not rewrite issued snapshots. Exact decimal strings and D-035/D-036 quantity/timestamp rules apply.

### Retail sales and inventory

`POST /api/businesses/{businessId}/sales` accepts `{items:[{productId: UUID, quantity: positive integer <= 100000, discount: decimal string >= 0}], customerId?: UUID}` plus idempotency key. A line discount cannot exceed rounded gross line amount. The server posts the event timestamp; client-supplied `occurredAt` is rejected under D-036. Server validates module, active products, availability, fixed discounts and INR; rounds each line to two decimals, sums rounded lines, and inserts sale/items/movements/projection/audit/idempotency atomically. Response returns immutable line snapshots, decimal totals and status.

`GET /api/businesses/{businessId}/sales` supports authorized period/status/customer filters. `GET /api/businesses/{businessId}/sales/{saleId}` returns a bounded sale. `POST /api/businesses/{businessId}/sales/{saleId}/void` accepts non-empty reason (max 500 chars) and confirmation token, creates the D-037 correction/movement path, and never silently edits the original. `POST /api/businesses/{businessId}/products/{productId}/opening-balance` and `/adjustments` accept bounded whole quantity, reason and idempotency key, with Owner/Admin authorization and a movement record. `GET /api/businesses/{businessId}/products/{productId}/inventory-movements` returns append-only history. Direct stock assignment and arbitrary movement source are not API operations.

### Invoices and payments

`POST /api/businesses/{businessId}/invoices` creates a draft from `{clientId: UUID, items: [{serviceId?: UUID, description: string <= 500, quantity: decimal string > 0 <= 10000 with max scale 3, unitPrice: decimal string >= 0, discount: decimal string >= 0}], dueDate: YYYY-MM-DD, notes?: string <= 2000}`. It returns `201` with draft status; server calculates rounded line and total. `POST /api/businesses/{businessId}/invoices/{invoiceId}/issue` accepts `{expectedVersion: integer}` and idempotency key, assigns invoice number and server `issuedAt` transactionally, and returns `200`. `GET /api/businesses/{businessId}/invoices` supports status/due/as-of filters.

`POST /api/businesses/{businessId}/invoices/{invoiceId}/payments` accepts `{amount: decimal string > 0, method: cash|bank|card|other, reference?: string <= 200}` and idempotency key. The server posts `receivedAt`; client-supplied historical timestamps are rejected under D-036. Server locks the invoice, rejects amount greater than remaining outstanding, inserts payment event and derives balance. Response includes total, paid, outstanding and status as decimal strings. `GET /api/businesses/{businessId}/payments/{paymentId}` and `/invoices/{invoiceId}/payments` return events. `POST /api/businesses/{businessId}/payments/{paymentId}/reverse` accepts a reason and confirmation token and creates an Owner/Admin-only append-only reversal. No physical deletion or overpayment.

### Expenses

`GET/POST /api/businesses/{businessId}/expenses`; POST accepts `{amount: decimal string > 0, category: string <= 100, occurredOn: YYYY-MM-DD, description?: string <= 1000, contactId?: UUID}`. The server posts `createdAt`; `occurredOn` is a business-local classification date, not a backdated financial timestamp. `GET/PATCH /api/businesses/{businessId}/expenses/{expenseId}` is permitted only for drafts; `POST /api/businesses/{businessId}/expenses/{expenseId}/reverse` creates a correction event. Filters include period/category/contact. No float values; no profit label.

### Dashboard and reports

`GET /api/businesses/{businessId}/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&cursor?` returns only authorized enabled widgets: recorded sales, collections, expenses, outstanding invoice as-of, low-stock, product activity, and comparison when data is sufficient. The stored business timezone is authoritative; a timezone query parameter is rejected. Every metric includes label, decimal/string value, period semantics, data sufficiency and source query version. Server/database calculates values. Empty/error/insufficient states are typed.

`GET /api/businesses/{businessId}/attention?status&limit` returns persisted derived attention items. `POST /api/businesses/{businessId}/attention/{attentionId}/dismiss` records a user action; it does not change the underlying invoice/stock truth. No external notification send exists initially.

### Documents and RAG

`POST /api/businesses/{businessId}/documents/upload-intent` accepts filename, declared type, size and checksum; server returns a short-lived private upload target only after auth/module/quota checks. The server never trusts client content type. `POST /api/businesses/{businessId}/documents/{documentId}/complete` verifies object and creates/advances an idempotent processing job. `GET /api/businesses/{businessId}/documents` and `GET /api/businesses/{businessId}/documents/{documentId}` return metadata/status/error class, not arbitrary content.

`POST /api/businesses/{businessId}/documents/{documentId}/reprocess` is Owner/Admin-only and idempotent. `DELETE /api/businesses/{businessId}/documents/{documentId}` sets `deletion_pending`, immediately excludes retrieval and returns `202` with status/poll URL. `GET /api/businesses/{businessId}/documents/{documentId}/status` returns safe state and error code. `POST /api/businesses/{businessId}/documents/search` accepts `{query: string 1..2000, topK?: integer 1..8, filters?: {documentIds?: UUID[] max 20}}` and returns bounded evidence references only for ready, authorized documents. It is not a general document export.

### Memory

`GET /api/businesses/{businessId}/memories?scope&status&category` returns authorized metadata/content according to scope (`no-store` DB reads; cross-request caching prohibited). `POST /api/businesses/{businessId}/memories` accepts explicit `{scope, category, content, provenance, expiresAt?}`; server applies sensitive-content rules and may return `pending_confirmation` or `rejected`. Business scope requires authorized Owner/Admin role and null owner; user scope requires the same-business user. `GET/PATCH /api/businesses/{businessId}/memories/{memoryId}` requires scope owner/role and version. `POST /api/businesses/{businessId}/memories/{memoryId}/confirm`, `/supersede` are separate audited operations. `DELETE /api/businesses/{businessId}/memories/{memoryId}` returns `204` only after synchronous DB tombstone scrub (`content/normalized_key/embedding/embedding_model = NULL`). Conversation messages cannot call this implicitly.

### Assistant

`POST /api/businesses/{businessId}/assistant/questions` accepts `{question, conversationId?}` with bounded content and optional client request ID. Server ignores client tenant/role/tool claims, routes approved reads, and returns `{answer, facts, sources, period, limitations, uncertainty, suggestedNextSteps, requestId}`. It may stream only after the non-streaming security/evidence contract is stable. It returns insufficient/unsupported states without invented facts. Read-only initial scope; no assistant mutation endpoint.

### Audit and operations

`GET /api/businesses/{businessId}/audit-events` is Owner/Admin, paginated and redacted. `GET /api/businesses/{businessId}/documents/jobs/{jobId}` exposes safe processing status. Worker claim/retry endpoints are private server-to-server or database functions, not browser routes, and use least-privilege credentials/claims. No endpoint returns secrets or full prompt logs.

## Validation and authorization rules

- Schema validates strings, arrays, decimals, UUIDs, dates, enum values, maximum pages/rows/chars and cross-field constraints.
- Monetary strings parse to exact database numeric representation; reject exponent/NaN/infinite/negative values where forbidden.
- Date ranges have maximum span per endpoint and use workspace timezone conversion; response names period semantics.
- Query filters cannot specify another business as a join or override DAL context.
- Every route maps module/role denial to `FORBIDDEN` or `MODULE_DISABLED` without leaking existence.
- Storage paths, document IDs, memory IDs, invoice IDs and product IDs are tenant-checked before access.
- Error text is safe and actionable; logs contain request IDs and codes, not sensitive payloads.

## Canonical route table

All paths below are canonical. `{businessId}` is a UUID route parameter, not authorization. Every business-scoped route first resolves membership and module state. `Owner/Admin` and `Member+` use the role policy in `SECURITY_MODEL.md`.

| Method | Canonical path | Minimum role/module | Request and response contract | Success / common errors |
|---|---|---|---|---|
| `GET` | `/api/workspaces` | Authenticated | Authorized membership summaries only | 200; 401 |
| `POST` | `/api/workspaces` | Authenticated verified email | `{name 1..200, template, currency: INR, timezone}`; creates Owner/config/modules atomically | 201; 400, 401, 409 |
| `POST` | `/api/workspaces/{businessId}/select` | Active member | Safe preference only; membership rechecked on every later request | 200; 401, 403, 404 |
| `GET/PATCH` | `/api/businesses/{businessId}/settings` | GET Member+; PATCH Owner | Settings DTO; patch has expectedVersion; currency fixed INR | 200; 400, 403, 409 |
| `GET/PATCH` | `/api/businesses/{businessId}/modules/{moduleKey}` | GET Member+; PATCH Owner/permitted Admin | Allowlisted module state/config; validated schema | 200; 400, 403, 409 |
| `GET` | `/api/businesses/{businessId}/contacts` | Member+ / contacts | Query cursor, limit 1..100, q <= 200, type/status; list envelope | 200; 400, 401, 403 |
| `POST` | `/api/businesses/{businessId}/contacts` | Member+ / contacts | `{name 1..200, roles, email?, phone?, address?}`; returns contact DTO | 201; 400, 403, 409 |
| `PATCH` | `/api/businesses/{businessId}/contacts/{contactId}` | Member+ / contacts | Allowed fields + `expectedVersion`; returns DTO | 200; 400, 403, 404, 409 |
| `POST` | `/api/businesses/{businessId}/contacts/{contactId}/archive` | Member+ / contacts | `{reason?}` + idempotency | 200; 403, 404, 409 |
| `GET/POST` | `/api/businesses/{businessId}/products` | Member+ read; Admin+ write / retail | Product DTO: name/SKU <= 200, price/cost decimal, threshold whole non-negative | 200/201; 400, 403, 409 |
| `PATCH` | `/api/businesses/{businessId}/products/{productId}` | Admin+ / retail | Versioned safe patch; cost fields Owner/Admin projection only | 200; 403, 404, 409 |
| `GET/POST` | `/api/businesses/{businessId}/services` | Member+ read; Admin+ write / service | Service DTO with decimal price/cost and bounded text | 200/201; 400, 403, 409 |
| `POST` | `/api/businesses/{businessId}/sales` | Member+ / retail | Item array 1..100; positive whole qty; fixed decimal discounts; no client timestamp | 201; 400, 403, 409, 422 |
| `POST` | `/api/businesses/{businessId}/sales/{saleId}/void` | Owner/Admin / retail | `{reason 1..500, confirmationToken}` | 200; 403, 404, 409, 422 |
| `POST` | `/api/businesses/{businessId}/products/{productId}/opening-balance` | Owner/Admin / retail | `{quantity whole bounded, reason 1..500}` | 201; 403, 404, 409, 422 |
| `POST` | `/api/businesses/{businessId}/products/{productId}/adjustments` | Owner/Admin / retail | `{delta signed whole bounded, reason 1..500}` | 201; 403, 404, 409, 422 |
| `GET/POST` | `/api/businesses/{businessId}/invoices` | Member+ / service | Draft input; list filters status/due/as-of; no issued total input | 200/201; 400, 403, 422 |
| `POST` | `/api/businesses/{businessId}/invoices/{invoiceId}/issue` | Member+ / service | `{expectedVersion}` + idempotency | 200; 403, 404, 409, 422 |
| `POST` | `/api/businesses/{businessId}/invoices/{invoiceId}/payments` | Member+ / service | Amount/method/reference; server timestamp; no overpayment | 201; 400, 403, 404, 409, 422 |
| `POST` | `/api/businesses/{businessId}/payments/{paymentId}/reverse` | Owner/Admin / service | `{reason 1..500, confirmationToken}` + idempotency | 201; 403, 404, 409, 422 |
| `GET/POST` | `/api/businesses/{businessId}/expenses` | Member+ / expenses | Amount/category/occurredOn/description/contact; exact decimal | 200/201; 400, 403, 422 |
| `PATCH` | `/api/businesses/{businessId}/expenses/{expenseId}` | Owner/Admin draft policy | `{expectedVersion}` + draft fields | 200; 403, 404, 409, 422 |
| `GET` | `/api/businesses/{businessId}/dashboard` | Member+ | Date range only; stored timezone; metric DTOs | 200; 400, 403, 503 |
| `GET/POST` | `/api/businesses/{businessId}/attention` and `.../{attentionId}/dismiss` | Member+ / relevant module | List filters; dismiss reason optional; derived item only | 200; 400, 403, 404, 409 |
| `POST` | `/api/businesses/{businessId}/documents/upload-intent` | Owner/Admin / documents | Filename <= 255, declared type, size <= 10 MiB, checksum | 201; 400, 403, 413, 415, 429 |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/content` | Owner/Admin / documents | Binary stream `<= 10 MiB`; magic-byte + SHA-256 check; server writes to private Storage using the authenticated user's Supabase Auth JWT | 200; 400, 403, 404, 409, 413, 415, 422, 503 |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/complete` | Owner/Admin | Object verification; enqueue job | 202; 403, 404, 409 |
| `GET` | `/api/businesses/{businessId}/documents`, `.../{documentId}`, and `.../{documentId}/status` | Member+ / documents | Metadata/status/safe error class only; no arbitrary content | 200; 403, 404 |
| `GET` | `/api/businesses/{businessId}/documents/jobs/{jobId}` | Member+ / documents | Safe processing job status and attempt/error class | 200; 403, 404 |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/reprocess` | Owner/Admin | Idempotent reprocess (`processing_version + 1`) | 202; 403, 404, 409 |
| `DELETE` | `/api/businesses/{businessId}/documents/{documentId}` | Owner/Admin | Delete request; immediate retrieval exclusion + cancel `queued`/`retry_wait` | 202; 403, 404, 409 |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/purge-retry` | Owner/Admin / documents | Retry purge when `status = 'deletion_failed'` | 202; 403, 404, 409 |
| `POST` | `/api/businesses/{businessId}/documents/search` | Member+ / documents | Query 1..2000, topK 1..8, ready-only evidence | 200; 400, 403, 503 |
| `GET/POST` | `/api/businesses/{businessId}/memories` | User own; Owner/Admin business | Scope/provenance/status constrained DTO; `POST` checks embedding budget | 200/201; 400, 403, 422, 429 |
| `GET/PATCH` | `/api/businesses/{businessId}/memories/{memoryId}` | Scope owner or Owner/Admin | Read or versioned content/provenance patch (`no-store` DB read) | 200; 403, 404, 409, 422 |
| `POST` | `/api/businesses/{businessId}/memories/{memoryId}/confirm` | Owner/Admin business; user own | Explicit confirm + expected version | 200; 403, 404, 409 |
| `POST` | `/api/businesses/{businessId}/memories/{memoryId}/supersede` | Scope owner or Owner/Admin | Replacement + reason | 201; 403, 404, 409 |
| `DELETE` | `/api/businesses/{businessId}/memories/{memoryId}` | Scope owner or Owner/Admin | Synchronous DB tombstone scrub (live store) | 204; 403, 404, 409, 503 |
| `POST` | `/api/businesses/{businessId}/assistant/questions` | Member+ | Question <= 8000, optional own conversation | 200; 400, 403, 422, 429, 503 |
| `GET/POST` | `/api/businesses/{businessId}/conversations` | Member+ | Private conversation metadata; message content is bounded and never auto-memory | 200/201; 400, 403 |
| `GET` | `/api/businesses/{businessId}/conversations/{conversationId}/messages` | Conversation owner | Bounded messages with evidence metadata, no raw secret/prompt logs | 200; 403, 404 |
| `GET` | `/api/businesses/{businessId}/audit-events` | Owner/Admin | Redacted cursor list | 200; 403, 404 |
| `POST` | `/api/internal/worker/drain` | Private S2S (`HMAC + nonce` + `bizpilot_drain_session`) | Non-browser worker drain trigger (`max 10 req/min`, DB `worker_drain_locks`) | 200; 401, 403, 409, 429, 503 |

### DTO and status conventions

Money fields are decimal strings. IDs are UUID strings. Dates are ISO `YYYY-MM-DD`; instants are ISO 8601 with timezone. Resource DTOs include `id`, `businessId`, `createdAt`, `updatedAt` where applicable, `version` for mutable records, and explicit status. Assistant DTO uses canonical camelCase `suggestedNextSteps`, `sourceRef`, `recordOrDocumentId`, `pageOrSection`. Document delete returns `{status: "deletion_pending", statusUrl}` with `202`; polling returns `deleted` only after application-managed purge verification, or `deletion_failed` with safe code and admin retry state.

HTTP mapping is fixed: `200` read/update/replay (`204` empty body + `X-Idempotency-Replayed: true` for `204` endpoints); `201` immediate create; `202` async document operation; `204` successful physical memory deletion with no body; `400` malformed input; `401` unauthenticated; `403` forbidden; `404` unavailable or non-disclosing not found; `409` state/idempotency/version conflict; `413` too large; `415` unsupported media; `422` valid shape but invalid business rule; `429` rate/quota; `500` unexpected; `503` dependency unavailable.

### Cursor pagination

Applicable list routes accept `cursor` and `limit` (default 25, max 100). The cursor is opaque, authenticated with a server secret HMAC, and encodes `{version, businessId, sortBoundary, filterFingerprint, expiresAt}`. It expires after 24 hours. Invalid signature, expiry, business mismatch or filter mismatch returns `400 INVALID_CURSOR`; authorization is still performed before cursor use. A cursor never grants access.

## Transactions and idempotency summary

Workspace creation: business + owner membership + settings + modules + audit. Retail sale: sale + items + stock movements + projection + idempotency + audit. Invoice issue: immutable invoice/item snapshot + idempotency + audit. Payment: invoice lock + idempotency + payment event + derived response + audit. Document ready: all chunks/vectors + searchable status. Memory forget: retrieval exclusion + content/vector deletion + audit. Each is retried only with deliberate semantics.

## Contract alignment and versioning

Keep Zod schemas, DTO types, database constraints and API docs in the same module boundary. Version external response changes; do not silently change money meaning, date semantics, status transitions or source references. Add acceptance/security tests for each new protected operation. This Phase 0 contract does not authorize route implementation.

## Stage 3 contract-design addendum — November 25, 2026 (`PROPOSED` / `APPROVAL_REQUIRED`)

- **Gateway Status & Error Extensions:** Stage 3 requires extending `src/server/http.ts` to emit `202 Accepted` (async document complete/reprocess/delete) and `204 No Content` (synchronous physical memory delete), and extending `src/server/errors.ts` with `AI_BUDGET_EXCEEDED` (`429`), `RATE_LIMITED` (`429`), `INSUFFICIENT_DATA` (`422`), and `PURGE_PENDING` (`409`).
- **Binary Upload/Download Boundary:** Because `http.ts` enforces `application/json` and a `131,072`-byte cap, any server-proxied document upload/download up to `10 MiB` must use a dedicated Next.js Route Handler verifying Bearer JWT, `resolveContext`, role/module, and magic bytes (`%PDF-` / UTF-8).
- **Internal Worker Route:** `/api/internal/worker/drain` is scheduler-only (HMAC-SHA256 + timestamp/nonce + dual-key rotation + `429` rate limit), never accepts browser JWTs, and delegates to `bizpilot_worker` SQL functions. See [BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md](archive/stage3/BIZPILOT_STAGE3_API_CONTRACT_PROPOSAL.md).
