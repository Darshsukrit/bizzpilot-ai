# BIZPILOT AI — STAGE 3 WS-2 RAW VERIFICATION EVIDENCE

**Audit Date:** November 27, 2026  
**Environment:** Windows (x64), Node.js `v24.15.0` (engine warning: wanted `22.23.3`), `pnpm@10.28.2`, local PostgreSQL 15 (`127.0.0.1:54322`), Supabase Auth (`127.0.0.1:54321`), Next.js `16.4.5` (`127.0.0.1:3000`).  
**Note:** All 8 commands below were executed fresh during the November 27, 2026 read-only acceptance audit.

---

## 1. WS-2 Adversarial Integration Suite

- **Command:** `node --conditions=react-server --import tsx --test tests/integration/ws2-ai-adapters.test.ts`
- **Exit Code:** `0`
- **Scope Caveat:** Uses `MockAiProvider` for Tests 1–16 & 18 and stubbed `customFetch` for Test 17; Tests 9, 13, 14 invoke raw `app_private` RPCs directly. **0 real OpenAI API calls executed.**

```text
▶ WS-2 AI BUDGET & OPENAI ADAPTERS — 18 ADVERSARIAL TESTS
  ✔ 1. Successful LLM request and settlement (121.4106ms)
  ✔ 2. Successful embedding request and settlement (39.7343ms)
  ✔ 3. Provider failure and reservation release (78.0508ms)
  ✔ 4. Provider timeout triggers release (77.6684ms)
  ✔ 5. Budget exhaustion -> HTTP 429 AI_BUDGET_EXCEEDED (zero provider calls) (93.3337ms)
  ✔ 6. Concurrent requests competing for remaining budget (232.1308ms)
  ✔ 7. Duplicate request / idempotency behavior (60.616ms)
  ✔ 8. Retry without double charging (139.3372ms)
  ✔ 9. Expired reservation and late settlement (199.4734ms)
  ✔ 10. Actual cost exceeding reservation (unclamped recording) (78.6138ms)
  ✔ 11. Overrun > 25% creates attention item (132.0853ms)
  ✔ 12. 70% warning threshold (108.1842ms)
  ✔ 13. Calendar-month rollover preserves prior month boundary (106.2593ms)
  ✔ 14. Tenant isolation: cross-tenant access denied (93.6565ms)
  ✔ 15. Member permissions & budget visibility restrictions (66.2599ms)
  ✔ 16. Provider errors and malformed responses release reservation (68.4285ms)
  ✔ 17. Strict output-token enforcement (83.5818ms)
  ✔ 18. No outbound provider calls when budget exhausted (117.5257ms)
✔ WS-2 AI BUDGET & OPENAI ADAPTERS — 18 ADVERSARIAL TESTS (2507.9827ms)
ℹ tests 19
ℹ suites 0
ℹ pass 19
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 33319.2739
```

---

## 2. WS-1 Database Foundation Regression Suite

- **Command:** `node --conditions=react-server --import tsx --test tests/integration/ws1-database-foundation.test.ts`
- **Exit Code:** `0`

```text
▶ WS-1 DATABASE FOUNDATION — SCHEMA, FORCE RLS, ISOLATION & ATOMIC AI BUDGET
  ✔ 1. Migration objects, pgvector(1536), FORCE RLS & zero O-04 leakage (44.4718ms)
  ✔ 2. Privilege boundaries: authenticated cannot read app_private or call budget RPCs directly (187.0008ms)
  ✔ 3. Cross-tenant & Member RLS isolation on budgets, conversations, messages, memory_items (486.2706ms)
  ✔ 4. Atomic AI budget: reserve, idempotency, concurrency cap, unclamped overrun, late settlement & release (1044.0152ms)
  ✔ 5. Additional security boundaries: cross-actor settle/release denial, projection_rows denial, pending_confirmation hidden (517.1882ms)
  ✔ 6. Adversarial integrity: validate_attention_source NOT_FOUND, Member invoice attention blocked, memory NULL/supersedes_id blocked (570.9003ms)
  ✔ 7. Adversarial budget: IDEMPOTENCY_KEY_REUSE, mid-flight deactivation/disable, released->settled_late, bigint overflow & immutability (951.0256ms)
  ✔ 8. Stage 1 module compatibility & anon denial across all 6 WS-1 views (1137.2506ms)
  ✔ 9. Closure adversarial suite: cross-midnight rollover, attention ON CONFLICT & invoice, Member A/B messages & user memory, ai_usage_events denial, UPDATE immutability (995.4605ms)
✔ WS-1 DATABASE FOUNDATION — SCHEMA, FORCE RLS, ISOLATION & ATOMIC AI BUDGET (6389.2566ms)
ℹ tests 10
ℹ suites 0
ℹ pass 10
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7221.3857
```

