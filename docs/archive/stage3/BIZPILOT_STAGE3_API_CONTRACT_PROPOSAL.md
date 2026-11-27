# BIZPILOT AI — STAGE 3 API CONTRACT PROPOSAL

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** DESIGN PROPOSAL ONLY (No route or `http.ts` edits made)

---

## 1. Gateway, Cache & Error Envelope Extensions

### 1.1 HTTP Status Codes & Cache Policy
Stage 1 `http.ts:173-174` returns only `200` and `201`. Stage 3 adds:
- **`202 Accepted`:** Returned by `POST .../documents/{documentId}/complete`, `POST .../documents/{documentId}/reprocess`, `DELETE .../documents/{documentId}`, and `POST .../documents/{documentId}/purge-retry` with `{ data: { id, status, statusUrl }, replayed, requestId }`. Guarantees immediate retrieval exclusion (`status = 'deletion_pending'`) for `DELETE` and enqueued async purge.
- **`204 No Content`:** Returned by `DELETE .../memories/{memoryId}` with an empty body **only** after synchronous PostgreSQL tombstone commit (`status = 'deleted'`, `content/normalized_key/embedding/embedding_model = NULL`).
  - **No Cross-Request Cache:** Cross-request caching of `document_chunks` and `memory_items` is **prohibited** (`Cache-Control: no-store`, direct DB reads per request), so `204` does not rely on multi-instance cache invalidation.
  - **Idempotency Replay for `204`:** Repeating `DELETE .../memories/{id}` with the same `Idempotency-Key` replays `204 No Content` with an empty body and `X-Idempotency-Replayed: true` (superseding `200` JSON replay for `204` endpoints).
  - **Scope of `202`/`204` Guarantees:** Applies strictly to live application tables, vectors, and private Storage objects. Provider-managed DB WAL/backups (7–30 days), external AI vendor abuse logs (30d OpenAI / 55d Gemini), and prior `messages` transcripts are governed by `O-05` retention policy.

### 1.2 New Error Codes (`src/server/errors.ts` Extensions)
- `AI_BUDGET_EXCEEDED: 429` — Monthly USD 25/month atomic AI spend cap (`ai_monthly_budgets`) or daily AI/upload quota (`D-042`) exceeded (blocks **all** outbound LLM and embedding calls).
- `RATE_LIMITED: 429` — HTTP/scheduler request-rate throttling (e.g., `/api/internal/worker/drain` > `10 req/min`).
- `INSUFFICIENT_DATA: 422` — Requested analytical comparison or question lacks sufficient authorized records (or 0-row tool result).
- `PURGE_PENDING: 409` — Operation attempted on a document currently in `deletion_pending` state.

---

## 2. Binary Upload / Download & Internal Worker Boundaries

