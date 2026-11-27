begin;
-- Only the auth helper may inspect the two identity columns needed for verified workspace creation.
grant select(id,email_confirmed_at) on auth.users to bizpilot_authz;
create function app_private.verified_identity() returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null)
$$;
alter function app_private.verified_identity() owner to bizpilot_authz;

create function app_private.denied_result(b uuid,op text,request_id uuid,code text) returns bizpilot_api.command_result
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  -- The surrounding command's exception subtransaction has already rolled back its writes.
  -- Never invent an audit membership for anonymous/nonmember requests.
  begin
    if b is not null and request_id is not null and app_private.can_access(b) then
      insert into app_private.audit_events(business_id,actor_user_id,action,object_type,object_id,outcome,request_id)
        values(b,auth.uid(),op,'command',b,'denied',request_id);
    end if;
  exception when others then null; -- A failed audit sink must not disclose diagnostics or change the denial.
  end;
  return jsonb_build_object('ok',false,'code',code,'request_id',request_id,'replayed',false,'safe_message',code);
end $$;

create function app_private.run_command(op text,b uuid,j jsonb,request_id uuid,key uuid) returns bizpilot_api.command_result
language plpgsql set search_path=pg_catalog,pg_temp set lock_timeout='2s' as $$
declare cached app_private.idempotency_records; fingerprint text; target uuid; resource text; result jsonb; data jsonb; code text; hash text; module text;
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if request_id is null or key is null or j is null or jsonb_typeof(j)<>'object' or octet_length(j::text)>131072 then perform app_private.fail('VALIDATION_ERROR'); end if;
  if op='create_business_workspace' then
    if not app_private.verified_identity() then perform app_private.fail('FORBIDDEN'); end if;
    hash:=md5(auth.uid()::text||op||key::text);
    b:=(substr(hash,1,8)||'-'||substr(hash,9,4)||'-5'||substr(hash,14,3)||'-8'||substr(hash,18,3)||'-'||substr(hash,21,12))::uuid;
  elsif b is null then perform app_private.fail('VALIDATION_ERROR'); end if;
  -- Nonblocking duplicate-key lock before the per-business serialization lock.
  if not pg_try_advisory_xact_lock(hashtextextended(auth.uid()::text||b::text||op||key::text,417)) then perform app_private.fail('COMMAND_IN_PROGRESS'); end if;
  perform pg_advisory_xact_lock(hashtextextended(b::text,418));
  module:=case when op in ('create_contact','update_contact','archive_contact') then 'contacts'
    when op in ('create_product','update_product','archive_product','post_retail_sale','void_retail_sale','adjust_inventory','opening_inventory') then 'retail'
    when op in ('record_expense','update_expense','post_expense','reverse_expense') then 'expenses'
    when op in ('create_service','update_service','archive_service','create_invoice_draft','update_invoice_draft','issue_invoice','void_invoice','record_payment','reverse_payment') then 'service' else null end;
  if op<>'create_business_workspace' then
    perform app_private.require_access(b,module,op in ('create_product','update_product','archive_product','create_service','update_service','archive_service','void_retail_sale','adjust_inventory','opening_inventory','update_expense','post_expense','reverse_expense','void_invoice','reverse_payment','update_business_settings','configure_business_module'),op='update_business_membership');
  end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_object('operation',op,'input',j)::text,'UTF8')),'hex');
  select * into cached from app_private.idempotency_records i where i.business_id=b and i.actor_user_id=auth.uid() and i.operation=op and i.key=run_command.key;
  if cached.id is not null then
    if cached.expires_at<=now() then perform app_private.fail('IDEMPOTENCY_EXPIRED'); end if;
    if cached.request_hash<>fingerprint then perform app_private.fail('IDEMPOTENCY_KEY_REUSE'); end if;
    if cached.status<>'committed' then perform app_private.fail('COMMAND_IN_PROGRESS'); end if;
    -- Recheck role-sensitive configuration permission before replay, too.
    if op='update_business_settings' and (j ? 'timezone' or j ? 'currency') then perform app_private.require_access(b,null,false,true); end if;
    if op='configure_business_module' and app_private.actor_role(b)<>'owner' and exists(select 1 from app_private.business_modules where business_id=b and module_key=j->>'moduleKey' and enabled<>(j->>'enabled')::boolean) then perform app_private.fail('FORBIDDEN'); end if;
    return cached.result||jsonb_build_object('replayed',true,'request_id',request_id);
  end if;
  if op in ('create_business_workspace','update_business_settings','configure_business_module','update_business_membership') then
    target:=app_private.workspace_command(op,b,j);
    resource:=case op when 'update_business_settings' then 'settings' else 'workspaces' end;
  elsif op in ('create_contact','update_contact','archive_contact') then
    target:=app_private.contact_command(op,b,j); resource:='contacts';
  elsif op in ('create_product','update_product','archive_product','create_service','update_service','archive_service') then
    target:=app_private.catalog_command(op,b,j); resource:=case when op like '%product' then 'products' else 'services' end;
  elsif op in ('record_expense','update_expense','post_expense','reverse_expense') then
    target:=app_private.expense_command(op,b,j); resource:='expenses';
  elsif op in ('post_retail_sale','void_retail_sale','adjust_inventory','opening_inventory') then
    target:=app_private.retail_command(op,b,j); resource:=case when op in ('adjust_inventory','opening_inventory') then 'inventory_movements' else 'sales' end;
  elsif op in ('create_invoice_draft','update_invoice_draft','issue_invoice','void_invoice','record_payment','reverse_payment') then
    target:=app_private.billing_command(op,b,j); resource:=case when op in ('record_payment','reverse_payment') then 'payments' else 'invoices' end;
  else perform app_private.fail('NOT_FOUND'); end if;
  data:=app_private.object_data(b,resource,target);
  if op in ('record_payment','reverse_payment') then
    data:=data||jsonb_build_object('invoice',app_private.object_data(b,'invoices',(data->>'invoiceId')::uuid));
  elsif op='configure_business_module' then
    select m.data into data from bizpilot_api.modules m where m.business_id=b and m.data->>'moduleKey'=j->>'moduleKey';
  elsif op='update_business_membership' then
    select m.data into data from bizpilot_api.memberships m where m.business_id=b and m.id=(j->>'userId')::uuid;
  end if;
  insert into app_private.audit_events(business_id,actor_user_id,action,object_type,object_id,outcome,request_id)
    values(b,auth.uid(),op,resource,target,'success',request_id);
  result:=jsonb_build_object('ok',true,'code','OK','request_id',request_id,'object_type',resource,'object_id',target,'replayed',false,'safe_message','Committed','data',data);
  insert into app_private.idempotency_records(business_id,actor_user_id,operation,key,request_hash,status,result)
    values(b,auth.uid(),op,key,fingerprint,'committed',result);
  set constraints all immediate;
  set constraints all deferred;
  return result;
