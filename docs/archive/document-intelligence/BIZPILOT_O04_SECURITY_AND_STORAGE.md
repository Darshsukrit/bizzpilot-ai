# BIZPILOT AI — O-04 SECURITY AND STORAGE (PHASE 2)

**Date:** 2026-11-27

---

## 1. Least-Privilege Database Roles
All 4 roles verified with `rolsuper = false` and `rolbypassrls = false`:
- `bizpilot_worker` (`NOLOGIN`) — Owns `SECURITY DEFINER` worker RPCs in `app_private`.
- `bizpilot_worker_session` / `bizpilot_drain_session` (`LOGIN`, `NOINHERIT`, `NOBYPASSRLS`) — Granted `EXECUTE` on worker RPCs only; `anon` and `authenticated` have `EXECUTE = false`.
- `bizpilot_storage_worker` (`NOLOGIN`) — Granted `USAGE ON SCHEMA storage` and `SELECT, DELETE ON storage.objects` scoped to `bucket_id = 'bizpilot-documents'`.

## 2. Private Supabase Storage (`bizpilot-documents`)
- Configured with `public = false`, `file_size_limit = 10485760` (10 MiB), `allowed_mime_types = ['application/pdf','text/plain']`.
- User uploads (`POST /api/businesses/:businessId/documents/:documentId/content`) use the **authenticated user's Supabase Auth JWT** evaluated against `bizpilot_api.storage_can_access_document(name)` (Owner/Admin + `documents` module enabled + matching `business_id` prefix).
- Worker downloads and physical purges use a short-lived `bizpilot_storage_worker` JWT ([storage.ts](src/server/documents/storage.ts)); the isolated parser container never receives Storage credentials or network access.
