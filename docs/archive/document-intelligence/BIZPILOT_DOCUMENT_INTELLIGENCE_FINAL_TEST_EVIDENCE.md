# BIZPILOT AI — DOCUMENT INTELLIGENCE FINAL TEST EVIDENCE

**Date:** 2026-11-27  
**Environment:** Local Windows workstation, Docker Desktop (`bizpilot-pdf-parser:1.0.0`, `supabase_db_bizpilot-ai:54322`, `supabase_auth_bizpilot-ai:54321`, `supabase_storage_bizpilot-ai`, `supabase_kong_bizpilot-ai:54321`).

| Suite / Gate | Exact Command | Exit Code | Observed Result | Boundary |
|---|---|---|---|---|
| **O-08 Parser Isolation** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/o08-parser-isolation.test.ts` | `0` | **9/9** blocks passed (8 subtests: PDF/TXT, disguised HTML/ZIP/EXE, malformed PDF, scanned PDF, caps, `EROFS`, `ENETUNREACH`, UID `1000`, `0` secrets, `256m` OOM exit `137`, `TIMEOUT_MS=30000`, `SIGKILL` termination & `0` leftover containers) | Locally verified (real Docker) |
| **WS-4 + O-04 + Doc RAG** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws4-document-intelligence.test.ts` | `0` | **4/4** blocks passed (O-04 roles/grants/Storage, upload $\to$ Storage $\to$ worker $\to$ parser $\to$ RAG $\to$ purge, **20/20** doc `ai-eval-v1`) | Local DB/Storage + **Mocked `AiProvider`** |
| **WS-3 + `ai-eval-v1`** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws3-assistant-memory.test.ts` | `0` | **7/7** blocks passed (6 subtests + **50/50** `ai-eval-v1`) | Local Auth/DB + **Mocked `AiProvider`** |
| **WS-2 Adversarial Suite** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts` | `0` | **28/28** blocks passed (27 tests) | Local Auth/DB + **Mocked provider HTTP** |
| **WS-1 Database Foundation** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts` | `0` | **10/10** blocks passed (9/9 subtests; includes `pgvector`, 7 `FORCE RLS`, 7 O-04 tables, 4 O-04 roles with `rolsuper=false`, `rolbypassrls=false`) | Locally verified (real Postgres) |
| **Authenticated Workflows** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts` | `0` | **16/16** blocks passed (15/15 phases against live `http://127.0.0.1:3000/api`) | Locally verified |
| **Unit Tests** | `pnpm test` | `0` | **32/32** passed | Pure unit |
| **Typecheck / Lint / Build** | `pnpm run typecheck` ; `pnpm run lint` ; `pnpm build` | `0` | **0** TS errors, **0** ESLint errors, `next build --webpack` compiled **18/18** static pages + all API routes | Static / Build |
| **Workspace Integrity** | `pnpm run check:workspace -- --stage=stage3-ws4` | `0` | **PASS**: `13 migrations`, `30 application tables`. Stage 1 core: `ba5d2cd2aae798c52d93857a772f20cfe82401017dccec40b67cf635d88c8a88`; Workspace: `9cb42294d1f0748b5eb73ae41e9bb4328b89de6f754e9df79ff140cf61d1e37e` | Static |
