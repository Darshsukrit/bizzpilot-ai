# Proposed PostgreSQL data model

## Phase 1A implementation addendum — October 24, 2026

The 16 core entities now exist in the six versioned SQL files under `supabase/migrations/`. This document retains the broader design blueprint below; it is not a claim that later tables exist. Exact implemented columns/checks/grants are in the migrations, with the bounded ERD and rationale in `IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md`.

- `expenses.submitted_by` is a tenant-safe membership reference and immutable ownership key. The owner-approved Member restriction applies to every exposed expense projection, not only lists. `draft`/`posted`, `posted_at`, `kind` and a unique tenant-safe `reverses_id` implement draft posting and full append-only correction in this same table.
- `payments.kind` and a unique `(business_id, reverses_id)` link implement full reversing events in the existing payment table, with the same invoice/business and original amount. No seventeenth reversal table is introduced.
- `idempotency_records` uniqueness is business + actor + operation + key, superseding the shorter historical table shorthand below. JSONB key order is canonicalized; monetary string spellings remain explicit request fields. The protected result contains the original permitted response DTO for exact replay, not raw request input. Thirty-day replay expiry is enforced; automated physical retention cleanup is not installed.
- Public read projections explicitly cast money/stock/quantity fields to decimal strings. Catalog cost is omitted from Member projections. Private projection views are not extra entities.
- Invoice as-of reads derive payment/reversal effects before the end of the requested date in stored business timezone. Expense period filters use `occurred_on`, not server posting time. No client may backdate sale issue/payment timestamps.
- Implementation-level lifecycle and representation details are recorded in the pack; historical D/ACC identifiers are unchanged. Local test execution does not validate hosted Supabase configuration or production retention policy.

This is a design blueprint, not a migration. Table and constraint names may be adjusted during Phase 1A only through an approved decision update. All identifiers are UUIDs. `timestamptz` stores instants. The initial pilot uses INR only and API monetary values are decimal strings; database money is `numeric(19,2)`. Quantities have their own scale where allowed. No JavaScript float is authoritative.

## Phase boundary

The **Phase 1A implementation boundary** is the core business/security foundation: `businesses`, `business_memberships`, `business_settings`, `business_modules`, `contacts`, `products`, `services`, `expenses`, `sales`, `sale_items`, `inventory_movements`, `invoices`, `invoice_items`, `payments`, `audit_events` and `idempotency_records`, plus the required keys, grants, RLS, safe projections, command functions and authorization tests.

The following entities remain documented architectural contracts but are **later-phase, not Phase 1A implementation requirements**: `documents`, `document_chunks`, `document_jobs`, `conversations`, `messages`, `memory_items` and their vector/storage/worker functions. `attention_items` may be implemented in the later analytics/notifications slice; Phase 1A only needs the source-record fields and audit conventions required to avoid changing financial truth. No document worker, storage operation, embedding index, conversation table, memory table or AI orchestration is created in Phase 1A unless a separately approved core dependency is demonstrated.

## Common conventions

Tenant-owned tables carry `business_id` unless ownership is inherited through a deliberately constrained parent. Every child with a business ID must have a composite foreign key to its parent business where needed, not only independent UUID foreign keys. Mutable records carry `created_at`, `updated_at`, and `version` where optimistic concurrency is relevant. Financial records are immutable after issue/posting; corrections are new events.

Suggested enums/checks: `membership_role` owner/admin/member; `template_kind` retail/service; `module_key` allowlist (`contacts`, `expenses`, `retail`, `service` in Phase 1A; proposed `documents`, `ai` in Stage 3); `record_status` active/archived/voided; `invoice_status` draft/issued/partially_paid/paid/voided; `document_status` upload_pending/processing/ready/processing_failed/unsupported_scanned_pdf/deletion_pending/deletion_failed/deleted; `memory_scope` business/user; `memory_category` preference/terminology/decision/workflow_note; `memory_status` pending_confirmation/active/superseded/expired/deleted; `memory_provenance` user_explicit/business_admin_confirmed/system_derived_candidate/approved_import; `payment_method` cash/bank/card/other; `attention_status` open/dismissed/resolved; `idempotency_status` started/committed/expired; `job_status` queued/processing/retry_wait/completed/failed/cancelled. Use CHECK constraints for positive quantities, non-negative amounts, valid dates, scope/owner consistency and status transitions. Use validated configuration JSON only where a fixed module schema owns it.

## Identity and configuration

