-- Stage 3 WS-3: Conversations, Messages, Persistent Memory (FTS + Vector RRF), Attention & Read/Command RPCs
-- Forward-only migration; zero edits to Stage 1 / WS-1 / WS-2 migrations; zero O-04 objects.
begin;

-- 1. Add generated tsvector FTS column + GIN index on app_private.memory_items
alter table app_private.memory_items
  add column if not exists tsv tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists memory_items_tsv_gin
  on app_private.memory_items using gin (tsv);

-- 2. Extend app_private.read_view & bizpilot_api.read_records to support WS-1/WS-3 views
create or replace function app_private.read_view(resource text, b uuid) returns text
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare r text; module text; begin
  module := case
    when resource in ('products','sales','inventory_movements') then 'retail'
    when resource in ('services','invoices','payments') then 'service'
    when resource in ('contacts','expenses') then resource
    when resource in ('conversations','messages','memory_items') then 'ai'
    else null
  end;
  r := app_private.require_access(b, module, resource = 'audit_events');
  if resource in ('products','services') then
    return resource || case when r in ('owner','admin') then '_restricted' else '_public' end;
  end if;
  if resource not in (
    'workspaces','memberships','settings','modules','contacts','expenses','sales',
    'inventory_movements','invoices','payments','audit_events',
    'conversations','messages','memory_items','attention_items'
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
    'from','to','dueBefore','moduleKey','asOf','conversationId','scope','sourceType'
  ]);
  for k in select jsonb_object_keys(p_filters) loop
    perform app_private.txt(p_filters, k, 200);
    if k in ('contactId','customerId','clientId','invoiceId','productId','conversationId') then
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

