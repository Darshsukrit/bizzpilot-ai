# Official technical resources

## Phase 1A baseline verification — October 24, 2026

Exact local pins and compatibility assumptions are in [Implementation Pack 1](IMPLEMENTATION_PACK_1_DATABASE_SECURITY.md). Registry metadata and Debian security package candidates were inspected before project installation. Official primary documentation was retrieved for Next installation, PostgreSQL 15 function security/RLS and Zod TypeScript requirements. Supabase authenticated user documentation retrieval failed the 5 MB tool limit; the pinned SDK source/types must be checked before use. These checks are not proof of runtime compatibility or hosted configuration. No AI/provider selection was made.

Source addresses for reproduction:
```text
https://nextjs.org/docs/app/getting-started/installation
https://supabase.com/docs/reference/javascript/auth-getuser
https://www.postgresql.org/docs/15/sql-createfunction.html
https://www.postgresql.org/docs/15/ddl-rowsecurity.html
https://zod.dev/
```

The gstack browser was unavailable inside the Linux container; documentation was retrieved with the web tool, not a claimed browser test. Dependency advisories/install/build results belong in the implementation report. Older Phase 0.2 provider references below are historical and were not reverified or approved for Phase 1A.

Installed-source follow-up: `@supabase/auth-js@2.118.0`, `src/GoTrueClient.ts` lines 3147–3255, was read before using `getUser(jwt)`. Its TSDoc and implementation show a network request to the Auth `/user` endpoint with the supplied JWT, rather than trusting local session storage. This verifies the selected API contract, not an executed Supabase authentication integration.

The first ESLint pin emitted an unsupported-version warning and was explicitly replaced before the successful installation by ESLint 10.13.0 with typescript-eslint 8.72.0 after engine/peer inspection. `pnpm audit --prod` and `pnpm audit` later reported no known vulnerabilities. An advisory result is time-specific and not a security certification.

Checked for design input on 2026-10-24. These links are references, not proof that BizPilot AI is secure or compatible. Official guidance may change; implementation must re-check it when dependencies and providers are selected. No application, database, provider key or integration was created in Phase 0.2.

## Next.js

- [Authentication guide](https://nextjs.org/docs/app/guides/authentication)

Use for the App Router boundary between authentication, authorization and the server-side data-access layer. The current guide explicitly recommends a DAL, minimal DTOs, secure checks near data, and independent authorization in Server Actions/Route Handlers. Implication: protected UI is not enough. Verify the exact Next.js version and cookie/session guidance before implementation.

## Supabase

- [Server-side Auth](https://supabase.com/docs/guides/auth/server-side)
- [PostgreSQL Row-Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [RAG with permissions](https://supabase.com/docs/guides/ai/rag-with-permissions)

Use for server session integration, RLS policy behavior, and permission-aware retrieval patterns. The current Supabase SSR page says cookie-based SSR uses `@supabase/ssr`, which is currently beta, and recommends PKCE where applicable. The current RLS guidance says grants and policies both matter, service-role bypasses RLS, and exposed tables need deliberate grants plus RLS tests. The RAG guide demonstrates that vector similarity queries continue to respect RLS filters. Implications: do not expose service-role credentials; retrieval filters must be enforced in the database query and storage policy. The final integration must test the chosen package versions and direct database contexts rather than copying snippets as proof.

## PostgreSQL and pgvector

- [pgvector repository and documentation](https://github.com/pgvector/pgvector)

Use for vector type, distance operators, HNSW/IVFFlat trade-offs, filtering and hybrid-search building blocks. The checked README documents exact and approximate search, post-filtering concerns for approximate indexes, tenant-aware partitioning considerations, iterative scans and reciprocal-rank fusion; its current repository content exposes 0.8.7 image/tag examples, but that is not a selected project dependency. Implication: start with exact tenant-filtered retrieval and measure recall/latency before adding approximate indexes. Pin extension/database versions and confirm filtered-query plans in the target Supabase environment.

## OpenAI, conditional on selection

- [Function calling](https://platform.openai.com/docs/guides/function-calling)
- [Embeddings](https://platform.openai.com/docs/guides/embeddings)
- [Structured outputs](https://platform.openai.com/docs/guides/structured-outputs)

These are relevant only if OpenAI is approved as the initial provider. On October 24, 2026 the official model catalog listed GPT-5 mini as a faster, cost-efficient GPT-5 variant for well-defined tasks, which supports the proposed `gpt-5-mini` choice pending implementation capability checks. The official API reference recommends the Responses API for new integrations and documents tools/function calling plus JSON-schema structured outputs. The Assistants API migration page states that Assistants were sunset on August 26, 2026, so a new BizPilot integration must not target that API. Function calling informs the narrow allowlist, server-side execution and schema validation. Embeddings informs model/version/dimension storage and reindexing. The charter asks that `text-embedding-3-small` be evaluated as an option; Phase 0.2 records it with a proposed 1536-dimension profile pending exact official embedding-page verification. Confirm model IDs, dimensions, limits, data controls, regional availability, pricing and SDK behavior at approval time.

## OWASP GenAI

- [OWASP LLM Top 10](https://genai.owasp.org/llm-top-10/)

Use as a threat taxonomy for prompt injection, insecure output/tool handling, sensitive information disclosure, excessive agency, vector/RAG weaknesses and unbounded consumption. The requested `/llm-top-10/` URL is an archive page currently presenting the 2025 list, including prompt injection, sensitive information disclosure, excessive agency, vector/embedding weaknesses and unbounded consumption. Translate the applicable current edition into tests and boundaries in `SECURITY_MODEL.md` and `AI_RAG_MEMORY_SPEC.md`; this resource is not a certification.

## Verification status and gaps

The official reference pages were consulted during Phase 0.2 on October 24, 2026 using web retrieval. Current OpenAI model/API guidance and the Assistants sunset were checked; exact embedding dimensions, provider data-processing terms, regional processing, billing alerts, Supabase plan/runtime limits, parser safety, extension build, database behavior and deployment were not verified. Those checks require approved versions/accounts and must happen before Phase 1A or external data use. If network access is unavailable in a future session, record that limitation rather than claiming current guidance was checked.

## Stage 3 pre-design reference check — November 25, 2026 (`APPROVAL_REQUIRED`)

- **OpenAI vs. Google Gemini Comparison (`O-02`):** OpenAI `text-embedding-3-small` is priced at USD $0.02/1M tokens (1,536 default dims; MRL down to 512), excludes API data from training by default, retains abuse logs up to 30 days (ZDR available for qualifying enterprise), and offers a standard DPA with SCCs. Google Gemini Paid tier (`gemini-embedding-001` at USD $0.15/1M tokens; `gemini-2.5-flash` bills thinking tokens as output) excludes Paid-tier data from training, retains Paid-tier abuse logs for 55 days (ZDR requires Vertex AI), and offers a commercial DPA. Neither provider is approved or configured.
- **PDF Extraction Candidates (`O-08`):** `unpdf` (universal ESM/TS, `maxImageSize` DoS cap, `inspectPages()` scanned-PDF detection), `pdf-parse` v2+ (Node.js/serverless, `getHeader()` magic-byte check), and `pdfjs-dist` (heavy raw engine) were compared. No parser package is approved or installed.
- **Local `pgvector` Availability:** Read-only `pg_available_extensions` check on local PostgreSQL (`127.0.0.1:54322`) confirmed `vector` `0.8.2` is available (`installed_version: null`; not enabled).