---

## 3. Authenticated Business Workflows

- **Command:** `node --conditions=react-server --import tsx --test tests/integration/authenticated-workflows.test.ts`
- **Exit Code:** `0`

```text
Starting Test Run [runId: 91f406d5] against http://127.0.0.1:3000/api
Supabase Auth: http://127.0.0.1:54321 | Database: 127.0.0.1:54322/postgres
================================================================

▶ BIZPILOT AI — AUTHENTICATED BUSINESS WORKFLOW VERIFICATION
  ✔ Phase 1: Authenticate and Provision Genuine Local Identities (1052.6796ms)
  ✔ Phase 2: Authentication Envelope & Forged Token Rejection (832.2939ms)
  ✔ Phase 3: Workspace Creation & Database State Verification (200.1628ms)
  ✔ Phase 4: Tenant Isolation (Cross-Tenant Access Rejection) (133.2624ms)
  ✔ Phase 5: Contacts Management & Archive Flow (338.6494ms)
  ✔ Phase 6: Merchandise Catalog & Stock Movement Invariants (282.6103ms)
  ✔ Phase 7: Retail POS Checkout & Exact Inventory Decrement (263.7343ms)
  ✔ Phase 8: Insufficient Stock Invariant Rejection (123.0086ms)
  ✔ Phase 9: Sale Void & Compensating Stock Restoration (148.8244ms)
  ✔ Phase 10: Service Invoicing & Exact Fractional Math (381.7793ms)
  ✔ Phase 11: Inward Payment & Append-Only Reversal Ledger (860.7625ms)
  ✔ Phase 12: Operating Expenses & Member Projection Isolation (1030.3786ms)
  ✔ Phase 13: RBAC Restrictions & Sensitive Cost Field Stripping (497.2768ms)
  ✔ Phase 14: Idempotency Enforcement (Replay vs Conflict) (344.127ms)
Logged audit actions count: 22

================================================================
ALL 15 AUTHENTICATED WORKFLOW INTEGRATION SCENARIOS PASSED.
================================================================

  ✔ Phase 15: Security Audit Log Stream Verification (146.8748ms)
✔ BIZPILOT AI — AUTHENTICATED BUSINESS WORKFLOW VERIFICATION (6645.4845ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7579.1353
```

---

## 4. Unit Tests

- **Command:** `pnpm test` (`node --conditions=react-server --import tsx --test tests/unit/*.test.ts`)
- **Exit Code:** `0`
- **Counts:** 32 passed, 0 failed, 0 skipped (`duration_ms 1886.2015`).

---

## 5. TypeScript Typecheck

- **Command:** `pnpm run typecheck` (`tsc --noEmit`)
- **Exit Code:** `0` (0 errors)

---

## 6. ESLint

- **Command:** `pnpm run lint` (`eslint src tests scripts`)
- **Exit Code:** `0` (0 errors, 0 warnings)

---

## 7. Workspace Integrity Check

- **Command:** `pnpm run check:workspace` (`node scripts/check-workspace.mjs`)
- **Exit Code:** `0`

```text
PASS: 20 Markdown files; 48 relative links; balanced fences; 9 migrations (stage1=16, stage3-ws1=7, total=23 application tables, zero O-04 objects)
Stage 1 preserved core fingerprint (75 files, excl. versioned check-workspace.mjs): f9b75ef79067f8d1c7089a8c079512a876d7d92db5eb5ac05d83f6de938dec2f
Workspace fingerprint (87 files; docs/generated excluded): 6b4fa62dfa0a81e4779efb6c045eff9e379ab7fcfcdd3d6f3ef94194c105f192
```

---

## 8. Production Build

- **Command:** `pnpm build` (`next build --webpack`)
- **Exit Code:** `0`

```text
▲ Next.js 16.4.5 (webpack)
- Environments: .env.local
✓ Running next.config.ts took 161ms
✓ Compiled successfully in 7.5s
  Finished TypeScript in 6.2s ...
✓ Generating static pages using 11 workers (17/17) in 1492ms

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
