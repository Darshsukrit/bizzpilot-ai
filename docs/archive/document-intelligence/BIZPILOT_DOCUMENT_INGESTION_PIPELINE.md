# BIZPILOT AI — DOCUMENT INGESTION PIPELINE (PHASE 3)

**Date:** 2026-11-27

---

## End-to-End Flow Implemented
1. **Upload Intent (`POST /api/businesses/:businessId/documents/upload-intent`):** Owner/Admin with `documents` module enabled registers metadata (`201 Created`, `upload_pending`).
2. **Binary Upload (`POST /api/businesses/:businessId/documents/:documentId/content`):** Validates exact `sizeBytes`, `%PDF-`/UTF-8 magic bytes (`415` on HTML/binary spoofing), and uploads to private `bizpilot-documents` Storage using user JWT.
3. **Completion & Enqueue (`POST /api/businesses/:businessId/documents/:documentId/complete`):** Transitions document to `processing` and enqueues an idempotent `ingest` job (`202 Accepted`).
4. **Worker Drain (`POST /api/internal/worker/drain`):** Claims job with `FOR UPDATE SKIP LOCKED` + SHA-256 `claim_token_hash`, downloads bytes as `bizpilot_storage_worker`, verifies SHA-256 checksum, extracts text inside `bizpilot-pdf-parser:1.0.0` (`O-08` container), normalizes and chunks text (`<= 200` chunks, [chunker.ts](src/server/documents/chunker.ts)), generates `1536`-dim embeddings via WS-2 `callEmbeddingWithBudget`, and atomically commits `document_chunks` + `ready` status via `complete_document_job`.
5. **Reprocess, Delete & Purge:** `POST .../reprocess` increments `processing_version` (`202 Accepted`); `DELETE /documents/:id` immediately sets `status = 'deletion_pending'` (`202 Accepted`), blocking retrieval before async worker `complete_document_purge` removes Storage object + chunks and sets `status = 'deleted'`.
