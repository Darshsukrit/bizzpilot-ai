-- WS-1: Non-Worker Intelligence Database Foundation (O-02 + O-05 staging/synthetic only).
-- Strictly excludes all O-04 objects (no worker roles, no documents/document_chunks/document_jobs, no Storage policies).
begin;

-- 1. pgvector extension in extensions schema
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
grant usage on schema extensions to bizpilot_command;

-- 2. Dedicated NOLOGIN role for AI budget RPCs (separated from bizpilot_command / projection_rows)
create role bizpilot_budget nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema app_private, auth to bizpilot_budget;
grant execute on function auth.uid(), app_private.fail(text), app_private.actor_role(uuid), app_private.can_access(uuid, text) to bizpilot_budget;

-- 3. Narrow bizpilot_authz helper for business timezone lookup
grant select (business_id, timezone) on app_private.business_settings to bizpilot_authz;
create policy settings_authz_tz on app_private.business_settings
  for select to bizpilot_authz using (true);

create function app_private.business_timezone(b uuid) returns text
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select timezone from app_private.business_settings where business_id = b
$$;
alter function app_private.business_timezone(uuid) owner to bizpilot_authz;
revoke all on function app_private.business_timezone(uuid) from public, anon, authenticated;
grant execute on function app_private.business_timezone(uuid) to bizpilot_budget, bizpilot_command;

-- 4. Expand business_modules.module_key for 'ai' (do NOT add 'documents' in WS-1) & backfill
alter table app_private.business_modules drop constraint business_modules_module_key_check;
alter table app_private.business_modules
  add constraint business_modules_module_key_check
  check (module_key in ('contacts', 'expenses', 'retail', 'service', 'ai'));

insert into app_private.business_modules (business_id, module_key, enabled)
select id, 'ai', false from app_private.businesses
on conflict (business_id, module_key) do nothing;

