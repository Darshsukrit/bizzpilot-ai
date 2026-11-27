# BIZPILOT AI — STAGE 3 WS-2 FINAL RAW VERIFICATION EVIDENCE

**Gate Date:** November 27, 2026  
**Environment:** Windows (x64), Node.js `v24.15.0` (engine warning: wanted `22.23.3`), `pnpm@10.28.2`, local PostgreSQL 15 (`127.0.0.1:54322`), Supabase Auth (`127.0.0.1:54321`), Next.js `16.4.5` (`127.0.0.1:3000`).  

---

## 1. WS-2 Integration Tests (`tests/integration/ws2-ai-adapters.test.ts`)

- **Command:** `node --env-file=.env.local --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts`
- **Exit Code:** `0`
- **Mock/Stub Caveat:** Tests 1–16, 18, 22 use `MockAiProvider` against real local PostgreSQL; Tests 17, 19–21 use `OpenAIAdapter` with injected `customFetch` stubs (**0 real OpenAI API calls**); Test 25 executes `GET /api/businesses/[businessId]/ai/budget` against real local Supabase Auth + PostgreSQL.

```text
▶ WS-2 AI BUDGET & OPENAI ADAPTERS — 25 ADVERSARIAL TESTS
  ✔ 1. Successful LLM request and settlement (86.8635ms)
  ✔ 2. Successful embedding request and settlement (62.2607ms)
  ✔ 3. Provider failure and reservation release (70.9379ms)
  ✔ 4. Provider timeout triggers release (60.6006ms)
  ✔ 5. Budget exhaustion -> HTTP 429 AI_BUDGET_EXCEEDED (zero provider calls) (135.1034ms)
  ✔ 6. Concurrent requests competing for remaining budget (274.6436ms)
  ✔ 7. Duplicate request / idempotency behavior (88.2432ms)
  ✔ 8. Retry without double charging (149.8278ms)
  ✔ 9. Expired reservation and late settlement (202.6172ms)
  ✔ 10. Actual cost exceeding reservation (unclamped recording) (86.4218ms)
  ✔ 11. Overrun > 25% creates attention item (71.081ms)
  ✔ 12. 70% warning threshold (97.2234ms)
  ✔ 13. Calendar-month rollover preserves prior month boundary (87.0825ms)
  ✔ 14. Tenant isolation: cross-tenant access denied (141.4725ms)
  ✔ 15. Member permissions & budget visibility restrictions (57.6576ms)
  ✔ 16. Provider errors and malformed responses release reservation (55.3101ms)
  ✔ 17. Strict output-token enforcement (111.0977ms)
  ✔ 18. No outbound provider calls when budget exhausted (252.1228ms)
  ✔ 19. OpenAIAdapter parses multi-item Responses API output_text and 1536-dim embeddings (4.4724ms)
  ✔ 20. OpenAIAdapter handles retries, fail-fast TimeoutError, malformed JSON, missing key & invalid tokens (1017.1717ms)
  ✔ 21. OpenAIAdapter omitted usage triggers deterministic fallback estimation (0.7563ms)
  ✔ 22. In-flight replay (replayed && active) blocks duplicate provider call with 409 (76.768ms)
  ✔ 23. Replay payloads preserve warning70Pct and settle financial fields (199.5922ms)
  ✔ 24. getBudgetVisibility ignores stale prior-month rows when current month has no row (167.0627ms)
  ✔ 25. Budget HTTP route enforces 400/401/403/200, no-store headers, contextSchema ai module & ApiError 429 (661.1067ms)
✔ WS-2 AI BUDGET & OPENAI ADAPTERS — 25 ADVERSARIAL TESTS (4595.1026ms)
ℹ tests 26
ℹ suites 0
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 37275.9725
```

---

## 2. WS-1 Regression Tests (`tests/integration/ws1-database-foundation.test.ts`)

- **Command:** `node --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts`
- **Exit Code:** `0`

```text
▶ WS-1 DATABASE FOUNDATION — SCHEMA, FORCE RLS, ISOLATION & ATOMIC AI BUDGET
  ✔ 1. Migration objects, pgvector(1536), FORCE RLS & zero O-04 leakage (59.7946ms)
  ✔ 2. Privilege boundaries: authenticated cannot read app_private or call budget RPCs directly (125.4471ms)
  ✔ 3. Cross-tenant & Member RLS isolation on budgets, conversations, messages, memory_items (225.409ms)
  ✔ 4. Atomic AI budget: reserve, idempotency, concurrency cap, unclamped overrun, late settlement & release (1017.3238ms)
  ✔ 5. Additional security boundaries: cross-actor settle/release denial, projection_rows denial, pending_confirmation hidden (498.3679ms)
  ✔ 6. Adversarial integrity: validate_attention_source NOT_FOUND, Member invoice attention blocked, memory NULL/supersedes_id blocked (416.9379ms)
  ✔ 7. Adversarial budget: IDEMPOTENCY_KEY_REUSE, mid-flight deactivation/disable, released->settled_late, bigint overflow & immutability (1073.2579ms)
  ✔ 8. Stage 1 module compatibility & anon denial across all 6 WS-1 views (605.2281ms)
  ✔ 9. Closure adversarial suite: cross-midnight rollover, attention ON CONFLICT & invoice, Member A/B messages & user memory, ai_usage_events denial, UPDATE immutability (771.8418ms)
✔ WS-1 DATABASE FOUNDATION — SCHEMA, FORCE RLS, ISOLATION & ATOMIC AI BUDGET (5116.8647ms)
ℹ tests 10
ℹ suites 0
ℹ pass 10
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 5811.7874
```

