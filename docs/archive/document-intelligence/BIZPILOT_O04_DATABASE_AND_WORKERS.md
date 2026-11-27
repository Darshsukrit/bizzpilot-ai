# BIZPILOT AI — O-04 DATABASE AND WORKER INFRASTRUCTURE (PHASE 2)

**Date:** 2026-11-27  
**Migration:** [202611270004_o04_ws4_document_intelligence.sql](supabase/migrations/202611270004_o04_ws4_document_intelligence.sql) (forward-only; zero edits to Stage 1 / WS-1 / WS-2 / WS-3 migrations).

---

## 1. Schema Inventory (7 New `app_private` Tables)
1. `app_private.documents` — Tenant-owned document metadata (`storage_key` validated against `^[0-9a-f-]+/[0-9a-f-]+/v[0-9]+\.(pdf|txt)$`, `size_bytes BETWEEN 1 AND 10485760`, `mime_type IN ('application/pdf','text/plain')`, lifecycle `status`, `processing_version`, `purge_verified_at`). Zero binary payloads stored in PostgreSQL.
2. `app_private.document_chunks` — Versioned chunks (`ordinal BETWEEN 1 AND 200`, `tsv` generated `tsvector` + GIN index, `embedding vector(1536)`, `embedding_model`, `token_estimate`), composite FK `(business_id, document_id) -> documents(business_id, id)`.
3. `app_private.document_jobs` — Job queue (`ingest`, `reprocess`, `purge`), `attempt_count BETWEEN 0 AND 5`, partial unique index preventing duplicate active jobs, lease expiration, and `FOR UPDATE SKIP LOCKED` claiming.
4. `app_private.worker_audit_events` — Append-only worker audit log.
5. `app_private.worker_request_nonces` — DB-backed HMAC replay protection (`consume_worker_nonce`).
6. `app_private.worker_rate_limits` — DB-backed `10 req/min` rate limit (`check_worker_rate_limit`).
7. `app_private.worker_drain_locks` — Supavisor-safe single-flight drain lock (`acquire_drain_lock` / `release_drain_lock`).

## 2. Worker API (`POST /api/internal/worker/drain`)
- Implemented in [worker.ts](src/server/documents/worker.ts) and [route.ts](src/app/api/internal/worker/drain/route.ts).
- Rejects browser `Authorization` JWTs (`403 FORBIDDEN`), verifies HMAC-SHA256 signature with `<= 60s` clock skew and dual-key rotation (`BIZPILOT_WORKER_SECRET` + `BIZPILOT_WORKER_SECRET_PREVIOUS`), enforces DB rate limit (`429 RATE_LIMITED`), consumes single-use nonce (`401`), acquires drain lock (`409`), and claims jobs with CSPRNG 256-bit `claimToken` (`claim_document_job`).
