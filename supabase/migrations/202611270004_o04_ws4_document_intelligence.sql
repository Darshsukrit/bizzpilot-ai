-- Stage 3 / O-04 + WS-4: Document Intelligence Infrastructure, Worker Roles, Storage & Hybrid Document RAG
-- Forward-only migration; zero edits to Stage 1 / WS-1 / WS-2 / WS-3 migrations.
begin;

-- 1. Least-privilege worker roles (no superuser, no BYPASSRLS)
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'bizpilot_worker') then
    create role bizpilot_worker nologin noinherit nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'bizpilot_worker_session') then
    create role bizpilot_worker_session login noinherit nobypassrls password 'bizpilot_worker_local_dev';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'bizpilot_drain_session') then
    create role bizpilot_drain_session login noinherit nobypassrls password 'bizpilot_drain_local_dev';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'bizpilot_storage_worker') then
    create role bizpilot_storage_worker nologin noinherit nobypassrls;
  end if;
end $$;

grant usage on schema app_private to bizpilot_worker, bizpilot_worker_session, bizpilot_drain_session;
grant usage on schema extensions to bizpilot_worker, bizpilot_command;

-- 2. Expand business_modules.module_key allowlist to include 'documents' and backfill existing businesses
alter table app_private.business_modules
  drop constraint if exists business_modules_module_key_check;

alter table app_private.business_modules
  add constraint business_modules_module_key_check
  check (module_key in ('contacts','expenses','retail','service','documents','ai'));

insert into app_private.business_modules (business_id, module_key, enabled)
select b.id, 'documents', false
from app_private.businesses b
where not exists (
  select 1 from app_private.business_modules bm
  where bm.business_id = b.id and bm.module_key = 'documents'
);

-- 3. Core O-04 Document & Worker Tables (no binary payloads in PostgreSQL)
create table app_private.documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references app_private.businesses(id),
  uploader_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  storage_key text not null unique check (
    storage_key ~ '^[0-9a-f-]+/[0-9a-f-]+/v[0-9]+\.(pdf|txt)$'
    and storage_key like business_id::text || '/%'
  ),
  mime_type text not null check (mime_type in ('application/pdf','text/plain')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'upload_pending' check (
    status in (
      'upload_pending','processing','ready','processing_failed',
      'unsupported_scanned_pdf','deletion_pending','deletion_failed','deleted'
    )
  ),
  page_count integer check (page_count is null or page_count between 0 and 50),
  char_count integer check (char_count is null or char_count between 0 and 200000),
  processing_version integer not null default 1 check (processing_version > 0),
  error_code text check (error_code is null or length(btrim(error_code)) between 1 and 100),
  purge_verified_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, uploader_id) references app_private.business_memberships(business_id, user_id)
);

create index documents_biz_status_idx on app_private.documents (business_id, status, created_at desc);

create table app_private.document_chunks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  document_id uuid not null,
  processing_version integer not null check (processing_version > 0),
  ordinal integer not null check (ordinal between 1 and 200),
  content text not null check (length(btrim(content)) between 1 and 12000),
  page_number integer check (page_number is null or page_number > 0),
  section_label text check (section_label is null or length(btrim(section_label)) between 1 and 200),
  tsv tsvector generated always as (to_tsvector('english', content)) stored,
  embedding extensions.vector(1536) not null,
  embedding_model text not null check (length(btrim(embedding_model)) between 1 and 100),
  token_estimate integer not null check (token_estimate > 0),
  created_at timestamptz not null default now(),
  foreign key (business_id, document_id) references app_private.documents(business_id, id),
  unique (business_id, document_id, processing_version, ordinal)
);

create index document_chunks_tsv_gin on app_private.document_chunks using gin (tsv);
create index document_chunks_biz_doc_idx on app_private.document_chunks (business_id, document_id, processing_version);

create table app_private.document_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  document_id uuid not null,
  job_type text not null check (job_type in ('ingest','reprocess','purge')),
  target_processing_version integer not null check (target_processing_version > 0),
  status text not null default 'queued' check (
    status in ('queued','processing','retry_wait','completed','failed','cancelled')
  ),
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  claimed_worker_id text,
  claim_token_hash text check (claim_token_hash is null or claim_token_hash ~ '^[0-9a-f]{64}$'),
  lease_expires_at timestamptz,
  last_safe_error text check (last_safe_error is null or length(btrim(last_safe_error)) between 1 and 120),
  correlation_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, document_id) references app_private.documents(business_id, id)
);

create unique index document_jobs_active_uniq
  on app_private.document_jobs (business_id, document_id, job_type)
  where status in ('queued','processing','retry_wait');

create index document_jobs_claim_idx
  on app_private.document_jobs (next_attempt_at)
  where status in ('queued','retry_wait');

create index document_jobs_lease_idx
  on app_private.document_jobs (lease_expires_at)
  where status = 'processing';

create table app_private.worker_audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  worker_id text not null,
  job_id uuid not null,
  action text not null,
  object_type text not null,
  object_id uuid not null,
  outcome text not null check (outcome in ('success','failure','denied')),
  safe_error_code text,
  created_at timestamptz not null default now(),
  foreign key (business_id, job_id) references app_private.document_jobs(business_id, id)
);

create index worker_audit_events_biz_idx on app_private.worker_audit_events (business_id, created_at desc);

create table app_private.worker_request_nonces (
  nonce text primary key,
  expires_at timestamptz not null
);

create table app_private.worker_rate_limits (
  bucket_key text primary key,
  window_start timestamptz not null,
  request_count integer not null check (request_count >= 0)
);

create table app_private.worker_drain_locks (
  lock_name text primary key,
  holder_id text not null,
  expires_at timestamptz not null
);

