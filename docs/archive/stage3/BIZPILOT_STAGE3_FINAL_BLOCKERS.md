# BIZPILOT AI — STAGE 3 FINAL BLOCKERS & DEFERRED ITEMS

**Date:** 2026-11-27  
**Authorization State:** Owner authorized **Option 2 — Formal Stage 3 Closure with WS-4 and O-04 Explicitly Deferred**.  
**Frozen Accepted Scope:** Stage 1 (`COMPLETE`), WS-1 (`ACCEPTED`), WS-2 (`ACCEPTED`), WS-3 (`ACCEPTED`).

---

## 1. Explicitly Deferred / Blocked Scope

| Item / Gate | Classification | Status | Exact Reason & Impact | What Remains Required to Unblock |
|---|---|---|---|---|
| **O-04 (Worker Runtime, Storage Principal & Document Pipeline)** | `DEPLOYMENT_BLOCKER`, `LATER_AI_RAG_BLOCKER` | **DEFERRED / OPEN / BLOCKED** | Unauthorized per owner gate `O-04` in [OWNER_APPROVAL_PACKET.md](docs/OWNER_APPROVAL_PACKET.md) and [DECISIONS.md](docs/DECISIONS.md). | Explicit owner approval of hosting/region, dedicated worker principal (`bizpilot_worker` / `bizpilot_storage_worker`), private Storage bucket (`bizpilot-documents`), and forward-only migrations for `documents`, `document_chunks`, `document_jobs`, and `worker_*` tables. |
| **WS-4 (Isolated PDF/TXT Parser & Document Ingestion)** | `LATER_AI_RAG_BLOCKER` | **NOT IMPLEMENTED / DEFERRED** | Excluded by Option 2 closure. `unpdf` is not installed in [package.json](package.json); no isolated parser container or `/api/internal/worker/drain` endpoint exists. | Explicit owner authorization for either WS-4A (isolated `O-08` Option A container) or full WS-4 (`O-04` + `O-08`), `unpdf` version pin (`O-03`), and hostile-PDF/isolation runtime verification. |
| **Assistant `search_documents` Tool & Document-Backed RAG** | `LATER_AI_RAG_BLOCKER` | **BLOCKED / NOT IMPLEMENTED** | Depends directly on `O-04` (`documents`, `document_chunks`) and `WS-4` (`unpdf`). Currently, [assistant.ts](src/server/ai/assistant.ts) explicitly discloses this gap in `limitations[]` when document evidence is requested. | Completion of `O-04` and `WS-4`, plus document-corpus `ai-eval-v1` evaluation. |
| **Stage 2 (Dashboards, Charts & Assistant Frontend UI)** | `NOT AUTHORIZED` | **NOT IMPLEMENTED / DEFERRED** | Outside Stage 3 backend/security/AI foundation authorization. | Explicit Stage 2 owner authorization. |

---

## 2. Unverified / Mocked Runtime Boundaries (Non-Blocking for Local Stage 3 Closure)

| Boundary | Status | Detail |
|---|---|---|
| **Live OpenAI Network Calls (`O-02` Staging/Prod Key)** | **MOCKED / UNVERIFIED LIVE** | WS-2 and WS-3 integration tests (including the 50-case `ai-eval-v1` suite) executed against deterministic mock `AiProvider` / mock `fetch` fixtures without outbound network calls. Live OpenAI API execution requires a staging/production `BIZPILOT_OPENAI_API_KEY`. |
| **Production / Hosted Supabase & Vercel Deployment** | **UNVERIFIED / OUT OF SCOPE** | All verification ran locally against Docker Supabase Auth (`127.0.0.1:54321`), PostgreSQL (`127.0.0.1:54322`), and Next.js (`127.0.0.1:3000`). Hosted provisioning, production DB roles, and Git operations remain unauthorized. |