exception
  when raise_exception then
    get stacked diagnostics code=message_text;
    if code not in ('UNAUTHENTICATED','FORBIDDEN','NOT_FOUND','MODULE_DISABLED','VALIDATION_ERROR','CONFLICT','COMMAND_IN_PROGRESS','IDEMPOTENCY_EXPIRED','IDEMPOTENCY_KEY_REUSE','INSUFFICIENT_STOCK','INVALID_DISCOUNT','INVALID_DUE_DATE','OVERPAYMENT','IMMUTABLE_RECORD','INVALID_PAYMENT','INVALID_EXPENSE','STOCK_LEDGER_MISMATCH') then code:='TEMPORARY_FAILURE'; end if;
    return app_private.denied_result(b,op,request_id,code);
  when unique_violation then return app_private.denied_result(b,op,request_id,'CONFLICT');
  when foreign_key_violation then return app_private.denied_result(b,op,request_id,'NOT_FOUND');
  when check_violation or not_null_violation or data_exception then return app_private.denied_result(b,op,request_id,'VALIDATION_ERROR');
  when lock_not_available or deadlock_detected or serialization_failure then return app_private.denied_result(b,op,request_id,'COMMAND_IN_PROGRESS');
  when others then return app_private.denied_result(b,op,request_id,'TEMPORARY_FAILURE');
end $$;

