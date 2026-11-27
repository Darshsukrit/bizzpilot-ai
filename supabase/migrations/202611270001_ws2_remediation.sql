-- Stage 3 WS-2 Remediation Migration
-- Fixes replay payloads for reserve_ai_budget (warning70Pct) and settle_ai_budget (actualProviderMicrousd, overrunMicrousd, lateSettlement)
begin;

grant select on app_private.ai_usage_events to bizpilot_budget;
drop policy if exists ai_evt_bgt_sel on app_private.ai_usage_events;
create policy ai_evt_bgt_sel on app_private.ai_usage_events
  for select to bizpilot_budget using (app_private.can_access(business_id) and actor_user_id = auth.uid());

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
        where business_id = p_business_id and budget_month = v_existing.budget_month
        returning * into v_budget;
      end if;
    else
      select * into v_budget from app_private.ai_monthly_budgets
      where business_id = p_business_id and budget_month = v_existing.budget_month;
    end if;
    v_warning := (v_budget.reserved_microusd::numeric + v_budget.settled_microusd::numeric) * 100 >= v_budget.cap_microusd::numeric * 70;
    return jsonb_build_object(
      'allowed', v_existing.status = 'active',
      'reservationId', v_existing.id,
      'status', v_existing.status,
      'reservedMicrousd', v_existing.reserved_microusd::text,
      'warning70Pct', coalesce(v_warning, false),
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
  v_event app_private.ai_usage_events;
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
    if v_res.status in ('settled', 'settled_late') then
      select * into v_event from app_private.ai_usage_events where reservation_id = p_reservation_id;
    end if;
    return jsonb_build_object(
      'settled', v_res.status <> 'released',
      'status', v_res.status,
      'actualProviderMicrousd', coalesce(v_event.actual_provider_microusd, 0)::text,
      'overrunMicrousd', coalesce(v_event.overrun_microusd, 0)::text,
      'lateSettlement', v_res.status = 'settled_late',
      'replayed', true
    );
  end if;

  v_overrun := greatest(0::bigint, p_actual_microusd - v_res.reserved_microusd);
  if v_res.status = 'active' then
    update app_private.ai_monthly_budgets
    set reserved_microusd = greatest(0::bigint, reserved_microusd - v_res.reserved_microusd),
        settled_microusd = settled_microusd + p_actual_microusd,
        updated_at = now()
    where business_id = v_biz and budget_month = v_month;
    update app_private.ai_usage_reservations set status = 'settled' where id = p_reservation_id;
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

commit;
