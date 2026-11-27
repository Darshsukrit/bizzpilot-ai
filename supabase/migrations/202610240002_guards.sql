begin;
create domain bizpilot_api.command_result as jsonb;

create function app_private.fail(code text) returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin raise exception using errcode='P0001', message=code; end $$;
create function app_private.keys(j jsonb, allowed text[], required text[] default '{}') returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if j is null or jsonb_typeof(j)<>'object' or octet_length(j::text)>131072
     or exists(select 1 from jsonb_object_keys(j) k where not k=any(allowed))
     or exists(select 1 from unnest(required) k where not j ? k or j->k='null'::jsonb)
  then perform app_private.fail('VALIDATION_ERROR'); end if;
end $$;
create function app_private.txt(j jsonb, k text, maximum integer, optional boolean default false) returns text
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v text; begin
  if optional and (not j ? k or j->k='null'::jsonb) then return null; end if;
  v:=j->>k;
  if jsonb_typeof(j->k) is distinct from 'string' or (not optional and length(btrim(v))<1) or length(v)>maximum then perform app_private.fail('VALIDATION_ERROR'); end if;
  return v;
end $$;
create function app_private.amount(j jsonb,k text,positive boolean default false) returns numeric
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v text; begin
  v:=app_private.txt(j,k,20);
  if v !~ '^(0|[1-9][0-9]{0,16})(\.[0-9]{1,2})?$' or (positive and v::numeric<=0) then perform app_private.fail('VALIDATION_ERROR'); end if;
  return v::numeric;
end $$;
create function app_private.quantity(j jsonb,k text,retail boolean) returns numeric
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v text:=j->>k; begin
  if v is null or (retail and (jsonb_typeof(j->k)<>'number' or v !~ '^[1-9][0-9]{0,5}$'))
     or (not retail and (jsonb_typeof(j->k)<>'string' or v !~ '^(0|[1-9][0-9]{0,4})(\.[0-9]{1,3})?$'))
  then perform app_private.fail('VALIDATION_ERROR'); end if;
  if v::numeric<=0 or v::numeric>(case when retail then 100000 else 10000 end) then perform app_private.fail('VALIDATION_ERROR'); end if;
  return v::numeric;
end $$;
create function app_private.date_value(j jsonb,k text) returns date language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v text:=app_private.txt(j,k,10); d date; begin
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then perform app_private.fail('VALIDATION_ERROR'); end if;
  d:=v::date;
  if not isfinite(d) or to_char(d,'YYYY-MM-DD')<>v then perform app_private.fail('VALIDATION_ERROR'); end if;
  return d;
end $$;
create function app_private.assert_version(actual integer, expected jsonb) returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if expected is null or jsonb_typeof(expected)<>'number' or expected::text !~ '^[1-9][0-9]{0,8}$' then perform app_private.fail('VALIDATION_ERROR'); end if;
  if actual is null then perform app_private.fail('NOT_FOUND'); end if;
  if actual<>expected::text::integer then perform app_private.fail('CONFLICT'); end if;
end $$;
create function app_private.require_access(b uuid,module text default null,admin_only boolean default false,owner_only boolean default false) returns text
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare r text; begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  r:=app_private.actor_role(b);
  if r is null then perform app_private.fail('NOT_FOUND'); end if;
  if (admin_only and r not in ('owner','admin')) or (owner_only and r<>'owner') then perform app_private.fail('FORBIDDEN'); end if;
  if not app_private.can_access(b,module) then perform app_private.fail('MODULE_DISABLED'); end if;
  return r;
end $$;
create function app_private.confirm(j jsonb,target uuid) returns text language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if app_private.txt(j,'confirmationToken',36)<>target::text then perform app_private.fail('VALIDATION_ERROR'); end if;
  return app_private.txt(j,'reason',500);
end $$;
create function app_private.check_contact(b uuid,c uuid,required_role text default null) returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if c is not null and not exists(select 1 from app_private.contacts where business_id=b and id=c and status='active'
    and (required_role is null or required_role=any(roles))) then perform app_private.fail('NOT_FOUND'); end if;
end $$;

