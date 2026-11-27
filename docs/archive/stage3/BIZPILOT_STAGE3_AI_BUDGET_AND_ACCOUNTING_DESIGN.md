# BIZPILOT AI — STAGE 3 AI BUDGET AND ACCOUNTING DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (`O-02`, `D-042`, `D-043`)

---

## 1. Accounting Principles (Resolving `CH-C1` & `CH-C2`)

1. **No Silent Under-Recording:** `LEAST(actual, reserved * 1.25)` is **eliminated**. The ledger always records 100% of `actual_provider_microusd` in `ai_monthly_budgets.settled_microusd` and `ai_usage_events.actual_provider_microusd`.
2. **Explicit Separation of Financial Quantities:**
   - `reserved_microusd`: Pre-call hold deducted from available budget during an in-flight call.
   - `estimated_microusd`: Pre-call heuristic estimate (or conservative fallback when provider omits usage headers).
   - `actual_provider_microusd`: Full unclamped provider cost computed from reported tokens and the locked `pricing_version`.
   - `settled_microusd`: Running monthly total of all `actual_provider_microusd` charges.
   - `overrun_microusd`: `GREATEST(0, actual_provider_microusd - reserved_microusd)` recorded per event for reconciliation and admin alerting (`attention_items`).
   - `unreconciled_liability_microusd`: Any provider invoice delta reconciled out-of-band by an Owner/Admin.
3. **What the 25% Threshold Means:** It is a **post-call overrun alert threshold** (`overrun_microusd > reserved_microusd * 0.25` triggers an `ai_budget` `attention_item` for Owner/Admin), NOT a cap that discards recorded cost.
4. **100% Cap Semantics (`429 AI_BUDGET_EXCEEDED`):** When `reserved_microusd + settled_microusd >= cap_microusd`, **all** outbound LLM and embedding calls (`assistant_chat`, `doc_embed`, `memory_embed`) fail closed with `429 AI_BUDGET_EXCEEDED`, while Stage 1 operations and document `DELETE`/purge remain 100% available.

---

## 2. State Machine & Concurrency-Safe Lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: reserve_ai_budget (locks ai_monthly_budgets FOR UPDATE, checks headroom)
  active --> settled: settle_ai_budget (releases hold, adds full actual_provider_microusd)
  active --> released: release_ai_budget (provider failed before billable work)
  active --> expired: reaper inside reserve_ai_budget (expires_at < now())
  expired --> settled_late: settle_ai_budget (adds full actual_provider_microusd; no hold decrement)
