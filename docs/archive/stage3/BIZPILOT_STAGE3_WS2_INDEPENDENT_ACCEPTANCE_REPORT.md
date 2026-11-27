# BIZPILOT AI — STAGE 3 WS-2 INDEPENDENT ACCEPTANCE AUDIT REPORT

**Audit Date:** November 27, 2026  
**Authorization:** Read-Only Independent Acceptance Audit & Evidence Reconciliation  
**Target Workstream:** Stage 3 / WS-2 — AI Budget & OpenAI Adapters  
**Final Verdict:** **REJECT** *(Remediation required before WS-2 acceptance or WS-3 start)*

---

## 1. Executive Verdict

**VERDICT: REJECT**

Although all 8 local verification commands executed with exit code `0` and WS-2 stayed strictly within scope (zero WS-3, WS-4, O-04, Stage 2, or Stage 1 migration changes), independent read-only inspection by three adversarial reviewers uncovered **three CRITICAL defects** that break real OpenAI Responses API calls, break the `GET /api/businesses/[businessId]/ai/budget` route at runtime, and allow duplicate outbound provider spend on in-flight idempotency replays—alongside **six HIGH** security, reliability, and test-coverage gaps.

Per audit governance, no files were modified during this audit. All findings must be remediated and re-audited before WS-2 can be accepted.

---

## 2. Independent Reviewer Verdicts

| Reviewer Role | Subagent | Explicit Verdict | Key Basis |
|---|---|---|---|
| **Security & Architecture** | `egm-design` | **REJECT** | 2 CRITICAL (`output_text` parsing, `contextSchema` missing `'ai'`), 3 HIGH (DB superuser fallback/pool export, direct provider bypass exports, timeout/NaN retry bugs), 2 MEDIUM, 1 LOW |
| **Financial Accounting & Budget** | `egm-codebase-details` | **CONDITIONAL ACCEPT** | 1 CRITICAL (`replayed && status === 'active'` duplicate provider calls), 3 HIGH (replay financial fields omitted, replay `warning70Pct` omitted, unvalidated token counts), 2 MEDIUM, 1 LOW, 1 INFO |
| **Test Completeness & Integrity** | `egm-structural` | **CONDITIONAL ACCEPT** | 2 HIGH (`budget/route.ts` 0% tested + `ZodError` 500 bug; `OpenAIAdapter` error/retry/timeout/embedding/fallback paths untested + mock disclosure), 2 MEDIUM, 1 LOW |

---

## 3. Consolidated Findings Register

### CRITICAL (Blockers)