| Table | Purpose and key columns | Ownership, relationships, constraints, indexes, operations |
|---|---|---|
| `businesses` | `id uuid`, `name text`, `template template_kind`, `status record_status`, `created_at/updated_at timestamptz` | Root tenant. Unique active name is not required globally. Owner creation only through command. Index status/created_at. Archive, do not hard-delete while records exist. |
| `business_memberships` | `business_id uuid`, `user_id uuid` (Supabase Auth UUID), `role membership_role`, `status text`, timestamps `timestamptz` | Composite unique `(business_id,user_id)`; FK business; role checks; index user/business. User can read own memberships; owner command changes roles/status; no client-selected owner. |
| `business_settings` | `business_id uuid`, `currency char(3)`, `timezone text`, `locale text`, `preferences jsonb` (validated), `version integer`, timestamps | Unique business FK. Currency is `INR` in the initial pilot; IANA timezone validation at boundary plus DB check where feasible. Owner/admin read; owner writes. |
| `business_modules` | `business_id uuid`, `module_key module_key`, `enabled boolean`, `config jsonb` (module schema), `version integer`, timestamps | Unique pair; module allowlist; disabled module cannot authorize commands. Owner/admin configure. Config cannot grant roles. |
| `audit_events` | `id uuid`, `business_id uuid`, `actor_user_id uuid`, `action text`, `object_type text`, `object_id uuid`, `outcome text`, correlation IDs text, `created_at timestamptz` | Append-only; no raw prompt/document/content/secret. Tenant read by owner/admin with redaction. Security events may be separate non-tenant operational sink later. |

## Shared operations

| Table | Purpose and key columns | Integrity and lifecycle |
|---|---|---|
| `contacts` | `id uuid`, `business_id uuid`, `name text`, role flags `boolean`, email/phone/address `text`, `status record_status`, timestamps | A contact may be customer, supplier, client through validated role flags. Archive/deactivate. Index `(business_id,status)`, normalized search fields. No hard delete if referenced. |
| `products` | `id uuid`, `business_id uuid`, `sku/name text`, `unit_price/unit_cost numeric(19,2)`, `stock_on_hand numeric(19,0)`, `minimum_stock numeric(19,0)`, status/version | Numeric non-negative stock/threshold; unique active SKU per business; stock projection changes only through inventory command. Archive. `unit_cost` and cost-derived projections are Owner/Admin-only. |
| `services` | `id uuid`, `business_id uuid`, `name/description text`, `unit_price/unit_cost numeric(19,2)` if approved, status/version | Positive price, exact decimals; archive rather than rewriting issued invoice snapshots. |
| `expenses` | `id uuid`, `business_id uuid`, `amount numeric(19,2)`, `currency char(3)`, `occurred_on date`, category/description text, optional `contact_id uuid`, status | Amount > 0; currency matches settings; contact same business via composite FK; posted correction is reversal/new event rather than update. Index business/date/category. |

## Retail financial and stock records

| Table | Purpose and key columns | Integrity and lifecycle |
|---|---|---|
| `sales` | `id uuid`, `business_id uuid`, `issued_at timestamptz`, optional `customer_id uuid`, `currency char(3)`, subtotal/discount/total `numeric(19,2)`, status, idempotency key `text`, actor UUID | Unique `(business_id,idempotency_key)` when present; totals recomputed server-side from items; sale and stock movements same transaction. Void creates correction event; no silent rewrite. |
| `sale_items` | `id uuid`, `sale_id uuid`, optional `product_id uuid`, name/SKU `text`, price/discount/line_total `numeric(19,2)`, `quantity numeric(19,0)` | FK sale; same business/product composite FK; whole quantity under D-012; positive line; immutable after sale. Index sale. |
| `inventory_movements` | `id uuid`, `business_id/product_id uuid`, `movement_type text`, `quantity_delta numeric(19,0)`, source type/id, reason `text`, actor UUID, timestamp `timestamptz` | Every stock change is a movement; no direct user assignment. Unique source/idempotency where appropriate; product/business composite FK. Retain append-only. |

`movement_type` includes `opening_balance`, `sale`, `void_reversal` and `manual_adjustment`. Opening balance and manual adjustment are explicit authorized commands, require a reason, and are never direct assignments. Sale-caused movements use a nullable `sale_id` plus a composite `(business_id, sale_id)` foreign key; other movement types use constrained source metadata and an allowlist rather than an unconstrained arbitrary source.

