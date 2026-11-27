# BIZPILOT AI — STAGE 3 FINAL TEST EVIDENCE

**Date:** 2026-11-27  
**Environment:** Local Windows workstation, Docker Desktop (`supabase_db_bizpilot-ai:54322`, `supabase_auth_bizpilot-ai:54321`, `supabase_kong_bizpilot-ai:54321`), Next.js `16.4.5` (`127.0.0.1:3000`).

---

## 1. Complete Regression & Build Suite (Observed Results)

| Suite / Gate | Exact Command | Exit Code | Observed Result | Execution Mode |
|---|---|---|---|---|
| **WS-3 Integration + `ai-eval-v1`** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws3-assistant-memory.test.ts` | `0` | **7/7** blocks passed (6 WS-3A–3E subtests + **50/50** `ai-eval-v1` cases; 0 failures) | Real local Auth + Postgres; **Mocked `AiProvider`** |
| **WS-2 Adversarial Suite** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts` | `0` | **27/27** tests passed (28 blocks; 0 failures) | Real local Auth + Postgres; **Mocked `AiProvider` / `fetch`** |
| **WS-1 Database Foundation** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts` | `0` | **9/9** tests passed (10 blocks; 0 failures) | Real local Postgres + RLS |
| **Authenticated Workflows (Stage 1)** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts` | `0` | **15/15** phases passed (16 blocks; 0 failures) | Real local Auth + Postgres + live Next.js `:3000` |
| **Stage 1 Unit Tests** | `pnpm test` (`node --conditions=react-server --import tsx --test tests/unit/*.test.ts`) | `0` | **32/32** tests passed (0 failures) | Pure unit tests |
| **TypeScript Check** | `pnpm run typecheck` (`tsc --noEmit`) | `0` | **0** errors | Static |
| **ESLint** | `pnpm run lint` (`eslint src tests scripts`) | `0` | **0** errors, **0** warnings | Static |
| **Workspace & Schema Check** | `pnpm run check:workspace -- --stage=stage3-ws3` | `0` | **PASS**: 20 Markdown files, 48 links, 12 migrations (`stage1=16`, `stage3-ws1=7`, total **23** tables, **0** `O-04` objects) | Static |
| **Production Build** | `pnpm build` (`next build --webpack`) | `0` | Compiled cleanly; **17/17** static pages + all dynamic API routes | Build |

---

## 2. Database Object & Privilege Verification (`127.0.0.1:54322`)

- Verified `app_private.memory_items.tsv` (`tsvector`, `is_generated = ALWAYS`) and `memory_items_tsv_gin` (`USING gin (tsv)`).
- Verified `app_private.read_view`, `app_private.tombstone_memory_item`, and `app_private.ws3_command` have `anon_exec = false`, `auth_exec = false`, `cmd_exec = true`.
- Verified all 13 WS-3 `bizpilot_api` RPCs (`read_records`, `create_conversation`, `archive_conversation`, `append_message`, `create_memory_item`, `update_memory_item`, `confirm_memory_item`, `supersede_memory_item`, `delete_memory_item`, `dismiss_attention_item`, `resolve_attention_item`, `search_memory_items`, `verify_active_memories`) are `SECURITY DEFINER`, owned by `bizpilot_command`, with `anon_exec = false` and `auth_exec = true`.

---

## 3. Fingerprints & Non-Executed Scope

- **Stage 1 core fingerprint (75 files, excl. `check-workspace.mjs`):** `7198c4ff7a944a90ea1300df11b970ec6c33410ae990788f8c5e95ddcac9c7e3`
- **Workspace fingerprint (100 files; `docs/generated` excluded):** `39fab50fcea3f5f60cf5da654c094627731d9fc7bc92415225e06a4af81f602b`
- **NOT RUN / DEFERRED:** WS-4 hostile-PDF/sandbox tests (`WS-4` deferred), live OpenAI API calls with production/staging keys (**MOCKED**), hosted Supabase/Vercel deployment (**OUT OF SCOPE**).
