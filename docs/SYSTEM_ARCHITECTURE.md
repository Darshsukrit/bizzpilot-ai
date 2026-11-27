# System architecture

## Boundary and deployment model

BizPilot AI is a modular monolith: one Next.js App Router codebase with thin React UI, server-side entry points, public module services, and a PostgreSQL/Supabase data layer. Vercel hosts the web application and scheduled/worker entry points subject to plan limits; Supabase provides Auth, PostgreSQL with RLS, private Storage and `pgvector`. These are target hosting boundaries, not configured infrastructure.

The browser never receives privileged credentials, direct model keys, arbitrary SQL capability, or unfiltered tenant identifiers. Every protected Server Action, Route Handler, file operation, retrieval call and worker input resolves an authenticated principal and authorized business context.

## Layers and responsibilities

| Layer | Responsibility | Must not do |
|---|---|---|
| UI | Navigation, forms, accessible states, date/number display, confirmation | Decide authorization, calculate authoritative money, call third-party AI directly |
| Entry points | Authenticate, parse Zod input, call public service, map error union to DTO/status | Embed repository queries or trust client workspace/role/module claims |
| Authorization/DAL | Resolve membership, role, enabled module, tenant-scoped IDs and storage paths | Rely on hidden UI or model instructions |
| Public modules | Business rules, transaction orchestration and stable read/write interfaces | Import another module's repositories/internal tables |
| Database | Constraints, RLS, grants, command functions, durable source of truth, transactions | Assume application validation is the only defense |
| AI orchestration | Route bounded questions, call allowlisted reads, assemble evidence, validate citations | Generate arbitrary SQL, mutate business data, fetch network resources |
| Document worker | Validate, store, extract, chunk, embed, index, retry and exclude incomplete docs | Make incomplete or unauthorized content searchable |
| Audit/operations | Record safe event metadata, job state and failures | Log secrets, document text, complete prompts or raw sensitive results |

## Database schema and write boundary

The planned exposed database API schema is `bizpilot_api`. It contains only approved safe read projections and named command functions. The planned private schema is `app_private`; it contains implementation helpers, idempotency internals, worker claim/renew/complete/fail functions and restricted projections. Internal helpers are not exposed through the application API by default.

Normal authenticated clients may read only tenant-filtered safe projections. They do not receive unrestricted transactional table INSERT/UPDATE/DELETE. Atomic financial, stock, document, memory and permission operations call the catalogue in `SECURITY_MODEL.md`. Function execution rights are explicitly granted to the required application role, `PUBLIC` execute is revoked, and any `SECURITY DEFINER` function uses a dedicated non-login owner without superuser or `BYPASSRLS`, fixed `search_path`, schema-qualified references and trusted `auth.uid()`/membership checks.

## Module boundaries

Modules are public interfaces, not folders with unrestricted imports. Workspace/configuration owns business settings/modules. Contacts is shared by customers, suppliers and clients. Catalog exposes products/services. Retail owns sales and inventory commands. Billing owns invoices/payments. Expenses owns expenses. Analytics reads approved interfaces and labels metrics. Documents owns file lifecycle and search. Memory owns candidate/approval/lifecycle. AI owns routing and response validation. Notifications owns attention items, not external sends.

Analytics and AI do not write base transactions. AI recommendations do not become mutations. A future write-capable tool must call the existing command interface with confirmation and the same transaction/security rules.

## Request and data flow

1. UI sends a request to a protected Server Action or Route Handler.
2. Entry point authenticates the session and validates bounded input with Zod.
3. DAL resolves the active workspace from server context and checks membership, role, module and record ownership. A client-supplied business ID is only a lookup hint.
4. Public module service performs deterministic rules. Financial/stock workflows use one database transaction, locks and idempotency where needed.
5. Database constraints and RLS/functions defend the invariant again.
6. Result is mapped to a minimal typed DTO. Errors do not leak cross-tenant existence or secrets.
7. Audit metadata records the approved event after or within the same command transaction as appropriate.

### High-level architecture

