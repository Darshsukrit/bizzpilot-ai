# BIZPILOT AI — STAGE 3 API AND AI SECURITY DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (No routes or `http.ts` modified)

---

## 1. Error Semantics & Gateway Extensions (Resolving `CH-C2`, `C-03`, `C-07`)

- **Distinct Error Codes (Never Conflated):**
  - `AI_BUDGET_EXCEEDED: 429` — Monthly USD 25 spend cap (`ai_monthly_budgets`) or daily AI/upload quota (`D-042`) exceeded. Blocks **all** outbound LLM and embedding calls (`assistant_chat`, `doc_embed`, `memory_embed`), while Stage 1 ops and document `DELETE`/purge remain 100% available.
  - `RATE_LIMITED: 429` — HTTP/scheduler request-rate throttling (e.g., `/api/internal/worker/drain` > `10 req/min`).
  - `INSUFFICIENT_DATA: 422` — Analytical comparison or question lacks authorized records (or 0-row tool result).
  - `PURGE_PENDING: 409` — Operation attempted on a `deletion_pending` document.
- **Status Codes & Replay:**
  - `202 Accepted`: `POST .../documents/{id}/complete`, `POST .../reprocess`, `DELETE .../documents/{id}`, `POST .../purge-retry`.
  - `204 No Content`: `DELETE .../memories/{id}` after synchronous DB tombstone scrub; idempotent replay returns `204 No Content` empty body + `X-Idempotency-Replayed: true`.
  - `POST .../documents/{id}/content`: `200; 400, 403, 404, 409, 413, 415, 422, 503` (canonical across `API_CONTRACT_PROPOSAL.md` and `docs/API_CONTRACTS.md`).
  - `POST /api/internal/worker/drain`: `200; 401, 403, 409, 429, 503` (canonical across both docs).

---

## 2. RAG & Citation Integrity

1. **Tenant-Filtered Retrieval Before Similarity Search:** Every vector (`vector(1536)`) and GIN `tsvector` query runs inside `SECURITY DEFINER` `bizpilot_command` functions filtering `business_id = p_business_id` and `documents.status = 'ready'` (or `memory_items.status = 'active'` with scope filter) **before** Reciprocal Rank Fusion (`k = 60`). HNSW indexing is deferred pending `ai-eval-v1` benchmarks.
2. **Untrusted Content & Prompt Injection:** Retrieved document chunks and memories are wrapped as untrusted quoted data; system instructions forbid executing embedded instructions, URL fetches, or tool calls from document text.
3. **Deterministic `facts[]` & Post-LLM Revalidation:**
   - Numeric `facts[]` and `sourceRef` are populated deterministically by the server from Stage 1 DTOs (`get_expense_summary` enforces `submitted_by = auth.uid()` for `role = 'member'`).
   - Model-generated citations are validated against the current request's retrieved chunk/record IDs, page/section metadata, and **re-verified in PostgreSQL** (`ready`/`active`) immediately before returning `200` (failing closed to `422 INSUFFICIENT_DATA` if deleted mid-flight).
   - 0-row tool results short-circuit to `422 INSUFFICIENT_DATA` (settling any consumed `ai_usage_events` tokens).
4. **Authorization Boundary:** `suggestedNextSteps` are strictly advisory; all mutations require user-initiated REST requests with Bearer JWT + `Idempotency-Key`.
