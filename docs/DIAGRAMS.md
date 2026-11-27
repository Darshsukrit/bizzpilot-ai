# Mermaid diagram index

All diagrams are source-controlled Mermaid blocks. They describe the proposed system, not implemented components. Update the written specification and this index together when an approved decision changes a flow.

| ID | Diagram | Location | What it proves |
|---|---|---|---|
| DIA-01 | High-level system architecture | [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#high-level-architecture) | Browser, Next.js, DAL, modules, PostgreSQL/RLS/pgvector/FTS, storage, worker and AI boundaries |
| DIA-02 | Retail sale and stock workflow | [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#retail-sale-and-stock) | Sale, item, stock movement, projection, audit and idempotency atomicity |
| DIA-03 | Service invoice/payment workflow | [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#service-invoice-and-payment) | Immutable billing snapshot, payment event, balance derivation and attention state |
| DIA-04 | Principal data relationships | [DATA_MODEL.md](DATA_MODEL.md#relationships) | Tenant-rooted tables and relationships across structured, AI and conversation data |
| DIA-05 | Tenant authorization flow | [SECURITY_MODEL.md](SECURITY_MODEL.md#tenant-authorization-and-data-access-flow) | Session, DAL, module, service, database, storage and AI defense in depth |
| DIA-06 | RAG ingestion/retrieval | [AI_RAG_MEMORY_SPEC.md](AI_RAG_MEMORY_SPEC.md#document-ingestion-and-rag-retrieval) | Upload, extraction, chunking, embedding, full-text search, filtered hybrid retrieval and deletion |
| DIA-07 | Persistent memory lifecycle | [AI_RAG_MEMORY_SPEC.md](AI_RAG_MEMORY_SPEC.md#lifecycle) | Candidate, approval, confirmation, supersession, expiry and deletion |
| DIA-08 | AI routing/evidence flow | [AI_RAG_MEMORY_SPEC.md](AI_RAG_MEMORY_SPEC.md#routing-and-evidence-flow) | Question categories, tools, evidence envelope, validator and safe refusal |
| DIA-09 | Command-function and worker boundary | [SECURITY_MODEL.md](SECURITY_MODEL.md#database-command-function-blueprint) and [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#database-schema-and-write-boundary) | Exposed/private schemas, restricted commands, worker claims and no broad DML |

## Cross-reference rules

- DIA-01 must contain only components defined in architecture/data/security/AI specifications.
- DIA-02 and DIA-03 must match transaction and correction rules in `DATA_MODEL.md` and API contracts.
- DIA-04 must keep structured records, documents, memory and conversations visibly distinct.
- DIA-05 must not imply RLS alone is sufficient; grants, storage, retrieval and worker paths matter.
- DIA-07 must not imply chat is automatically promoted to memory.
- DIA-08 must not imply the model chooses tenants, tools or write permissions.
- DIA-09 must not imply a service-role shortcut, superuser worker or public helper functions.

The diagram source is intentionally inline in Markdown for reviewable diffs and renderer portability. No image export or diagram rendering was required in Phase 0.
