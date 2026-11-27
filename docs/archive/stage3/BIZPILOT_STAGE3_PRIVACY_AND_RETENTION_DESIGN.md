# BIZPILOT AI — STAGE 3 PRIVACY AND RETENTION DESIGN

**Canonical Repository:** `C:\Users\DARSH SUKRIT G\Desktop\bizpilot-ai`  
**Date:** November 25, 2026  
**Status:** `PROPOSED / APPROVAL_REQUIRED` (`O-05` remains **OPEN**)

---

## 1. Data Lifecycle & Retention Schedule (`O-05`)

| Data Type | Tenant Scope | Proposed Retention | Deletion Trigger & Mechanism | Backups & External Providers |
|---|---|---|---|---|
| `documents` & `document_chunks` | Business | Until Owner/Admin `DELETE` | `202` sets `deletion_pending` (immediate exclusion); async worker purges chunks -> Storage object -> `complete_document_purge` (`deleted`) | DB WAL/backups expire in 7–30d; no instant backup erasure claimed |
| `document_jobs` | Business | 90 days post-terminal state | Safe operational metadata only (no doc text); `queued`/`retry_wait` cancelled on doc `DELETE` | DB WAL/backups (7–30d) |
| `conversations` & `messages` | User-owned (`owner_user_id`) | 90 days inactive (proposed) | User archive/delete; never auto-promoted to memory | DB WAL/backups (7–30d); prior transcripts not retroactively scrubbed on doc delete |
| `memory_items` | User or Business | Until explicit `DELETE` or `expires_at` | `204` synchronous DB tombstone (`status='deleted'`, `content`/`normalized_key`/`embedding`/`embedding_model = NULL`) | DB WAL/backups (7–30d) |
| `attention_items` | Business | 90 days post-resolved/dismissed | Auto-resolved via command hooks or dismissed by user | DB WAL/backups (7–30d) |
| `ai_usage_events`, `ai_monthly_budgets`, `ai_usage_reservations` | Business | 365 days (financial/audit) | Non-content metadata only (zero prompts/responses) | DB WAL/backups (7–30d) |
| `worker_audit_events` | Business | 90 days (operational audit) | Non-content metadata only | DB WAL/backups (7–30d) |
| `worker_request_nonces`, `worker_rate_limits`, `worker_drain_locks` | System (non-tenant) | `<= 24 hours` (TTL-pruned) | Pruned in DB on expiration | Ephemeral |
| External Provider Logs | External Vendor | OpenAI: <= 30d (or ZDR); Gemini Paid: <= 55d | Governed by vendor DPA/ZDR (`O-05` + `D-041` required before real customer docs) | Cannot be erased on demand via app API |

---

## 2. Technically Enforceable vs. Contractual Guarantees

- **Enforceable in Application:** Immediate retrieval exclusion (`deletion_pending` / tombstone `status='deleted'`), zero cross-request chunk/memory caching (`no-store`), live DB chunk/embedding scrub, and private Storage object deletion.
- **Contractual / Infrastructure-Bound (`O-05` Gate):** Provider-managed PostgreSQL backup/WAL expiration (7–30d), external LLM/embedding vendor abuse-log retention (30d/55d), and jurisdiction-specific legal holds. Real customer documents remain **blocked** until `O-05` and `D-041` vendor DPA/ZDR terms are approved by the owner.
