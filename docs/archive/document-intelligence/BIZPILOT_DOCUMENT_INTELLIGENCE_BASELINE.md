# BIZPILOT AI — DOCUMENT INTELLIGENCE BASELINE (PHASE 0)

**Date:** 2026-11-27  
**Scope:** O-08 (Isolated PDF/TXT Parser) + O-04 (Database, Storage & Worker Infrastructure) + WS-4 (Document Ingestion & Lifecycle) + Document-Backed RAG (`search_documents`).

---

## 1. Current Verified State
- **Database & Migrations:** 12 forward-only migrations (`202610240001`–`202611270003`), 23 `app_private` tables (`16` Stage 1 + `7` WS-1/WS-3), zero `O-04` tables or worker roles. Local Docker stack (`supabase_db_bizpilot-ai:54322`, `supabase_auth_bizpilot-ai:54321`, `supabase_storage_bizpilot-ai`, `supabase_kong_bizpilot-ai:54321`) is healthy.
- **Accepted Codebase:**
  - [assistant.ts](src/server/ai/assistant.ts) & [tools.ts](src/server/ai/tools.ts): 7 allowlisted Stage 1/memory tools; `documentRequested` currently adds an `O-04` unavailability disclosure to `limitations[]`.
  - [budget-engine.ts](src/server/ai/budget-engine.ts), [openai-adapter.ts](src/server/ai/openai-adapter.ts), [db.ts](src/server/ai/db.ts): WS-2 atomic reservation/settlement/timeout-liability engine and `SET LOCAL ROLE bizpilot_command` executor.
  - [contracts.ts](src/shared/contracts.ts), [dal.ts](src/server/dal.ts), [errors.ts](src/server/errors.ts), [http.ts](src/server/http.ts): Gateway, RBAC, `enforceProjection`, and error mappings (`INSUFFICIENT_DATA: 422`, `RATE_LIMITED: 429`, `PURGE_PENDING: 409`).
- **Git State:** Workspace is not a Git repository (`git` walked up to parent home directory; no `.git` in `bizpilot-ai`); no Git mutations will be performed.

---

## 2. Existing Reusable Components vs. Missing Implementation

| Layer | Existing Reusable | Missing (To Implement in Phases 1–4) |
|---|---|---|
| **O-08 Parser** | Docker Engine + `256m`/`--network=none`/`--read-only` runtime | Isolated `bizpilot-pdf-parser` container (`unpdf@2.2.3` pinned), host adapter (`src/server/documents/parser-client.ts`), hostile-PDF & OS-isolation test suite |
| **O-04 DB & Roles** | `app_private` / `bizpilot_api` schema split, `business_modules`, `ai_monthly_budgets`, `attention_items` | Forward-only migration `202611270004_o04_ws4_document_intelligence.sql`: `documents`, `document_chunks` (`vector(1536)` + `tsv` GIN), `document_jobs`, `worker_audit_events`, `worker_request_nonces`, `worker_rate_limits`, `worker_drain_locks`; `bizpilot_worker`, `bizpilot_worker_session`, `bizpilot_drain_session`, `bizpilot_storage_worker`; `business_modules` `'documents'` key |
| **O-04 Storage & Worker** | `supabase_storage_bizpilot-ai` container | Private bucket `bizpilot-documents` + RLS policies; `POST /api/internal/worker/drain` with HMAC-SHA256 + dual-key rotation + DB nonce/rate-limit/drain-lock |
| **WS-4 Lifecycle** | `resolveContext`, `authorizeCommand`, `commandResultSchema` | `/documents/upload-intent`, `/documents/:id/content`, `/documents/:id/complete`, `/documents`, `/documents/:id`, `/documents/:id/reprocess`, `DELETE /documents/:id`, `/documents/:id/purge-retry`, deterministic chunking + WS-2 embeddings |
| **Document RAG** | `assistant.ts` `<<<UNTRUSTED_EVIDENCE>>>` fence, `verify_active_memories`, `ai-eval-v1` harness | `search_documents` hybrid FTS+vector RRF tool, `verify_ready_documents` post-LLM check, `limitations[]` update, and document-corpus `ai-eval-v1` cases |

---

## 3. Architecture Dependencies & Security Risks
1. **Parser Isolation:** PDF parsing MUST run in a separate OS container (`--read-only`, `--network=none`, `--memory=256m --memory-swap=256m`, `--pids-limit=64`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, scrubbed env, `30s` `SIGKILL` timeout), never in Next.js or `worker_threads`.
2. **Least-Privilege DB & Storage:** Worker RPCs execute as `bizpilot_worker` (`NOLOGIN`, `NOBYPASSRLS`) via `bizpilot_worker_session` / `bizpilot_drain_session`, verifying 256-bit `claim_token` SHA-256 hashes. Storage worker uses `bizpilot_storage_worker` (`SELECT`/`DELETE` on `bizpilot-documents` only), never passed to the parser container.
3. **Retrieval & Deletion Integrity:** Deleting a document synchronously marks `status = 'deletion_pending'` (`202 Accepted`), immediately excluding it from `search_documents` and `verify_ready_documents` even before async Storage purge completes.

---

## 4. Migration Plan & Test Strategy
- **Forward-Only Migration:** Single new migration `supabase/migrations/202611270004_o04_ws4_document_intelligence.sql` (zero edits to `202610240001`–`202611270003`), registered in `scripts/check-workspace.mjs` (`--stage=latest` / `stage3-ws4`).
- **Verification:**
  - Phase 1: Real Docker container hostile-PDF, resource-cap (`10 MiB`, `50` pages, `200k` chars, `256 MiB`, `30s` `SIGKILL`), read-only FS (`EROFS`), zero-egress (`ENETUNREACH`), and env-scrubbing tests.
  - Phases 2–5: DB role/RLS/privilege tests, Storage isolation tests, worker HMAC/nonce/rate-limit/concurrency/retry tests, end-to-end ingestion, `search_documents` RAG + document-corpus `ai-eval-v1`, plus full WS-1/WS-2/WS-3/Stage 1 regression, `typecheck`, `lint`, `check:workspace`, and `pnpm build`.
