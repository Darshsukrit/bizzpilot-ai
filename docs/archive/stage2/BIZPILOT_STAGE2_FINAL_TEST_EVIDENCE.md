# BIZPILOT AI — STAGE 2 FINAL TEST EVIDENCE

**Date:** 2026-11-27  
**Environment:** Local Windows workstation, Node `v24.15.0`, Next.js `16.4.5`, Docker local Supabase (`54321`/`54322`), headless Chromium `chromium-1254`.

| Suite / Check | Exact Command | Exit Code | Observed Result | Notes |
|---|---|---|---|---|
| **Headless Chromium CDP Browser & A11y E2E** | `node --env-file=.env.local "...\scratch\verify-stage2-browser.mjs"` | `0` | **PASS**: Owner login, sidebar links, `/assistant` (create thread, question/error state), `/memory` (confirm, supersede/error, search, forget), `/attention` (display, resolve), `/analytics` (KPIs, provenance badges, `>=2` Recharts, date filter), desktop `1440x900` & mobile `390x844` (`0` overflow, `<h1>`, `html[lang=en]`, `0` unlabeled inputs, `0` empty buttons, keyboard `Tab` focus), Member RBAC (`/analytics` blocked, `/attention` read-only), `0` uncaught exceptions, `0` unexpected 500s (`console.error` count: `0`) | Executed against live `http://127.0.0.1:3000` after all fixes |
| **Typecheck** | `pnpm run typecheck` | `0` | **0** TypeScript errors | Executed after final edit |
| **Lint** | `pnpm run lint` | `0` | **0** ESLint errors | Executed after final edit |
| **Unit Tests** | `pnpm test` | `0` | **32/32** passed | Executed after final edit |
| **Production Build** | `pnpm build` | `0` | Compiled **22/22** static pages + all API routes | Executed after final edit |
| **Workspace Integrity** | `pnpm run check:workspace -- --stage=latest` | `0` | **PASS**: `13` migrations, `30` application tables; Stage 1 core `ad574e92be4a42c4df32cf9217b1389292c7a89a8e934a7444305916b091c1f9`; Workspace `14cd4fa66e1d59db0c946a31a6352ba89e277fdc1a385585fe8212a72e246da4` | Executed after final edit |
| **Backend Integration Suites** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts tests/integration/ws2-ai-adapters.test.ts tests/integration/ws3-assistant-memory.test.ts tests/integration/ws4-document-intelligence.test.ts tests/integration/o08-parser-isolation.test.ts` | `0` | **58/58** blocks passed (`0` failed, `0` skipped) | Backend unchanged since passing run |
| **Authenticated Workflows** | `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts` | `0` | **16/16** blocks (**15/15** phases) passed against `127.0.0.1:3000/api` | Backend unchanged since passing run |
