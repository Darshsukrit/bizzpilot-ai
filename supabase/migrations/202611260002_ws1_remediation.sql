-- WS-1 Bounded Remediation: resolves all ACCEPTANCE AUDIT blockers/majors (A-E) without touching Stage 1 historical migrations.
begin;

-- 1. Grant missing EXECUTE on app_private.fail(text) to bizpilot_authz (validate_attention_source trigger)
grant execute on function app_private.fail(text) to bizpilot_authz;

-- 2. Helper for mid-flight Member deactivation settlement/release (checks membership existence, even if inactive)
create function app_private.is_member_ever(b uuid, u uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select u is not null and exists (
    select 1 from app_private.business_memberships m
    where m.business_id = b and m.user_id = u
  )
$$;
alter function app_private.is_member_ever(uuid, uuid) owner to bizpilot_authz;
revoke all on function app_private.is_member_ever(uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.is_member_ever(uuid, uuid) to bizpilot_budget;

-- 3. Fix memory_items tombstone CHECK, embedding/model pair CHECK, and cross-scope supersedes_id trigger
alter table app_private.memory_items drop constraint memory_items_check2;
alter table app_private.memory_items
  add constraint memory_items_tombstone_check
  check (
    (status = 'deleted' and content is null and normalized_key is null and embedding is null and embedding_model is null)
    or (status <> 'deleted' and content is not null)
  );
alter table app_private.memory_items
  add constraint memory_items_embedding_pair_check
  check ((embedding is null) = (embedding_model is null));

create function app_private.validate_memory_supersedes() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_target record; begin
  if new.supersedes_id is null then
    return new;
  end if;
  select business_id, scope, owner_user_id into v_target
  from app_private.memory_items
  where business_id = new.business_id and id = new.supersedes_id;
  if not found or v_target.scope <> new.scope or v_target.owner_user_id is distinct from new.owner_user_id then
    perform app_private.fail('NOT_FOUND');
  end if;
  return new;
end $$;
alter function app_private.validate_memory_supersedes() owner to bizpilot_authz;
revoke all on function app_private.validate_memory_supersedes() from public, anon, authenticated;
grant select (business_id, id, scope, owner_user_id) on app_private.memory_items to bizpilot_authz;
create policy mem_authz_sup on app_private.memory_items for select to bizpilot_authz using (true);
create trigger validate_memory_supersedes_trg before insert or update on app_private.memory_items
  for each row execute function app_private.validate_memory_supersedes();

-- Enforce created_by = auth.uid() on mem_cmd_ins
drop policy mem_cmd_ins on app_private.memory_items;
create policy mem_cmd_ins on app_private.memory_items
  for insert to bizpilot_command with check (
    status <> 'deleted' and created_by = auth.uid() and app_private.can_access(business_id, 'ai') and (
      (scope = 'user' and owner_user_id = auth.uid())
      or (scope = 'business' and app_private.actor_role(business_id) in ('owner','admin'))
    )
  );

-- 4. Fix attention_items Member access (Owner/Admin only for invoice/ai_budget reads and all command writes)
drop policy att_cmd_sel on app_private.attention_items;
drop policy att_cmd_ins on app_private.attention_items;
drop policy att_cmd_upd on app_private.attention_items;

create policy att_cmd_sel on app_private.attention_items
  for select to bizpilot_command using (
    app_private.can_access(business_id) and (
      (source_type = 'ai_budget' and app_private.actor_role(business_id) in ('owner','admin'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service') and app_private.actor_role(business_id) in ('owner','admin'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  );
create policy att_cmd_ins on app_private.attention_items
  for insert to bizpilot_command with check (
    app_private.actor_role(business_id) in ('owner','admin') and (
      (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  );
create policy att_cmd_upd on app_private.attention_items
  for update to bizpilot_command
  using (
    app_private.actor_role(business_id) in ('owner','admin') and (
      (source_type = 'ai_budget' and app_private.can_access(business_id, 'ai'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  )
  with check (
    app_private.actor_role(business_id) in ('owner','admin') and (
      (source_type = 'ai_budget' and app_private.can_access(business_id, 'ai'))
      or (source_type = 'invoice' and app_private.can_access(business_id, 'service'))
      or (source_type = 'product' and app_private.can_access(business_id, 'retail'))
    )
  );

-- 5. Update bizpilot_budget RLS policies to allow mid-flight Member deactivation settlement/release
drop policy ai_budgets_bgt_sel on app_private.ai_monthly_budgets;
drop policy ai_budgets_bgt_upd on app_private.ai_monthly_budgets;
drop policy ai_res_bgt_sel on app_private.ai_usage_reservations;
drop policy ai_res_bgt_upd on app_private.ai_usage_reservations;
drop policy ai_evt_bgt_ins on app_private.ai_usage_events;
drop policy att_bgt_sel on app_private.attention_items;
drop policy att_bgt_ins on app_private.attention_items;
drop policy att_bgt_upd on app_private.attention_items;

create policy ai_budgets_bgt_sel on app_private.ai_monthly_budgets
  for select to bizpilot_budget using (app_private.is_member_ever(business_id, auth.uid()));
create policy ai_budgets_bgt_upd on app_private.ai_monthly_budgets
  for update to bizpilot_budget
  using (app_private.is_member_ever(business_id, auth.uid()))
  with check (app_private.is_member_ever(business_id, auth.uid()));

create policy ai_res_bgt_sel on app_private.ai_usage_reservations
  for select to bizpilot_budget using (app_private.is_member_ever(business_id, auth.uid()));
create policy ai_res_bgt_upd on app_private.ai_usage_reservations
  for update to bizpilot_budget
  using (app_private.is_member_ever(business_id, auth.uid()))
  with check (app_private.is_member_ever(business_id, auth.uid()));

create policy ai_evt_bgt_ins on app_private.ai_usage_events
  for insert to bizpilot_budget with check (
    app_private.is_member_ever(business_id, auth.uid())
    and actor_user_id = auth.uid()
    and exists (
      select 1 from app_private.ai_usage_reservations r
      where r.id = reservation_id and r.business_id = ai_usage_events.business_id and r.actor_user_id = ai_usage_events.actor_user_id
    )
  );

create policy att_bgt_sel on app_private.attention_items
  for select to bizpilot_budget using (source_type = 'ai_budget' and app_private.is_member_ever(business_id, auth.uid()));
create policy att_bgt_ins on app_private.attention_items
  for insert to bizpilot_budget with check (source_type = 'ai_budget' and app_private.is_member_ever(business_id, auth.uid()));
create policy att_bgt_upd on app_private.attention_items
  for update to bizpilot_budget
  using (source_type = 'ai_budget' and app_private.is_member_ever(business_id, auth.uid()))
  with check (source_type = 'ai_budget' and app_private.is_member_ever(business_id, auth.uid()));

-- 6. Fix projection_ai_monthly_budgets to include createdAt
create or replace view app_private.projection_ai_monthly_budgets with (security_barrier=true) as
select id, business_id, created_at, jsonb_build_object('id',id,'businessId',business_id,'budgetMonth',budget_month,'capMicrousd',cap_microusd::text,'reservedMicrousd',reserved_microusd::text,'settledMicrousd',settled_microusd::text,'unreconciledLiabilityMicrousd',unreconciled_liability_microusd::text,'pricingVersion',pricing_version,'createdAt',created_at,'updatedAt',updated_at) data
from app_private.ai_monthly_budgets;

-- 7. Restore Stage 1 compatibility: 4 default modules + original guard_config on Stage 1 modules
delete from app_private.business_modules where module_key = 'ai' and enabled = false;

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
    if new.module_key in ('contacts', 'expenses', 'retail', 'service') then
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
      select b, key, key in ('contacts','expenses',j->>'template') from unnest(array['contacts','expenses','retail','service']) key;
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
    if k = 'ai' then
      insert into app_private.business_modules(business_id, module_key, enabled) values (b, 'ai', false)
      on conflict (business_id, module_key) do nothing;
    end if;
    select * into m from app_private.business_modules where business_id = b and module_key = k for update;
    perform app_private.assert_version(m.version, j->'expectedVersion');
    if jsonb_typeof(j->'enabled') <> 'boolean' then perform app_private.fail('VALIDATION_ERROR'); end if;
    if r <> 'owner' and (j->>'enabled')::boolean <> m.enabled then perform app_private.fail('FORBIDDEN'); end if;
    update app_private.business_modules set enabled = (j->>'enabled')::boolean, config = j->'config', version = version + 1, updated_at = now() where business_id = b and module_key = k;
  elsif op = 'update_business_membership' then
    perform app_private.require_access(b, null, false, true);
    perform app_private.keys(j, array['userId','role','status','expectedVersion'], array['userId','role','status','expectedVersion']);
    -- The common business advisory lock already serializes membership writes. SELECT FOR UPDATE
    -- would apply the UPDATE policy and hide the owner row before the explicit owner guard.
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

-- 8. Harden Budget RPCs (lock_timeout, numeric overflow guards, cross-midnight idempotency, mid-flight deactivation, released->settled_late)
create or replace function app_private.reserve_ai_budget(
  p_business_id uuid,
  p_operation text,
  p_pricing_version text,
  p_max_microusd bigint,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp set lock_timeout = '2s' as $$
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

  -- Serialize concurrent retries of the same idempotency key (Supavisor transaction-safe)
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text || ':' || v_actor::text || ':' || p_operation || ':' || p_idempotency_key::text, 0)
  );

  -- Check existing reservation BEFORE touching any new month row (prevents cross-midnight race/mutation)
  select * into v_existing from app_private.ai_usage_reservations
  where business_id = p_business_id and actor_user_id = v_actor and operation = p_operation and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.reserved_microusd <> p_max_microusd or v_existing.pricing_version <> btrim(p_pricing_version) then
      perform app_private.fail('IDEMPOTENCY_KEY_REUSE');
    end if;
    if v_existing.status = 'active' and v_existing.expires_at < now() then
      select * into v_budget from app_private.ai_monthly_budgets
      where business_id = p_business_id and budget_month = v_existing.budget_month for update;
      select * into v_existing from app_private.ai_usage_reservations where id = v_existing.id for update;
      if v_existing.status = 'active' and v_existing.expires_at < now() then
        update app_private.ai_usage_reservations set status = 'expired' where id = v_existing.id returning * into v_existing;
        update app_private.ai_monthly_budgets
        set reserved_microusd = greatest(0::bigint, reserved_microusd - v_existing.reserved_microusd), updated_at = now()
        where business_id = p_business_id and budget_month = v_existing.budget_month;
      end if;
    end if;
    return jsonb_build_object(
      'allowed', v_existing.status = 'active',
      'reservationId', v_existing.id,
      'status', v_existing.status,
      'reservedMicrousd', v_existing.reserved_microusd::text,
      'replayed', true
    );
  end if;

  v_tz := app_private.business_timezone(p_business_id);
  if v_tz is null then perform app_private.fail('NOT_FOUND'); end if;
  v_month := date_trunc('month', now() at time zone v_tz)::date;

  insert into app_private.ai_monthly_budgets (business_id, budget_month, pricing_version)
  values (p_business_id, v_month, btrim(p_pricing_version))
  on conflict (business_id, budget_month) do nothing;

  select * into v_budget from app_private.ai_monthly_budgets
  where business_id = p_business_id and budget_month = v_month for update;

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

  if (v_budget.reserved_microusd::numeric + v_budget.settled_microusd::numeric + p_max_microusd::numeric) > v_budget.cap_microusd::numeric then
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

  v_warning := (v_budget.reserved_microusd::numeric + v_budget.settled_microusd::numeric) * 100 >= v_budget.cap_microusd::numeric * 70;
  return jsonb_build_object(
    'allowed', true,
    'reservationId', v_new_id,
    'status', 'active',
    'reservedMicrousd', p_max_microusd::text,
    'warning70Pct', v_warning,
    'replayed', false
  );
end $$;

create or replace function app_private.settle_ai_budget(
  p_reservation_id uuid,
  p_model text,
  p_tokens_in integer,
  p_tokens_out integer,
  p_actual_microusd bigint,
  p_usage_estimated boolean
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp set lock_timeout = '2s' as $$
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
     or p_actual_microusd is null or p_actual_microusd < 0 or p_actual_microusd > 1000000000000
     or p_usage_estimated is null then
    perform app_private.fail('VALIDATION_ERROR');
  end if;

  select business_id, budget_month, actor_user_id into v_biz, v_month, v_res_actor
  from app_private.ai_usage_reservations where id = p_reservation_id;
  if not found or v_res_actor is distinct from v_actor or not app_private.is_member_ever(v_biz, v_actor) then
    perform app_private.fail('NOT_FOUND');
  end if;

  select * into v_budget from app_private.ai_monthly_budgets
  where business_id = v_biz and budget_month = v_month for update;

  select * into v_res from app_private.ai_usage_reservations
  where id = p_reservation_id for update;
  if not found or v_res.actor_user_id is distinct from v_actor then
    perform app_private.fail('NOT_FOUND');
  end if;

  if v_res.status in ('settled', 'settled_late') or (v_res.status = 'released' and p_actual_microusd = 0) then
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
    -- Handles both 'expired' and premature 'released' with p_actual_microusd > 0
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

  if v_overrun::numeric * 4 > v_res.reserved_microusd::numeric then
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

create or replace function app_private.release_ai_budget(p_reservation_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp set lock_timeout = '2s' as $$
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
  if not found or v_res_actor is distinct from v_actor or not app_private.is_member_ever(v_biz, v_actor) then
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

commit;