```mermaid
flowchart LR
  U[Owner or member browser] --> UI[Next.js React UI]
  UI --> EP[Server Actions / Route Handlers]
  EP --> AUTH[Supabase Auth session]
  EP --> DAL[Authenticated DAL + authorization]
  DAL --> MOD[Public module services]
  MOD --> DB[(Supabase PostgreSQL + RLS + pgvector + FTS)]
  MOD --> ST[(Private Supabase Storage)]
  EP --> AI[Server AI orchestrator]
  AI --> DAL
  AI --> TOOLS[Allowlisted read tools]
  TOOLS --> MOD
  AI --> RET[Permission-filtered hybrid retrieval]
  RET --> DB
  AI --> LLM[One approved server-side LLM adapter]
  SCHED[Authenticated scheduler] --> CLAIM[Worker claim function]
  CLAIM --> WORK[Bounded document worker]
  WORK --> DB
  WORK --> ST
  WORK --> EMB[Versioned embedding adapter]
  EMB --> DB
  VERCEL[Vercel target] -. hosts .-> UI
  SUPA[Supabase target] -. provides .-> AUTH
  SUPA -. provides .-> DB
  SUPA -. provides .-> ST
```

### Retail sale and stock

```mermaid
sequenceDiagram
  actor User
  participant API as Sales command
  participant DAL as Auth/DAL
  participant DB as PostgreSQL transaction
  participant Audit as Audit events
  User->>API: Submit sale + idempotency key
  API->>DAL: Authenticate, role, module, business scope
  DAL->>DB: Lock products; validate lines and availability
  DB->>DB: Insert sale snapshot + sale items
  DB->>DB: Insert negative inventory movements
  DB->>DB: Update product stock projection
  DB->>Audit: Record sale outcome in same commit
  DB-->>API: Committed sale DTO
  API-->>User: Receipt/status
```

### Service invoice and payment

```mermaid
sequenceDiagram
  actor User
  participant API as Billing command
  participant DAL as Auth/DAL
  participant DB as PostgreSQL transaction
  User->>API: Issue invoice or record payment
  API->>DAL: Authenticate and authorize workspace/module
  DAL->>DB: Validate snapshot, currency, amount, idempotency
  DB->>DB: Insert immutable invoice/items or payment event
  DB->>DB: Derive paid and outstanding sums
  DB->>DB: Create/resolve overdue attention item
  DB-->>API: DTO with decimal-string amounts
  API-->>User: Updated status
```

## Scalability and operational rationale

Start with PostgreSQL because tenant-filtered relational transactions, full-text search and pgvector share one authorization boundary. Avoid a graph/vector database, Redis, microservices and Kubernetes until measured needs justify their operational cost. A bounded worker and durable job records make document processing retryable without introducing a second application.

Measure filtered vector recall/latency, document volume, job duration, request rate, AI spend and database lock contention using synthetic fixtures. Introduce approximate vector indexes, a queue service or service split only after thresholds, failure modes and ownership are documented. Vercel/Supabase limits, runtime duration, region and plan compatibility remain unverified approval items.

## Hosting and environment rules

Development, test and production must have separate credentials and data. Secrets are injected through an approved secret manager or hosting environment, never committed. Production connections require explicit authorization. Database migrations run through reviewed versioned files; no dashboard-only drift. Storage buckets are private; download URLs are short-lived and generated only after authorization.

### Worker boundary

The document worker is a separate execution identity within the modular monolith, not a browser user and not an unrestricted Supabase service-role shortcut. An authenticated scheduler invokes the worker; the worker claims queued jobs through `app_private.claim_document_job`, which derives `business_id` and `document_id` from database state and returns a random lease token only to the worker. The worker can renew, complete or fail only with the matching lease hash. It cannot read arbitrary business tables, mutate financial data, or choose a tenant by request payload. Five-minute leases, five attempts and bounded backoff are the initial proposed values. Expired claims are reclaimable; exhausted jobs become visible as `failed` for authorized retry.

## Required boundaries before implementation

- Confirm exact runtime/package versions and provider choice in `DECISIONS.md`.
- Implement workspace creation as a safe transaction that creates owner membership/settings/modules and cannot accept a forged owner.
- Review grants before RLS. Normal users must not receive broad table DML if command functions are the write boundary.
- Define worker identity and job claim/retry semantics before document ingestion.
- Keep all time instants timezone-aware; use workspace timezone only for presentation and period boundaries.
- Keep implementation status separate from this architecture. Diagrams describe target behavior only.

## Phase 1A versus later implementation

Phase 1A implements only the core business/security foundation: identity, memberships, settings/modules, contacts, catalog, expenses, retail sales and stock, invoices/payments, audit, idempotency, RLS, grants, safe projections, command functions and authorization tests. The document worker, private document storage operations, document jobs, embeddings, RAG retrieval, conversations, persistent memory, AI orchestration, frontend dashboards and deployment remain later-phase architecture. Their presence in the target diagrams does not authorize implementation in Phase 1A.