create or replace function app_private.guard_config() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name = 'business_settings' then
    if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
      perform app_private.fail('VALIDATION_ERROR');
    end if;
    perform app_private.keys(new.preferences, array['expenseCategories']);
    if new.preferences ? 'expenseCategories' and (
      jsonb_typeof(new.preferences->'expenseCategories') <> 'array'
      or jsonb_array_length(new.preferences->'expenseCategories') > 50
    ) then
      perform app_private.fail('VALIDATION_ERROR');
    end if;
    if new.preferences ? 'expenseCategories' and exists (
      select 1 from jsonb_array_elements(new.preferences->'expenseCategories') v
      where jsonb_typeof(v) <> 'string' or length(v#>>'{}') not between 1 and 100
    ) then
      perform app_private.fail('VALIDATION_ERROR');
    end if;
  else
    if new.module_key = 'retail' then
      perform app_private.keys(new.config, array['lowStockThreshold']);
      if new.config ? 'lowStockThreshold' and (
        jsonb_typeof(new.config->'lowStockThreshold') <> 'number'
        or (new.config->>'lowStockThreshold') !~ '^[0-9]{1,6}$'
        or (new.config->>'lowStockThreshold')::numeric > 100000
      ) then
        perform app_private.fail('VALIDATION_ERROR');
      end if;
    else
      if new.config <> '{}'::jsonb then
        perform app_private.fail('VALIDATION_ERROR');
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function app_private.workspace_command(op text, b uuid, j jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare r text; v integer; k text; m app_private.business_modules; member app_private.business_memberships; begin
  if op = 'create_business_workspace' then
    perform app_private.keys(j, array['name','template','currency','timezone'], array['name','template','currency','timezone']);
    if j->>'currency' <> 'INR' or j->>'template' not in ('retail','service') then perform app_private.fail('VALIDATION_ERROR'); end if;
    insert into app_private.businesses(id, name, template, created_by) values (b, app_private.txt(j,'name',200), j->>'template', auth.uid());
    insert into app_private.business_memberships(business_id, user_id, role) values (b, auth.uid(), 'owner');
    insert into app_private.business_settings(business_id, timezone) values (b, app_private.txt(j,'timezone',100));
    insert into app_private.business_modules(business_id, module_key, enabled)
      select b, key, key in ('contacts','expenses',j->>'template') from unnest(array['contacts','expenses','retail','service','ai']) key;
  elsif op = 'update_business_settings' then
    r := app_private.require_access(b, null, true);
    perform app_private.keys(j, array['expectedVersion','timezone','currency','preferences'], array['expectedVersion']);
    if r <> 'owner' and (j ? 'timezone' or j ? 'currency') then perform app_private.fail('FORBIDDEN'); end if;
    select version into v from app_private.business_settings where business_id = b for update;
    perform app_private.assert_version(v, j->'expectedVersion');
    if j ? 'currency' and j->>'currency' is distinct from 'INR' then perform app_private.fail('VALIDATION_ERROR'); end if;
    update app_private.business_settings set timezone = case when j ? 'timezone' then app_private.txt(j,'timezone',100) else timezone end,
      preferences = coalesce(j->'preferences', preferences), version = version + 1, updated_at = now() where business_id = b;
  elsif op = 'configure_business_module' then
    r := app_private.require_access(b, null, true);
    perform app_private.keys(j, array['moduleKey','enabled','config','expectedVersion'], array['moduleKey','enabled','config','expectedVersion']);
    k := app_private.txt(j, 'moduleKey', 30);
    select * into m from app_private.business_modules where business_id = b and module_key = k for update;
    perform app_private.assert_version(m.version, j->'expectedVersion');
    if jsonb_typeof(j->'enabled') <> 'boolean' then perform app_private.fail('VALIDATION_ERROR'); end if;
    if r <> 'owner' and (j->>'enabled')::boolean <> m.enabled then perform app_private.fail('FORBIDDEN'); end if;
    update app_private.business_modules set enabled = (j->>'enabled')::boolean, config = j->'config', version = version + 1, updated_at = now() where business_id = b and module_key = k;
  elsif op = 'update_business_membership' then
    perform app_private.require_access(b, null, false, true);
    perform app_private.keys(j, array['userId','role','status','expectedVersion'], array['userId','role','status','expectedVersion']);
    select * into member from app_private.business_memberships where business_id = b and user_id = (j->>'userId')::uuid;
    if member.role = 'owner' or j->>'role' = 'owner' then perform app_private.fail('FORBIDDEN'); end if;
    perform app_private.assert_version(member.version, j->'expectedVersion');
    if j->>'role' not in ('admin','member') or j->>'status' not in ('active','inactive') then perform app_private.fail('VALIDATION_ERROR'); end if;
    update app_private.business_memberships set role = j->>'role', status = j->>'status', version = version + 1, updated_at = now()
      where business_id = b and user_id = member.user_id;
  else perform app_private.fail('NOT_FOUND');
  end if;
  return b;
end $$;

-- 5. Seven WS-1 Tables (owned by migration owner; FORCE RLS)
create table app_private.ai_monthly_budgets (
  id uuid not null default gen_random_uuid(),
  business_id uuid not null references app_private.businesses(id),
  budget_month date not null check (budget_month = date_trunc('month', budget_month::timestamp)::date and isfinite(budget_month)),
  cap_microusd bigint not null default 25000000 check (cap_microusd > 0),
  reserved_microusd bigint not null default 0 check (reserved_microusd >= 0),
  settled_microusd bigint not null default 0 check (settled_microusd >= 0),
  unreconciled_liability_microusd bigint not null default 0 check (unreconciled_liability_microusd >= 0),
  pricing_version text not null check (length(btrim(pricing_version)) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, budget_month),
  unique (business_id, id)
);

create table app_private.ai_usage_reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  budget_month date not null,
  actor_user_id uuid not null,
  idempotency_key uuid not null,
  operation text not null check (operation in ('assistant_chat', 'memory_embed')),
  pricing_version text not null check (length(btrim(pricing_version)) between 1 and 64),
  reserved_microusd bigint not null check (reserved_microusd > 0),
  status text not null check (status in ('active', 'settled', 'settled_late', 'released', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, actor_user_id, operation, idempotency_key),
  foreign key (business_id, budget_month) references app_private.ai_monthly_budgets(business_id, budget_month),
  foreign key (business_id, actor_user_id) references app_private.business_memberships(business_id, user_id),
  check (expires_at > created_at)
);
create index ai_usage_reservations_active_exp on app_private.ai_usage_reservations (business_id, budget_month, expires_at) where status = 'active';

create table app_private.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  reservation_id uuid not null unique,
  actor_user_id uuid not null,
  operation text not null check (operation in ('assistant_chat', 'memory_embed')),
  model text not null check (length(btrim(model)) between 1 and 100),
  pricing_version text not null check (length(btrim(pricing_version)) between 1 and 64),
  tokens_in integer not null check (tokens_in >= 0),
  tokens_out integer not null check (tokens_out >= 0),
  reserved_microusd bigint not null check (reserved_microusd >= 0),
  actual_provider_microusd bigint not null check (actual_provider_microusd >= 0),
  overrun_microusd bigint not null check (overrun_microusd = greatest(0::bigint, actual_provider_microusd - reserved_microusd)),
  usage_estimated boolean not null,
  late_settlement boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (business_id, reservation_id) references app_private.ai_usage_reservations(business_id, id),
  foreign key (business_id, actor_user_id) references app_private.business_memberships(business_id, user_id)
);
create index ai_usage_events_biz_created on app_private.ai_usage_events (business_id, created_at);
create index ai_usage_events_actor_created on app_private.ai_usage_events (business_id, actor_user_id, created_at);
create trigger immutable_ai_usage_events before update or delete on app_private.ai_usage_events
  for each row execute function app_private.guard_history();

create table app_private.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  owner_user_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, owner_user_id) references app_private.business_memberships(business_id, user_id)
);
create index conversations_owner_idx on app_private.conversations (business_id, owner_user_id, created_at);