## Service billing records

| Table | Purpose and key columns | Integrity and lifecycle |
|---|---|---|
| `invoices` | `id uuid`, `business_id/client_id uuid`, invoice number/snapshots `text`, issue/due `date`, `issued_at timestamptz`, currency `char(3)`, subtotal/discount/total `numeric(19,2)`, status/version, idempotency key `text` | Unique invoice number per business; due >= issue; client same business; currency `INR`; totals derived from items; balance is derived from payments, not a mutable authoritative field. `draft -> issued -> partially_paid/paid`, and `issued -> voided` only with no payment history or after approved payment reversals. |
| `invoice_items` | `id uuid`, `invoice_id/service_id uuid`, service snapshot/name `text`, `quantity numeric(19,3)`, unit price/discount/line total `numeric(19,2)` | Same business through composite FK; quantity <= 3 decimals under D-012; immutable after issue. |
| `payments` | `id uuid`, `business_id/invoice_id uuid`, amount `numeric(19,2)`, `received_at timestamptz`, method/reference `text`, idempotency key `text`, status/actor | Amount > 0; invoice/business composite FK; sum posted payments <= invoice total unless approved overpayment policy; payment events append-only. Row lock invoice during insertion and balance check. |

## Later-phase AI, documents and conversations

| Table | Purpose and key columns | Integrity and lifecycle |
|---|---|---|
| `documents` | `id/business_id/uploader_id uuid`, storage key/name/type `text`, size `bigint`, checksum `text`, status, `processing_version integer NOT NULL DEFAULT 1`, extraction/embedding versions `text`, error code, purge verification fields, timestamps | Object key generated server-side (`CHECK (storage_key LIKE business_id::text || '/%')`). Business-shared; Owner/Admin upload/replace/delete, Member read/search. Only `ready` is searchable. Image-only PDF is `unsupported_scanned_pdf`. Delete sets `deletion_pending`, cancels `queued`/`retry_wait` jobs, then purges chunks/object (`DB chunks -> Storage delete -> complete_document_purge`); `deleted` follows application-managed verification. |
| `document_chunks` | `id/business_id/document_id uuid`, `processing_version int`, ordinal `integer`, text `text`, page/section metadata, `tsvector`, `embedding vector(N)`, model/version `text`, token estimate `integer` | Composite business/document FK; no chunk for non-ready document in retrieval; no direct client `SELECT`. Explicitly deleted in `complete_document_purge`. Index business/document/ordinal; GIN FTS; vector index choice deferred until measurements. |
| `conversations` | `id/business_id/owner_user_id uuid`, title `text`, status, timestamps `timestamptz` | Business-scoped conversation is strictly user-owned (`owner_user_id = auth.uid()`) via RLS; composite business/user membership FK. Archive; retention approval required. |
| `messages` | `id/business_id/conversation_id uuid`, role `text`, bounded content `text`, tool/evidence metadata `jsonb` (validated), timestamps | Composite `(business_id, conversation_id)` FK (ownership enforced via join to `conversations.owner_user_id = auth.uid()`); do not treat content as memory; retention and redaction required. |
| `memory_items` | `id/business_id/owner_user_id/supersedes_id uuid`, scope/category/status/provenance enums, content `text`, normalized key `text`, expires/review `timestamptz`, embedding `vector(N)`, model/version, `version int`, timestamps | CHECK: business scope => `owner_user_id IS NULL`; user scope => non-null owner with same business; `supersedes_id <> id` + partial unique `(business_id, supersedes_id)` + `category IN ('preference','terminology','decision','workflow_note')`. Delete (`204`) scrubs `content`/`normalized_key`/`embedding`/`embedding_model` to `NULL` (`status = 'deleted'`). |