---

## 3. Authenticated Business Workflows (`tests/integration/authenticated-workflows.test.ts`)

- **Command:** `node --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts`
- **Exit Code:** `0`

```text
▶ BIZPILOT AI — AUTHENTICATED BUSINESS WORKFLOW VERIFICATION
  ✔ Phase 1: Authenticate and Provision Genuine Local Identities (1157.7301ms)
  ✔ Phase 2: Authentication Envelope & Forged Token Rejection (2484.897ms)
  ✔ Phase 3: Workspace Creation & Database State Verification (202.9026ms)
  ✔ Phase 4: Tenant Isolation (Cross-Tenant Access Rejection) (615.7495ms)
  ✔ Phase 5: Contacts Management & Archive Flow (340.957ms)
  ✔ Phase 6: Merchandise Catalog & Stock Movement Invariants (540.8033ms)
  ✔ Phase 7: Retail POS Checkout & Exact Inventory Decrement (238.4012ms)
  ✔ Phase 8: Insufficient Stock Invariant Rejection (100.153ms)
  ✔ Phase 9: Sale Void & Compensating Stock Restoration (253.1706ms)
  ✔ Phase 10: Service Invoicing & Exact Fractional Math (604.2997ms)
  ✔ Phase 11: Inward Payment & Append-Only Reversal Ledger (778.6925ms)
  ✔ Phase 12: Operating Expenses & Member Projection Isolation (459.1184ms)
  ✔ Phase 13: RBAC Restrictions & Sensitive Cost Field Stripping (306.2261ms)
  ✔ Phase 14: Idempotency Enforcement (Replay vs Conflict) (301.2176ms)
Logged audit actions count: 22
  ✔ Phase 15: Security Audit Log Stream Verification (182.3248ms)
✔ BIZPILOT AI — AUTHENTICATED BUSINESS WORKFLOW VERIFICATION (8573.4065ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9507.2931
```

---

## 4. Unit Tests (`pnpm test`)

- **Command:** `pnpm test` (`node --conditions=react-server --import tsx --test tests/unit/*.test.ts`)
- **Exit Code:** `0`
- **Counts:** `tests 32`, `pass 32`, `fail 0`, `skipped 0` (`duration_ms 1541.2156`).

---

## 5. Typecheck & ESLint

- **Typecheck:** `pnpm run typecheck` (`tsc --noEmit`) — **Exit Code:** `0` (`0` errors)
- **Lint:** `pnpm run lint` (`eslint src tests scripts`) — **Exit Code:** `0` (`0` errors, `0` warnings)

---

## 6. Workspace Check (`pnpm run check:workspace`)

- **Command:** `pnpm run check:workspace`
- **Exit Code:** `0`

```text
PASS: 20 Markdown files; 48 relative links; balanced fences; 10 migrations (stage1=16, stage3-ws1=7, total=23 application tables, zero O-04 objects)
Stage 1 preserved core fingerprint (75 files, excl. versioned check-workspace.mjs): a82f7de36f85f3086957b02b2942e9dda1831dc1103ed2b6405b9a10a4b959fd
Workspace fingerprint (88 files; docs/generated excluded): e9df4a505e4167c32a4beadf42b353dd2d91ffc04cb293259f20cdf2ca303fd4
```

---

## 7. Production Build (`pnpm build`)

- **Command:** `pnpm build` (`next build --webpack`)
- **Exit Code:** `0`

```text
▲ Next.js 16.4.5 (webpack)
- Environments: .env.local
✓ Running next.config.ts took 233ms
✓ Compiled successfully in 7.9s
  Finished TypeScript in 5.4s ...
✓ Generating static pages using 11 workers (17/17) in 1257ms

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/[...segments]
├ ƒ /api/businesses/[businessId]/ai/budget
├ ƒ /api/dev-demo-creds
├ ○ /audit
├ ○ /contacts
├ ○ /expenses
├ ○ /inventory
├ ○ /invoices
├ ○ /login
├ ○ /members
├ ○ /payments
├ ○ /products
├ ○ /sales
├ ○ /services
├ ○ /settings
└ ○ /workspaces/new
```