1. **C-01 [CRITICAL] — OpenAI Responses API (`gpt-5-mini`) Response Parsing Fails on Real Payloads**
   - **Location:** [`src/server/ai/openai-adapter.ts#L115-L120`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/openai-adapter.ts#L115-L120)
   - **Detail:** Filters only `data.output[0].content` for `c.type === 'text'`. In OpenAI's `/v1/responses` API, text blocks use `type: 'output_text'` (not `'text'`), and reasoning models like `gpt-5-mini` can emit a `{ type: 'reasoning' }` item at `data.output[0]` before `{ type: 'message' }` at `data.output[1]`. Real Responses API calls will return empty `content = ''`.
   - **Note on SDK:** [`package.json#L24-L34`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/package.json#L24-L34) confirms the `openai` npm SDK is not installed; `OpenAIAdapter` uses native `fetch`.

2. **C-02 [CRITICAL] — `GET /api/businesses/[businessId]/ai/budget` Broken by `contextSchema` Module Mismatch**
   - **Location:** [`src/shared/contracts.ts#L6,L43-L45`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/shared/contracts.ts#L6), [`src/server/dal.ts#L11-L12`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/dal.ts#L11-L12), [`src/app/api/businesses/[businessId]/ai/budget/route.ts#L28,L36`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/ai/budget/route.ts#L28)
   - **Detail:** `route.ts` calls `resolveContext(session, businessId)`, which validates `resolve_context` against `contextSchema` where `moduleKey = z.enum(['contacts', 'expenses', 'retail', 'service'])` (no `'ai'`). If the DB returns `'ai'`, `resolveContext` throws `503 TEMPORARY_FAILURE`; if it omits `'ai'`, `route.ts:36` returns `403 MODULE_DISABLED`. The endpoint cannot succeed for an `'ai'`-enabled business.

3. **C-03 [CRITICAL] — In-Flight Replay (`replayed && status === 'active'`) Permits Duplicate Outbound Provider Calls & Unaccounted Spend**
   - **Location:** [`src/server/ai/budget-engine.ts#L61-L82,L142-L162`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/budget-engine.ts#L61-L82), [`202611260002_ws1_remediation.sql#L296-L302,L399-L401`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/supabase/migrations/202611260002_ws1_remediation.sql#L296-L302)
   - **Detail:** `budget-engine.ts` only short-circuits when `reservation.replayed && reservation.status !== 'active'`. A concurrent/retried request with the same `idempotencyKey` while the first is still `active` receives `replayed: true, status: 'active'`, falls through, and invokes OpenAI a second time. `settle_ai_budget` only settles the first to arrive and ignores the second, leaving duplicate provider spend unaccounted for.

### HIGH

4. **H-01 [HIGH] — Hardcoded Local Superuser DB Fallback & Unscoped Pool Export**
   - **Location:** [`src/server/ai/db.ts#L19-L24,L43-L55`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/db.ts#L19-L24), [`src/server/ai/index.ts#L20`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/index.ts#L20)
   - **Detail:** Missing `BIZPILOT_DATABASE_URL`/`DATABASE_URL` falls back to `postgres:postgres@127.0.0.1:54322/postgres` instead of failing closed. Re-exporting `getDatabasePool()` and `executeAsBizpilotCommand(actorUserId, ...)` from `index.ts` exposes raw DB access and arbitrary `actorUserId` impersonation to any server caller.

5. **H-02 [HIGH] — Direct Provider-Call Bypasses Exported from `src/server/ai/index.ts`**
   - **Location:** [`src/server/ai/index.ts#L21,L26-L35`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/index.ts#L21)
   - **Detail:** Exports `OpenAIAdapter` and `getAiProvider()`, allowing callers to invoke `.generateCompletion()` / `.generateEmbedding()` directly without budget reservation or settlement.

6. **H-03 [HIGH] — Timeouts (`TimeoutError`) & `SyntaxError` Retried 3x; `NaN` `maxOutputTokens` Serializes as `null`**
   - **Location:** [`src/server/ai/openai-adapter.ts#L48-L51,L83,L155-L163,L209,L265-L273`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/openai-adapter.ts#L48-L51)
   - **Detail:** `AbortSignal.timeout` throws `DOMException` (`TimeoutError`), which is not an `AiProviderError` and gets retried 2 more times (up to 90s+). Invalid `maxOutputTokens: NaN` evaluates to `NaN` and serializes as `max_output_tokens: null`.

7. **H-04 [HIGH] — `settle_ai_budget` & `reserve_ai_budget` Replays Omit Financial Fields and `warning70Pct`**
   - **Location:** [`202611260002_ws1_remediation.sql#L296-L302,L399-L401`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/supabase/migrations/202611260002_ws1_remediation.sql#L296-L302), [`src/server/ai/db.ts#L114,L138-L140`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/db.ts#L114), [`src/server/ai/budget-engine.ts#L61-L82`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/budget-engine.ts#L61-L82)
   - **Detail:** `settle_ai_budget` replay omits `actualProviderMicrousd` (`String(undefined)` -> `"undefined"`), `overrunMicrousd`, and `lateSettlement`; `reserve_ai_budget` replay omits `warning70Pct` (`Boolean(undefined)` -> `false`).

8. **H-05 [HIGH] — Unvalidated Token Counts (`NaN`, `Infinity`, floats, negatives) in `OpenAIAdapter` & `pricing.ts`**
   - **Location:** [`src/server/ai/openai-adapter.ts#L129,L245`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/openai-adapter.ts#L129), [`src/server/ai/pricing.ts#L30-L31,L44`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/pricing.ts#L30-L31)
   - **Detail:** `typeof tokensIn === 'number'` accepts `NaN`, `Infinity`, floats (`RangeError` in `BigInt(...)`, triggering retries), and negative values (clamped in `pricing.ts` but sent raw to `settle_ai_budget`, causing `VALIDATION_ERROR` post-call and leaving the reservation `active`).

9. **H-06 [HIGH] — `GET .../ai/budget` Untested (0% Coverage) & `OpenAIAdapter` Error/Retry/Timeout/Embedding Paths Untested**
   - **Location:** [`tests/integration/ws2-ai-adapters.test.ts`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/tests/integration/ws2-ai-adapters.test.ts), [`BIZPILOT_STAGE3_WS2_TEST_EVIDENCE.md#L70-L71`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/BIZPILOT_STAGE3_WS2_TEST_EVIDENCE.md#L70-L71)
   - **Detail:** Test 15 calls `getBudgetVisibility()` directly and never invokes `GET` in `route.ts` (overstated in `BIZPILOT_STAGE3_WS2_TEST_EVIDENCE.md`). 17 of 18 tests use `MockAiProvider`; `OpenAIAdapter.generateEmbedding`, retry/backoff, `AbortSignal.timeout`, malformed JSON, fallback estimation, and `503 AI_CONFIG_ERROR` are untested. Zero real OpenAI API calls were executed.

### MEDIUM

10. **M-01 [MEDIUM] — `dbGetAiMonthlyBudget` Can Return a Stale Prior-Month Row**
    - **Location:** [`src/server/ai/db.ts#L169-L174`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/db.ts#L169-L174) — Queries `ORDER BY created_at DESC LIMIT 1` without filtering `budget_month` to the current business-timezone month.
11. **M-02 [MEDIUM] — `AI_BUDGET_EXCEEDED` Missing from `src/server/errors.ts` & Invalid UUID Returns `500` on `budget/route.ts`**
    - **Location:** [`src/server/errors.ts#L3-L11`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/errors.ts#L3-L11), [`src/app/api/businesses/[businessId]/ai/budget/route.ts#L26,L64-L67`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/app/api/businesses/%5BbusinessId%5D/ai/budget/route.ts#L26)
12. **M-03 [MEDIUM] — Embedding `dimensions` Not Enforced & Unknown `model` Silently Falls Back in `pricing.ts`**
    - **Location:** [`src/server/ai/openai-adapter.ts#L183,L240`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/openai-adapter.ts#L183), [`src/server/ai/pricing.ts#L29,L43`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/src/server/ai/pricing.ts#L29)
13. **M-04 [MEDIUM] — 3 of 18 Tests Bypass `src/server/ai/` & `check-workspace.mjs` Over-Excludes `src/app/api/businesses`**
    - **Location:** [`tests/integration/ws2-ai-adapters.test.ts#L464-L526,L639-L717`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/tests/integration/ws2-ai-adapters.test.ts#L464-L526) (Tests 9, 13, 14), [`scripts/check-workspace.mjs#L86`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/scripts/check-workspace.mjs#L86) (`!f.startsWith('src/app/api/businesses')` excludes Stage 1 business routes rather than only `.../ai`).

### LOW

14. **L-01 [LOW] — Suppressed `release_ai_budget` Errors in `budget-engine.ts:90-94,169-173`**
15. **L-02 [LOW] — Test 17 Mutates `process.env.BIZPILOT_OPENAI_API_KEY` Without Cleanup (`ws2-ai-adapters.test.ts:796`)**

---

## 4. Reproduced Verification Summary

All 8 checks were re-executed fresh during this audit with exit code `0` (full raw outputs in [`BIZPILOT_STAGE3_WS2_RAW_VERIFICATION_EVIDENCE.md`](file:///c:/Users/DARSH%20SUKRIT%20G/Desktop/bizpilot-ai/BIZPILOT_STAGE3_WS2_RAW_VERIFICATION_EVIDENCE.md)):

| # | Check | Exit Code | Observed Count / Result |
|---|---|---|---|
| 1 | WS-2 Adversarial Integration Suite | `0` | **19/19 PASS** (1 suite + 18 subtests; mock OpenAI + live local DB) |
| 2 | WS-1 Database Foundation Regression | `0` | **10/10 PASS** (1 suite + 9 subtests) |
| 3 | Authenticated Business Workflows | `0` | **16/16 PASS** (1 suite + 15 phases) |
| 4 | Unit Tests (`pnpm test`) | `0` | **32/32 PASS** |
| 5 | TypeScript Typecheck (`pnpm run typecheck`) | `0` | **0 errors** |
| 6 | ESLint (`pnpm run lint`) | `0` | **0 errors, 0 warnings** |
| 7 | Workspace Integrity (`pnpm run check:workspace`) | `0` | **PASS** (20 docs, 48 links, 9 migrations, 23 tables, 0 O-04 objects) |
| 8 | Production Build (`pnpm build`) | `0` | **PASS** (Next.js 16.4.5; 17 static pages + 3 API routes) |

---

## 5. Changed-File Inventory & Scope Verification

- **Created by WS-2 (8 files):**
  - `src/server/ai/types.ts`, `src/server/ai/pricing.ts`, `src/server/ai/db.ts`, `src/server/ai/openai-adapter.ts`, `src/server/ai/budget-engine.ts`, `src/server/ai/index.ts`
  - `src/app/api/businesses/[businessId]/ai/budget/route.ts`
  - `tests/integration/ws2-ai-adapters.test.ts`
- **Modified by WS-2 (1 file):**
  - `scripts/check-workspace.mjs` (Stage 1 filter updated; see Finding M-04)
- **Scope & Integrity Confirmed:**
  - Zero WS-3, WS-4, O-04, or Stage 2 files/tables/roles.
  - Zero hosted/production infrastructure changes.
  - Zero historical Stage 1 migration modifications (`202610240001`–`202610240007` untouched).
  - Stage 1 core fingerprint: `f9b75ef79067f8d1c7089a8c079512a876d7d92db5eb5ac05d83f6de938dec2f` (75 files).
  - No `.git` directory initialized in `bizpilot-ai`; zero Git operations performed.

---

## 6. Next Step

WS-2 is **REJECTED**. Do not begin WS-3. Remediate all CRITICAL and HIGH findings (C-01 through C-03, H-01 through H-06) and M-01 through M-04 under a bounded WS-2 remediation authorization, then re-run independent acceptance verification.