| `attention_items` | `id/business_id/source_id uuid`, `source_type text` allowlist (`invoice`,`product`,`document`,`ai_budget`), kind, condition fingerprint, status, safe title/data reference, `version int`, first/last seen, dismissed/resolved timestamps, `dismissed_by` composite FK | Derived queue only; source record remains authoritative. Unique active `(business_id,kind,source_type,source_id,condition_fingerprint)`. Same-business source verified and deterministically auto-resolved via command hooks (`resolve_attention_items` on invoice payment/void, stock restock/adjustment, document reprocess/delete, AI budget reset/below 70%) via `SECURITY DEFINER` derivation. |
| `idempotency_records` | `id/business_id/actor_user_id uuid`, idempotency key, operation, request hash, status (`started`/`committed`/`expired`), safe result DTO, created/expires timestamps | Unique `(business_id,actor_user_id,operation,key)` (Phase 1A SQL authoritative, `202610240007_idempotency_retention.sql`). Same hash replays a safe result; different hash conflicts. |
| `document_jobs` | `id/business_id/document_id uuid`, job type/status, `target_processing_version int`, attempt count, next attempt, claimed worker ID, claim token hash, lease expiry, last safe error, correlation ID, timestamps | States: queued, processing, retry_wait, completed, failed, cancelled. Partial unique `(business_id, document_id, job_type) WHERE status IN ('queued','processing','retry_wait')`. Claimed via `FOR UPDATE SKIP LOCKED` by `bizpilot_worker_session` (256-bit CSPRNG `claim_token`, SHA-256 stored); 5-minute lease, max 5 attempts. |
| `ai_monthly_budgets` & `ai_usage_reservations` *(Stage 3 Proposed)* | `ai_monthly_budgets(id uuid, business_id, budget_month PK, cap_microusd, reserved_microusd, settled_microusd)`; `ai_usage_reservations(id PK, business_id, budget_month, idempotency_key uuid, operation, reserved_microusd, status, expires_at)` | Atomic spend reservation/settlement/release (`ai_monthly_budgets -> ai_usage_reservations` lock order; `settled_late` handles post-expiry responses without dropping cost) + `UNIQUE (business_id, operation, idempotency_key)` + `UNIQUE (business_id, id)` on `ai_monthly_budgets` for `attention_items`. |
| `ai_usage_events` *(Stage 3 Proposed)* | `id/business_id uuid`, `actor_user_id uuid` (nullable for `doc_embed`), `operation text`, `model text`, `tokens_in/out int`, `reserved_microusd/actual_provider_microusd/overrun_microusd bigint`, `usage_estimated/late_settlement boolean`, `created_at timestamptz` | Append-only unclamped spend/quota ledger for D-042/D-043; stores zero prompts, responses, or keys. |
| `worker_audit_events`, `worker_request_nonces`, `worker_rate_limits` & `worker_drain_locks` *(Stage 3 Proposed)* | `worker_audit_events(id, business_id, worker_id, job_id, action, object_type, object_id, outcome, safe_error_code, created_at)`; `worker_request_nonces(nonce PK, expires_at)`; `worker_rate_limits(bucket_key PK, window_start, request_count)`; `worker_drain_locks(lock_name PK, holder_id, expires_at)` | Append-only worker audit trail (composite FK to `document_jobs`), DB-backed HMAC nonce replay, `10 req/min` rate limit, and Supavisor-safe single-flight drain lock. |

## Relationships

```mermaid
erDiagram
  AUTH_USERS ||--o{ BUSINESS_MEMBERSHIPS : has
  BUSINESSES ||--o{ BUSINESS_MEMBERSHIPS : includes
  BUSINESSES ||--|| BUSINESS_SETTINGS : configures
  BUSINESSES ||--o{ BUSINESS_MODULES : enables
  BUSINESSES ||--o{ AUDIT_EVENTS : records
  BUSINESSES ||--o{ CONTACTS : owns
  BUSINESSES ||--o{ PRODUCTS : catalogs
  BUSINESSES ||--o{ SERVICES : catalogs
  BUSINESSES ||--o{ EXPENSES : records
  BUSINESSES ||--o{ SALES : records
  SALES ||--|{ SALE_ITEMS : contains
  PRODUCTS ||--o{ SALE_ITEMS : snapshots
  PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
  SALES ||--o{ INVENTORY_MOVEMENTS : causes
  BUSINESSES ||--o{ INVOICES : issues
  CONTACTS ||--o{ INVOICES : receives
  INVOICES ||--|{ INVOICE_ITEMS : contains
  SERVICES ||--o{ INVOICE_ITEMS : snapshots
  INVOICES ||--o{ PAYMENTS : receives
  BUSINESSES ||--o{ DOCUMENTS : stores
  DOCUMENTS ||--o{ DOCUMENT_CHUNKS : splits
  BUSINESSES ||--o{ CONVERSATIONS : owns
  CONVERSATIONS ||--o{ MESSAGES : contains
  BUSINESSES ||--o{ MEMORY_ITEMS : scopes
  AUTH_USERS ||--o{ MEMORY_ITEMS : may_own
  BUSINESSES ||--o{ ATTENTION_ITEMS : queues
  INVOICES ||--o{ ATTENTION_ITEMS : may_source
  PRODUCTS ||--o{ ATTENTION_ITEMS : may_source
  DOCUMENTS ||--o{ ATTENTION_ITEMS : may_source
  AI_MONTHLY_BUDGETS ||--o{ ATTENTION_ITEMS : may_source
  BUSINESSES ||--o{ IDEMPOTENCY_RECORDS : protects
  BUSINESSES ||--o{ DOCUMENT_JOBS : schedules
  DOCUMENTS ||--o{ DOCUMENT_JOBS : processes
  DOCUMENT_JOBS ||--o{ WORKER_AUDIT_EVENTS : audits
  BUSINESSES ||--o{ AI_MONTHLY_BUDGETS : budgets
  AI_MONTHLY_BUDGETS ||--o{ AI_USAGE_RESERVATIONS : reserves
  BUSINESSES ||--o{ AI_USAGE_EVENTS : meters
```

