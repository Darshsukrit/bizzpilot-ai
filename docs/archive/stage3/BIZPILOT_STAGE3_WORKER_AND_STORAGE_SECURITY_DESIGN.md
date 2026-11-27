# BIZPILOT AI — STAGE 3 WORKER AND STORAGE SECURITY DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (`O-04`)

---

## 1. Role Hierarchy (Resolving `CH-A4` & `C-01`)

The unpropagated 5-role split (`bizpilot_worker_claim`, `bizpilot_worker_lease`, `bizpilot_worker_ingest`, `bizpilot_worker_purge`) is **retired** because a single compromised Worker Host holding all 4 sub-roles gains no real isolation over one Worker session role. Instead, Stage 3 separates the **HTTP drain trigger** from the **background worker execution** using two non-overlapping `LOGIN` roles and one `NOLOGIN` `SECURITY DEFINER` owner:

| Role | `LOGIN` / `NOLOGIN` | Inheritance & Flags | Schema & Table Privileges | Function `EXECUTE` Grants | Purpose |
|---|---|---|---|---|---|
| **`bizpilot_drain_session`** | `LOGIN` | `NOINHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS` | `GRANT USAGE ON SCHEMA app_private`; **zero** table DML | `consume_worker_nonce`, `check_worker_rate_limit`, `acquire_drain_lock`, `release_drain_lock` | Next.js `/api/internal/worker/drain` only; cannot claim/complete/purge jobs |
| **`bizpilot_worker_session`** | `LOGIN` | `NOINHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS` | `GRANT USAGE ON SCHEMA app_private`; **zero** table DML | `claim_document_job`, `renew_document_job`, `complete_document_job`, `fail_document_job`, `complete_document_purge`, `reserve_ai_budget`, `settle_ai_budget`, `release_ai_budget` | Trusted Worker Host only; cannot call `consume_worker_nonce` |
| **`bizpilot_worker`** | `NOLOGIN` | `NOINHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS` | Not table owner; explicit RLS policies `TO bizpilot_worker` | Owns worker/nonce/drain `SECURITY DEFINER` functions | `SECURITY DEFINER` owner for worker RPCs |
| **`bizpilot_command`** | `NOLOGIN` | (Existing Stage 1 role) | Not table owner; explicit RLS policies `TO bizpilot_command` | Owns user commands & AI budget `SECURITY DEFINER` RPCs | Existing Stage 1 command owner |

All Stage 3 tables are owned by the **migration owner** (`IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md:55`), never by `bizpilot_worker` or `bizpilot_command`.

---

## 2. Worker Authentication & Replay Protection (`POST /api/internal/worker/drain` — Resolving `CH-A3` & `C-05`)

- **Request Headers:** `X-Worker-Timestamp` (Unix seconds), `X-Worker-Nonce` (UUIDv4), `X-Worker-Signature` (hex HMAC-SHA256).
- **Canonical String:** `POST\n/api/internal/worker/drain\n<timestamp>\n<nonce>\n<sha256_hex(raw_body)>`.
- **Verification Sequence:**
  1. Reject browser JWTs (`Authorization: Bearer ...` from Supabase user session is ignored/rejected).
  2. Enforce `abs(now - timestamp) <= 60` seconds (`401` on skew).
  3. Verify HMAC-SHA256 using `timingSafeEqual` against `BIZPILOT_WORKER_SECRET` or `BIZPILOT_WORKER_SECRET_PREVIOUS` (dual-key zero-downtime rotation).
  4. **DB Rate Limit (No Redis):** Using `bizpilot_drain_session`, call `app_private.check_worker_rate_limit('worker_drain', 10, 60)` backed by `app_private.worker_rate_limits(bucket_key text PK, window_start timestamptz, request_count int)` -> returns `429 RATE_LIMITED` if > 10 req/min.
  5. **Atomic Single-Use Nonce:** Call `app_private.consume_worker_nonce(p_nonce text, p_ttl_seconds integer default 120) returns boolean` (`INSERT ... ON CONFLICT (nonce) DO NOTHING RETURNING nonce`, pruning expired rows) -> returns `401` on replay.
  6. **Supavisor-Safe Single-Flight Lock:** Session-level `pg_try_advisory_lock` is **prohibited** under Supavisor transaction pooling. Use `app_private.acquire_drain_lock(p_lock_name text, p_holder_id text, p_ttl_seconds integer default 60)` and `app_private.release_drain_lock(p_lock_name text, p_holder_id text)` (requiring `holder_id = p_holder_id` so an expired drain cannot release a newer drain's lock) backed by `app_private.worker_drain_locks(lock_name text PK, holder_id text, expires_at timestamptz)` (`409 CONFLICT` if held and unexpired).

---

## 3. Supabase Storage Authorization (`O-04` — Resolving `CH-A4` & `C-04`)

1. **Browser Upload / Download (`POST .../documents/{documentId}/content`):** Uses the **authenticated user's Supabase Auth JWT** directly against `storage.objects` RLS (`bucket_id = 'bizpilot-documents' AND app_private.can_access((storage.foldername(name))[1]::uuid, 'documents') AND app_private.actor_role((storage.foldername(name))[1]::uuid) IN ('owner','admin')`). Zero global Storage credential is used in the web tier for user uploads.
2. **Background Worker Read & Purge (`REQUIRES_VENDOR_VERIFICATION` under `O-04`):** Because a background worker has no interactive user JWT, the Worker Host authenticates to Storage using a dedicated, secret-managed **Storage Service Principal** (`auth.users` service identity with `raw_app_meta_data.app_role = 'bizpilot_storage_worker'`, short-lived rotated credentials).
   - **Compensating Controls (Preventing Unbounded Cross-Tenant Access):**
     - The isolated PDF parser container **never** receives Storage credentials or network egress.
     - The Worker Host can only derive `storage_key` from `claim_document_job` (`document_jobs` DB row) and validates `storage_key ~ '^[0-9a-f-]+/[0-9a-f-]+/v[0-9]+\.(pdf|txt)$'` before fetching or deleting.
     - `storage.objects` RLS limits `bizpilot_storage_worker` strictly to `bucket_id = 'bizpilot-documents'` (`SELECT` and `DELETE` only — no `INSERT`/`UPDATE` on arbitrary prefixes).
     - `60s` signed URLs are **not** used as a circular "no-auth" fallback; if signed URLs are ever minted for worker download, they are minted by the authenticated `Owner/Admin` `complete` trigger or the Storage Service Principal itself.

---

## 4. `SECURITY DEFINER` Function Standards

Every `SECURITY DEFINER` function in Stage 3 specifies:
- `OWNER TO bizpilot_worker` (for worker/nonce/drain RPCs) or `OWNER TO bizpilot_command` (for budget/command/RAG RPCs).
- `SET search_path = pg_catalog, pg_temp` with explicit schema qualification (`app_private.*`, `extensions.digest`, `extensions.gen_random_bytes`).
- `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated` + explicit `GRANT EXECUTE` to only the single intended session role.
- Server-derived `business_id` and `document_id` from locked rows (`FOR UPDATE`); client-supplied tenant IDs are never trusted.
