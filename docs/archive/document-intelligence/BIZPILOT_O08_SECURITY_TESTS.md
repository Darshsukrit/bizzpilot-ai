# BIZPILOT AI — O-08 PARSER SECURITY & HOSTILE-INPUT TEST EVIDENCE (PHASE 1)

**Command:** `node --conditions=react-server --import tsx --test tests/integration/o08-parser-isolation.test.ts`  
**Exit Code:** `0` (`8/8` test blocks passed, `0` failures)

| Test Case | Verified Behavior |
|---|---|
| `1. Valid PDF` | Extracted text, `pageCount: 1`, `charCount`, `parserVersion: 'unpdf-2.2.3'`, `status: 'extracted'` |
| `2. Valid UTF-8 TXT` | Extracted text, `documentType: 'txt'`, `pageCount: 1`, `status: 'extracted'` |
| `3. Disguised HTML/ZIP/EXE & invalid UTF-8` | Rejected with `INVALID_FILE_MAGIC` (PDF) and `INVALID_UTF8_TEXT` (TXT) |
| `4. Malformed PDF` | Rejected safely with `MALFORMED_PDF` and empty `text` (no stack trace leaked) |
| `5. Scanned/image-only PDF` | `< 50` non-whitespace chars returned `status: 'unsupported_scanned_pdf'`, `errorCode: 'UNSUPPORTED_SCANNED_PDF'` |
| `6. Hard Caps (10 MiB / 50 pages / 200k chars)` | Rejected with `INPUT_TOO_LARGE`, `PAGE_LIMIT_EXCEEDED` (`pageCount: 51`), and `CHAR_LIMIT_EXCEEDED` |
| `7. OS Container Sandbox Enforcement` | Verified `uid: 1000`, `EROFS` on `/tmp` write (`--read-only`), `ENETUNREACH` on TCP connect (`--network=none`), `[]` secret env keys, and exit code `137` OOM kill on `--memory=256m --memory-swap=256m` |
