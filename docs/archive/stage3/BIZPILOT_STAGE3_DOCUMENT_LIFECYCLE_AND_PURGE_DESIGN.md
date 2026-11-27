# BIZPILOT AI — STAGE 3 DOCUMENT LIFECYCLE AND PURGE DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (`O-04`, `O-05`, `O-08`)

---

## 1. Complete Document & Job State Machines

- **Document States:** `upload_pending` $\to$ `processing` $\to$ `ready` | `processing_failed` | `unsupported_scanned_pdf` $\to$ `deletion_pending` $\to$ `deleted` | `deletion_failed`.
- **Job States:** `queued` $\to$ `processing` (claimed with 5-minute lease) $\to$ `completed` | `retry_wait` (max 5 attempts) | `failed` | `cancelled`.

---

## 2. Canonical Worker RPC Signatures (`p_claim_token text` Everywhere — Resolving `CH-D4` & `C-02`)

1. `app_private.claim_document_job(p_worker_id text, p_lease_seconds integer default 300)` — `FOR UPDATE SKIP LOCKED` on `queued`/`retry_wait`/expired-lease `processing` jobs; generates 256-bit CSPRNG `claim_token`, stores SHA-256 `claim_token_hash`, returns raw `claim_token` once + DB-bound `business_id`, `document_id`, `storage_key`, `target_processing_version`.
2. `app_private.renew_document_job(p_job_id uuid, p_claim_token text, p_lease_seconds integer default 300)` — Verifies `claim_token_hash` and `lease_expires_at > now()` under `FOR UPDATE`.
3. `app_private.complete_document_job(p_job_id uuid, p_claim_token text, p_processing_version integer, p_chunks jsonb, p_model text, p_dims integer)` — Locks `document_jobs` and `documents` `FOR UPDATE`; verifies active lease, `p_processing_version = documents.processing_version`, and `documents.status = 'processing'` (rejecting `deletion_pending`/`deleted`/superseded jobs); replaces chunks and marks `ready`.
4. `app_private.fail_document_job(p_job_id uuid, p_claim_token text, p_safe_error text, p_retryable boolean)` — Verifies active lease under `FOR UPDATE`; transitions to `retry_wait` or terminal `failed`.
5. `app_private.complete_document_purge(p_job_id uuid, p_claim_token text)` — Derives `business_id` and `document_id` **solely** from the locked `document_jobs` row (`job_type = 'purge'`), explicitly deletes `document_chunks`, and sets `documents.status = 'deleted'`, `purge_verified_at = now()`.

---

## 3. Deletion Semantics & Resurrection Prevention

1. **Immediate Retrieval Exclusion (`202 Accepted`):** `DELETE .../documents/{documentId}` synchronously sets `documents.status = 'deletion_pending'`, cancels `queued` & `retry_wait` jobs, and enqueues a `purge` job. Reprocessing (`POST .../reprocess`) rejects `deletion_pending`, `deletion_failed`, and `deleted` with `409 PURGE_PENDING` / `404`.
2. **No Cross-Request Caching:** `document_chunks` and `memory_items` use `Cache-Control: no-store` direct DB reads; post-LLM validator re-checks DB `ready`/`active` status before returning `200`.
3. **Physical Purge Order:** (1) Delete `document_chunks` in DB, (2) Delete Storage object (treating Storage `404` as idempotent success), (3) Call `complete_document_purge`. Failures transition to `deletion_failed` (retryable via `POST .../purge-retry`).
4. **Honest Scope:** `202` guarantees immediate retrieval exclusion; `deleted` guarantees live DB chunks/metadata and active Storage object are purged. Provider backups/WAL (7–30d) and external AI vendor logs (30d/55d) are governed by `O-05`.

---

## 4. Parser Isolation (`O-08`)

- Node `worker_threads` and in-process Vercel Serverless PDF parsing (`O-04` Option B) are **prohibited** as production security boundaries.
- Production parser runs in a separate OS container/microVM: `memory.max = 256MiB`, CPU quota, `30s` `SIGKILL` timeout, `read_only: true` root FS, **zero network egress**, **zero DB/Storage/AI secrets**.
- Hard caps (`D-042`): `10 MiB`, `%PDF-`/UTF-8 magic bytes, `50` pages, `200,000` chars, `200` chunks (`800` tokens, `120` overlap), `< 50` non-whitespace chars $\to$ `unsupported_scanned_pdf`.
