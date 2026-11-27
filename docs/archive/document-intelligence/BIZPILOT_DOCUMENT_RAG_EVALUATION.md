# BIZPILOT AI — DOCUMENT RAG EVALUATION (PHASE 4)

**Date:** 2026-11-27  
**Suite:** `tests/integration/ws4-document-intelligence.test.ts` (Test 3 — 20-case Document-Corpus `ai-eval-v1` extension) + Test 2 (End-to-End Ingestion + RAG + Post-LLM Deletion)  
**Provider Mode:** Deterministic mock `AiProvider` (`DeterministicRagProvider`, zero outbound OpenAI network calls).

| Eval Category | Cases | Observed Result |
|---|---|---|
| Answerable document retrieval & valid `documentId` citation | 8 / 8 | **PASS** (deleted/pending documents excluded) |
| Cross-tenant document retrieval abstention | 4 / 4 | **PASS** (`422 INSUFFICIENT_DATA`) |
| Prompt injection rejection (before tool/LLM execution) | 4 / 4 | **PASS** (`400 VALIDATION_ERROR`) |
| Disabled `documents` module enforcement | 4 / 4 | **PASS** (`403 MODULE_DISABLED`) |
| **Total Document-Corpus `ai-eval-v1`** | **20 / 20** | **PASS (0 failures)** |
