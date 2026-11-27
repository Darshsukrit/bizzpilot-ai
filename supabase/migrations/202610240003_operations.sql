begin;
create function app_private.workspace_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
declare r text; v integer; k text; m app_private.business_modules; member app_private.business_memberships; begin
  if op='create_business_workspace' then
    perform app_private.keys(j,array['name','template','currency','timezone'],array['name','template','currency','timezone']);
    if j->>'currency'<>'INR' or j->>'template' not in ('retail','service') then perform app_private.fail('VALIDATION_ERROR'); end if;
    insert into app_private.businesses(id,name,template,created_by) values(b,app_private.txt(j,'name',200),j->>'template',auth.uid());
    insert into app_private.business_memberships(business_id,user_id,role) values(b,auth.uid(),'owner');
    insert into app_private.business_settings(business_id,timezone) values(b,app_private.txt(j,'timezone',100));
    insert into app_private.business_modules(business_id,module_key,enabled)
      select b,key,key in ('contacts','expenses',j->>'template') from unnest(array['contacts','expenses','retail','service']) key;
  elsif op='update_business_settings' then
    r:=app_private.require_access(b,null,true);
    perform app_private.keys(j,array['expectedVersion','timezone','currency','preferences'],array['expectedVersion']);
    if r<>'owner' and (j ? 'timezone' or j ? 'currency') then perform app_private.fail('FORBIDDEN'); end if;
    select version into v from app_private.business_settings where business_id=b for update;
    perform app_private.assert_version(v,j->'expectedVersion');
    if j ? 'currency' and j->>'currency' is distinct from 'INR' then perform app_private.fail('VALIDATION_ERROR'); end if;
    update app_private.business_settings set timezone=case when j ? 'timezone' then app_private.txt(j,'timezone',100) else timezone end,
      preferences=coalesce(j->'preferences',preferences),version=version+1,updated_at=now() where business_id=b;
  elsif op='configure_business_module' then
    r:=app_private.require_access(b,null,true);
    perform app_private.keys(j,array['moduleKey','enabled','config','expectedVersion'],array['moduleKey','enabled','config','expectedVersion']);
    k:=app_private.txt(j,'moduleKey',30);
    select * into m from app_private.business_modules where business_id=b and module_key=k for update;
    perform app_private.assert_version(m.version,j->'expectedVersion');
    if jsonb_typeof(j->'enabled')<>'boolean' then perform app_private.fail('VALIDATION_ERROR'); end if;
    if r<>'owner' and (j->>'enabled')::boolean<>m.enabled then perform app_private.fail('FORBIDDEN'); end if;
    update app_private.business_modules set enabled=(j->>'enabled')::boolean,config=j->'config',version=version+1,updated_at=now() where business_id=b and module_key=k;
  elsif op='update_business_membership' then
    perform app_private.require_access(b,null,false,true);
    perform app_private.keys(j,array['userId','role','status','expectedVersion'],array['userId','role','status','expectedVersion']);
    -- The common business advisory lock already serializes membership writes. SELECT FOR UPDATE
    -- would apply the UPDATE policy and hide the owner row before the explicit owner guard.
    select * into member from app_private.business_memberships where business_id=b and user_id=(j->>'userId')::uuid;
    if member.role='owner' or j->>'role'='owner' then perform app_private.fail('FORBIDDEN'); end if;
    perform app_private.assert_version(member.version,j->'expectedVersion');
    if j->>'role' not in ('admin','member') or j->>'status' not in ('active','inactive') then perform app_private.fail('VALIDATION_ERROR'); end if;
    update app_private.business_memberships set role=j->>'role',status=j->>'status',version=version+1,updated_at=now() where business_id=b and user_id=member.user_id;
  else perform app_private.fail('NOT_FOUND'); end if;
  return b;
end $$;