-- 4. FORCE RLS & Least-Privilege Grants
alter table app_private.documents enable row level security;
alter table app_private.documents force row level security;
alter table app_private.document_chunks enable row level security;
alter table app_private.document_chunks force row level security;
alter table app_private.document_jobs enable row level security;
alter table app_private.document_jobs force row level security;
alter table app_private.worker_audit_events enable row level security;
alter table app_private.worker_audit_events force row level security;
alter table app_private.worker_request_nonces enable row level security;
alter table app_private.worker_request_nonces force row level security;
alter table app_private.worker_rate_limits enable row level security;
alter table app_private.worker_rate_limits force row level security;
alter table app_private.worker_drain_locks enable row level security;
alter table app_private.worker_drain_locks force row level security;

revoke all on app_private.documents, app_private.document_chunks, app_private.document_jobs,
  app_private.worker_audit_events, app_private.worker_request_nonces,
  app_private.worker_rate_limits, app_private.worker_drain_locks
  from public, anon, authenticated;

grant select, insert, update on app_private.documents to bizpilot_command;
grant select on app_private.document_chunks to bizpilot_command;
grant select, insert, update on app_private.document_jobs to bizpilot_command;
grant select on app_private.worker_audit_events to bizpilot_command;

grant select, update on app_private.documents to bizpilot_worker;
grant select, insert, delete on app_private.document_chunks to bizpilot_worker;
grant select, insert, update on app_private.document_jobs to bizpilot_worker;
grant insert on app_private.worker_audit_events to bizpilot_worker;
grant select, insert, update, delete on app_private.worker_request_nonces, app_private.worker_rate_limits, app_private.worker_drain_locks to bizpilot_worker;

-- RLS policies: bizpilot_command (user-scoped) & bizpilot_worker (worker-scoped)
create policy doc_cmd_sel on app_private.documents for select to bizpilot_command
  using (status <> 'deleted' and app_private.can_access(business_id, 'documents'));
