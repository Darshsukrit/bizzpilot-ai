# BIZPILOT AI — STAGE 3 RLS AND TENANT ISOLATION MATRIX

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (All 14 Stage 3 tables; zero migrations created)

---

## 1. Ownership, `projection_rows` & `FORCE ROW LEVEL SECURITY` Rules

1. **Table Owner:** **Migration owner** owns all 14 Stage 3 tables (`IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md:55`). `bizpilot_command`, `bizpilot_worker`, and `bizpilot_budget` are **not** table owners.
2. **`FORCE ROW LEVEL SECURITY`:** Enabled on all 14 tables. `REVOKE ALL ON app_private.<table> FROM PUBLIC, anon, authenticated, bizpilot_worker_session, bizpilot_drain_session`.
3. **Dedicated `NOLOGIN` `SECURITY DEFINER` Role Separation (Preventing `projection_rows` Bypass):**
   - `bizpilot_command` (`NOLOGIN`, `NOBYPASSRLS`) owns `bizpilot_api.projection_rows` (`202610240005_reads.sql:54-62`) and user-facing `bizpilot_api` commands; its `FOR SELECT` RLS policies strictly enforce authenticated tenant/role/module predicates.
   - `bizpilot_budget` (`NOLOGIN`, `NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`) owns `reserve_ai_budget`, `settle_ai_budget`, and `release_ai_budget` (so `bizpilot_command` never holds `USING (true)` on `ai_monthly_budgets`, `ai_usage_reservations`, or `ai_usage_events`, and `doc_embed` worker calls with `auth.uid() IS NULL` can emit `ai_budget` `attention_items`).
   - `bizpilot_worker` (`NOLOGIN`, `NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`) owns `claim_document_job`, `renew_document_job`, `complete_document_job`, `fail_document_job`, `complete_document_purge`, `consume_worker_nonce`, `check_worker_rate_limit`, `acquire_drain_lock`, and `release_drain_lock`.

---

## 2. Complete 14-Table RLS Matrix (Valid Single-Command PostgreSQL Policies)

| Table | Owner | Client `SELECT` | `bizpilot_command` Policies (Single-Command SQL) | `bizpilot_worker` / `bizpilot_budget` Policies (Single-Command SQL) |
|---|---|---|---|---|
| `documents` | Migration owner | `bizpilot_api` view | `FOR SELECT`: `app_private.can_access(business_id, 'documents')`; `FOR INSERT`/`FOR UPDATE`: `app_private.can_access(business_id, 'documents') AND app_private.actor_role(business_id) IN ('owner','admin')` | `bizpilot_worker`: `FOR SELECT` `USING (true)`; `FOR UPDATE` `USING (true) WITH CHECK (true)` |
| `document_chunks` | Migration owner | **PROHIBITED** | `FOR SELECT`: `app_private.can_access(business_id, 'documents')` *(inside `search_documents`)* | `bizpilot_worker`: `FOR SELECT` `USING (true)`; `FOR INSERT` `WITH CHECK (true)`; `FOR DELETE` `USING (true)` |
| `document_jobs` | Migration owner | `bizpilot_api` view (`Owner/Admin`) | `FOR SELECT`: `app_private.can_access(business_id, 'documents') AND app_private.actor_role(business_id) IN ('owner','admin')`; `FOR INSERT`/`FOR UPDATE`: same | `bizpilot_worker`: `FOR SELECT` `USING (true)`; `FOR INSERT` `WITH CHECK (true)`; `FOR UPDATE` `USING (true) WITH CHECK (true)` |
| `conversations` | Migration owner | `bizpilot_api` view | `FOR ALL`: `USING (app_private.can_access(business_id, 'ai') AND owner_user_id = auth.uid()) WITH CHECK (app_private.can_access(business_id, 'ai') AND owner_user_id = auth.uid())` | None |
| `messages` | Migration owner | `bizpilot_api` view | `FOR SELECT`: `USING (EXISTS (SELECT 1 FROM app_private.conversations c WHERE c.business_id = messages.business_id AND c.id = messages.conversation_id AND c.owner_user_id = auth.uid() AND app_private.can_access(c.business_id, 'ai')))`; `FOR INSERT`: `WITH CHECK (EXISTS (SELECT 1 FROM app_private.conversations c WHERE c.business_id = messages.business_id AND c.id = messages.conversation_id AND c.owner_user_id = auth.uid() AND app_private.can_access(c.business_id, 'ai')))` | None |
| `memory_items` | Migration owner | `bizpilot_api` view | `FOR SELECT`: `USING (status <> 'deleted' AND app_private.can_access(business_id, 'ai') AND ((scope = 'user' AND owner_user_id = auth.uid()) OR (scope = 'business' AND (app_private.actor_role(business_id) IN ('owner','admin') OR status = 'active'))))`; `FOR INSERT`/`FOR UPDATE`: `WITH CHECK (app_private.can_access(business_id, 'ai') AND ((scope = 'user' AND owner_user_id = auth.uid()) OR (scope = 'business' AND app_private.actor_role(business_id) IN ('owner','admin'))))` | None |
| `attention_items` | Migration owner | `bizpilot_api` view | `FOR SELECT`: `USING (app_private.can_access(business_id) AND ((source_type = 'ai_budget' AND app_private.actor_role(business_id) IN ('owner','admin')) OR (source_type = 'invoice' AND app_private.can_access(business_id, 'service')) OR (source_type = 'product' AND app_private.can_access(business_id, 'retail')) OR (source_type = 'document' AND app_private.can_access(business_id, 'documents'))))`; `FOR UPDATE`: same | `bizpilot_budget`: `FOR INSERT` `WITH CHECK (source_type = 'ai_budget')`; `FOR UPDATE` `USING (source_type = 'ai_budget') WITH CHECK (source_type = 'ai_budget')` |
| `ai_monthly_budgets` | Migration owner | `bizpilot_api` view (`Owner/Admin`) | `FOR SELECT`: `USING (app_private.actor_role(business_id) IN ('owner','admin'))` | `bizpilot_budget`: `FOR ALL` `USING (true) WITH CHECK (true)` |
| `ai_usage_reservations` | Migration owner | **PROHIBITED** | None | `bizpilot_budget`: `FOR ALL` `USING (true) WITH CHECK (true)` |
| `ai_usage_events` | Migration owner | `bizpilot_api` view (`Owner/Admin`) | `FOR SELECT`: `USING (app_private.actor_role(business_id) IN ('owner','admin'))` | `bizpilot_budget`: `FOR INSERT` `WITH CHECK (EXISTS (SELECT 1 FROM app_private.ai_usage_reservations r WHERE r.id = reservation_id AND r.business_id = ai_usage_events.business_id))` |
| `worker_audit_events` | Migration owner | `bizpilot_api` view (`Owner/Admin`) | `FOR SELECT`: `USING (app_private.actor_role(business_id) IN ('owner','admin'))` | `bizpilot_worker`: `FOR INSERT` `WITH CHECK (EXISTS (SELECT 1 FROM app_private.document_jobs j WHERE j.id = job_id AND j.business_id = worker_audit_events.business_id))` |
| `worker_request_nonces` | Migration owner | **PROHIBITED** | None | `bizpilot_worker`: `FOR ALL` `USING (true) WITH CHECK (true)` |
| `worker_rate_limits` | Migration owner | **PROHIBITED** | None | `bizpilot_worker`: `FOR ALL` `USING (true) WITH CHECK (true)` |
| `worker_drain_locks` | Migration owner | **PROHIBITED** | None | `bizpilot_worker`: `FOR ALL` `USING (true) WITH CHECK (true)` |