```

### Lock Acquisition Order (Deadlock Prevention)
Every budget RPC (`reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget`) acquires `FOR UPDATE` in the **exact same order**:
1. **`app_private.ai_monthly_budgets`** `(business_id, budget_month)` `FOR UPDATE`
2. **`app_private.ai_usage_reservations`** `(id)` `FOR UPDATE`

This strictly eliminates AB-BA deadlocks under concurrent reservations, settlements, and reaper runs.

---

## 3. Exact Database Tables, Constraints & Indexes

- **`app_private.ai_monthly_budgets`:** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `business_id uuid NOT NULL REFERENCES app_private.businesses(id)`, `budget_month date NOT NULL`, `cap_microusd bigint NOT NULL CHECK (cap_microusd > 0)`, `reserved_microusd bigint NOT NULL DEFAULT 0 CHECK (reserved_microusd >= 0)`, `settled_microusd bigint NOT NULL DEFAULT 0 CHECK (settled_microusd >= 0)`, `pricing_version text NOT NULL`, `updated_at timestamptz NOT NULL DEFAULT now()`, `PRIMARY KEY (business_id, budget_month)`, `UNIQUE (business_id, id)`.
- **`app_private.ai_usage_reservations`:** `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `business_id uuid NOT NULL`, `budget_month date NOT NULL`, `actor_user_id uuid`, `idempotency_key uuid NOT NULL`, `operation text NOT NULL CHECK (operation IN ('assistant_chat','doc_embed','memory_embed'))`, `pricing_version text NOT NULL`, `reserved_microusd bigint NOT NULL CHECK (reserved_microusd > 0)`, `status text NOT NULL CHECK (status IN ('active','settled','settled_late','released','expired'))`, `expires_at timestamptz NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`, `UNIQUE (business_id, id)`, `UNIQUE (business_id, operation, idempotency_key)`, `FOREIGN KEY (business_id, budget_month) REFERENCES app_private.ai_monthly_budgets(business_id, budget_month)`, `CHECK (operation = 'doc_embed' OR actor_user_id IS NOT NULL)`. Index: `(expires_at) WHERE status = 'active'`.
- **`app_private.ai_usage_events`:** `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `business_id uuid NOT NULL`, `reservation_id uuid NOT NULL UNIQUE`, `actor_user_id uuid`, `operation text NOT NULL`, `model text NOT NULL`, `pricing_version text NOT NULL`, `tokens_in integer NOT NULL CHECK (tokens_in >= 0)`, `tokens_out integer NOT NULL CHECK (tokens_out >= 0)`, `reserved_microusd bigint NOT NULL CHECK (reserved_microusd >= 0)`, `actual_provider_microusd bigint NOT NULL CHECK (actual_provider_microusd >= 0)`, `overrun_microusd bigint NOT NULL CHECK (overrun_microusd >= 0)`, `usage_estimated boolean NOT NULL`, `late_settlement boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL DEFAULT now()`, `FOREIGN KEY (business_id, reservation_id) REFERENCES app_private.ai_usage_reservations(business_id, id)`, `CHECK (operation = 'doc_embed' OR actor_user_id IS NOT NULL)`. Indexes: `(business_id, created_at)`, `(business_id, actor_user_id, created_at)`.

---

## 4. Exact Function Signatures (`SECURITY DEFINER`, `OWNER TO bizpilot_command`, `SET search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`)

1. **`app_private.reserve_ai_budget(p_business_id uuid, p_actor_user_id uuid, p_operation text, p_pricing_version text, p_max_microusd bigint, p_idempotency_key uuid) returns jsonb`**
   - Computes `v_month` from `business_settings.timezone`. Upserts `ai_monthly_budgets` if missing on monthly rollover.
   - Locks `ai_monthly_budgets` `FOR UPDATE`.
   - Checks `ai_usage_reservations` on `(business_id, operation, idempotency_key)`: if found, returns `{ reservationId, status, reservedMicrousd, replayed: true }` without re-reserving.
   - Reaps `active` reservations with `expires_at < now()` (`status = 'expired'`, decrementing `reserved_microusd`).
   - Checks `(reserved_microusd + settled_microusd + p_max_microusd) <= cap_microusd`. If false, returns `{ allowed: false, code: 'AI_BUDGET_EXCEEDED' }` (mapped to `429 AI_BUDGET_EXCEEDED`).
   - Increments `reserved_microusd`, inserts `active` reservation (`expires_at = now() + interval '5 minutes'`), and returns `{ allowed: true, reservationId, reservedMicrousd, warning70Pct }`.
2. **`app_private.settle_ai_budget(p_reservation_id uuid, p_model text, p_tokens_in integer, p_tokens_out integer, p_actual_microusd bigint, p_usage_estimated boolean) returns jsonb`**
   - Reads `(business_id, budget_month)` for `p_reservation_id`; locks `ai_monthly_budgets` `FOR UPDATE` first, then `ai_usage_reservations` `FOR UPDATE`.
   - Reads `v_reserved`, `v_actor`, `v_pricing_version`, `v_operation`, `v_status` from the locked row.
   - If `v_status IN ('settled','settled_late','released')`, returns `{ settled: true, replayed: true }`.
   - Computes `v_overrun := GREATEST(0, p_actual_microusd - v_reserved)`.
   - If `v_status = 'active'`: updates `ai_monthly_budgets` (`reserved_microusd = reserved_microusd - v_reserved`, `settled_microusd = settled_microusd + p_actual_microusd`), sets reservation `status = 'settled'`, `v_late := false`.
   - If `v_status = 'expired'`: updates `ai_monthly_budgets` (`settled_microusd = settled_microusd + p_actual_microusd`), sets reservation `status = 'settled_late'`, `v_late := true`.
   - Inserts `ai_usage_events` with full `p_actual_microusd`, `v_overrun`, `v_pricing_version`, `p_usage_estimated`, `v_late`.
3. **`app_private.release_ai_budget(p_reservation_id uuid) returns jsonb`**
   - Locks `ai_monthly_budgets` `FOR UPDATE` then `ai_usage_reservations` `FOR UPDATE`. Only if `status = 'active'`, sets `status = 'released'` and decrements `reserved_microusd` by `v_reserved`.

### Missing Usage Metadata & Failure Matrix
- **Input Validation (`reserve_ai_budget`):** Rejects `p_max_microusd <= 0` (`VALIDATION_ERROR`) before locking `ai_monthly_budgets`.
- **Missing usage headers:** Server computes `ceil(input_chars / 4) * in_rate + max_output_tokens * out_rate` using `pricing_version`, sets `p_usage_estimated = true`, and settles via `settle_ai_budget`.
- **Provider failure before output (4xx/5xx/timeout with no billable usage):** Calls `release_ai_budget`.
- **Monthly rollover:** `budget_month = date_trunc('month', now() AT TIME ZONE business_timezone)::date`; new month starts at `0` reserved and `0` settled.