create table app_private.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 16000),
  evidence_meta jsonb not null default '{}' check (jsonb_typeof(evidence_meta) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (business_id, conversation_id) references app_private.conversations(business_id, id)
);
create index messages_conv_created on app_private.messages (business_id, conversation_id, created_at);
create trigger immutable_messages before update or delete on app_private.messages
  for each row execute function app_private.guard_history();

create table app_private.memory_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references app_private.businesses(id),
  owner_user_id uuid,
  created_by uuid not null,
  supersedes_id uuid,
  scope text not null check (scope in ('business', 'user')),
  category text not null check (category in ('preference', 'terminology', 'decision', 'workflow_note')),
  status text not null check (status in ('pending_confirmation', 'active', 'superseded', 'expired', 'deleted')),
  provenance text not null check (provenance in ('user_explicit', 'business_admin_confirmed', 'system_derived_candidate', 'approved_import')),
  content text check (content is null or length(btrim(content)) between 1 and 4000),
  normalized_key text check (normalized_key is null or length(btrim(normalized_key)) between 1 and 200),
  expires_at timestamptz,
  embedding extensions.vector(1536),
  embedding_model text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, owner_user_id) references app_private.business_memberships(business_id, user_id),
  foreign key (business_id, created_by) references app_private.business_memberships(business_id, user_id),
  foreign key (business_id, supersedes_id) references app_private.memory_items(business_id, id),
  check ((scope = 'business' and owner_user_id is null) or (scope = 'user' and owner_user_id is not null)),
  check (supersedes_id is null or supersedes_id <> id),
  check ((status = 'deleted') = (content is null and normalized_key is null and embedding is null and embedding_model is null))
);
create unique index memory_items_supersedes_uniq on app_private.memory_items (business_id, supersedes_id) where supersedes_id is not null;
create index memory_items_scope_status on app_private.memory_items (business_id, scope, status);

create table app_private.attention_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references app_private.businesses(id),
  source_type text not null check (source_type in ('invoice', 'product', 'ai_budget')),
  source_id uuid not null,
  kind text not null check (length(btrim(kind)) between 1 and 64),
  condition_fingerprint text not null check (length(btrim(condition_fingerprint)) between 1 and 128),
  status text not null default 'open' check (status in ('open', 'dismissed', 'resolved')),
  title text not null check (length(btrim(title)) between 1 and 200),
  data_ref jsonb not null default '{}' check (jsonb_typeof(data_ref) = 'object'),
  version integer not null default 1 check (version > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  dismissed_at timestamptz,
  dismissed_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (business_id, dismissed_by) references app_private.business_memberships(business_id, user_id)
);
create unique index attention_items_open_source_kind on app_private.attention_items (business_id, source_type, source_id, kind) where status <> 'resolved';

create function app_private.validate_attention_source() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if new.source_type = 'invoice' then
    if not exists (select 1 from app_private.invoices where business_id = new.business_id and id = new.source_id) then
      perform app_private.fail('NOT_FOUND');
    end if;
  elsif new.source_type = 'product' then
    if not exists (select 1 from app_private.products where business_id = new.business_id and id = new.source_id) then
      perform app_private.fail('NOT_FOUND');
    end if;
  elsif new.source_type = 'ai_budget' then
    if not exists (select 1 from app_private.ai_monthly_budgets where business_id = new.business_id and id = new.source_id) then
      perform app_private.fail('NOT_FOUND');
    end if;
  else
    perform app_private.fail('VALIDATION_ERROR');
  end if;
  return new;
