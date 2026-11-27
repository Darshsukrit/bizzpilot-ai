# BIZPILOT AI — O-08 ISOLATED PDF/TXT PARSER IMPLEMENTATION (PHASE 1)

**Date:** 2026-11-27  
**Pinned Parser Dependency:** `unpdf@2.2.3` (installed exclusively inside `services/pdf-parser`, NOT in the root Next.js app).  
**Container Image:** `bizpilot-pdf-parser:1.0.0` (`node:22-alpine`, non-root `USER node` UID `1000`).

---

## 1. Architecture & Isolation Boundary
- **Containerized Execution (`src/server/documents/parser-client.ts`):**
  - Invokes `docker run --rm -i --network=none --read-only --memory=256m --memory-swap=256m --pids-limit=64 --cap-drop=ALL --security-opt=no-new-privileges --user 1000:1000 bizpilot-pdf-parser:1.0.0 --mime=<type>`.
  - No host volume mounts, no database/Supabase/OpenAI env vars passed, no network egress, and host-enforced `30,000 ms` `SIGKILL` timeout (`docker kill` + `child.kill('SIGKILL')`).
- **Hard Limits Enforced (`services/pdf-parser/parse.mjs`):**
  - Input size: `10 MiB` (`10,485,760` bytes)
  - PDF magic (`%PDF-`) and strict UTF-8 validation (rejects HTML, ZIP, EXE, ELF, NUL-byte binaries)
  - Pages: `50` max (`PAGE_LIMIT_EXCEEDED`)
  - Extracted characters: `200,000` max (`CHAR_LIMIT_EXCEEDED`)
  - Scanned/image-only PDFs (`< 50` non-whitespace chars): `status: 'unsupported_scanned_pdf'`, `errorCode: 'UNSUPPORTED_SCANNED_PDF'` (zero OCR)
  - Structured JSON output contract validated with `parserOutputSchema`; raw container `stderr` is discarded so stack traces and internal paths never leak.
