# BIZPILOT AI — DOCUMENT-BACKED RAG IMPLEMENTATION (PHASE 4)

**Date:** 2026-11-27

---

## 1. Hybrid Retrieval (`bizpilot_api.search_documents`)
- Defined in [202611270004_o04_ws4_document_intelligence.sql](supabase/migrations/202611270004_o04_ws4_document_intelligence.sql): enforces `app_private.require_access(p_business_id, 'documents')`, filters strictly to `status = 'ready'` and matching `processing_version`, and fuses top-24 `vector(1536)` (`<=>`) and top-24 PostgreSQL FTS (`ts_rank_cd` + `strpos` fallback) via RRF (`k=60`), capped at 8 chunks.

## 2. Assistant Integration
- [tools.ts](src/server/ai/tools.ts): Added allowlisted `search_documents` tool using WS-2 `callEmbeddingWithBudget` and returning `type: 'document'` `SourceDto` citations (`ref: doc:<id>#c<ordinal>`, `recordOrDocumentId`, `pageOrSection`).
- [assistant.ts](src/server/ai/assistant.ts): Routes document/SOP/manual/contract/policy/PDF queries to `search_documents` (`requiredModule: 'documents'`), fences retrieved chunks inside `<<<UNTRUSTED_EVIDENCE>>>`, and runs post-LLM `verify_ready_documents` revalidation (aborting with `422 INSUFFICIENT_DATA` if any cited document was deleted mid-flight).
