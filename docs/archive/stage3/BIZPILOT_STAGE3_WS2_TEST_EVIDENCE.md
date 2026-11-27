# BIZPILOT AI — STAGE 3 WS-2 TEST EVIDENCE (POST-REMEDIATION)
**Workstream:** WS-2 — AI Budget & OpenAI Adapters  
**Test Suite:** `tests/integration/ws2-ai-adapters.test.ts`  
**Environment:** Windows (x64), Node.js `v24.15.0`, PostgreSQL 15 (`127.0.0.1:54322`), Supabase Auth (`127.0.0.1:54321`), Next.js `16.4.5` (`127.0.0.1:3000`)  
**Date:** November 27, 2026  
**Result:** **26/26 PASSED** (1 suite + 25 adversarial subtests, 0 failed, 0 skipped)  

---

## 1. Mock & Stub Disclosure

- Budget engine lifecycle tests (Tests 1–16, 18, 22) use `MockAiProvider` against the **real local PostgreSQL 15 database** (`app_private.reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget`, `ai_monthly_budgets`, `ai_usage_reservations`, `ai_usage_events`, `attention_items`).
- `OpenAIAdapter` tests (Tests 17, 19–21) exercise the real `OpenAIAdapter` implementation using injected `customFetch` HTTP stubs. **0 real outbound OpenAI API calls were executed.**
- HTTP budget route test (Test 25) executes the real `GET /api/businesses/[businessId]/ai/budget` route handler against **real local Supabase Auth (`127.0.0.1:54321`) and PostgreSQL (`127.0.0.1:54322`)** with `BIZPILOT_SUPABASE_PUBLISHABLE_KEY` loaded via `--env-file=.env.local`.

---

## 2. WS-2 Adversarial Integration Execution

- **Command:** `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts`
- **Exit Code:** `0`

```text
▶ WS-2 AI BUDGET & OPENAI ADAPTERS — 25 ADVERSARIAL TESTS
  ✔ 1. Successful LLM request and settlement (69.9363ms)
  ✔ 2. Successful embedding request and settlement (41.5688ms)
  ✔ 3. Provider failure and reservation release (66.4453ms)
  ✔ 4. Provider timeout triggers release (63.9795ms)
  ✔ 5. Budget exhaustion -> HTTP 429 AI_BUDGET_EXCEEDED (zero provider calls) (116.5566ms)
  ✔ 6. Concurrent requests competing for remaining budget (295.7641ms)
  ✔ 7. Duplicate request / idempotency behavior (80.1203ms)
  ✔ 8. Retry without double charging (127.2812ms)
  ✔ 9. Expired reservation and late settlement (244.7071ms)
  ✔ 10. Actual cost exceeding reservation (unclamped recording) (52.895ms)
  ✔ 11. Overrun > 25% creates attention item (97.6178ms)
  ✔ 12. 70% warning threshold (133.0634ms)
  ✔ 13. Calendar-month rollover preserves prior month boundary (110.4416ms)
  ✔ 14. Tenant isolation: cross-tenant access denied (148.0204ms)
  ✔ 15. Member permissions & budget visibility restrictions (89.0283ms)
  ✔ 16. Provider errors and malformed responses release reservation (80.6807ms)
  ✔ 17. Strict output-token enforcement (81.4631ms)
  ✔ 18. No outbound provider calls when budget exhausted (110.1314ms)
  ✔ 19. OpenAIAdapter parses multi-item Responses API output_text and 1536-dim embeddings (7.0561ms)
  ✔ 20. OpenAIAdapter handles retries, fail-fast TimeoutError, malformed JSON, missing key & invalid tokens (1022.9979ms)
  ✔ 21. OpenAIAdapter omitted usage triggers deterministic fallback estimation (1.8697ms)
  ✔ 22. In-flight replay (replayed && active) blocks duplicate provider call with 409 (68.3525ms)
  ✔ 23. Replay payloads preserve warning70Pct and settle financial fields (196.0218ms)
  ✔ 24. getBudgetVisibility ignores stale prior-month rows when current month has no row (205.428ms)
  ✔ 25. Budget HTTP route enforces 400/401/403/200, no-store headers, contextSchema ai module & ApiError 429 (855.9153ms)
✔ WS-2 AI BUDGET & OPENAI ADAPTERS — 25 ADVERSARIAL TESTS (4680.4501ms)
ℹ tests 26
ℹ suites 0
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 36477.5039
```

---

## 3. Regression & Build Suites (All Exit Code `0`)

- **WS-1 Database Foundation (`tests/integration/ws1-database-foundation.test.ts`):** `10/10 PASS`
- **Authenticated Business Workflows (`tests/integration/authenticated-workflows.test.ts`):** `16/16 PASS`
- **Unit Tests (`pnpm test`):** `32/32 PASS`
- **TypeScript (`pnpm run typecheck`):** `0` errors
- **ESLint (`pnpm run lint`):** `0` errors, `0` warnings
- **Workspace Integrity (`pnpm run check:workspace`):** `PASS` (`10 migrations`, `23 tables`, `0 O-04 objects`; Stage 1 75-file core fingerprint `a82f7de36f85f3086957b02b2942e9dda1831dc1103ed2b6405b9a10a4b959fd`; workspace 88-file fingerprint `e9df4a505e4167c32a4beadf42b353dd2d91ffc04cb293259f20cdf2ca303fd4`)
- **Production Build (`pnpm build`):** `PASS`
