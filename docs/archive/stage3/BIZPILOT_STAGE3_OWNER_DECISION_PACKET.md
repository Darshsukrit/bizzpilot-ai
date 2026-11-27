# BIZPILOT AI — STAGE 3 OWNER DECISION PACKET

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 26, 2026  
**Purpose:** Formal decision record for `O-02`, `O-04`, `O-05`, and `O-08` prior to any Stage 3 implementation, migrations, or SDK installations. **Status as of November 26, 2026: `O-02` APPROVED (Option A1), `O-04` DEFERRED (OPEN), `O-05` APPROVED (Synthetic/Staging Only), `O-08` APPROVED (Option A, Synthetic/Staging Only).**

---

## Decision 1: `O-02` — AI Provider, Models, Vector Dimension & Atomic Budget (`APPROVED — OPTION A1`)

- **Problem:** Select server-side LLM/embedding provider, vector dimension, and enforceable monthly budget/overrun policy without unverified pricing claims or silent cost under-recording.
- **Options:**
  - **Option A — OpenAI (Recommended):** `gpt-5-mini` (Responses API) + `text-embedding-3-small` (`1536` dims). Unverified list-price assumption: ~$0.02/1M embedding tokens; 30d default abuse retention (ZDR available); standard API DPA.
  - **Option B — Google Gemini Paid Tier:** `gemini-2.5-flash` + `gemini-embedding-001` (`1536` dims via MRL). Unverified list-price assumption: ~$0.15/1M embedding tokens; 55d self-serve abuse retention (ZDR requires Vertex AI); thinking tokens billed as output.
- **Atomic Budget & Overrun Policy (`D-043`):** USD 25.00/calendar-month per business enforced via `ai_monthly_budgets` + `ai_usage_reservations` (`reserve` $\to$ `settle` / `release` / `settled_late`) with strict `ai_monthly_budgets -> ai_usage_reservations` lock ordering. **100% of `actual_provider_microusd` is always recorded** (no 25% truncation). At 70%, warn; at 100%, **all** LLM/embedding calls (`assistant_chat`, `doc_embed`, `memory_embed`) return `429 AI_BUDGET_EXCEEDED` while Stage 1 ops and document `DELETE`/purge remain 100% available.
  - **Overrun Control Choice (Required under `O-02`):** (1) **Recommended:** Enforce strict pre-call `max_output_tokens` capping so `actual <= reserved`, **plus** record any unexpected provider overrun in full and emit an `ai_budget` `attention_item` if `overrun_microusd > 25%` of `reserved_microusd`; OR (2) Allow uncapped output tokens with post-call overrun settlement.
- **Unverified:** Live provider pricing, ZDR/DPA acceptance, and billing-webhook reconciliation.
- **Owner Decision (`O-02`):** **APPROVED — OPTION A1** (OpenAI `gpt-5-mini` Responses API + `text-embedding-3-small`, `1536` dims, USD 25/mo, 70% warn, `429 AI_BUDGET_EXCEEDED`, Overrun Policy 1: strict `max_output_tokens` + 100% unclamped cost recording + `ai_budget` attention item at `>25%` overrun; subject to external pricing/DPA/ZDR verification).

---

## Decision 2: `O-04` — Worker Infrastructure, Auth & Storage Access (`DEFERRED — OPEN`)

- **Problem:** Select worker runtime, DB role separation, and private Storage access without `service_role` or cross-tenant leaks.
- **Options:**
  - **Option A — Separate Worker / Parser Container (Recommended):** Standalone worker host (`bizpilot_worker_session` `LOGIN` role; `bizpilot_worker` `NOLOGIN` `SECURITY DEFINER` owner) + `/api/internal/worker/drain` (`bizpilot_drain_session` `LOGIN` role, HMAC-SHA256 + `consume_worker_nonce` + DB `worker_rate_limits` `10 req/min` + DB `worker_drain_locks`) + browser uploads via user JWT + worker Storage access via dedicated secret-managed Storage service principal (`bizpilot_storage_worker`, `bucket_id = 'bizpilot-documents'`, `SELECT`/`DELETE` only, DB-derived `storage_key`, zero parser access).
  - **Option B — Vercel Serverless (`300s`) — PROHIBITED FOR IN-PROCESS PDF PARSING:** Viable only if paired with an external isolated parser container.
- **Unverified:** Supabase Storage service-user JWT provisioning/rotation behavior in target hosted environment.
- **Owner Decision (`O-04`):** **DEFERRED — NOT APPROVED (OPEN).** Worker-role DB migrations, worker auth/drain, hosting/scheduling, private Storage worker principal, Storage JWT provisioning/rotation, and worker-based purge integration remain unauthorized.

---

## Decision 3: `O-05` — Privacy, Retention & Deletion Boundaries (`APPROVED — SYNTHETIC / STAGING ONLY`)

- **Problem:** Define enforceable retention and deletion guarantees across live DB, Storage, backups, and external AI vendors.
- **Policy (5 Explicit Layers):** (1) Immediate retrieval exclusion on `DELETE` (`202` `deletion_pending` / `204` tombstone scrub; `no-store` DB reads; post-LLM `ready`/`active` re-check); (2) Live DB chunk/vector & Storage object purge (`DB chunks -> Storage delete (404=success) -> complete_document_purge`); (3) 90-day inactive `conversations`/`messages` retention; (4) DB WAL/backups expire in 7–30d (no instant backup erasure); (5) External AI vendor abuse logs (30d/55d) governed by DPA/ZDR.
- **Owner Decision (`O-05`):** **APPROVED FOR SYNTHETIC / STAGING ONLY.** Real customer documents, confidential business records, external pilot, and production use remain prohibited.

---

## Decision 4: `O-08` — PDF/TXT Parser, Sandbox & Antivirus Strategy (`APPROVED — OPTION A FOR SYNTHETIC / STAGING ONLY`)

- **Problem:** Safely extract text from untrusted uploaded PDFs/TXT without process/memory/DoS compromise. Node `worker_threads` is **explicitly rejected**.
- **Options:**
  - **Option A — `unpdf` inside Isolated OS Container / MicroVM (Recommended):** `10 MiB`, `50` pages, `200k` chars, `maxImageSize` cap, `30s` `SIGKILL` timeout, `memory.max = 256MiB`, `read_only: true`, zero egress, zero secrets; scanned PDFs $\to$ `unsupported_scanned_pdf`.
  - **Option B — External Malware Scanner + Dedicated Parser Container:** ClamAV / cloud AV scan before isolated extraction.
- **Unverified:** Runtime benchmark of `unpdf` against hostile PDF fixtures.
- **Owner Decision (`O-08`):** **APPROVED — OPTION A FOR SYNTHETIC / STAGING ONLY** (`unpdf` in isolated OS container/microVM, `10 MiB`, `50` pages, `200k` chars, `256 MiB`, `30s` timeout, RO FS, zero egress/secrets; Node `worker_threads` prohibited; runtime hostile-PDF verification required).
