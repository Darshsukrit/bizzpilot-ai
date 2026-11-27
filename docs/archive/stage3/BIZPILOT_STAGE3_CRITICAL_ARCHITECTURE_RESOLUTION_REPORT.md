# BIZPILOT AI — STAGE 3 CRITICAL ARCHITECTURE RESOLUTION REPORT

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Authoritative Prerequisite:** Stage 1 Accepted Local Baseline (`2e1ba9d74739fed2f087bf6de15edd97f2ccaec05c8d5e95f713c05a8556e762`)

---

## 1. Executive Summary

This resolution pass eliminates every architectural, security, accounting, RLS, and cross-document defect identified in `BIZPILOT_STAGE3_POST_REMEDIATION_INDEPENDENT_VERIFICATION_REPORT.md` without modifying any Stage 1 source code, migrations, dependencies, or Git state.

---

## 2. Key Architectural Resolutions

1. **AI Budget & Accounting (`CH-C1`, `CH-C2`):** Eliminated `LEAST(actual, reserved * 1.25)`. `settle_ai_budget` always records 100% of `actual_provider_microusd`, tracks `overrun_microusd`, supports `expired -> settled_late` without dropping late-call costs, enforces `ai_monthly_budgets -> ai_usage_reservations` lock ordering, and standardizes `429 AI_BUDGET_EXCEEDED` across all outbound LLM/embedding calls.
2. **Worker & Storage Security (`CH-A3`, `CH-A4`, `C-01`, `C-02`, `C-05`):** Retired the unpropagated 5-role split; standardized `bizpilot_drain_session` + `bizpilot_worker_session` + `bizpilot_worker` (`NOLOGIN`), DB-backed `worker_rate_limits` and Supavisor-safe `worker_drain_locks`, `consume_worker_nonce(p_nonce, p_ttl_seconds)`, `p_claim_token text` across all RPCs, and user JWT browser uploads + scoped Storage service principal for background workers.
3. **RLS & Data Integrity (`CH-E1`, `CH-E3`, `CH-E5`):** Migration owner owns all 14 Stage 3 tables; all 14 tables have `FORCE ROW LEVEL SECURITY` and explicit `bizpilot_command`/`bizpilot_worker` policies; `ai_monthly_budgets` gains surrogate `id uuid` + `UNIQUE(business_id, id)` for `attention_items.source_id`; `idempotency_records.status` is restored to `('started','committed','expired')` per `supabase/migrations/202610240007_idempotency_retention.sql:8-9`.

---

## 3. Open Owner Gates

`O-02`, `O-04`, `O-05`, and `O-08` remain **`PROPOSED / APPROVAL_REQUIRED`** in `BIZPILOT_STAGE3_OWNER_DECISION_PACKET.md`. No Stage 3 implementation is authorized.