create policy doc_cmd_ins on app_private.documents for insert to bizpilot_command
  with check (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin') and uploader_id = auth.uid());
create policy doc_cmd_upd on app_private.documents for update to bizpilot_command
  using (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin'))
  with check (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin'));
create policy doc_wrk_all on app_private.documents for all to bizpilot_worker using (true) with check (true);

create policy chunk_cmd_sel on app_private.document_chunks for select to bizpilot_command
  using (app_private.can_access(business_id, 'documents'));
create policy chunk_wrk_all on app_private.document_chunks for all to bizpilot_worker using (true) with check (true);

create policy job_cmd_sel on app_private.document_jobs for select to bizpilot_command
  using (app_private.can_access(business_id, 'documents'));
create policy job_cmd_ins on app_private.document_jobs for insert to bizpilot_command
  with check (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin'));
create policy job_cmd_upd on app_private.document_jobs for update to bizpilot_command
  using (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin'))
  with check (app_private.can_access(business_id, 'documents') and app_private.actor_role(business_id) in ('owner','admin'));
create policy job_wrk_all on app_private.document_jobs for all to bizpilot_worker using (true) with check (true);

create policy waudit_cmd_sel on app_private.worker_audit_events for select to bizpilot_command
  using (app_private.actor_role(business_id) in ('owner','admin'));
create policy waudit_wrk_ins on app_private.worker_audit_events for insert to bizpilot_worker with check (true);

create policy wnonce_wrk_all on app_private.worker_request_nonces for all to bizpilot_worker using (true) with check (true);
create policy wrate_wrk_all on app_private.worker_rate_limits for all to bizpilot_worker using (true) with check (true);
create policy wlock_wrk_all on app_private.worker_drain_locks for all to bizpilot_worker using (true) with check (true);

-- 5. Private Supabase Storage bucket 'bizpilot-documents' & tenant-scoped policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bizpilot-documents', 'bizpilot-documents', false, 10485760, array['application/pdf','text/plain'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf','text/plain'];

create function bizpilot_api.storage_can_access_document(p_object_name text) returns boolean
language sql security definer set search_path = pg_catalog, pg_temp as $$
  select p_object_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/v[0-9]+\.(pdf|txt)$'
    and app_private.can_access(split_part(p_object_name, '/', 1)::uuid, 'documents')
    and app_private.actor_role(split_part(p_object_name, '/', 1)::uuid) in ('owner','admin')
$$;

grant execute on function bizpilot_api.storage_can_access_document(text) to authenticated;

drop policy if exists bizpilot_docs_owner_rw on storage.objects;
create policy bizpilot_docs_owner_rw on storage.objects
  for insert to authenticated
  with check (bucket_id = 'bizpilot-documents' and bizpilot_api.storage_can_access_document(name));

grant usage on schema storage to bizpilot_storage_worker;
grant select, delete on storage.objects to bizpilot_storage_worker;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
    grant bizpilot_storage_worker to supabase_storage_admin;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant bizpilot_storage_worker to authenticator;
  end if;
end $$;

drop policy if exists bizpilot_docs_worker_sd on storage.objects;
create policy bizpilot_docs_worker_sd on storage.objects
  for select to bizpilot_storage_worker
  using (bucket_id = 'bizpilot-documents');

drop policy if exists bizpilot_docs_worker_del on storage.objects;
create policy bizpilot_docs_worker_del on storage.objects
  for delete to bizpilot_storage_worker
  using (bucket_id = 'bizpilot-documents');

-- 6. Safe User-Facing Views & read_view/read_records extension (no raw chunk text)
create view bizpilot_api.documents with (security_invoker = true) as
select d.id, d.business_id, d.created_at, jsonb_build_object(
  'id', d.id,
  'businessId', d.business_id,
  'uploaderId', d.uploader_id,
  'title', d.title,
  'storageKey', d.storage_key,
  'mimeType', d.mime_type,
  'sizeBytes', d.size_bytes,
  'checksumSha256', d.checksum_sha256,
  'status', d.status,
  'pageCount', d.page_count,
  'charCount', d.char_count,
  'processingVersion', d.processing_version,
  'errorCode', d.error_code,
  'purgeVerifiedAt', d.purge_verified_at,
  'version', d.version,
  'createdAt', d.created_at,
  'updatedAt', d.updated_at
) as data
from app_private.documents d
where d.status <> 'deleted' and app_private.can_access(d.business_id, 'documents');

create view bizpilot_api.document_jobs with (security_invoker = true) as
select j.id, j.business_id, j.created_at, jsonb_build_object(
  'id', j.id,
  'businessId', j.business_id,
  'documentId', j.document_id,
  'jobType', j.job_type,
  'targetProcessingVersion', j.target_processing_version,
  'status', j.status,
  'attemptCount', j.attempt_count,
  'nextAttemptAt', j.next_attempt_at,
  'lastSafeError', j.last_safe_error,
  'createdAt', j.created_at,
  'updatedAt', j.updated_at
) as data
from app_private.document_jobs j
where app_private.can_access(j.business_id, 'documents');

grant select on bizpilot_api.documents, bizpilot_api.document_jobs to authenticated, bizpilot_command;

create or replace function app_private.read_view(resource text, b uuid) returns text
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare r text; module text; begin
  module := case
    when resource in ('products','sales','inventory_movements') then 'retail'
    when resource in ('services','invoices','payments') then 'service'
    when resource in ('contacts','expenses') then resource
    when resource in ('conversations','messages','memory_items') then 'ai'
    when resource in ('documents','document_jobs') then 'documents'
    else null
  end;
  r := app_private.require_access(b, module, resource = 'audit_events');
  if resource in ('products','services') then
    return resource || case when r in ('owner','admin') then '_restricted' else '_public' end;
  end if;
  if resource not in (
    'workspaces','memberships','settings','modules','contacts','expenses','sales',
    'inventory_movements','invoices','payments','audit_events',
    'conversations','messages','memory_items','attention_items',
    'documents','document_jobs'
  ) then
    perform app_private.fail('NOT_FOUND');
  end if;
  return resource;
end $$;

create or replace function bizpilot_api.read_records(
  p_business_id uuid,
  p_resource text,
  p_id uuid default null,
  p_limit integer default 25,
  p_after uuid default null,
  p_filters jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v text; result jsonb; tz text; first_time timestamptz; last_time timestamptz; cutoff timestamptz; k text; begin
  v := app_private.read_view(p_resource, p_business_id);
  if p_limit is null or p_limit not between 1 and 100 then perform app_private.fail('VALIDATION_ERROR'); end if;
  perform app_private.keys(p_filters, array[
    'q','status','type','category','contactId','customerId','clientId','invoiceId','productId',
    'from','to','dueBefore','moduleKey','asOf','conversationId','scope','sourceType','documentId'
  ]);
  for k in select jsonb_object_keys(p_filters) loop
    perform app_private.txt(p_filters, k, 200);
    if k in ('contactId','customerId','clientId','invoiceId','productId','conversationId','documentId') then
      perform (p_filters->>k)::uuid;
    end if;
  end loop;
  if p_id is not null then
    if p_filters <> '{}'::jsonb then perform app_private.fail('VALIDATION_ERROR'); end if;
    return jsonb_build_object('items', jsonb_build_array(app_private.object_data(p_business_id, p_resource, p_id)));
  end if;
  select timezone into tz from app_private.business_settings where business_id = p_business_id;
  if p_filters ? 'from' then first_time := app_private.date_value(p_filters,'from')::timestamp at time zone tz; end if;
  if p_filters ? 'to' then last_time := (app_private.date_value(p_filters,'to')+1)::timestamp at time zone tz; end if;
  if first_time > last_time or last_time - first_time > interval '367 days' then perform app_private.fail('VALIDATION_ERROR'); end if;
  if p_filters ? 'dueBefore' then perform app_private.date_value(p_filters,'dueBefore'); end if;
  if p_filters ? 'asOf' then
    if p_resource <> 'invoices' then perform app_private.fail('VALIDATION_ERROR'); end if;
    cutoff := (app_private.date_value(p_filters,'asOf')+1)::timestamp at time zone tz;
  end if;
  execute format($query$
    select coalesce(jsonb_agg(data order by id),'[]'::jsonb) from (
      select id, data from (
        select id, business_id, created_at,
          case when $8 is not null then app_private.invoice_as_of(business_id,id,data,$8,$4->>'asOf') else data end data
        from bizpilot_api.%I
      ) scoped where business_id = $1 and ($2 is null or id > $2)
      and ($8 is null or (data->>'issuedAt')::timestamptz < $8)
      and ($4->>'status' is null or data->>'status' = $4->>'status')
      and ($4->>'type' is null or data->'roles' ? ($4->>'type'))
      and ($4->>'category' is null or data->>'category' = $4->>'category')
      and ($4->>'moduleKey' is null or data->>'moduleKey' = $4->>'moduleKey')
      and ($4->>'contactId' is null or data->>'contactId' = $4->>'contactId')
      and ($4->>'customerId' is null or data->>'customerId' = $4->>'customerId')
      and ($4->>'clientId' is null or data->>'clientId' = $4->>'clientId')
      and ($4->>'invoiceId' is null or data->>'invoiceId' = $4->>'invoiceId')
      and ($4->>'productId' is null or data->>'productId' = $4->>'productId')
      and ($4->>'conversationId' is null or data->>'conversationId' = $4->>'conversationId')
      and ($4->>'documentId' is null or data->>'documentId' = $4->>'documentId')
      and ($4->>'scope' is null or data->>'scope' = $4->>'scope')
      and ($4->>'sourceType' is null or data->>'sourceType' = $4->>'sourceType')
      and ($4->>'dueBefore' is null or data->>'dueDate' <= $4->>'dueBefore')
      and ($4->>'q' is null or strpos(lower(coalesce(data->>'name',data->>'description',data->>'title',data->>'content','')), lower($4->>'q')) > 0)
      and ($7 = 'expenses' or (($5 is null or created_at >= $5) and ($6 is null or created_at < $6)))
      and ($7 <> 'expenses' or (($4->>'from' is null or data->>'occurredOn' >= $4->>'from') and ($4->>'to' is null or data->>'occurredOn' <= $4->>'to')))
      order by id limit $3
    ) page
  $query$, v) into result using p_business_id, p_after, p_limit, p_filters, first_time, last_time, p_resource, cutoff;
  return jsonb_build_object('items', result);
exception when data_exception then perform app_private.fail('VALIDATION_ERROR'); return null;
end $$;

-- 7. User-Facing Document Lifecycle Command Executor (Owner/Admin + documents module)
create function app_private.ws4_command(
  op text,
  b uuid,
  j jsonb,
  request_id uuid,
  key uuid
) returns bizpilot_api.command_result
language plpgsql set search_path = pg_catalog, pg_temp set lock_timeout = '2s' as $$
declare
  cached app_private.idempotency_records;
  fingerprint text;
  target uuid;
  resource text;
  result jsonb;
  data jsonb;
  code text;
  v_role text;
  v_doc app_private.documents;
  v_doc_id uuid;
  v_ext text;
  v_size bigint;
  v_doc_count integer;
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if b is null or request_id is null or key is null or j is null or jsonb_typeof(j) <> 'object' or octet_length(j::text) > 131072 then
    perform app_private.fail('VALIDATION_ERROR');
  end if;

  if not pg_try_advisory_xact_lock(hashtextextended(auth.uid()::text || b::text || op || key::text, 419)) then
    perform app_private.fail('COMMAND_IN_PROGRESS');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(b::text, 420));

  v_role := app_private.require_access(b, 'documents', true);

  fingerprint := encode(sha256(convert_to(jsonb_build_object('operation',op,'input',j)::text, 'UTF8')), 'hex');
  select * into cached from app_private.idempotency_records i
  where i.business_id = b and i.actor_user_id = auth.uid() and i.operation = op and i.key = ws4_command.key;
  if cached.id is not null then
    if cached.expires_at <= now() then perform app_private.fail('IDEMPOTENCY_EXPIRED'); end if;
    if cached.request_hash <> fingerprint then perform app_private.fail('IDEMPOTENCY_KEY_REUSE'); end if;
    if cached.status <> 'committed' then perform app_private.fail('COMMAND_IN_PROGRESS'); end if;
    return cached.result || jsonb_build_object('replayed', true, 'request_id', request_id);
  end if;

  if op = 'create_document_upload_intent' then
    perform app_private.keys(j, array['title','mimeType','sizeBytes','checksumSha256'], array['title','mimeType','sizeBytes']);
    if j->>'mimeType' not in ('application/pdf','text/plain') then perform app_private.fail('VALIDATION_ERROR'); end if;
    v_size := (j->>'sizeBytes')::bigint;
    if v_size < 1 or v_size > 10485760 then perform app_private.fail('VALIDATION_ERROR'); end if;
    select count(*)::int into v_doc_count from app_private.documents
    where business_id = b and status not in ('deleted','deletion_pending');
    if v_doc_count >= 100 then perform app_private.fail('AI_BUDGET_EXCEEDED'); end if;

    v_doc_id := gen_random_uuid();
    v_ext := case when j->>'mimeType' = 'text/plain' then 'txt' else 'pdf' end;
    insert into app_private.documents (
      id, business_id, uploader_id, title, storage_key, mime_type, size_bytes, checksum_sha256, status
    ) values (
      v_doc_id, b, auth.uid(), app_private.txt(j, 'title', 200),
      b::text || '/' || v_doc_id::text || '/v1.' || v_ext,
      j->>'mimeType', v_size,
      case when j ? 'checksumSha256' and j->>'checksumSha256' is not null then app_private.txt(j, 'checksumSha256', 64) else null end,
      'upload_pending'
    ) returning id into target;
    resource := 'documents';

  elsif op = 'complete_document_upload' then
    perform app_private.keys(j, array['id','expectedVersion','checksumSha256'], array['id','expectedVersion']);
    select * into v_doc from app_private.documents where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_doc.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if v_doc.status <> 'upload_pending' then perform app_private.fail('CONFLICT'); end if;
    perform app_private.assert_version(v_doc.version, j->'expectedVersion');
    update app_private.documents
    set status = 'processing',
        checksum_sha256 = coalesce(case when j ? 'checksumSha256' then app_private.txt(j, 'checksumSha256', 64) else null end, v_doc.checksum_sha256),
        version = version + 1, updated_at = now()
    where id = v_doc.id;
    insert into app_private.document_jobs (business_id, document_id, job_type, target_processing_version, status, correlation_id)
    values (b, v_doc.id, 'ingest', v_doc.processing_version, 'queued', request_id);
    target := v_doc.id;
    resource := 'documents';

  elsif op = 'reprocess_document' then
    perform app_private.keys(j, array['id','expectedVersion'], array['id','expectedVersion']);
    select * into v_doc from app_private.documents where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_doc.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if v_doc.status not in ('ready','processing_failed') then perform app_private.fail('CONFLICT'); end if;
    perform app_private.assert_version(v_doc.version, j->'expectedVersion');
    update app_private.documents
    set status = 'processing', processing_version = processing_version + 1, error_code = null,
        version = version + 1, updated_at = now()
    where id = v_doc.id
    returning processing_version into v_doc.processing_version;
    insert into app_private.document_jobs (business_id, document_id, job_type, target_processing_version, status, correlation_id)
    values (b, v_doc.id, 'reprocess', v_doc.processing_version, 'queued', request_id);
    target := v_doc.id;
    resource := 'documents';

  elsif op = 'delete_document' then
    perform app_private.keys(j, array['id'], array['id']);
    select * into v_doc from app_private.documents where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_doc.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if v_doc.status in ('deletion_pending','deletion_failed') then perform app_private.fail('PURGE_PENDING'); end if;
    update app_private.documents
    set status = 'deletion_pending', version = version + 1, updated_at = now()
    where id = v_doc.id;
    update app_private.document_jobs
    set status = 'cancelled', updated_at = now()
    where business_id = b and document_id = v_doc.id and status in ('queued','retry_wait');
    insert into app_private.document_jobs (business_id, document_id, job_type, target_processing_version, status, correlation_id)
    values (b, v_doc.id, 'purge', v_doc.processing_version, 'queued', request_id);
    target := v_doc.id;
    resource := 'documents';

  elsif op = 'retry_document_purge' then
    perform app_private.keys(j, array['id'], array['id']);
    select * into v_doc from app_private.documents where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_doc.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if v_doc.status <> 'deletion_failed' then perform app_private.fail('CONFLICT'); end if;
    update app_private.documents
    set status = 'deletion_pending', error_code = null, version = version + 1, updated_at = now()
    where id = v_doc.id;
    insert into app_private.document_jobs (business_id, document_id, job_type, target_processing_version, status, correlation_id)
    values (b, v_doc.id, 'purge', v_doc.processing_version, 'queued', request_id);
    target := v_doc.id;
    resource := 'documents';

  else
    perform app_private.fail('NOT_FOUND');
  end if;

  execute format('select data from bizpilot_api.%I where business_id = $1 and id = $2', resource)
    into data using b, target;
  if data is null then perform app_private.fail('NOT_FOUND'); end if;

  insert into app_private.audit_events(business_id, actor_user_id, action, object_type, object_id, outcome, request_id)
    values (b, auth.uid(), op, resource, target, 'success', request_id);
  result := jsonb_build_object(
    'ok', true, 'code', 'OK', 'request_id', request_id,
    'object_type', resource, 'object_id', target,
    'replayed', false, 'safe_message', 'Committed', 'data', data
  );
  insert into app_private.idempotency_records(business_id, actor_user_id, operation, key, request_hash, status, result)
    values (b, auth.uid(), op, key, fingerprint, 'committed', result);
  return result;
exception
  when raise_exception then
    get stacked diagnostics code = message_text;
    if code not in (
      'UNAUTHENTICATED','FORBIDDEN','NOT_FOUND','MODULE_DISABLED','VALIDATION_ERROR',
      'CONFLICT','COMMAND_IN_PROGRESS','IDEMPOTENCY_EXPIRED','IDEMPOTENCY_KEY_REUSE',
      'AI_BUDGET_EXCEEDED','PURGE_PENDING'
    ) then
      code := 'TEMPORARY_FAILURE';
    end if;
    return app_private.denied_result(b, op, request_id, code);
  when unique_violation then return app_private.denied_result(b, op, request_id, 'CONFLICT');
  when foreign_key_violation then return app_private.denied_result(b, op, request_id, 'NOT_FOUND');
  when check_violation or not_null_violation or data_exception then return app_private.denied_result(b, op, request_id, 'VALIDATION_ERROR');
  when lock_not_available or deadlock_detected or serialization_failure then return app_private.denied_result(b, op, request_id, 'COMMAND_IN_PROGRESS');
  when others then return app_private.denied_result(b, op, request_id, 'TEMPORARY_FAILURE');
end $$;

create function bizpilot_api.create_document_upload_intent(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws4_command('create_document_upload_intent', p_business_id, p_input, p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.complete_document_upload(p_business_id uuid, p_document_id uuid, p_expected_version integer, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws4_command('complete_document_upload', p_business_id, coalesce(p_input, '{}'::jsonb) || jsonb_build_object('id', p_document_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.reprocess_document(p_business_id uuid, p_document_id uuid, p_expected_version integer, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws4_command('reprocess_document', p_business_id, jsonb_build_object('id', p_document_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.delete_document(p_business_id uuid, p_document_id uuid, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws4_command('delete_document', p_business_id, jsonb_build_object('id', p_document_id), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.retry_document_purge(p_business_id uuid, p_document_id uuid, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws4_command('retry_document_purge', p_business_id, jsonb_build_object('id', p_document_id), p_request_id, p_idempotency_key)
$$;

-- 8. Worker SECURITY DEFINER RPCs (owned by bizpilot_worker; never granted to anon/authenticated)
create function app_private.check_worker_rate_limit(p_bucket_key text, p_max_requests integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_row app_private.worker_rate_limits;
begin
  select * into v_row from app_private.worker_rate_limits where bucket_key = p_bucket_key for update;
  if not found or v_row.window_start + make_interval(secs => p_window_seconds) <= now() then
    insert into app_private.worker_rate_limits (bucket_key, window_start, request_count)
    values (p_bucket_key, now(), 1)
    on conflict (bucket_key) do update set window_start = now(), request_count = 1;
    return true;
  end if;
  if v_row.request_count >= p_max_requests then
    return false;
  end if;
  update app_private.worker_rate_limits set request_count = request_count + 1 where bucket_key = p_bucket_key;
  return true;
end $$;

create function app_private.consume_worker_nonce(p_nonce text, p_ttl_seconds integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_inserted integer;
begin
  delete from app_private.worker_request_nonces where expires_at <= now();
  insert into app_private.worker_request_nonces (nonce, expires_at)
  values (p_nonce, now() + make_interval(secs => p_ttl_seconds))
  on conflict (nonce) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end $$;

create function app_private.acquire_drain_lock(p_lock_name text, p_holder_id text, p_ttl_seconds integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_row app_private.worker_drain_locks;
begin
  select * into v_row from app_private.worker_drain_locks where lock_name = p_lock_name for update;
  if not found or v_row.expires_at <= now() then
    insert into app_private.worker_drain_locks (lock_name, holder_id, expires_at)
    values (p_lock_name, p_holder_id, now() + make_interval(secs => p_ttl_seconds))
    on conflict (lock_name) do update set holder_id = excluded.holder_id, expires_at = excluded.expires_at;
    return true;
  end if;
  return false;
end $$;

create function app_private.release_drain_lock(p_lock_name text, p_holder_id text)
returns void language sql security definer set search_path = pg_catalog, pg_temp as $$
  delete from app_private.worker_drain_locks where lock_name = p_lock_name and holder_id = p_holder_id;
$$;

create function app_private.claim_document_job(p_worker_id text, p_claim_token_hash text, p_lease_seconds integer default 120)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_job app_private.document_jobs; v_doc app_private.documents;
begin
  -- Sweep expired processing leases that already exhausted attempt_count >= 5 so they never wedge the queue
  with swept as (
    update app_private.document_jobs j
    set status = 'failed',
        last_safe_error = coalesce(j.last_safe_error, 'MAX_ATTEMPTS_LEASE_EXPIRED'),
        claim_token_hash = null,
        lease_expires_at = null,
        updated_at = now()
    where j.status = 'processing'
      and j.lease_expires_at <= now()
      and j.attempt_count >= 5
    returning j.document_id, j.job_type, j.target_processing_version, j.last_safe_error
  )
  update app_private.documents d
  set status = case when s.job_type = 'purge' then 'deletion_failed' else 'processing_failed' end,
      error_code = coalesce(s.last_safe_error, 'MAX_ATTEMPTS_LEASE_EXPIRED'),
      version = d.version + 1,
      updated_at = now()
  from swept s
  where d.id = s.document_id
    and d.processing_version = s.target_processing_version
    and d.status in ('processing', 'deletion_pending');

  select * into v_job
  from app_private.document_jobs j
  where j.attempt_count < 5
    and (
      (j.status in ('queued','retry_wait') and j.next_attempt_at <= now())
      or (j.status = 'processing' and j.lease_expires_at <= now())
    )
  order by j.created_at asc
  limit 1
  for update skip locked;

  if not found then return null; end if;

  update app_private.document_jobs
  set status = 'processing',
      attempt_count = attempt_count + 1,
      claimed_worker_id = p_worker_id,
      claim_token_hash = p_claim_token_hash,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = v_job.id
  returning * into v_job;

  select * into v_doc from app_private.documents where id = v_job.document_id;

  insert into app_private.worker_audit_events (business_id, worker_id, job_id, action, object_type, object_id, outcome)
  values (v_job.business_id, p_worker_id, v_job.id, 'claim_job', 'document_jobs', v_job.id, 'success');

  return jsonb_build_object(
    'jobId', v_job.id,
    'businessId', v_job.business_id,
    'documentId', v_job.document_id,
    'jobType', v_job.job_type,
    'targetProcessingVersion', v_job.target_processing_version,
    'attemptCount', v_job.attempt_count,
    'storageKey', v_doc.storage_key,
    'mimeType', v_doc.mime_type,
    'sizeBytes', v_doc.size_bytes,
    'checksumSha256', v_doc.checksum_sha256,
    'uploaderId', v_doc.uploader_id
  );
end $$;

create function app_private.complete_document_job(
  p_job_id uuid,
  p_claim_token_hash text,
  p_page_count integer,
  p_char_count integer,
  p_checksum_sha256 text,
  p_chunks jsonb
) returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_job app_private.document_jobs;
  v_doc app_private.documents;
  v_chunk jsonb;
begin
  select * into v_job from app_private.document_jobs
  where id = p_job_id and status = 'processing' and claim_token_hash = p_claim_token_hash
  for update;
  if not found then return false; end if;

  select * into v_doc from app_private.documents where id = v_job.document_id for update;
  if not found or v_doc.status in ('deletion_pending','deletion_failed','deleted') then
    update app_private.document_jobs set status = 'cancelled', updated_at = now() where id = v_job.id;
    return false;
  end if;

  delete from app_private.document_chunks
  where business_id = v_job.business_id and document_id = v_job.document_id and processing_version = v_job.target_processing_version;

  for v_chunk in select * from jsonb_array_elements(coalesce(p_chunks, '[]'::jsonb)) loop
    insert into app_private.document_chunks (
      business_id, document_id, processing_version, ordinal, content, page_number, section_label, embedding, embedding_model, token_estimate
    ) values (
      v_job.business_id,
      v_job.document_id,
      v_job.target_processing_version,
      (v_chunk->>'ordinal')::integer,
      v_chunk->>'content',
      (v_chunk->>'pageNumber')::integer,
      v_chunk->>'sectionLabel',
      (v_chunk->>'embedding')::extensions.vector(1536),
      v_chunk->>'embeddingModel',
      (v_chunk->>'tokenEstimate')::integer
    );
  end loop;

  update app_private.documents
  set status = 'ready',
      page_count = p_page_count,
      char_count = p_char_count,
      checksum_sha256 = coalesce(p_checksum_sha256, checksum_sha256),
      error_code = null,
      version = version + 1,
      updated_at = now()
  where id = v_job.document_id;

  update app_private.document_jobs
  set status = 'completed', claim_token_hash = null, lease_expires_at = null, updated_at = now()
  where id = v_job.id;

  insert into app_private.worker_audit_events (business_id, worker_id, job_id, action, object_type, object_id, outcome)
  values (v_job.business_id, coalesce(v_job.claimed_worker_id, 'worker'), v_job.id, 'complete_ingest', 'documents', v_job.document_id, 'success');
  return true;
end $$;

create function app_private.fail_document_job(
  p_job_id uuid,
  p_claim_token_hash text,
  p_safe_error text,
  p_terminal_status text default null
) returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_job app_private.document_jobs;
  v_is_terminal boolean;
  v_doc_status text;
begin
  select * into v_job from app_private.document_jobs
  where id = p_job_id and status = 'processing' and claim_token_hash = p_claim_token_hash
  for update;
  if not found then return false; end if;

  v_is_terminal := (p_terminal_status is not null) or (v_job.attempt_count >= 5);

  if v_is_terminal then
    v_doc_status := coalesce(
      p_terminal_status,
      case when v_job.job_type = 'purge' then 'deletion_failed' else 'processing_failed' end
    );
    update app_private.document_jobs
    set status = 'failed', last_safe_error = left(p_safe_error, 120), claim_token_hash = null, lease_expires_at = null, updated_at = now()
    where id = v_job.id;
    update app_private.documents
    set status = v_doc_status, error_code = left(p_safe_error, 100), version = version + 1, updated_at = now()
    where id = v_job.document_id and status <> 'deleted';
  else
    update app_private.document_jobs
    set status = 'retry_wait',
        last_safe_error = left(p_safe_error, 120),
        next_attempt_at = now() + make_interval(secs => (power(2, v_job.attempt_count) * 15)::integer),
        claim_token_hash = null,
        lease_expires_at = null,
        updated_at = now()
    where id = v_job.id;
  end if;

  insert into app_private.worker_audit_events (business_id, worker_id, job_id, action, object_type, object_id, outcome, safe_error_code)
  values (v_job.business_id, coalesce(v_job.claimed_worker_id, 'worker'), v_job.id, 'fail_job', 'documents', v_job.document_id, 'failure', left(p_safe_error, 100));
  return true;
end $$;

create function app_private.complete_document_purge(p_job_id uuid, p_claim_token_hash text)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_job app_private.document_jobs;
begin
  select * into v_job from app_private.document_jobs
  where id = p_job_id and job_type = 'purge' and status = 'processing' and claim_token_hash = p_claim_token_hash
  for update;
  if not found then return false; end if;

  delete from app_private.document_chunks
  where business_id = v_job.business_id and document_id = v_job.document_id;

  update app_private.documents
  set status = 'deleted', purge_verified_at = now(), error_code = null, version = version + 1, updated_at = now()
  where id = v_job.document_id;

  update app_private.document_jobs
  set status = 'completed', claim_token_hash = null, lease_expires_at = null, updated_at = now()
  where id = v_job.id;

  insert into app_private.worker_audit_events (business_id, worker_id, job_id, action, object_type, object_id, outcome)
  values (v_job.business_id, coalesce(v_job.claimed_worker_id, 'worker'), v_job.id, 'complete_purge', 'documents', v_job.document_id, 'success');
  return true;
end $$;

-- 9. Hybrid Vector + FTS Document Search (RRF k=60) & Post-LLM Ready Revalidation
create function bizpilot_api.search_documents(
  p_business_id uuid,
  p_query text,
  p_query_embedding extensions.vector(1536) default null,
  p_limit integer default 8
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 8);
  v_q text := coalesce(btrim(p_query), '');
  v_res jsonb;
begin
  perform app_private.require_access(p_business_id, 'documents');
  if length(v_q) = 0 and p_query_embedding is null then
    return '[]'::jsonb;
  end if;

  with eligible_docs as (
    select d.id, d.title, d.processing_version
    from app_private.documents d
    where d.business_id = p_business_id
      and d.status = 'ready'
  ),
  vec_ranked as (
    select c.id, row_number() over (order by c.embedding operator(extensions.<=>) p_query_embedding asc, c.ordinal asc) as r_vec
    from app_private.document_chunks c
    join eligible_docs d on d.id = c.document_id and d.processing_version = c.processing_version
    where p_query_embedding is not null
      and c.business_id = p_business_id
    order by c.embedding operator(extensions.<=>) p_query_embedding asc
    limit 24
  ),
  fts_ranked as (
    select c.id, row_number() over (
      order by ts_rank_cd(c.tsv, websearch_to_tsquery('english', v_q)) desc, c.ordinal asc
    ) as r_fts
    from app_private.document_chunks c
    join eligible_docs d on d.id = c.document_id and d.processing_version = c.processing_version
    where length(v_q) > 0
      and c.business_id = p_business_id
      and (c.tsv @@ websearch_to_tsquery('english', v_q) or strpos(lower(c.content), lower(v_q)) > 0)
    order by ts_rank_cd(c.tsv, websearch_to_tsquery('english', v_q)) desc, c.ordinal asc
    limit 24
  ),
  fused as (
    select
      coalesce(v.id, f.id) as chunk_id,
      (coalesce(1.0 / (60.0 + v.r_vec), 0.0) + coalesce(1.0 / (60.0 + f.r_fts), 0.0)) as rrf_score
    from vec_ranked v
    full outer join fts_ranked f on v.id = f.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'chunkId', c.id,
    'documentId', c.document_id,
    'documentTitle', d.title,
    'ordinal', c.ordinal,
    'pageNumber', c.page_number,
    'sectionLabel', c.section_label,
    'content', c.content,
    'score', round(f.rrf_score::numeric, 6)
  ) order by f.rrf_score desc, c.ordinal asc), '[]'::jsonb)
  into v_res
  from (select * from fused order by rrf_score desc limit v_limit) f
  join app_private.document_chunks c on c.id = f.chunk_id
  join eligible_docs d on d.id = c.document_id and d.processing_version = c.processing_version;

  return coalesce(v_res, '[]'::jsonb);
end $$;

create function bizpilot_api.verify_ready_documents(
  p_business_id uuid,
  p_document_ids uuid[]
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_ids jsonb;
begin
  perform app_private.require_access(p_business_id, 'documents');
  if p_document_ids is null or cardinality(p_document_ids) = 0 then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(d.id), '[]'::jsonb)
  into v_ids
  from app_private.documents d
  where d.business_id = p_business_id
    and d.id = any(p_document_ids)
    and d.status = 'ready';
  return v_ids;
end $$;

-- 10. Ownership & Privilege Hardening
alter function app_private.ws4_command(text, uuid, jsonb, uuid, uuid) owner to postgres;
revoke all on function app_private.ws4_command(text, uuid, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.ws4_command(text, uuid, jsonb, uuid, uuid) to bizpilot_command;

alter function bizpilot_api.create_document_upload_intent(uuid, jsonb, uuid, uuid) owner to bizpilot_command;
alter function bizpilot_api.complete_document_upload(uuid, uuid, integer, jsonb, uuid, uuid) owner to bizpilot_command;
alter function bizpilot_api.reprocess_document(uuid, uuid, integer, uuid, uuid) owner to bizpilot_command;
alter function bizpilot_api.delete_document(uuid, uuid, uuid, uuid) owner to bizpilot_command;
alter function bizpilot_api.retry_document_purge(uuid, uuid, uuid, uuid) owner to bizpilot_command;
alter function bizpilot_api.search_documents(uuid, text, extensions.vector, integer) owner to bizpilot_command;
alter function bizpilot_api.verify_ready_documents(uuid, uuid[]) owner to bizpilot_command;

revoke all on function
  bizpilot_api.create_document_upload_intent(uuid, jsonb, uuid, uuid),
  bizpilot_api.complete_document_upload(uuid, uuid, integer, jsonb, uuid, uuid),
  bizpilot_api.reprocess_document(uuid, uuid, integer, uuid, uuid),
  bizpilot_api.delete_document(uuid, uuid, uuid, uuid),
  bizpilot_api.retry_document_purge(uuid, uuid, uuid, uuid),
  bizpilot_api.search_documents(uuid, text, extensions.vector, integer),
  bizpilot_api.verify_ready_documents(uuid, uuid[])
  from public, anon, authenticated;

grant execute on function
  bizpilot_api.create_document_upload_intent(uuid, jsonb, uuid, uuid),
  bizpilot_api.complete_document_upload(uuid, uuid, integer, jsonb, uuid, uuid),
  bizpilot_api.reprocess_document(uuid, uuid, integer, uuid, uuid),
  bizpilot_api.delete_document(uuid, uuid, uuid, uuid),
  bizpilot_api.retry_document_purge(uuid, uuid, uuid, uuid),
  bizpilot_api.search_documents(uuid, text, extensions.vector, integer),
  bizpilot_api.verify_ready_documents(uuid, uuid[])
  to authenticated;

alter function app_private.check_worker_rate_limit(text, integer, integer) owner to bizpilot_worker;
alter function app_private.consume_worker_nonce(text, integer) owner to bizpilot_worker;
alter function app_private.acquire_drain_lock(text, text, integer) owner to bizpilot_worker;
alter function app_private.release_drain_lock(text, text) owner to bizpilot_worker;
alter function app_private.claim_document_job(text, text, integer) owner to bizpilot_worker;
alter function app_private.complete_document_job(uuid, text, integer, integer, text, jsonb) owner to bizpilot_worker;
alter function app_private.fail_document_job(uuid, text, text, text) owner to bizpilot_worker;
alter function app_private.complete_document_purge(uuid, text) owner to bizpilot_worker;

revoke all on function
  app_private.check_worker_rate_limit(text, integer, integer),
  app_private.consume_worker_nonce(text, integer),
  app_private.acquire_drain_lock(text, text, integer),
  app_private.release_drain_lock(text, text),
  app_private.claim_document_job(text, text, integer),
  app_private.complete_document_job(uuid, text, integer, integer, text, jsonb),
  app_private.fail_document_job(uuid, text, text, text),
  app_private.complete_document_purge(uuid, text)
  from public, anon, authenticated;

grant execute on function
  app_private.check_worker_rate_limit(text, integer, integer),
  app_private.consume_worker_nonce(text, integer),
  app_private.acquire_drain_lock(text, text, integer),
  app_private.release_drain_lock(text, text),
  app_private.claim_document_job(text, text, integer),
  app_private.complete_document_job(uuid, text, integer, integer, text, jsonb),
  app_private.fail_document_job(uuid, text, text, text),
  app_private.complete_document_purge(uuid, text)
  to bizpilot_worker_session, bizpilot_drain_session;

commit;
