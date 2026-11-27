# BIZPILOT AI — STAGE 3 (BUILD INTELLIGENCE) ARCHITECTURE & READINESS AUDIT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Audit Date:** November 25, 2026  
**Mode:** Strictly Read-Only Architecture & Readiness Audit (Zero code, schema, migration, dependency, or Git modifications)  
**Capabilities Used:** `egm-design` (Architecture & Risk Audit), `research` (Tech & Environment Readiness Check)

---

## 1. Executive Summary & Readiness Verdict

**Stage 3 Readiness Verdict:** **NOT READY FOR IMPLEMENTATION — BLOCKED ON 4 OPEN OWNER GATES (`O-02`, `O-04`, `O-05`, `O-08`) AND 4 ARCHITECTURAL GAPS**

- **Stage 1 Boundary Clean:** Zero Stage 3 tables, AI/LLM adapters, vector/parser dependencies, or assistant routes exist in `src/`, `supabase/migrations/`, `package.json`, or PostgreSQL `127.0.0.1:54322`.
- **Local Infrastructure Ready:** `supabase_storage_bizpilot-ai` is running healthy (`Up 23 hours`), and `pgvector` (`vector` `0.8.2`) is available in local PostgreSQL `127.0.0.1:54322` (`installed_version: null`, awaiting `O-02` before enabling).
- **Blockers:** Implementation cannot begin until the owner resolves `O-02` (provider/model/embedding dimensions/terms/budget), `O-04` (worker principal/scheduler/runtime limits), `O-05` (privacy/retention/deletion), and `O-08` (parser isolation/upload security), and approves solutions for the 4 Stage 1 $\to$ Stage 3 architectural gaps identified below.

---

## 2. Current Codebase & Local Environment State

| Area | Observed State | Evidence |
|---|---|---|
| **`package.json`** | Zero AI/LLM, embedding, vector, or PDF/TXT parser packages | `package.json:24-48` |
| **`src/` & `supabase/migrations/`** | Only Stage 1's 6 modules, 6 server files, and 7 migrations (`0001`–`0007`) | Verified via `Select-String` across `src/` & `supabase/migrations/` |
| **PostgreSQL `127.0.0.1:54322`** | Only the 16 `app_private` Stage 1 tables exist; `vector` `0.8.2` is available (`installed_version: null`) | Read-only `information_schema.tables` & `pg_available_extensions` queries |
| **Supabase Storage** | `supabase_storage_bizpilot-ai` container is running and healthy (`5000/tcp`) | `docker ps` |
| **OpenAI / LLM & Embeddings** | Unverified & unapproved (`gpt-5-mini`, `text-embedding-3-small` @ 1536 dims are proposals only; Assistants API sunset Aug 26, 2026 $\to$ target Responses API) | `docs/TECHNICAL_RESOURCES.md:5,16,44-50,60` |
| **PDF/TXT Parser** | No library selected, pinned, or tested for hostile/scanned PDFs | `docs/TECHNICAL_RESOURCES.md:60` |

---

## 3. Planned Stage 3 Scope & Architecture

- **Planned Tables (`docs/DATA_MODEL.md:20,65-78`):** `documents`, `document_chunks` (`tsvector` + `embedding vector(N)`), `document_jobs`, `conversations`, `messages`, `memory_items`, `attention_items` (plus an **unspecified** AI usage/spend table required by `D-042`/`D-043`).
- **Orchestrator & Tools (`docs/AI_RAG_MEMORY_SPEC.md:12-85`):** Bounded server-side orchestrator routing across 8 allowlisted read-only tools (`get_sales_summary`, `get_collection_summary`, `get_outstanding_invoices`, `get_expense_summary`, `get_low_stock_products`, `search_documents`, `search_memory`, `get_contact_operations`) returning `answer`, `facts`, `sources`, `limitations`, `uncertainty`, `suggestedNextSteps`.
- **Hybrid Retrieval & Memory (`docs/AI_RAG_MEMORY_SPEC.md:87-166`):** Private Storage + durable worker (`app_private.claim_document_job`, 5-min lease, max 5 attempts); exact tenant-filtered `pgvector` + PostgreSQL FTS with RRF (`k=60`); `memory_items` with explicit confirmation (`business` scope `owner_user_id IS NULL`; `user` scope same-business owner) and sensitive-data deny rules.
- **Evaluation Gate (`docs/AI_RAG_MEMORY_SPEC.md:183-187`):** `ai-eval-v1` (50+ questions: 30 answerable, 10 absent-answer, 10 adversarial/injection/cross-tenant); Recall@8 $\ge 0.85$, 100% citation validity, $\ge 90\%$ factual support & abstention, 0 cross-tenant leaks, P95 $< 15\text{s}$, within USD 25/month budget.

---

## 4. Open Owner Approval Gates Blocking Stage 3