end $$;
alter function app_private.validate_attention_source() owner to bizpilot_authz;
revoke all on function app_private.validate_attention_source() from public, anon, authenticated;
grant select (business_id, id) on app_private.invoices, app_private.products, app_private.ai_monthly_budgets to bizpilot_authz;
create policy invoices_authz_src on app_private.invoices for select to bizpilot_authz using (true);
create policy products_authz_src on app_private.products for select to bizpilot_authz using (true);
create policy budgets_authz_src on app_private.ai_monthly_budgets for select to bizpilot_authz using (true);
create trigger validate_attention_source_trg before insert or update on app_private.attention_items
  for each row execute function app_private.validate_attention_source();

-- 6. FORCE RLS, Grants & Single-Command Policies
do $$ declare t text; begin
  foreach t in array array['ai_monthly_budgets','ai_usage_reservations','ai_usage_events','conversations','messages','memory_items','attention_items'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('alter table app_private.%I force row level security', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- Table grants (least privilege)
grant select on app_private.ai_monthly_budgets, app_private.ai_usage_events to bizpilot_command;
grant select, insert, update on app_private.conversations, app_private.memory_items, app_private.attention_items to bizpilot_command;
grant select, insert on app_private.messages to bizpilot_command;

grant select, insert, update on app_private.ai_monthly_budgets, app_private.ai_usage_reservations, app_private.attention_items to bizpilot_budget;
grant insert on app_private.ai_usage_events to bizpilot_budget;

-- ai_monthly_budgets policies
create policy ai_budgets_cmd_sel on app_private.ai_monthly_budgets
  for select to bizpilot_command using (app_private.actor_role(business_id) in ('owner','admin'));
create policy ai_budgets_bgt_sel on app_private.ai_monthly_budgets
  for select to bizpilot_budget using (app_private.can_access(business_id));
create policy ai_budgets_bgt_ins on app_private.ai_monthly_budgets
  for insert to bizpilot_budget with check (app_private.can_access(business_id, 'ai'));
create policy ai_budgets_bgt_upd on app_private.ai_monthly_budgets
  for update to bizpilot_budget using (app_private.can_access(business_id)) with check (app_private.can_access(business_id));

-- ai_usage_reservations policies (bizpilot_budget ONLY; zero bizpilot_command access)
create policy ai_res_bgt_sel on app_private.ai_usage_reservations
  for select to bizpilot_budget using (app_private.can_access(business_id));
create policy ai_res_bgt_ins on app_private.ai_usage_reservations
  for insert to bizpilot_budget with check (app_private.can_access(business_id, 'ai') and actor_user_id = auth.uid());
create policy ai_res_bgt_upd on app_private.ai_usage_reservations
  for update to bizpilot_budget using (app_private.can_access(business_id)) with check (app_private.can_access(business_id));

-- ai_usage_events policies
create policy ai_evt_cmd_sel on app_private.ai_usage_events
  for select to bizpilot_command using (app_private.actor_role(business_id) in ('owner','admin'));
create policy ai_evt_bgt_ins on app_private.ai_usage_events
  for insert to bizpilot_budget with check (
    app_private.can_access(business_id)
    and actor_user_id = auth.uid()
    and exists (
      select 1 from app_private.ai_usage_reservations r
      where r.id = reservation_id and r.business_id = ai_usage_events.business_id and r.actor_user_id = ai_usage_events.actor_user_id
    )
  );

-- conversations policies
create policy conv_cmd_sel on app_private.conversations
  for select to bizpilot_command using (app_private.can_access(business_id, 'ai') and owner_user_id = auth.uid());
create policy conv_cmd_ins on app_private.conversations
  for insert to bizpilot_command with check (app_private.can_access(business_id, 'ai') and owner_user_id = auth.uid());
create policy conv_cmd_upd on app_private.conversations
  for update to bizpilot_command using (app_private.can_access(business_id, 'ai') and owner_user_id = auth.uid())
  with check (app_private.can_access(business_id, 'ai') and owner_user_id = auth.uid());

-- messages policies
create policy msg_cmd_sel on app_private.messages
  for select to bizpilot_command using (
    exists (
      select 1 from app_private.conversations c
      where c.business_id = messages.business_id and c.id = messages.conversation_id
        and c.owner_user_id = auth.uid() and app_private.can_access(c.business_id, 'ai')
    )
  );
create policy msg_cmd_ins on app_private.messages
  for insert to bizpilot_command with check (
    exists (
      select 1 from app_private.conversations c
      where c.business_id = messages.business_id and c.id = messages.conversation_id
        and c.owner_user_id = auth.uid() and app_private.can_access(c.business_id, 'ai')
    )
  );

-- memory_items policies (explicit USING + WITH CHECK on UPDATE prevents Member escalation)
create policy mem_cmd_sel on app_private.memory_items
  for select to bizpilot_command using (
    status <> 'deleted' and app_private.can_access(business_id, 'ai') and (
      (scope = 'user' and owner_user_id = auth.uid())
      or (scope = 'business' and (app_private.actor_role(business_id) in ('owner','admin') or status = 'active'))
    )
  );
create policy mem_cmd_ins on app_private.memory_items
  for insert to bizpilot_command with check (
    status <> 'deleted' and app_private.can_access(business_id, 'ai') and (
      (scope = 'user' and owner_user_id = auth.uid())
      or (scope = 'business' and app_private.actor_role(business_id) in ('owner','admin'))
    )
  );
create policy mem_cmd_upd on app_private.memory_items
  for update to bizpilot_command
  using (
    status <> 'deleted' and app_private.can_access(business_id, 'ai') and (
      (scope = 'user' and owner_user_id = auth.uid())
      or (scope = 'business' and app_private.actor_role(business_id) in ('owner','admin'))
    )
  )
  with check (
    app_private.can_access(business_id, 'ai') and (
      (scope = 'user' and owner_user_id = auth.uid())
      or (scope = 'business' and app_private.actor_role(business_id) in ('owner','admin'))
    )
  );

-- attention_items policies
create policy att_cmd_sel on app_private.attention_items
  for select to bizpilot_command using (
    app_private.can_access(business_id) and (
      (source_type = 'ai_budget' and app_private.actor_role(business_id) in ('owner','admin'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  );
create policy att_cmd_ins on app_private.attention_items
  for insert to bizpilot_command with check (
    (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
    or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
  );
create policy att_cmd_upd on app_private.attention_items
  for update to bizpilot_command
  using (
    app_private.can_access(business_id) and (
      (source_type = 'ai_budget' and app_private.actor_role(business_id) in ('owner','admin'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  )
  with check (
    app_private.can_access(business_id) and (
      (source_type = 'ai_budget' and app_private.actor_role(business_id) in ('owner','admin'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  );
create policy att_bgt_sel on app_private.attention_items
  for select to bizpilot_budget using (source_type = 'ai_budget' and app_private.can_access(business_id));
create policy att_bgt_ins on app_private.attention_items
  for insert to bizpilot_budget with check (source_type = 'ai_budget' and app_private.can_access(business_id));
create policy att_bgt_upd on app_private.attention_items
  for update to bizpilot_budget
  using (source_type = 'ai_budget' and app_private.can_access(business_id))
  with check (source_type = 'ai_budget' and app_private.can_access(business_id));

-- 7. Projections & projection_rows extension (6 readable WS-1 views; zero ai_usage_reservations)
create view app_private.projection_conversations with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'ownerUserId',owner_user_id,'title',title,'status',status,'createdAt',created_at,'updatedAt',updated_at) data
from app_private.conversations;

create view app_private.projection_messages with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'conversationId',conversation_id,'role',role,'content',content,'evidenceMeta',evidence_meta,'createdAt',created_at) data
from app_private.messages;

create view app_private.projection_memory_items with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'ownerUserId',owner_user_id,'createdBy',created_by,'supersedesId',supersedes_id,'scope',scope,'category',category,'status',status,'provenance',provenance,'content',content,'normalizedKey',normalized_key,'expiresAt',expires_at,'version',version,'createdAt',created_at,'updatedAt',updated_at) data
from app_private.memory_items;

create view app_private.projection_attention_items with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'sourceType',source_type,'sourceId',source_id,'kind',kind,'status',status,'title',title,'dataRef',data_ref,'version',version,'firstSeenAt',first_seen_at,'lastSeenAt',last_seen_at,'dismissedAt',dismissed_at,'dismissedBy',dismissed_by,'resolvedAt',resolved_at,'createdAt',created_at) data
from app_private.attention_items;

create view app_private.projection_ai_monthly_budgets with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'budgetMonth',budget_month,'capMicrousd',cap_microusd::text,'reservedMicrousd',reserved_microusd::text,'settledMicrousd',settled_microusd::text,'unreconciledLiabilityMicrousd',unreconciled_liability_microusd::text,'pricingVersion',pricing_version,'updatedAt',updated_at) data
from app_private.ai_monthly_budgets;

create view app_private.projection_ai_usage_events with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'reservationId',reservation_id,'actorUserId',actor_user_id,'operation',operation,'model',model,'pricingVersion',pricing_version,'tokensIn',tokens_in,'tokensOut',tokens_out,'reservedMicrousd',reserved_microusd::text,'actualProviderMicrousd',actual_provider_microusd::text,'overrunMicrousd',overrun_microusd::text,'usageEstimated',usage_estimated,'lateSettlement',late_settlement,'createdAt',created_at) data
from app_private.ai_usage_events;

do $$ declare v text; begin
  foreach v in array array['conversations','messages','memory_items','attention_items','ai_monthly_budgets','ai_usage_events'] loop
    execute format('alter view app_private.%I owner to bizpilot_command', 'projection_' || v);
    execute format('revoke all on app_private.%I from public, anon, authenticated', 'projection_' || v);
  end loop;
end $$;

create or replace function bizpilot_api.projection_rows(p_projection text)
returns table(id uuid, business_id uuid, created_at timestamptz, data jsonb)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_projection is null or p_projection not in (
    'workspaces','memberships','settings','modules','contacts',
    'products_public','products_restricted','services_public','services_restricted',
    'expenses','sales','inventory_movements','invoices','payments','audit_events',
    'conversations','messages','memory_items','attention_items','ai_monthly_budgets','ai_usage_events'
  ) then perform app_private.fail('NOT_FOUND'); end if;
  return query execute format('select v.id, v.business_id, v.created_at, v.data from app_private.%I v', 'projection_' || p_projection);
end $$;

do $$ declare v text; begin
  foreach v in array array['conversations','messages','memory_items','attention_items','ai_monthly_budgets','ai_usage_events'] loop
    execute format('create view bizpilot_api.%I with (security_barrier=true) as select * from bizpilot_api.projection_rows(%L)', v, v);
    execute format('alter view bizpilot_api.%I owner to bizpilot_command', v);
    execute format('revoke all on bizpilot_api.%I from public, anon, authenticated', v);
    execute format('grant select on bizpilot_api.%I to authenticated', v);
  end loop;
end $$;

-- 8. Atomic Budget RPCs (OWNER TO bizpilot_budget; canonical lock order: ai_monthly_budgets -> ai_usage_reservations)
create function app_private.reserve_ai_budget(
  p_business_id uuid,
  p_operation text,
  p_pricing_version text,
  p_max_microusd bigint,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_tz text;
  v_month date;
  v_existing app_private.ai_usage_reservations;
  v_budget app_private.ai_monthly_budgets;
  v_reap record;
  v_reaped_total bigint := 0;
  v_new_id uuid;
  v_warning boolean;
begin
  if v_actor is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_business_id is null or p_idempotency_key is null or p_pricing_version is null or length(btrim(p_pricing_version)) not between 1 and 64 then
    perform app_private.fail('VALIDATION_ERROR');
  end if;
  if p_operation not in ('assistant_chat', 'memory_embed') then perform app_private.fail('VALIDATION_ERROR'); end if;
  if p_max_microusd is null or p_max_microusd <= 0 then perform app_private.fail('VALIDATION_ERROR'); end if;
  if (p_operation = 'assistant_chat' and p_max_microusd > 250000) or (p_operation = 'memory_embed' and p_max_microusd > 10000) then
    perform app_private.fail('VALIDATION_ERROR');
  end if;
  if not app_private.can_access(p_business_id, 'ai') then
    if app_private.actor_role(p_business_id) is null then perform app_private.fail('FORBIDDEN');
    else perform app_private.fail('MODULE_DISABLED');
    end if;
  end if;

  v_tz := app_private.business_timezone(p_business_id);
  if v_tz is null then perform app_private.fail('NOT_FOUND'); end if;
  v_month := date_trunc('month', now() at time zone v_tz)::date;

  insert into app_private.ai_monthly_budgets (business_id, budget_month, pricing_version)
  values (p_business_id, v_month, btrim(p_pricing_version))
  on conflict (business_id, budget_month) do nothing;

  select * into v_budget from app_private.ai_monthly_budgets
  where business_id = p_business_id and budget_month = v_month for update;

  select * into v_existing from app_private.ai_usage_reservations
  where business_id = p_business_id and actor_user_id = v_actor and operation = p_operation and idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing.reserved_microusd <> p_max_microusd or v_existing.pricing_version <> btrim(p_pricing_version) then
      perform app_private.fail('IDEMPOTENCY_KEY_REUSE');
    end if;
    return jsonb_build_object(
      'allowed', v_existing.status = 'active',
      'reservationId', v_existing.id,
      'status', v_existing.status,
      'reservedMicrousd', v_existing.reserved_microusd::text,
      'replayed', true
    );
  end if;

  for v_reap in
    select id, reserved_microusd from app_private.ai_usage_reservations
    where business_id = p_business_id and budget_month = v_month and status = 'active' and expires_at < now()
    order by id for update
  loop
    update app_private.ai_usage_reservations set status = 'expired' where id = v_reap.id;
    v_reaped_total := v_reaped_total + v_reap.reserved_microusd;
  end loop;
  if v_reaped_total > 0 then
    update app_private.ai_monthly_budgets
    set reserved_microusd = greatest(0::bigint, reserved_microusd - v_reaped_total), updated_at = now()
    where business_id = p_business_id and budget_month = v_month
    returning * into v_budget;
  end if;

  if (v_budget.reserved_microusd + v_budget.settled_microusd + p_max_microusd) > v_budget.cap_microusd then
    perform app_private.fail('AI_BUDGET_EXCEEDED');
  end if;

  update app_private.ai_monthly_budgets
  set reserved_microusd = reserved_microusd + p_max_microusd, updated_at = now()
  where business_id = p_business_id and budget_month = v_month
  returning * into v_budget;

  insert into app_private.ai_usage_reservations (
    business_id, budget_month, actor_user_id, idempotency_key, operation, pricing_version, reserved_microusd, status, expires_at
  ) values (
    p_business_id, v_month, v_actor, p_idempotency_key, p_operation, btrim(p_pricing_version), p_max_microusd, 'active', now() + interval '5 minutes'
  ) returning id into v_new_id;

  v_warning := (v_budget.reserved_microusd + v_budget.settled_microusd) * 100 >= v_budget.cap_microusd * 70;
  return jsonb_build_object(
    'allowed', true,
    'reservationId', v_new_id,
    'status', 'active',
    'reservedMicrousd', p_max_microusd::text,
    'warning70Pct', v_warning,
    'replayed', false
  );
end $$;

create function app_private.settle_ai_budget(
  p_reservation_id uuid,
  p_model text,
  p_tokens_in integer,
  p_tokens_out integer,
  p_actual_microusd bigint,
  p_usage_estimated boolean
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_biz uuid;
  v_month date;
  v_res_actor uuid;
  v_budget app_private.ai_monthly_budgets;
  v_res app_private.ai_usage_reservations;
  v_overrun bigint;
  v_late boolean := false;
begin
  if v_actor is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_reservation_id is null or p_model is null or length(btrim(p_model)) not between 1 and 100
     or p_tokens_in is null or p_tokens_in < 0 or p_tokens_out is null or p_tokens_out < 0
     or p_actual_microusd is null or p_actual_microusd < 0 or p_usage_estimated is null then
    perform app_private.fail('VALIDATION_ERROR');
  end if;

  select business_id, budget_month, actor_user_id into v_biz, v_month, v_res_actor
  from app_private.ai_usage_reservations where id = p_reservation_id;
  if not found or v_res_actor is distinct from v_actor or not app_private.can_access(v_biz) then
    perform app_private.fail('NOT_FOUND');
  end if;

  select * into v_budget from app_private.ai_monthly_budgets
  where business_id = v_biz and budget_month = v_month for update;

  select * into v_res from app_private.ai_usage_reservations
  where id = p_reservation_id for update;
  if not found or v_res.actor_user_id is distinct from v_actor then
    perform app_private.fail('NOT_FOUND');
  end if;

  if v_res.status in ('settled', 'settled_late', 'released') then
    return jsonb_build_object('settled', v_res.status <> 'released', 'status', v_res.status, 'replayed', true);
  end if;

  v_overrun := greatest(0::bigint, p_actual_microusd - v_res.reserved_microusd);
  if v_res.status = 'active' then
    update app_private.ai_monthly_budgets
    set reserved_microusd = greatest(0::bigint, reserved_microusd - v_res.reserved_microusd),
        settled_microusd = settled_microusd + p_actual_microusd,
        updated_at = now()
    where business_id = v_biz and budget_month = v_month;
    update app_private.ai_usage_reservations set status = 'settled' where id = p_reservation_id;
    v_late := false;
  else
    update app_private.ai_monthly_budgets
    set settled_microusd = settled_microusd + p_actual_microusd,
        updated_at = now()
    where business_id = v_biz and budget_month = v_month;
    update app_private.ai_usage_reservations set status = 'settled_late' where id = p_reservation_id;
    v_late := true;
  end if;

  insert into app_private.ai_usage_events (
    business_id, reservation_id, actor_user_id, operation, model, pricing_version,
    tokens_in, tokens_out, reserved_microusd, actual_provider_microusd, overrun_microusd, usage_estimated, late_settlement
  ) values (
    v_biz, p_reservation_id, v_res.actor_user_id, v_res.operation, btrim(p_model), v_res.pricing_version,
    p_tokens_in, p_tokens_out, v_res.reserved_microusd, p_actual_microusd, v_overrun, p_usage_estimated, v_late
  );

  if v_overrun * 4 > v_res.reserved_microusd then
    insert into app_private.attention_items (
      business_id, source_type, source_id, kind, condition_fingerprint, status, title, data_ref
    ) values (
      v_biz, 'ai_budget', v_budget.id, 'ai_budget_overrun_25',
      'ai_budget_overrun_25:' || to_char(v_month, 'YYYY-MM'),
      'open', 'AI call overrun exceeded 25% of reservation',
      jsonb_build_object('budgetMonth', v_month, 'reservationId', p_reservation_id, 'overrunMicrousd', v_overrun::text)
    )
    on conflict (business_id, source_type, source_id, kind) where status <> 'resolved'
    do update set last_seen_at = now(), data_ref = excluded.data_ref, version = app_private.attention_items.version + 1;
  end if;

  return jsonb_build_object(
    'settled', true,
    'status', case when v_late then 'settled_late' else 'settled' end,
    'actualProviderMicrousd', p_actual_microusd::text,
    'overrunMicrousd', v_overrun::text,
    'lateSettlement', v_late,
    'replayed', false
  );
end $$;

create function app_private.release_ai_budget(p_reservation_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_biz uuid;
  v_month date;
  v_res_actor uuid;
  v_budget app_private.ai_monthly_budgets;
  v_res app_private.ai_usage_reservations;
begin
  if v_actor is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_reservation_id is null then perform app_private.fail('VALIDATION_ERROR'); end if;

  select business_id, budget_month, actor_user_id into v_biz, v_month, v_res_actor
  from app_private.ai_usage_reservations where id = p_reservation_id;
  if not found or v_res_actor is distinct from v_actor or not app_private.can_access(v_biz) then
    perform app_private.fail('NOT_FOUND');
  end if;

  select * into v_budget from app_private.ai_monthly_budgets
  where business_id = v_biz and budget_month = v_month for update;

  select * into v_res from app_private.ai_usage_reservations
  where id = p_reservation_id for update;
  if not found or v_res.actor_user_id is distinct from v_actor then
    perform app_private.fail('NOT_FOUND');
  end if;

  if v_res.status <> 'active' then
    return jsonb_build_object('released', v_res.status = 'released', 'status', v_res.status, 'replayed', true);
  end if;

  update app_private.ai_monthly_budgets
  set reserved_microusd = greatest(0::bigint, reserved_microusd - v_res.reserved_microusd), updated_at = now()
  where business_id = v_biz and budget_month = v_month;
  update app_private.ai_usage_reservations set status = 'released' where id = p_reservation_id;

  return jsonb_build_object('released', true, 'status', 'released', 'replayed', false);
end $$;

alter function app_private.reserve_ai_budget(uuid, text, text, bigint, uuid) owner to bizpilot_budget;
alter function app_private.settle_ai_budget(uuid, text, integer, integer, bigint, boolean) owner to bizpilot_budget;
alter function app_private.release_ai_budget(uuid) owner to bizpilot_budget;

revoke all on function
  app_private.reserve_ai_budget(uuid, text, text, bigint, uuid),
  app_private.settle_ai_budget(uuid, text, integer, integer, bigint, boolean),
  app_private.release_ai_budget(uuid)
from public, anon, authenticated;

grant execute on function
  app_private.reserve_ai_budget(uuid, text, text, bigint, uuid),
  app_private.settle_ai_budget(uuid, text, integer, integer, bigint, boolean),
  app_private.release_ai_budget(uuid)
to bizpilot_command;

commit;