---

## 3. Mandatory Verification Cases (12/12 Conceptual Proofs)

1. **User A cannot read User B's business data:** `projection_rows` executes as `bizpilot_command` under `FORCE RLS`, where every `FOR SELECT` policy enforces `can_access(business_id)` / `actor_role(business_id)`.
2. **User A cannot modify User B's records:** Direct DML is revoked; `bizpilot_command` write policies enforce `can_access` + `actor_role`.
3. **Worker cannot access another tenant's documents:** `claim_document_job` binds `business_id` and `storage_key` from `document_jobs`.
4. **Worker cannot claim another tenant's jobs arbitrarily:** `claim_document_job` returns a 256-bit `claim_token` bound to `job_id`.
5. **Purge worker cannot delete another tenant's data:** `complete_document_purge(p_job_id, p_claim_token)` derives `business_id`/`document_id` solely from the locked `document_jobs` row.
6. **Command principal cannot bypass user authorization:** `bizpilot_command` has `NOBYPASSRLS`, is not table owner, and has zero `USING (true)` policies.
7. **User cannot impersonate a worker:** `authenticated` has zero `EXECUTE` on worker/drain/budget functions (`claim_document_job`, `renew_document_job`, `complete_document_job`, `fail_document_job`, `complete_document_purge`, `consume_worker_nonce`, `check_worker_rate_limit`, `acquire_drain_lock`, `release_drain_lock`, `reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget`).
8. **Worker cannot impersonate an authenticated user:** `bizpilot_worker_session` has `auth.uid() IS NULL` and zero `EXECUTE` on `bizpilot_api.*`.
9. **`SECURITY DEFINER` cannot bypass tenant validation:** Fixed `search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`, and composite `(business_id, ...)` FKs.
10. **Missing tenant context fails closed:** `auth.uid() IS NULL` returns `false` in `can_access` / `actor_role`.
11. **Missing membership fails closed:** Absent/inactive membership returns `NULL` from `actor_role`.
12. **Unauthenticated access fails closed:** `anon` has zero table/view/RPC grants.
