# BIZPILOT AI — STAGE 3 FINAL ACCEPTANCE MATRIX

**Date:** 2026-11-27  
**Final Verdict:** **STAGE 3 ACCEPTED WITH WS-4 / O-04 DEFERRED**

---

## 1. Workstream Acceptance Summary

| Workstream | Scope | Status | Primary Evidence |
|---|---|---|---|
| **Stage 1 (Core Platform)** | 16 core tables, RBAC, RLS, exact INR BigInt money math, retail/service/expenses/contacts/audit/idempotency, core UI | **ACCEPTED** | `tests/unit/*.test.ts` (**32/32 PASS**), `tests/integration/authenticated-workflows.test.ts` (**15/15 PASS**), Stage 1 core fingerprint preserved |
| **WS-1 (Intelligence Foundation)** | 7 intelligence/AI tables (`ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `conversations`, `messages`, `memory_items`, `attention_items`), `pgvector(1536)`, `FORCE RLS`, atomic budget RPCs | **ACCEPTED** | `tests/integration/ws1-database-foundation.test.ts` (**9/9 PASS**) |
| **WS-2 (AI Budget & OpenAI Adapters)** | `gpt-5-mini` Responses API & `text-embedding-3-small` adapters, reservation/settlement/timeout-liability accounting, `GET /api/businesses/:businessId/ai/budget` | **ACCEPTED** | `tests/integration/ws2-ai-adapters.test.ts` (**27/27 PASS**, deterministic mocks for provider HTTP) |
| **WS-3 (Conversations, Memory, Attention & Grounded Assistant)** | Gateway `DELETE`/`204`/replay headers, private conversations/messages, memory lifecycle (hybrid FTS+vector RRF `k=60`, confirm, supersede, `204` tombstone scrub), attention queue RBAC, grounded assistant + 7 allowlisted tools + 50-case `ai-eval-v1` | **ACCEPTED** | `tests/integration/ws3-assistant-memory.test.ts` (**6/6 subtests + 50/50 `ai-eval-v1` PASS**, deterministic mock `AiProvider`) |
| **WS-4 (Document Parser & Ingestion)** | `unpdf` isolated `O-08` Option A runtime, chunking, `documents`/`document_chunks`/`document_jobs`, Storage, `/api/internal/worker/drain`, `search_documents` RAG | **DEFERRED / NOT IMPLEMENTED / BLOCKED** | Excluded per Option 2 closure and open `O-04` gate; `check-workspace.mjs` confirms **0** `O-04` tables/roles and **0** `unpdf` dependency |
| **Stage 2 (Dashboards & Assistant UI)** | Analytics charts, Assistant/Memory/Attention frontend pages | **DEFERRED / NOT AUTHORIZED** | Excluded from Stage 3 scope |

---

## 2. Detailed Stage 3 Requirement Traceability

| Requirement | Status | Implementation Artifact(s) | Verification Evidence |
|---|---|---|---|
| **S3-01: 7 Intelligence Tables + `pgvector(1536)` + `FORCE RLS`** | **ACCEPTED** | `supabase/migrations/202611260001_ws1_intelligence_foundation.sql`, `202611260002_ws1_remediation.sql` | `ws1-database-foundation.test.ts` (9/9 PASS); `check:workspace` = 23 total tables |
| **S3-02: Atomic Monthly AI Budget ($25 Cap, Unclamped Overrun, Timeout Liability)** | **ACCEPTED** | `202611270001_ws2_remediation.sql`, `202611270002_ws2_timeout_liability.sql`, `src/server/ai/budget-engine.ts` | `ws2-ai-adapters.test.ts` (Tests 1–18, 22–25, 27 PASS) |
| **S3-03: OpenAI Responses & Embeddings Adapters (Incomplete/Failed/Empty Guards)** | **ACCEPTED** (Mocked HTTP) | `src/server/ai/openai-adapter.ts`, `src/server/ai/pricing.ts` | `ws2-ai-adapters.test.ts` (Tests 19–21, 26 PASS); live OpenAI key calls **UNVERIFIED** |
| **S3-04: Gateway `DELETE`, `204`, `X-Idempotency-Replayed`, `422`/`429`/`409` Errors** | **ACCEPTED** | `src/shared/contracts.ts`, `src/server/errors.ts`, `src/server/http.ts`, `src/app/api/[...segments]/route.ts` | `ws3-assistant-memory.test.ts` (Tests 1–3 PASS) |
| **S3-05: Private Conversations & Immutable Messages** | **ACCEPTED** | `202611270003_ws3_assistant_and_memory.sql`, `src/modules/ai/public.ts` | `ws3-assistant-memory.test.ts` (Test 2 PASS — Member A/B/Owner isolation verified) |
| **S3-06: Memory Lifecycle (Scope, Confirm, Hybrid RRF `k=60`, Supersede, `204` Scrub)** | **ACCEPTED** | `202611270003_ws3_assistant_and_memory.sql`, `src/server/ai/memory-guard.ts`, `src/app/api/businesses/[businessId]/memories/**` | `ws3-assistant-memory.test.ts` (Test 3 PASS — sensitive rejection, supersede chain, tombstone scrub) |
| **S3-07: Attention Queue Read, Dismiss & Resolve Permissions** | **ACCEPTED** | `202611270003_ws3_assistant_and_memory.sql`, `src/modules/ai/public.ts`, `src/server/dal.ts` | `ws3-assistant-memory.test.ts` (Test 4 PASS — Member `403`, category filtering, Owner dismiss/resolve) |
| **S3-08: Grounded Assistant (7 Tools, Citations, Post-LLM Revalidation, Abstention, Injection Guard)** | **ACCEPTED** (Mocked LLM/Emb) | `src/server/ai/tools.ts`, `src/server/ai/assistant.ts`, `src/app/api/businesses/[businessId]/assistant/questions/route.ts` | `ws3-assistant-memory.test.ts` (Test 5 + Test 6 `ai-eval-v1` 50/50 PASS) |
| **S3-09: Document Ingestion, Isolated Parser (`unpdf`) & `search_documents` RAG** | **DEFERRED / BLOCKED** | None (intentionally excluded) | Blocked by `O-04` and excluded per Option 2 authorization; `assistant.ts` discloses `O-04` unavailability in `limitations[]` |