create function app_private.contact_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
<<contact_command>>
declare c app_private.contacts; id uuid; input jsonb; flags text[]; begin
  perform app_private.require_access(b,'contacts');
  if op='create_contact' then
    perform app_private.keys(j,array['name','roles','email','phone','address'],array['name','roles']);
    id:=gen_random_uuid(); input:=j;
  else
    id:=(j->>'id')::uuid;
    select * into c from app_private.contacts where business_id=b and contacts.id=contact_command.id for update;
    if c.id is null then perform app_private.fail('NOT_FOUND'); end if;
    if op='archive_contact' then
      perform app_private.keys(j,array['id','reason'],array['id']);
      if j ? 'reason' then perform app_private.txt(j,'reason',500); end if;
      update app_private.contacts set status='archived',version=version+1,updated_at=now() where business_id=b and contacts.id=c.id;
      return c.id;
    end if;
    perform app_private.keys(j,array['id','expectedVersion','name','roles','email','phone','address'],array['id','expectedVersion']);
    perform app_private.assert_version(c.version,j->'expectedVersion');
    if c.status<>'active' then perform app_private.fail('CONFLICT'); end if;
    input:=jsonb_build_object('name',c.name,'roles',c.roles,'email',c.email,'phone',c.phone,'address',c.address)||(j-array['id','expectedVersion']);
  end if;
  if jsonb_typeof(input->'roles')<>'array' then perform app_private.fail('VALIDATION_ERROR'); end if;
  flags:=array(select jsonb_array_elements_text(input->'roles'));
  if op='create_contact' then
    insert into app_private.contacts(id,business_id,name,roles,email,phone,address) values(id,b,app_private.txt(input,'name',200),flags,
      app_private.txt(input,'email',320,true),app_private.txt(input,'phone',50,true),app_private.txt(input,'address',1000,true));
  else
    update app_private.contacts set name=app_private.txt(input,'name',200),roles=flags,email=app_private.txt(input,'email',320,true),
      phone=app_private.txt(input,'phone',50,true),address=app_private.txt(input,'address',1000,true),version=version+1,updated_at=now()
      where business_id=b and contacts.id=c.id;
  end if;
  return id;
end $$;

create function app_private.catalog_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
<<catalog_command>>
declare is_product boolean:=op like '%product'; c jsonb; id uuid; input jsonb; v integer; threshold numeric; begin
  perform app_private.require_access(b,case when is_product then 'retail' else 'service' end,true);
  if op like 'create_%' then
    perform app_private.keys(j,case when is_product then array['name','sku','unitPrice','unitCost','minimumStock'] else array['name','description','unitPrice','unitCost'] end,array['name','unitPrice','unitCost']);
    id:=gen_random_uuid(); input:=j;
  else
    id:=(j->>'id')::uuid;
    if is_product then select to_jsonb(p) into c from app_private.products p where business_id=b and p.id=catalog_command.id for update;
    else select to_jsonb(s) into c from app_private.services s where business_id=b and s.id=catalog_command.id for update; end if;
    if c is null then perform app_private.fail('NOT_FOUND'); end if;
    if op like 'archive_%' then
      perform app_private.keys(j,array['id','reason'],array['id']);
      if j ? 'reason' then perform app_private.txt(j,'reason',500); end if;
      if is_product then update app_private.products p set status='archived',version=version+1,updated_at=now() where business_id=b and p.id=catalog_command.id;
      else update app_private.services s set status='archived',version=version+1,updated_at=now() where business_id=b and s.id=catalog_command.id; end if;
      return id;
    end if;
    perform app_private.keys(j,case when is_product then array['id','expectedVersion','name','sku','unitPrice','unitCost','minimumStock'] else array['id','expectedVersion','name','description','unitPrice','unitCost'] end,array['id','expectedVersion']);
    v:=(c->>'version')::integer; perform app_private.assert_version(v,j->'expectedVersion');
    if c->>'status'<>'active' then perform app_private.fail('CONFLICT'); end if;
    input:=jsonb_build_object('name',c->>'name','sku',c->>'sku','description',c->>'description','unitPrice',c->>'unit_price','unitCost',c->>'unit_cost','minimumStock',c->'minimum_stock')||(j-array['id','expectedVersion']);
  end if;
  if is_product then
    if input ? 'minimumStock' and (jsonb_typeof(input->'minimumStock')<>'number' or (input->>'minimumStock') !~ '^[0-9]{1,6}$') then perform app_private.fail('VALIDATION_ERROR'); end if;
    threshold:=coalesce((input->>'minimumStock')::numeric,0);
    if op='create_product' then
      insert into app_private.products(id,business_id,name,sku,unit_price,unit_cost,minimum_stock)
      values(id,b,app_private.txt(input,'name',200),app_private.txt(input,'sku',200),app_private.amount(input,'unitPrice'),app_private.amount(input,'unitCost'),threshold);
    else
      update app_private.products p set name=app_private.txt(input,'name',200),sku=app_private.txt(input,'sku',200),unit_price=app_private.amount(input,'unitPrice'),
        unit_cost=app_private.amount(input,'unitCost'),minimum_stock=threshold,version=version+1,updated_at=now() where business_id=b and p.id=catalog_command.id;
    end if;
  else
    if op='create_service' then
      insert into app_private.services(id,business_id,name,description,unit_price,unit_cost)
      values(id,b,app_private.txt(input,'name',200),coalesce(app_private.txt(input,'description',500,true),''),app_private.amount(input,'unitPrice',true),app_private.amount(input,'unitCost'));
    else
      update app_private.services s set name=app_private.txt(input,'name',200),description=coalesce(app_private.txt(input,'description',500,true),''),unit_price=app_private.amount(input,'unitPrice',true),
        unit_cost=app_private.amount(input,'unitCost'),version=version+1,updated_at=now() where business_id=b and s.id=catalog_command.id;
    end if;
  end if;
  return id;