-- Immutable history is defended even against accidental writes by a privileged maintenance session.
create function app_private.guard_history() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
declare parent_status text; begin
  if tg_table_name='invoice_items' then
    select status into parent_status from app_private.invoices where business_id=coalesce(new.business_id,old.business_id) and id=coalesce(new.invoice_id,old.invoice_id);
    if parent_status is distinct from 'draft' then perform app_private.fail('IMMUTABLE_RECORD'); end if;
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if tg_op='DELETE' then perform app_private.fail('IMMUTABLE_RECORD'); end if;
  if tg_table_name='expenses' then
    if old.status='draft' and new.business_id=old.business_id and new.id=old.id
       and new.submitted_by=old.submitted_by and new.kind=old.kind and new.reverses_id is not distinct from old.reverses_id
       and new.created_at=old.created_at then return new; end if;
  elsif tg_table_name='sales' then
    if old.status='posted' and new.status='voided'
       and (to_jsonb(new)-array['status','voided_at','void_reason'])=(to_jsonb(old)-array['status','voided_at','void_reason']) then return new; end if;
  elsif tg_table_name='invoices' then
    if new.id=old.id and new.business_id=old.business_id and new.created_at=old.created_at and new.actor_user_id=old.actor_user_id then
      if old.status='draft' then return new; end if;
      if old.status<>'voided' and new.status in ('issued','partially_paid','paid','voided') and
         (to_jsonb(new)-array['status','version','updated_at','voided_at','void_reason'])=(to_jsonb(old)-array['status','version','updated_at','voided_at','void_reason']) then return new; end if;
    end if;
  end if;
  perform app_private.fail('IMMUTABLE_RECORD'); return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['expenses','sales','sale_items','inventory_movements','invoices','payments','audit_events'] loop
    execute format('create trigger immutable_history before update or delete on app_private.%I for each row execute function app_private.guard_history()',t);
  end loop;
end $$;
create trigger invoice_item_lifecycle before insert or update or delete on app_private.invoice_items for each row execute function app_private.guard_history();

create function app_private.guard_config() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if tg_table_name='business_settings' then
    if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then perform app_private.fail('VALIDATION_ERROR'); end if;
    perform app_private.keys(new.preferences,array['expenseCategories']);
    if new.preferences ? 'expenseCategories' and
       (jsonb_typeof(new.preferences->'expenseCategories')<>'array' or jsonb_array_length(new.preferences->'expenseCategories')>50) then perform app_private.fail('VALIDATION_ERROR'); end if;
    if new.preferences ? 'expenseCategories' and exists(select 1 from jsonb_array_elements(new.preferences->'expenseCategories') v where jsonb_typeof(v)<>'string' or length(v#>>'{}') not between 1 and 100) then perform app_private.fail('VALIDATION_ERROR'); end if;
  else
    perform app_private.keys(new.config,array['lowStockThreshold']);
    if new.config ? 'lowStockThreshold' and (jsonb_typeof(new.config->'lowStockThreshold')<>'number' or (new.config->>'lowStockThreshold') !~ '^[0-9]{1,6}$' or (new.config->>'lowStockThreshold')::numeric>100000) then perform app_private.fail('VALIDATION_ERROR'); end if;
  end if;
  return new;
end $$;
create trigger validate_settings before insert or update on app_private.business_settings for each row execute function app_private.guard_config();
create trigger validate_modules before insert or update on app_private.business_modules for each row execute function app_private.guard_config();

-- Constraint triggers check the final transaction, not the intermediate steps of a command.
create function app_private.check_ledger() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare total_stock numeric; projected numeric; paid numeric; invoice_total numeric; invoice_state text; original record; product uuid; begin
  if tg_table_name in ('inventory_movements','products') then
    product:=case when tg_table_name='products' then new.id else (to_jsonb(new)->>'product_id')::uuid end;
    select stock_on_hand into projected from app_private.products where business_id=new.business_id and id=product;
    select coalesce(sum(quantity_delta),0) into total_stock from app_private.inventory_movements where business_id=new.business_id and product_id=product;
    if projected<>total_stock then perform app_private.fail('STOCK_LEDGER_MISMATCH'); end if;
  elsif tg_table_name='payments' then
    select total,status into invoice_total,invoice_state from app_private.invoices where business_id=new.business_id and id=new.invoice_id;
    select coalesce(sum(case when kind='payment' then amount else -amount end),0) into paid from app_private.payments where business_id=new.business_id and invoice_id=new.invoice_id;
    if paid<0 or paid>invoice_total or invoice_state in ('draft','voided') then perform app_private.fail('INVALID_PAYMENT'); end if;
    if new.kind='reversal' then
      select * into original from app_private.payments where business_id=new.business_id and id=new.reverses_id;
      if original.kind<>'payment' or original.amount<>new.amount then perform app_private.fail('INVALID_PAYMENT'); end if;
    end if;
  elsif tg_table_name='expenses' and new.kind='reversal' then
    select * into original from app_private.expenses where business_id=new.business_id and id=new.reverses_id;
    if original.kind<>'expense' or original.status<>'posted' or original.amount<>new.amount or original.submitted_by<>new.submitted_by then perform app_private.fail('INVALID_EXPENSE'); end if;
  end if;
  return null;
end $$;
alter function app_private.check_ledger() owner to bizpilot_command;
create constraint trigger movement_consistency after insert on app_private.inventory_movements deferrable initially deferred for each row execute function app_private.check_ledger();
create constraint trigger stock_consistency after insert or update on app_private.products deferrable initially deferred for each row execute function app_private.check_ledger();
create constraint trigger payment_consistency after insert on app_private.payments deferrable initially deferred for each row execute function app_private.check_ledger();
create constraint trigger expense_consistency after insert on app_private.expenses deferrable initially deferred for each row execute function app_private.check_ledger();

revoke all on all functions in schema app_private from public,anon,authenticated;
grant execute on all functions in schema app_private to bizpilot_command;
commit;
