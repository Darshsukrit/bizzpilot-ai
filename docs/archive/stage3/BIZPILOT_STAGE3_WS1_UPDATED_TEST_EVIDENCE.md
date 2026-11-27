# BIZPILOT AI — STAGE 3 WS-1 UPDATED TEST EVIDENCE

**Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Environment:** Windows host, Node `v24.15.0` (engine warning vs `22.23.3`), `pnpm@10.28.2`, local PostgreSQL `15.20` (`127.0.0.1:54322`), local Supabase Auth GoTrue `v2.198.0` (`127.0.0.1:54321`), local Next.js `16.4.5` (`127.0.0.1:3000`).

---

## 1. Executed Test & Verification Matrix

| Suite / Command | Scope | Result | Notes |
|---|---|---|---|
| `node --import tsx --test tests/integration/ws1-database-foundation.test.ts` | WS-1 schema, `pgvector(1536)`, `FORCE RLS`, role boundaries, cross-tenant/Member isolation, concurrency, overrun, mid-flight deactivation/disable, `released -> settled_late`, `IDEMPOTENCY_KEY_REUSE`, `validate_attention_source`, `memory_items` checks, Stage 1 compatibility | **PASS (`9/9` = 1 outer + 8 subtests)** | Executed against live local PostgreSQL `15.20` after final edit |
| `node --import tsx --test tests/integration/authenticated-workflows.test.ts` | Live Stage 1 API + Supabase Auth + PostgreSQL regression (15 authenticated scenarios) | **PASS (`16/16`)** | Executed against `127.0.0.1:3000/api`, `54321`, `54322` |
| `pnpm test` | Stage 1 unit tests (`tests/unit/*.test.ts`) | **PASS (`32/32`)** | Executed |
| `pnpm run typecheck` | TypeScript (`tsc --noEmit`) | **PASS (exit `0`)** | Executed |
| `pnpm run lint` | ESLint (`eslint src tests scripts`) | **PASS (exit `0`)** | Executed after final test edit |
| `pnpm run check:workspace` | 20 Markdown files, 48 relative links, balanced fences, 9 migrations (`stage1=16`, `stage3-ws1=7`, `total=23`, zero `O-04` objects) | **PASS (exit `0`)** | Executed after final edit |
| `pnpm build` | Next.js `16.4.5` production build (`--webpack`, 17 routes) | **PASS (exit `0`)** | Executed |
| `pnpm run test:smoke` | Live local HTTP auth smoke (`scripts/smoke-server.mjs`) | **PASS (`6/6`)** | Executed |
| `pnpm run test:database` | `scripts/test-database.mjs all` (expects Linux `/usr/lib/postgresql/15/bin/initdb`) | **BLOCKED ON NATIVE WINDOWS** | Requires WSL2/Linux PostgreSQL 15 binaries |

---

## 2. Fingerprints & Git State

- **Stage 1 Preserved Core Fingerprint (75 files, excl. versioned `scripts/check-workspace.mjs`):** `f9b75ef79067f8d1c7089a8c079512a876d7d92db5eb5ac05d83f6de938dec2f` *(Original 76-file pre-WS-1 Stage 1 fingerprint: `2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`; historical migrations `202610240001`–`202610240007` and `src/` remain 100% untouched).*
- **Workspace Fingerprint (79 files; docs/generated excluded):** `0269a1e2cc9039f3b0ea1c07477e146dbedfd4a3b925e2f49cd8e53c31f38045` *(before final `ws1-database-foundation.test.ts` edit; see final response for post-edit `check:workspace` fingerprint)*.
- **Git State:** Unchanged (zero commits, pushes, resets, or branch changes).
- **Hosted Supabase & `O-04` / Stage 2:** Hosted Supabase non-superuser migration behavior remains **UNVERIFIED**; `O-04` remains **DEFERRED / OPEN / BLOCKED**; Stage 2 remains **NOT STARTED**.