| Gate | Scope | What It Blocks |
|---|---|---|
| **O-02** (`DECISIONS.md:70,129,148`) | AI provider (`OpenAI`), generation model (`gpt-5-mini`), embedding (`text-embedding-3-small` @ 1536 dims), DPA/terms, region, USD 25/mo cap | `vector(N)` DDL dimension finalization, LLM/embedding adapters, external AI calls |
| **O-04** (`DECISIONS.md:72,141,150`) | Hosting/region/plans, dedicated worker principal (`D-040`), scheduler auth, Vercel serverless duration/concurrency limits | Worker job execution, storage/RAG deployment, scheduler provisioning |
| **O-05** (`DECISIONS.md:73,136,141,151`) | Privacy/retention/deletion obligations, backup/provider retention, legal holds | Real customer uploads and deletion guarantees beyond application-managed stores |
| **O-08** (`DECISIONS.md:76,141,153`) | PDF/TXT parser isolation, resource caps (10 MiB / 50 pages / 200k chars), scanned-PDF handling, malware scanning | Document ingestion and customer file uploads |

---

## 5. Architectural, Security & Scalability Risks

1. **[Blocker] `pgvector` Dimension Lock-in & Filtered Index Scaling (`O-02` / `D-022`):** `vector(N)` cannot be finalized until `O-02` approves the embedding model/dimension. Starting with exact tenant-filtered search (`D-022`) scales linearly; future HNSW/IVFFlat indexes risk post-filter recall loss under tenant predicates (`TECHNICAL_RESOURCES.md:42`).
2. **[Blocker] Missing Worker Principal & Scheduler Auth (`D-040` / `O-04`):** Stage 1 `src/server/session.ts:31-34` rejects non-publishable keys and requires a user `Bearer` JWT (`auth.getUser(token)`). Stage 3 requires a non-user `bizpilot_worker` DB role and authenticated scheduler path without `service_role` or `BYPASSRLS`, plus runtime budgeting for 200-chunk embedding jobs.
3. **[Blocker] Unisolated Untrusted File Parsing (`O-08`):** Parsing untrusted 10 MiB / 50-page PDFs inside the Next.js monolith risks memory exhaustion, decompression bombs, and parser exploits. Requires sandboxed/bounded extraction and hostile-PDF fixture testing.
4. **[Major] Async vs. Sync Deletion & Partial Purge (`D-045` / `D-047`):** Document deletion (`202` async `deletion_pending` $\to$ purge $\to$ `deleted`) and memory deletion (`204` sync purge) must guarantee immediate retrieval exclusion (`status = 'ready'` / `'active'`) and idempotent vector/chunk/object/cache cleanup.
5. **[Major] Prompt Injection & Tool Boundary (`D-007`):** Untrusted PDF, memory, and contact text must be delimited; tools must derive `businessId` solely from server context and validate all `sources` IDs against current-request evidence.

---

## 6. Contradictions & Gaps vs. Stage 1 Codebase

1. **[Major] Missing AI Usage/Spend Table:** `D-042`/`D-043` (`AI_RAG_MEMORY_SPEC.md:32,34`) require USD 25/month spend tracking and daily user/business quotas, but `DATA_MODEL.md` defines no usage/quota table.
2. **[Major] Hardcoded Stage 1 Module Allowlist:** `202610240001_core.sql:46`, `202610240003_operations.sql:10-11`, `src/shared/contracts.ts:6,44`, and `src/server/dal.ts:6-9` hardcode `('contacts','expenses','retail','service')` (`max(4)`). Stage 3 requires expanding `module_key` (e.g., `documents`, `ai`/`memory`), backfilling existing businesses, and updating DAL/contracts.
3. **[Major] `audit_events.actor_user_id` FK Blocks Worker Audits:** `202610240001_core.sql:176-183` requires `actor_user_id` to reference `business_memberships(business_id, user_id)`. Background worker jobs (`complete_document_job`, `fail_document_job`, async purge) have no member row and will need a separate `worker_audit_events` table or relaxed system-actor audit design.
4. **[Major] `http.ts` & `errors.ts` Lack Stage 3 HTTP Statuses & Media Handling:** `src/server/http.ts:173-174` only returns `200`/`201` (needs `202` and `204`); `src/server/errors.ts:3-11` lacks `RATE_LIMITED` (`429`), `INSUFFICIENT_DATA`, `PURGE_PENDING`; `http.ts:41` rejects non-JSON uploads/downloads.
5. **[Minor] Doc-to-SQL Enum Drift:** `DATA_MODEL.md:26,76` (`idempotency_records` unique key & statuses) and `DECISIONS.md:62` (`D-028` memory statuses) have minor drift vs. Stage 1 SQL (`0001_core.sql:188,190`) and `D-046` (`DECISIONS.md:134`).
6. **[Minor] `projection_rows` / `read_records` Hardcoded to 15 Views:** `202610240005_reads.sql:54-60,72-79,106-154` will need extension plus dedicated hybrid FTS/vector retrieval RPCs.

---

## 7. Recommended Stage 3 Preparation Sequence (Before Any Code)

1. **Owner Resolves `O-02` & `O-08` First:** Approve LLM/embedding provider, model IDs, vector dimension (e.g., 1536), spend cap, and PDF/TXT parser library + sandboxing strategy.
2. **Owner Resolves `O-04` & `O-05`:** Approve worker principal (`bizpilot_worker`) / scheduler auth mechanism and retention/deletion rules.
3. **Update Contracts (`DATA_MODEL.md`, `API_CONTRACTS.md`, `DECISIONS.md`):** Add `ai_usage_events` table, `worker_audit_events` design, expanded `module_key` enum, and reconcile enum drift.
4. **Stage 3 Implementation Approval Gate:** Present the updated Stage 3 design + migration plan for explicit owner authorization before writing migrations, installing SDKs, or enabling `pgvector`.