create function bizpilot_api.create_business_workspace(p_name text,p_template text,p_currency text,p_timezone text,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('create_business_workspace',null,jsonb_build_object('name',p_name,'template',p_template,'currency',p_currency,'timezone',p_timezone),p_request_id,p_idempotency_key)
$$;
create function bizpilot_api.update_business_settings(p_business_id uuid,p_expected_version integer,p_patch jsonb,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('update_business_settings',p_business_id,p_patch||jsonb_build_object('expectedVersion',p_expected_version),p_request_id,p_idempotency_key)
$$;
create function bizpilot_api.configure_business_module(p_business_id uuid,p_module text,p_enabled boolean,p_config jsonb,p_expected_version integer,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('configure_business_module',p_business_id,jsonb_build_object('moduleKey',p_module,'enabled',p_enabled,'config',p_config,'expectedVersion',p_expected_version),p_request_id,p_idempotency_key)
$$;
create function bizpilot_api.update_business_membership(p_business_id uuid,p_user_id uuid,p_role text,p_status text,p_expected_version integer,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('update_business_membership',p_business_id,jsonb_build_object('userId',p_user_id,'role',p_role,'status',p_status,'expectedVersion',p_expected_version),p_request_id,p_idempotency_key)
$$;

-- DDL generation only: the list is fixed at migration time, never supplied by a caller.
do $$ declare op text; noun text; param text; signature text; body text; begin
  foreach op in array array['create_contact','create_product','create_service','record_expense','create_invoice_draft'] loop
    execute format('create function bizpilot_api.%I(p_business_id uuid,p_input jsonb,p_request_id uuid,p_idempotency_key uuid) returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,
      format('select app_private.run_command(%L,p_business_id,p_input,p_request_id,p_idempotency_key)',op));
  end loop;
  foreach noun in array array['contact','product','service','expense','invoice'] loop
    op:=case when noun='invoice' then 'update_invoice_draft' else 'update_'||noun end; param:='p_'||noun||'_id';
    signature:=format('(p_business_id uuid,%I uuid,p_expected_version integer,p_patch jsonb,p_request_id uuid,p_idempotency_key uuid)',param);
    body:=format('select app_private.run_command(%L,p_business_id,p_patch||jsonb_build_object(''id'',%I,''expectedVersion'',p_expected_version),p_request_id,p_idempotency_key)',op,param);
    execute format('create function bizpilot_api.%I%s returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,signature,body);
  end loop;
  foreach noun in array array['contact','product','service'] loop
    op:='archive_'||noun; param:='p_'||noun||'_id';
    body:=format('select app_private.run_command(%L,p_business_id,jsonb_build_object(''id'',%I)||case when p_reason is null then ''{}''::jsonb else jsonb_build_object(''reason'',p_reason) end,p_request_id,p_idempotency_key)',op,param);
    execute format('create function bizpilot_api.%I(p_business_id uuid,%I uuid,p_reason text,p_request_id uuid,p_idempotency_key uuid) returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,param,body);
  end loop;
end $$;
create function bizpilot_api.post_retail_sale(p_business_id uuid,p_items jsonb,p_customer_id uuid,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('post_retail_sale',p_business_id,jsonb_build_object('items',p_items,'customerId',p_customer_id),p_request_id,p_idempotency_key)
$$;
do $$ declare op text; noun text; begin
  foreach op in array array['void_retail_sale','reverse_payment','reverse_expense','void_invoice'] loop
    noun:=case op when 'void_retail_sale' then 'sale' when 'reverse_payment' then 'payment' when 'reverse_expense' then 'expense' else 'invoice' end;
    execute format('create function bizpilot_api.%I(p_business_id uuid,%I uuid,p_reason text,p_confirmation text,p_request_id uuid,p_idempotency_key uuid) returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,'p_'||noun||'_id',
      format('select app_private.run_command(%L,p_business_id,jsonb_build_object(''id'',%I,''reason'',p_reason,''confirmationToken'',p_confirmation),p_request_id,p_idempotency_key)',op,'p_'||noun||'_id'));
  end loop;
  foreach op in array array['adjust_inventory','opening_inventory'] loop
    execute format('create function bizpilot_api.%I(p_business_id uuid,p_product_id uuid,p_delta numeric,p_reason text,p_request_id uuid,p_idempotency_key uuid) returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,
      format('select app_private.run_command(%L,p_business_id,jsonb_build_object(''id'',p_product_id,''delta'',p_delta,''reason'',p_reason),p_request_id,p_idempotency_key)',op));
  end loop;
  foreach op in array array['issue_invoice','post_expense'] loop
    noun:=case when op='issue_invoice' then 'invoice' else 'expense' end;
    execute format('create function bizpilot_api.%I(p_business_id uuid,%I uuid,p_expected_version integer,p_request_id uuid,p_idempotency_key uuid) returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as %L',op,'p_'||noun||'_id',
      format('select app_private.run_command(%L,p_business_id,jsonb_build_object(''id'',%I,''expectedVersion'',p_expected_version),p_request_id,p_idempotency_key)',op,'p_'||noun||'_id'));
  end loop;
end $$;
create function bizpilot_api.record_payment(p_business_id uuid,p_invoice_id uuid,p_amount numeric,p_method text,p_reference text,p_request_id uuid,p_idempotency_key uuid)
returns bizpilot_api.command_result language sql security definer set search_path=pg_catalog,pg_temp as $$
 select app_private.run_command('record_payment',p_business_id,jsonb_build_object('id',p_invoice_id,'amount',p_amount::text,'method',p_method,'reference',p_reference),p_request_id,p_idempotency_key)
$$;
revoke all on all functions in schema app_private,bizpilot_api from public,anon,authenticated;
grant execute on all functions in schema app_private to bizpilot_command;
-- Includes only the functions explicitly created in the fresh, exclusively-owned API schema above.
do $$ declare f record; begin
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='bizpilot_api' loop
    execute format('alter function %s owner to bizpilot_command',f.signature);
    execute format('grant execute on function %s to authenticated',f.signature);
  end loop;
end $$;
commit;