- **Binary Upload/Download:** Dedicated Next.js Route Handler outside `http.ts` enforcing Bearer JWT + `resolveContext` + `Owner/Admin` + `10 MiB` streaming cap + magic-byte inspection (`%PDF-` / UTF-8) + `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.
- **Internal Worker (`POST /api/internal/worker/drain`):** Authenticated via HMAC-SHA256 over `METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + NONCE + "\n" + BODY_SHA256` (`<= 60s` skew, DB `app_private.check_worker_rate_limit('worker_drain', 10, 60)` $\to$ `429 RATE_LIMITED`, atomic DB `app_private.consume_worker_nonce(p_nonce, 120)` via `bizpilot_drain_session`, dual-key rotation `BIZPILOT_WORKER_SECRET` + `BIZPILOT_WORKER_SECRET_PREVIOUS`, Supavisor-safe DB `worker_drain_locks`). Never accepts browser JWTs. Browser uploads/downloads (`POST .../content`) use the authenticated user's JWT; background worker Storage access uses a dedicated secret-managed Storage service principal (`bizpilot_storage_worker`, `SELECT`/`DELETE` only, DB-derived `storage_key`); the isolated PDF parser container never receives Storage credentials or network egress.

---

## 3. Stage 3 Route Contracts

| Method | Path | Role / Module | Contract & Semantics | Statuses |
|---|---|---|---|---|
| `POST` | `/api/businesses/{businessId}/documents/upload-intent` | Owner/Admin / `documents` | Quota + metadata check; creates `upload_pending` doc | `201`, `400`, `403`, `413`, `415`, `429` |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/complete` | Owner/Admin / `documents` | Verifies Storage object; enqueues `ingest` job | `202`, `403`, `404`, `409` |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/content` | Owner/Admin / `documents` | Dedicated binary upload route (`<= 10 MiB`, magic-byte check, `nosniff`, user JWT) | `200`, `400`, `403`, `404`, `409`, `413`, `415`, `422`, `503` |
| `GET` | `/api/businesses/{businessId}/documents`, `.../{documentId}`, `.../{documentId}/status`, & `.../jobs/{jobId}` | Member+ / `documents` | Paginated metadata/status/safe job state; no raw chunk text | `200`, `403`, `404` |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/reprocess` | Owner/Admin / `documents` | Increments `processing_version`; cancels active `ingest`/`reprocess`; enqueues new job | `202`, `403`, `404`, `409` |
| `DELETE` | `/api/businesses/{businessId}/documents/{documentId}` | Owner/Admin / `documents` | Sets `deletion_pending` (immediate search exclusion) + cancels `queued` & `retry_wait` jobs + enqueues `purge` (DB chunks $\to$ Storage delete treating `404` as success $\to$ `complete_document_purge`) | `202`, `403`, `404`, `409` (`PURGE_PENDING`) |
| `POST` | `/api/businesses/{businessId}/documents/{documentId}/purge-retry` | Owner/Admin / `documents` | Re-enqueues `purge` job when `status = 'deletion_failed'` | `202`, `403`, `404`, `409` |
| `POST` | `/api/businesses/{businessId}/documents/search` | Member+ / `documents` | `{query 1..2000, topK 1..8}`; `ready`-only hybrid RRF (`no-store`) | `200`, `400`, `403`, `503` |
| `GET/POST` | `/api/businesses/{businessId}/memories` | Member+ (user own); Owner/Admin (business) | Scope/provenance/status validated; sensitive-pattern deny; `429` at monthly cap | `200`/`201`, `400`, `403`, `422`, `429` |
| `GET/PATCH` | `/api/businesses/{businessId}/memories/{memoryId}` | Scope owner or Owner/Admin | Authorized read or versioned content/expiry patch | `200`, `403`, `404`, `409`, `422` |
| `POST` | `/api/businesses/{businessId}/memories/{memoryId}/confirm` | Owner/Admin (business) / owner (user) | `{expectedVersion}` transitions `pending_confirmation -> active` | `200`, `403`, `404`, `409` |
| `POST` | `/api/businesses/{businessId}/memories/{memoryId}/supersede` | Scope owner or Owner/Admin | Locks target `FOR UPDATE`, verifies matching `(scope, owner_user_id)` & `status = 'active'`, creates replacement | `201`, `403`, `404`, `409` |
| `DELETE` | `/api/businesses/{businessId}/memories/{memoryId}` | Scope owner or Owner/Admin | Synchronous DB tombstone scrub (`content/normalized_key/embedding = NULL`) | `204`, `403`, `404`, `409`, `503` |
| `POST` | `/api/businesses/{businessId}/assistant/questions` | Member+ / `ai` | `{question 1..8000, conversationId?}` $\to$ structured DTO + validated `sources` & `facts` | `200`, `400`, `403`, `422` (`INSUFFICIENT_DATA`), `429`, `503` |
| `GET/POST` | `/api/businesses/{businessId}/conversations` & `.../{id}/messages` | Conversation owner | Private conversation history; never auto-promoted to memory | `200`/`201`, `400`, `403`, `404` |
| `GET/POST` | `/api/businesses/{businessId}/attention` & `.../{id}/dismiss` | Member+ | Derived attention queue + versioned audited dismissal | `200`, `400`, `403`, `404`, `409` |
| `POST` | `/api/internal/worker/drain` | Scheduler (HMAC + timestamp/nonce + rotation) | Internal only; never accepts browser JWTs; DB rate-limited & locked | `200`, `401`, `403`, `409`, `429`, `503` |

---

## 4. Assistant Authorization, Provenance & Post-LLM Revalidation

1. **Deterministic `facts[]` & `sourceRef`:** `facts[]` numeric values, units, periods, and `sourceRef` are populated deterministically by the server from Stage 1 DTOs/tools (never LLM arithmetic), and `get_expense_summary` restricts `role = 'member'` to `submitted_by = auth.uid()`.
2. **0-Row Short-Circuit & Module Gating:** If the entire question targets a disabled module, return `403 MODULE_DISABLED`; if mixed, never invoke the disabled tool and add a generic `limitations[]` entry. If all selected tools return 0 rows, short-circuit to `422 INSUFFICIENT_DATA` (settling any consumed `ai_usage_events` tokens) so prior `messages` history cannot leak as current fact.
3. **Post-LLM Deletion Revalidation:** Immediately before returning `200`, the orchestrator re-verifies in PostgreSQL that every cited document is still `status = 'ready'` and every cited memory is still `status = 'active'` (failing closed to `422 INSUFFICIENT_DATA` if deleted mid-flight).
4. **Advisory Only:** `suggestedNextSteps` cannot claim or execute mutations; memory confirmation, attention dismissal, and document deletion require explicit user-initiated REST calls with Bearer JWT + `Idempotency-Key`.