-- 3. WS-3 Command Executor (conversations, messages, memories, attention)
create or replace function app_private.tombstone_memory_item(p_business_id uuid, p_memory_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update app_private.memory_items
  set status = 'deleted', content = null, normalized_key = null, embedding = null, embedding_model = null,
      version = version + 1, updated_at = now()
  where business_id = p_business_id and id = p_memory_id and status <> 'deleted';
end $$;

revoke all on function app_private.tombstone_memory_item(uuid, uuid) from public;
grant execute on function app_private.tombstone_memory_item(uuid, uuid) to bizpilot_command;

create function app_private.ws3_command(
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
  module text;
  v_role text;
  v_conv app_private.conversations;
  v_mem app_private.memory_items;
  v_att app_private.attention_items;
  v_scope text;
  v_cat text;
  v_prov text;
  v_status text;
  v_content text;
  v_norm_key text;
  v_exp timestamptz;
  v_vec extensions.vector(1536);
  v_vec_model text;
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if b is null or request_id is null or key is null or j is null or jsonb_typeof(j) <> 'object' or octet_length(j::text) > 131072 then
    perform app_private.fail('VALIDATION_ERROR');
  end if;

  if not pg_try_advisory_xact_lock(hashtextextended(auth.uid()::text || b::text || op || key::text, 417)) then
    perform app_private.fail('COMMAND_IN_PROGRESS');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(b::text, 418));

  module := case
    when op in ('dismiss_attention_item','resolve_attention_item') then null
    else 'ai'
  end;
  v_role := app_private.require_access(b, module, op in ('dismiss_attention_item','resolve_attention_item'));

  fingerprint := encode(sha256(convert_to(jsonb_build_object('operation',op,'input',j)::text, 'UTF8')), 'hex');
  select * into cached from app_private.idempotency_records i
  where i.business_id = b and i.actor_user_id = auth.uid() and i.operation = op and i.key = ws3_command.key;
  if cached.id is not null then
    if cached.expires_at <= now() then perform app_private.fail('IDEMPOTENCY_EXPIRED'); end if;
    if cached.request_hash <> fingerprint then perform app_private.fail('IDEMPOTENCY_KEY_REUSE'); end if;
    if cached.status <> 'committed' then perform app_private.fail('COMMAND_IN_PROGRESS'); end if;
    return cached.result || jsonb_build_object('replayed', true, 'request_id', request_id);
  end if;

  if op = 'create_conversation' then
    perform app_private.keys(j, array['title'], array['title']);
    insert into app_private.conversations (business_id, owner_user_id, title)
    values (b, auth.uid(), app_private.txt(j, 'title', 200))
    returning id into target;
    resource := 'conversations';

  elsif op = 'archive_conversation' then
    perform app_private.keys(j, array['id'], array['id']);
    select * into v_conv from app_private.conversations
    where business_id = b and id = (j->>'id')::uuid and owner_user_id = auth.uid() for update;
    if not found then perform app_private.fail('NOT_FOUND'); end if;
    update app_private.conversations set status = 'archived', updated_at = now() where id = v_conv.id;
    target := v_conv.id;
    resource := 'conversations';

  elsif op = 'append_message' then
    perform app_private.keys(j, array['conversationId','role','content','evidenceMeta'], array['conversationId','role','content']);
    if j->>'role' not in ('user','assistant') then perform app_private.fail('VALIDATION_ERROR'); end if;
    select * into v_conv from app_private.conversations
    where business_id = b and id = (j->>'conversationId')::uuid and owner_user_id = auth.uid() for update;
    if not found then perform app_private.fail('NOT_FOUND'); end if;
    if v_conv.status <> 'active' then perform app_private.fail('CONFLICT'); end if;
    v_content := app_private.txt(j, 'content', 16000);
    insert into app_private.messages (business_id, conversation_id, role, content, evidence_meta)
    values (b, v_conv.id, j->>'role', v_content, coalesce(j->'evidenceMeta', '{}'::jsonb))
    returning id into target;
    update app_private.conversations set updated_at = now() where id = v_conv.id;
    resource := 'messages';

  elsif op = 'create_memory_item' then
    perform app_private.keys(j, array['scope','category','provenance','content','normalizedKey','expiresAt','status','embedding','embeddingModel'], array['scope','category','provenance','content']);
    v_scope := j->>'scope';
    v_cat := j->>'category';
    v_prov := j->>'provenance';
    if v_scope not in ('business','user') or v_cat not in ('preference','terminology','decision','workflow_note')
       or v_prov not in ('user_explicit','business_admin_confirmed','system_derived_candidate','approved_import') then
      perform app_private.fail('VALIDATION_ERROR');
    end if;
    if v_scope = 'business' and v_role not in ('owner','admin') then perform app_private.fail('FORBIDDEN'); end if;
    v_status := coalesce(j->>'status', case when v_prov = 'system_derived_candidate' then 'pending_confirmation' else 'active' end);
    if v_status not in ('pending_confirmation','active') then perform app_private.fail('VALIDATION_ERROR'); end if;
    if v_prov = 'system_derived_candidate' and v_status <> 'pending_confirmation' then perform app_private.fail('VALIDATION_ERROR'); end if;
    v_content := app_private.txt(j, 'content', 4000);
    v_norm_key := case when j ? 'normalizedKey' and j->>'normalizedKey' is not null then app_private.txt(j, 'normalizedKey', 200) else null end;
    v_exp := case when j ? 'expiresAt' and j->>'expiresAt' is not null then (j->>'expiresAt')::timestamptz else null end;
    v_vec := case when j ? 'embedding' and j->>'embedding' is not null then (j->>'embedding')::extensions.vector(1536) else null end;
    v_vec_model := case when j ? 'embeddingModel' and j->>'embeddingModel' is not null then app_private.txt(j, 'embeddingModel', 100) else null end;
    insert into app_private.memory_items (
      business_id, owner_user_id, created_by, scope, category, status, provenance, content, normalized_key, expires_at, embedding, embedding_model
    ) values (
      b, case when v_scope = 'user' then auth.uid() else null end, auth.uid(),
      v_scope, v_cat, v_status, v_prov, v_content, v_norm_key, v_exp, v_vec, v_vec_model
    ) returning id into target;
    resource := 'memory_items';

  elsif op = 'update_memory_item' then
    perform app_private.keys(j, array['id','expectedVersion','content','expiresAt','embedding','embeddingModel'], array['id','expectedVersion']);
    select * into v_mem from app_private.memory_items where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_mem.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if (v_mem.scope = 'user' and v_mem.owner_user_id is distinct from auth.uid())
       or (v_mem.scope = 'business' and v_role not in ('owner','admin')) then
      perform app_private.fail('FORBIDDEN');
    end if;
    if v_mem.status in ('superseded', 'expired') then perform app_private.fail('CONFLICT'); end if;
    perform app_private.assert_version(v_mem.version, j->'expectedVersion');
    v_content := case when j ? 'content' then app_private.txt(j, 'content', 4000) else v_mem.content end;
    v_exp := case when j ? 'expiresAt' then (case when j->>'expiresAt' is null then null else (j->>'expiresAt')::timestamptz end) else v_mem.expires_at end;
    v_vec := case when j ? 'embedding' then (case when j->>'embedding' is null then null else (j->>'embedding')::extensions.vector(1536) end) else v_mem.embedding end;
    v_vec_model := case when j ? 'embeddingModel' then (case when j->>'embeddingModel' is null then null else app_private.txt(j, 'embeddingModel', 100) end) else v_mem.embedding_model end;
    update app_private.memory_items
    set content = v_content, expires_at = v_exp, embedding = v_vec, embedding_model = v_vec_model,
        version = version + 1, updated_at = now()
    where id = v_mem.id;
    target := v_mem.id;
    resource := 'memory_items';

  elsif op = 'confirm_memory_item' then
    perform app_private.keys(j, array['id','expectedVersion'], array['id','expectedVersion']);
    select * into v_mem from app_private.memory_items where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_mem.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if (v_mem.scope = 'user' and v_mem.owner_user_id is distinct from auth.uid())
       or (v_mem.scope = 'business' and v_role not in ('owner','admin')) then
      perform app_private.fail('FORBIDDEN');
    end if;
    if v_mem.status in ('superseded', 'expired') then perform app_private.fail('CONFLICT'); end if;
    if v_mem.status <> 'pending_confirmation' then perform app_private.fail('CONFLICT'); end if;
    perform app_private.assert_version(v_mem.version, j->'expectedVersion');
    update app_private.memory_items
    set status = 'active', version = version + 1, updated_at = now()
    where id = v_mem.id;
    target := v_mem.id;
    resource := 'memory_items';

  elsif op = 'supersede_memory_item' then
    perform app_private.keys(j, array['id','expectedVersion','content','normalizedKey','expiresAt','embedding','embeddingModel'], array['id','expectedVersion','content']);
    select * into v_mem from app_private.memory_items where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_mem.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if (v_mem.scope = 'user' and v_mem.owner_user_id is distinct from auth.uid())
       or (v_mem.scope = 'business' and v_role not in ('owner','admin')) then
      perform app_private.fail('FORBIDDEN');
    end if;
    if v_mem.status in ('superseded', 'expired') then perform app_private.fail('CONFLICT'); end if;
    if v_mem.status <> 'active' then perform app_private.fail('CONFLICT'); end if;
    perform app_private.assert_version(v_mem.version, j->'expectedVersion');
    v_content := app_private.txt(j, 'content', 4000);
    v_norm_key := case when j ? 'normalizedKey' and j->>'normalizedKey' is not null then app_private.txt(j, 'normalizedKey', 200) else v_mem.normalized_key end;
    v_exp := case when j ? 'expiresAt' and j->>'expiresAt' is not null then (j->>'expiresAt')::timestamptz else null end;
    v_vec := case when j ? 'embedding' and j->>'embedding' is not null then (j->>'embedding')::extensions.vector(1536) else null end;
    v_vec_model := case when j ? 'embeddingModel' and j->>'embeddingModel' is not null then app_private.txt(j, 'embeddingModel', 100) else null end;
    update app_private.memory_items
    set status = 'superseded', version = version + 1, updated_at = now()
    where id = v_mem.id;
    insert into app_private.memory_items (
      business_id, owner_user_id, created_by, supersedes_id, scope, category, status, provenance,
      content, normalized_key, expires_at, embedding, embedding_model
    ) values (
      b, v_mem.owner_user_id, auth.uid(), v_mem.id, v_mem.scope, v_mem.category, 'active',
      case when v_mem.scope = 'business' then 'business_admin_confirmed' else 'user_explicit' end,
      v_content, v_norm_key, v_exp, v_vec, v_vec_model
    ) returning id into target;
    resource := 'memory_items';

  elsif op = 'delete_memory_item' then
    perform app_private.keys(j, array['id'], array['id']);
    select * into v_mem from app_private.memory_items where business_id = b and id = (j->>'id')::uuid for update;
    if not found or v_mem.status = 'deleted' then perform app_private.fail('NOT_FOUND'); end if;
    if v_mem.scope = 'user' and v_mem.owner_user_id is distinct from auth.uid()
       or (v_mem.scope = 'business' and v_role not in ('owner','admin')) then
      perform app_private.fail('FORBIDDEN');
    end if;
    perform app_private.tombstone_memory_item(b, v_mem.id);
    target := v_mem.id;
    resource := 'memory_items';

  elsif op in ('dismiss_attention_item','resolve_attention_item') then
    perform app_private.keys(j, array['id','expectedVersion'], array['id','expectedVersion']);
    select * into v_att from app_private.attention_items where business_id = b and id = (j->>'id')::uuid for update;
    if not found then perform app_private.fail('NOT_FOUND'); end if;
    if v_att.source_type = 'ai_budget' and not app_private.can_access(b, 'ai') then perform app_private.fail('MODULE_DISABLED'); end if;
    if v_att.source_type = 'invoice' and not app_private.can_access(b, 'service') then perform app_private.fail('MODULE_DISABLED'); end if;
    if v_att.source_type = 'product' and not app_private.can_access(b, 'retail') then perform app_private.fail('MODULE_DISABLED'); end if;
    perform app_private.assert_version(v_att.version, j->'expectedVersion');
    if op = 'dismiss_attention_item' then
      if v_att.status <> 'open' then perform app_private.fail('CONFLICT'); end if;
      update app_private.attention_items
      set status = 'dismissed', dismissed_at = now(), dismissed_by = auth.uid(), version = version + 1
      where id = v_att.id;
    else
      if v_att.status = 'resolved' then perform app_private.fail('CONFLICT'); end if;
      update app_private.attention_items
      set status = 'resolved', resolved_at = now(), version = version + 1
      where id = v_att.id;
    end if;
    target := v_att.id;
    resource := 'attention_items';

  else
    perform app_private.fail('NOT_FOUND');
  end if;

  if op = 'delete_memory_item' then
    data := jsonb_build_object('id', target, 'deleted', true);
  else
    execute format('select data from bizpilot_api.%I where business_id = $1 and id = $2', resource)
      into data using b, target;
    if data is null then perform app_private.fail('NOT_FOUND'); end if;
  end if;

  insert into app_private.audit_events(business_id, actor_user_id, action, object_type, object_id, outcome, request_id)
    values (b, auth.uid(), op, resource, target, 'success', request_id);
  result := jsonb_build_object(
    'ok', true, 'code', 'OK', 'request_id', request_id,
    'object_type', resource, 'object_id', target,
    'replayed', false, 'safe_message', 'Committed', 'data', data
  );
  insert into app_private.idempotency_records(business_id, actor_user_id, operation, key, request_hash, status, result)
    values (b, auth.uid(), op, key, fingerprint, 'committed', result);
  set constraints all immediate;
  set constraints all deferred;
  return result;
exception
  when raise_exception then
    get stacked diagnostics code = message_text;
    if code not in (
      'UNAUTHENTICATED','FORBIDDEN','NOT_FOUND','MODULE_DISABLED','VALIDATION_ERROR',
      'CONFLICT','COMMAND_IN_PROGRESS','IDEMPOTENCY_EXPIRED','IDEMPOTENCY_KEY_REUSE',
      'IMMUTABLE_RECORD'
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

-- 4. Public bizpilot_api Command Wrappers
create function bizpilot_api.create_conversation(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('create_conversation', p_business_id, p_input, p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.archive_conversation(p_business_id uuid, p_conversation_id uuid, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('archive_conversation', p_business_id, jsonb_build_object('id', p_conversation_id), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.append_message(p_business_id uuid, p_conversation_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('append_message', p_business_id, p_input || jsonb_build_object('conversationId', p_conversation_id), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.create_memory_item(p_business_id uuid, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('create_memory_item', p_business_id, p_input, p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.update_memory_item(p_business_id uuid, p_memory_id uuid, p_expected_version integer, p_patch jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('update_memory_item', p_business_id, p_patch || jsonb_build_object('id', p_memory_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.confirm_memory_item(p_business_id uuid, p_memory_id uuid, p_expected_version integer, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('confirm_memory_item', p_business_id, jsonb_build_object('id', p_memory_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.supersede_memory_item(p_business_id uuid, p_memory_id uuid, p_expected_version integer, p_input jsonb, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('supersede_memory_item', p_business_id, p_input || jsonb_build_object('id', p_memory_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.delete_memory_item(p_business_id uuid, p_memory_id uuid, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('delete_memory_item', p_business_id, jsonb_build_object('id', p_memory_id), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.dismiss_attention_item(p_business_id uuid, p_attention_id uuid, p_expected_version integer, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('dismiss_attention_item', p_business_id, jsonb_build_object('id', p_attention_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

create function bizpilot_api.resolve_attention_item(p_business_id uuid, p_attention_id uuid, p_expected_version integer, p_request_id uuid, p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path = pg_catalog, pg_temp as $$
  select app_private.ws3_command('resolve_attention_item', p_business_id, jsonb_build_object('id', p_attention_id, 'expectedVersion', p_expected_version), p_request_id, p_idempotency_key)
$$;

-- 5. Hybrid Vector + PostgreSQL FTS Memory Retrieval (RRF k=60) & Post-LLM Active Revalidation
create function bizpilot_api.search_memory_items(
  p_business_id uuid,
  p_query text,
  p_query_embedding text default null,
  p_category text default null,
  p_limit integer default 8
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, extensions, pg_temp as $$
declare
  v_vec extensions.vector(1536);
  v_lim integer;
  v_q text;
begin
  perform app_private.require_access(p_business_id, 'ai');
  if p_query is null or length(btrim(p_query)) not between 1 and 2000 then
    perform app_private.fail('VALIDATION_ERROR');
  end if;
  if p_category is not null and p_category not in ('preference','terminology','decision','workflow_note') then
    perform app_private.fail('VALIDATION_ERROR');
  end if;
  v_lim := least(greatest(1, coalesce(p_limit, 8)), 8);
  v_q := btrim(p_query);
  if p_query_embedding is not null and length(btrim(p_query_embedding)) > 0 then
    v_vec := p_query_embedding::extensions.vector(1536);
  end if;

  return (
    with eligible as (
      select m.id, m.scope, m.category, m.provenance, m.content, m.normalized_key, m.updated_at,
             m.embedding, m.tsv
      from app_private.memory_items m
      where m.business_id = p_business_id
        and m.status = 'active'
        and (m.expires_at is null or m.expires_at > now())
        and (
          (m.scope = 'user' and m.owner_user_id = auth.uid())
          or m.scope = 'business'
        )
        and (p_category is null or m.category = p_category)
    ),
    vec_ranked as (
      select id, row_number() over (order by (embedding <=> v_vec) asc, updated_at desc, id asc) as r_vec
      from eligible
      where v_vec is not null and embedding is not null
      limit 24
    ),
    fts_ranked as (
      select id, row_number() over (order by ts_rank_cd(tsv, plainto_tsquery('english', v_q)) desc, updated_at desc, id asc) as r_fts
      from eligible
      where tsv @@ plainto_tsquery('english', v_q)
         or strpos(lower(coalesce(content, '')), lower(v_q)) > 0
      limit 24
    ),
    fused as (
      select e.id, e.scope, e.category, e.provenance, e.content, e.normalized_key, e.updated_at,
             (coalesce(1.0 / (60.0 + vr.r_vec), 0.0) + coalesce(1.0 / (60.0 + fr.r_fts), 0.0))::double precision as score
      from eligible e
      left join vec_ranked vr on vr.id = e.id
      left join fts_ranked fr on fr.id = e.id
      where vr.id is not null or fr.id is not null
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id,
      'scope', f.scope,
      'category', f.category,
      'provenance', f.provenance,
      'content', f.content,
      'normalizedKey', f.normalized_key,
      'score', f.score,
      'updatedAt', f.updated_at
    ) order by f.score desc, f.updated_at desc, f.id asc), '[]'::jsonb)
    from (select * from fused order by score desc, updated_at desc, id asc limit v_lim) f
  );
exception when data_exception then
  perform app_private.fail('VALIDATION_ERROR');
  return null;
end $$;

create function bizpilot_api.verify_active_memories(
  p_business_id uuid,
  p_memory_ids uuid[]
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform app_private.require_access(p_business_id, 'ai');
  if p_memory_ids is null or array_length(p_memory_ids, 1) is null then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(m.id), '[]'::jsonb)
    from app_private.memory_items m
    where m.business_id = p_business_id
      and m.id = any(p_memory_ids)
      and m.status = 'active'
      and (m.expires_at is null or m.expires_at > now())
      and (
        (m.scope = 'user' and m.owner_user_id = auth.uid())
        or m.scope = 'business'
      )
  );
end $$;

-- 6. Privileges & Ownership
revoke all on function app_private.ws3_command(text, uuid, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.ws3_command(text, uuid, jsonb, uuid, uuid) to bizpilot_command;

do $$ declare sig text; begin
  foreach sig in array array[
    'bizpilot_api.create_conversation(uuid,jsonb,uuid,uuid)',
    'bizpilot_api.archive_conversation(uuid,uuid,uuid,uuid)',
    'bizpilot_api.append_message(uuid,uuid,jsonb,uuid,uuid)',
    'bizpilot_api.create_memory_item(uuid,jsonb,uuid,uuid)',
    'bizpilot_api.update_memory_item(uuid,uuid,integer,jsonb,uuid,uuid)',
    'bizpilot_api.confirm_memory_item(uuid,uuid,integer,uuid,uuid)',
    'bizpilot_api.supersede_memory_item(uuid,uuid,integer,jsonb,uuid,uuid)',
    'bizpilot_api.delete_memory_item(uuid,uuid,uuid,uuid)',
    'bizpilot_api.dismiss_attention_item(uuid,uuid,integer,uuid,uuid)',
    'bizpilot_api.resolve_attention_item(uuid,uuid,integer,uuid,uuid)',
    'bizpilot_api.search_memory_items(uuid,text,text,text,integer)',
    'bizpilot_api.verify_active_memories(uuid,uuid[])'
  ] loop
    execute format('alter function %s owner to bizpilot_command', sig);
    execute format('revoke all on function %s from public, anon, authenticated', sig);
    execute format('grant execute on function %s to authenticated', sig);
  end loop;
end $$;

commit;