end $$;

create function app_private.expense_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
declare e app_private.expenses; id uuid; input jsonb; draft boolean; reason text; begin
  perform app_private.require_access(b,'expenses',op<>'record_expense');
  if op='record_expense' then
    perform app_private.keys(j,array['amount','category','occurredOn','description','contactId','draft'],array['amount','category','occurredOn']);
    if j ? 'draft' and jsonb_typeof(j->'draft')<>'boolean' then perform app_private.fail('VALIDATION_ERROR'); end if;
    draft:=coalesce((j->>'draft')::boolean,false); id:=gen_random_uuid(); input:=j;
    perform app_private.check_contact(b,(j->>'contactId')::uuid);
    insert into app_private.expenses(id,business_id,submitted_by,amount,occurred_on,category,description,contact_id,status,posted_at)
      values(id,b,auth.uid(),app_private.amount(j,'amount',true),app_private.date_value(j,'occurredOn'),app_private.txt(j,'category',100),
      coalesce(app_private.txt(j,'description',1000,true),''),(j->>'contactId')::uuid,case when draft then 'draft' else 'posted' end,case when draft then null else now() end);
    return id;
  end if;
  select * into e from app_private.expenses where business_id=b and expenses.id=(j->>'id')::uuid for update;
  if e.id is null then perform app_private.fail('NOT_FOUND'); end if;
  if op='reverse_expense' then
    perform app_private.keys(j,array['id','reason','confirmationToken'],array['id','reason','confirmationToken']);
    reason:=app_private.confirm(j,e.id);
    if e.kind<>'expense' or e.status<>'posted' or exists(select 1 from app_private.expenses where business_id=b and reverses_id=e.id) then perform app_private.fail('CONFLICT'); end if;
    insert into app_private.expenses(business_id,submitted_by,amount,occurred_on,category,description,contact_id,status,posted_at,kind,reverses_id,reason)
      values(b,e.submitted_by,e.amount,e.occurred_on,e.category,e.description,e.contact_id,'posted',now(),'reversal',e.id,reason) returning expenses.id into id;
    return id;
  end if;
  if e.status<>'draft' then perform app_private.fail('CONFLICT'); end if;
  perform app_private.assert_version(e.version,j->'expectedVersion');
  if op='post_expense' then
    perform app_private.keys(j,array['id','expectedVersion'],array['id','expectedVersion']);
    update app_private.expenses set status='posted',posted_at=now(),version=version+1,updated_at=now() where business_id=b and expenses.id=e.id;
  else
    perform app_private.keys(j,array['id','expectedVersion','amount','category','occurredOn','description','contactId'],array['id','expectedVersion']);
    input:=jsonb_build_object('amount',e.amount::text,'category',e.category,'occurredOn',e.occurred_on::text,'description',e.description,'contactId',e.contact_id)||(j-array['id','expectedVersion']);
    perform app_private.check_contact(b,(input->>'contactId')::uuid);
    update app_private.expenses set amount=app_private.amount(input,'amount',true),category=app_private.txt(input,'category',100),
      occurred_on=app_private.date_value(input,'occurredOn'),description=coalesce(app_private.txt(input,'description',1000,true),''),contact_id=(input->>'contactId')::uuid,
      version=version+1,updated_at=now() where business_id=b and expenses.id=e.id;
  end if;
  return e.id;
end $$;
revoke all on all functions in schema app_private from public,anon,authenticated;
grant execute on all functions in schema app_private to bizpilot_command;
commit;