`AUTH_USERS` is provider-owned and shown for relationship clarity. It is not an application table. `WORKER_REQUEST_NONCES` is a system-wide non-tenant anti-replay table (`nonce PK, expires_at`) with no business relationship. Every cross-business relationship in implementation must use a composite tenant-safe foreign-key design or a database function that proves both sides share a business.

## Derived values and transaction semantics

- Sales/invoice line arithmetic: validate positive bounded quantities, non-negative bounded unit prices, and fixed line discount `0 <= discount <= quantity * unit_price`. Round each gross and net line amount to two decimals using one documented database rounding rule; sum rounded line totals to get the transaction total. Client totals are ignored. Persist product/service description, quantity, price and discount snapshots.
- Sales totals: sum immutable sale-item line totals in the database; report recorded sales, not collections. INR is the only accepted currency in the initial pilot.
- Invoice lifecycle: `draft -> issued -> partially_paid -> paid`; `issued -> paid` is allowed for a full first payment; `issued -> voided` only when no payments exist or after approved payment reversals. Draft updates are versioned. Issue assigns invoice number and `issued_at` transactionally.
- Invoice balance: `invoice.total - (sum(posted payments) - sum(posted reversals))`; return decimal strings and status derived from balance/due date. Do not store an independently editable balance.
- Stock: opening/projection is the sum of approved movement events or a transactionally maintained projection whose movement ledger remains authoritative. Sale insert, items, movements, projection update, idempotency and audit commit together. Insufficient stock rejects the sale. A sale void creates a compensating stock movement and never deletes history.
- Payments: positive amounts only; lock invoice; reject amount greater than remaining outstanding; record server `received_at`; payment reversals append a negative effect linked to the original and preserve both events. No physical payment deletion or overpayment in the initial pilot.
- Expenses: ordinary draft edits are versioned; posted expenses are corrected through a reversal/new event and never silently deleted. This is not formal profit. Profit is not shown until approved semantics include cost basis and corrections.
- Date filters: convert user-selected calendar dates using the stored business timezone into UTC instants; clients cannot override the business timezone. State whether a metric is event-date, due-date-as-of or current balance. Financial posted timestamps are server/database generated.
- Idempotency: `idempotency_records` is written in the same transaction as the command. Same business+actor+operation+key and same canonical fingerprint replays the original safe result; a different fingerprint conflicts.

## Index and migration plan

Start Phase 1A with indexes on core tenant+status/date, composite relationship keys and unique business-scoped identifiers. GIN document search, vector indexes and document-job indexes belong to the later RAG phase. Explain query plans with filters before adding approximate vector indexes. Phase 1A creates versioned migrations only after the O-01 owner approval packet is approved. Migration review includes lock behavior, grants, RLS enablement/force policy, rollback limits and synthetic cross-tenant tests. No migration is generated or applied in Phase 0.2.

## Planned read boundary

Authenticated clients may directly select only tenant-filtered safe views/projections through `bizpilot_api`, such as contacts, non-sensitive catalog fields, posted sale/invoice/payment summaries and dashboard DTOs. Cost/margin projections are Owner/Admin-only views. Phase 1A transactional tables and `idempotency_records` are not broad client tables. Later-phase `document_jobs`, raw chunks, raw memory vectors and internal helpers are not exposed until their later security design is approved. Controlled command functions are the only planned Phase 1A write boundary for financial, stock, permission and core business invariants.
