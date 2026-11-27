# BIZPILOT AI — STAGE 3 / WS-3 IMPLEMENTATION REPORT

**Workstream:** Stage 3 / WS-3 (Conversations, Memory, Attention & Grounded Assistant)  
**Date:** 2026-11-27  
**Status:** **ACCEPTED (Local Staging/Synthetic Verification Complete)**  
**Scope Boundaries Preserved:** Zero `O-04` (`documents`, `document_chunks`, `document_jobs`, `bizpilot_storage_worker`, `/api/internal/worker/drain`), zero `WS-4` (`unpdf`), zero `Stage 2`, zero hosted/production database mutations, zero historical Stage 1/WS-1/WS-2 migration edits, zero Git mutations.

---

## 1. Executive Summary

Stage 3 / WS-3 (WS-3A through WS-3F) has been implemented end-to-end and verified against local Supabase Auth (`127.0.0.1:54321`) and PostgreSQL (`127.0.0.1:54322`):

- **WS-3A (API Gateway & Error Contract):** Extended `Command` in [contracts.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/shared/contracts.ts) for `DELETE` and optional `module`, exported `DELETE` in [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/%5B...segments%5D/route.ts), added `INSUFFICIENT_DATA` (`422`), `RATE_LIMITED` (`429`), and `PURGE_PENDING` (`409`) in [errors.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/errors.ts), and updated [http.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/http.ts) for `204` empty-body `DELETE` responses, `201` on `append_message`/`supersede_`, and `X-Idempotency-Replayed: true` replay headers.
- **WS-3B (Conversations & Messages):** Implemented `create_conversation`, `archive_conversation`, and `append_message` in [202611270003_ws3_assistant_and_memory.sql](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/supabase/migrations/202611270003_ws3_assistant_and_memory.sql) and [public.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/modules/ai/public.ts) with strict `owner_user_id = auth.uid()` privacy isolation (Members cannot read other Members' or Owners' conversations, and Owners/Admins cannot read Members' private conversations).
- **WS-3C (Memory Lifecycle & Hybrid Retrieval):** Implemented `memory_items` `tsv` generated `tsvector` column + GIN index, `bizpilot_api.search_memory_items` (hybrid vector `<=>` + FTS `ts_rank_cd` with RRF `k=60`), `bizpilot_api.verify_active_memories`, `app_private.tombstone_memory_item`, sensitive-content rejection in [memory-guard.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/memory-guard.ts), and dedicated memory routes under `src/app/api/businesses/[businessId]/memories/**` with pre-embedding existence/scope/status/version checks to prevent budget drain on unauthorized or stale requests.
- **WS-3D (Attention Queue):** Exposed `GET /api/businesses/:businessId/attention` and `POST .../dismiss` + `.../resolve` with `owner`/`admin` command gating, module gating (`ai_budget` -> `ai`, `invoice` -> `service`, `product` -> `retail`), and defense-in-depth projection checks in [dal.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/dal.ts).
- **WS-3E (Grounded Assistant):** Implemented 7 allowlisted read tools in [tools.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/tools.ts), `answerAssistantQuestion` in [assistant.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/assistant.ts), and `POST /api/businesses/:businessId/assistant/questions` in [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/assistant/questions/route.ts), enforcing WS-2 budget reservation/settlement, prompt-injection rejection, `<<<UNTRUSTED_EVIDENCE>>>` fencing, post-LLM `verify_active_memories` deletion revalidation, 0-row `422 INSUFFICIENT_DATA` abstention, `O-04` document-unavailable limitation disclosure, deterministic idempotent replay & `append_message` persistence, and Member own-expense + cost/margin redaction.
- **WS-3F (Verification & Independent Reviews):** Built and passed [ws3-assistant-memory.test.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/tests/integration/ws3-assistant-memory.test.ts) (including the 50-case `ai-eval-v1` suite), verified zero regressions across WS-1, WS-2, Stage 1 unit tests, `typecheck`, `lint`, `check:workspace -- --stage=stage3-ws3`, and `pnpm build`, and resolved all findings from `egm-design`, `egm-codebase-details`, and `egm-structural`.

---

## 2. Modified & Created Artifacts

### Forward-Only Migration
- [202611270003_ws3_assistant_and_memory.sql](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/supabase/migrations/202611270003_ws3_assistant_and_memory.sql)

### Backend & API Gateway
- [contracts.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/shared/contracts.ts)
- [errors.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/errors.ts)
- [dal.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/dal.ts)
- [http.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/http.ts)
- [public.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/modules/ai/public.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/%5B...segments%5D/route.ts)

### AI, Memory & Assistant Services / Routes
- [memory-guard.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/memory-guard.ts)
- [tools.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/tools.ts)
- [assistant.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/assistant.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/memories/route.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/memories/%5BmemoryId%5D/route.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/memories/%5BmemoryId%5D/confirm/route.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/memories/%5BmemoryId%5D/supersede/route.ts)
- [route.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/assistant/questions/route.ts)

### Tooling & Verification
- [check-workspace.mjs](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/scripts/check-workspace.mjs)
- [ws3-assistant-memory.test.ts](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/tests/integration/ws3-assistant-memory.test.ts)
