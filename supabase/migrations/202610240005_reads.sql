begin;
-- Explicit projections: adding a private column never automatically publishes it.
create view bizpilot_api.workspaces with (security_barrier=true) as
select b.id,b.id business_id,b.created_at,jsonb_build_object('id',b.id,'businessId',b.id,'name',b.name,'template',b.template,'status',b.status,'createdAt',b.created_at,'updatedAt',b.updated_at) data
from app_private.businesses b join app_private.business_memberships m on m.business_id=b.id and m.user_id=auth.uid() and m.status='active';
create view bizpilot_api.memberships with (security_barrier=true) as
select user_id id,business_id,created_at,jsonb_build_object('userId',user_id,'businessId',business_id,'role',role,'status',status,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.business_memberships;
create view bizpilot_api.settings with (security_barrier=true) as
select business_id id,business_id,created_at,jsonb_build_object('businessId',business_id,'currency',currency,'timezone',timezone,'locale',locale,'preferences',preferences,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.business_settings;
create view bizpilot_api.modules with (security_barrier=true) as
select md5(business_id::text||module_key)::uuid id,business_id,created_at,jsonb_build_object('businessId',business_id,'moduleKey',module_key,'enabled',enabled,'config',config,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.business_modules;
create view bizpilot_api.contacts with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'name',name,'roles',roles,'email',email,'phone',phone,'address',address,'status',status,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.contacts;
create view bizpilot_api.products_public with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'name',name,'sku',sku,'unitPrice',unit_price::text,'stockOnHand',stock_on_hand::text,'minimumStock',minimum_stock::text,'status',status,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.products;
create view bizpilot_api.products_restricted with (security_barrier=true) as
select p.id,p.business_id,p.created_at,v.data||jsonb_build_object('unitCost',p.unit_cost::text) data
from app_private.products p join bizpilot_api.products_public v on v.id=p.id and v.business_id=p.business_id
where exists(select 1 from app_private.business_memberships m where m.business_id=p.business_id and m.user_id=auth.uid() and m.status='active' and m.role in ('owner','admin'));
create view bizpilot_api.services_public with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'name',name,'description',description,'unitPrice',unit_price::text,'status',status,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.services;
create view bizpilot_api.services_restricted with (security_barrier=true) as
select s.id,s.business_id,s.created_at,v.data||jsonb_build_object('unitCost',s.unit_cost::text) data
from app_private.services s join bizpilot_api.services_public v on v.id=s.id and v.business_id=s.business_id
where exists(select 1 from app_private.business_memberships m where m.business_id=s.business_id and m.user_id=auth.uid() and m.status='active' and m.role in ('owner','admin'));
create view bizpilot_api.expenses with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'submittedBy',submitted_by,'amount',amount::text,'currency',currency,'occurredOn',occurred_on,'category',category,'description',description,'contactId',contact_id,'status',status,'kind',kind,'reversesId',reverses_id,'postedAt',posted_at,'version',version,'createdAt',created_at,'updatedAt',updated_at) data from app_private.expenses;
create view bizpilot_api.sales with (security_barrier=true) as
select s.id,s.business_id,s.created_at,jsonb_build_object('id',s.id,'businessId',s.business_id,'customerId',s.customer_id,'currency',s.currency,'subtotal',s.subtotal::text,'discount',s.discount::text,'total',s.total::text,'status',s.status,'issuedAt',s.issued_at,'voidedAt',s.voided_at,'createdAt',s.created_at,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'productId',i.product_id,'name',i.name,'sku',i.sku,'quantity',i.quantity::text,'unitPrice',i.unit_price::text,'discount',i.discount::text,'lineTotal',i.line_total::text) order by i.id),'[]'::jsonb) from app_private.sale_items i where i.business_id=s.business_id and i.sale_id=s.id)) data from app_private.sales s;
create view bizpilot_api.inventory_movements with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'productId',product_id,'saleId',sale_id,'movementType',movement_type,'quantityDelta',quantity_delta::text,'createdAt',created_at) data from app_private.inventory_movements;
create view bizpilot_api.invoices with (security_barrier=true) as
select v.id,v.business_id,v.created_at,jsonb_build_object('id',v.id,'businessId',v.business_id,'clientId',v.client_id,'clientSnapshot',v.client_snapshot,'invoiceNumber',v.invoice_number,'dueDate',v.due_date,'issuedAt',v.issued_at,'voidedAt',v.voided_at,'currency',v.currency,'notes',v.notes,'subtotal',v.subtotal::text,'discount',v.discount::text,'total',v.total::text,'paid',p.paid::numeric(19,2)::text,'outstanding',(v.total-p.paid)::numeric(19,2)::text,'status',v.status,'version',v.version,'createdAt',v.created_at,'updatedAt',v.updated_at,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'serviceId',i.service_id,'description',i.description,'quantity',i.quantity::text,'unitPrice',i.unit_price::text,'discount',i.discount::text,'lineTotal',i.line_total::text) order by i.id),'[]'::jsonb) from app_private.invoice_items i where i.business_id=v.business_id and i.invoice_id=v.id)) data
from app_private.invoices v cross join lateral (select coalesce(sum(case when kind='payment' then amount else -amount end),0) paid from app_private.payments where business_id=v.business_id and invoice_id=v.id) p;
create view bizpilot_api.payments with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'invoiceId',invoice_id,'amount',amount::text,'method',method,'reference',reference,'kind',kind,'reversesId',reverses_id,'receivedAt',received_at,'createdAt',created_at) data from app_private.payments;
create view bizpilot_api.audit_events with (security_barrier=true) as
select id,business_id,created_at,jsonb_build_object('id',id,'businessId',business_id,'actorUserId',actor_user_id,'action',action,'objectType',object_type,'objectId',object_id,'outcome',outcome,'requestId',request_id,'createdAt',created_at) data from app_private.audit_events;

do $$ declare v text; begin
  foreach v in array array['workspaces','memberships','settings','modules','contacts','products_public','products_restricted','services_public','services_restricted','expenses','sales','inventory_movements','invoices','payments','audit_events'] loop
    execute format('alter view bizpilot_api.%I owner to bizpilot_command',v);
    execute format('revoke all on bizpilot_api.%I from public,anon,authenticated',v);
    execute format('alter view bizpilot_api.%I rename to %I',v,'projection_'||v);
    execute format('alter view bizpilot_api.%I set schema app_private','projection_'||v);
  end loop;
end $$;

-- Policy function EXECUTE is checked as the invoking user even through a definer view.
-- Enter a narrowly allowlisted read-only definer function instead of granting callers
-- EXECUTE on private authorization helpers. RLS still applies to its non-owner role.
create function bizpilot_api.projection_rows(p_projection text)
returns table(id uuid,business_id uuid,created_at timestamptz,data jsonb)
language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_projection is null or p_projection not in ('workspaces','memberships','settings','modules','contacts','products_public','products_restricted','services_public','services_restricted','expenses','sales','inventory_movements','invoices','payments','audit_events') then perform app_private.fail('NOT_FOUND'); end if;
  return query execute format('select v.id,v.business_id,v.created_at,v.data from app_private.%I v','projection_'||p_projection);
end $$;
alter function bizpilot_api.projection_rows(text) owner to bizpilot_command;
do $$ declare v text; begin
  foreach v in array array['workspaces','memberships','settings','modules','contacts','products_public','products_restricted','services_public','services_restricted','expenses','sales','inventory_movements','invoices','payments','audit_events'] loop
    execute format('create view bizpilot_api.%I with (security_barrier=true) as select * from bizpilot_api.projection_rows(%L)',v,v);
    execute format('alter view bizpilot_api.%I owner to bizpilot_command',v);
    execute format('revoke all on bizpilot_api.%I from public,anon,authenticated',v);
    execute format('grant select on bizpilot_api.%I to authenticated',v);
  end loop;
end $$;

create function app_private.read_view(resource text,b uuid) returns text language plpgsql set search_path=pg_catalog,pg_temp as $$
declare r text; module text; begin
  module:=case when resource in ('products','sales','inventory_movements') then 'retail' when resource in ('services','invoices','payments') then 'service' when resource in ('contacts','expenses') then resource else null end;
  r:=app_private.require_access(b,module,resource='audit_events');
  if resource in ('products','services') then return resource||case when r in ('owner','admin') then '_restricted' else '_public' end; end if;
  if resource not in ('workspaces','memberships','settings','modules','contacts','expenses','sales','inventory_movements','invoices','payments','audit_events') then perform app_private.fail('NOT_FOUND'); end if;
  return resource;
end $$;
create function app_private.object_data(b uuid,resource text,target uuid) returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $$
declare v text; result jsonb; begin
  v:=app_private.read_view(resource,b);
  execute format('select data from bizpilot_api.%I where business_id=$1 and id=$2',v) into result using b,target;
  if result is null then perform app_private.fail('NOT_FOUND'); end if;
  return result;
end $$;
create function bizpilot_api.resolve_context(p_business_id uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare r text; result jsonb; begin
  r:=app_private.require_access(p_business_id);
  select jsonb_build_object('userId',auth.uid(),'businessId',p_business_id,'role',r,'modules',coalesce(jsonb_agg(module_key) filter(where enabled),'[]'::jsonb)) into result from app_private.business_modules where business_id=p_business_id;
  return result;
end $$;
create function bizpilot_api.list_workspaces(p_limit integer default 25,p_after uuid default null) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if auth.uid() is null then perform app_private.fail('UNAUTHENTICATED'); end if;
  if p_limit is null or p_limit not between 1 and 100 then perform app_private.fail('VALIDATION_ERROR'); end if;
  return (select coalesce(jsonb_agg(data order by id),'[]'::jsonb) from (select id,data from bizpilot_api.workspaces where p_after is null or id>p_after order by id limit p_limit) bounded);
end $$;
create function app_private.invoice_as_of(b uuid,i uuid,original jsonb,cutoff timestamptz,day text) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
  select original||jsonb_build_object('paid',net::numeric(19,2)::text,'outstanding',((original->>'total')::numeric-net)::numeric(19,2)::text,
    'status',case when (original->>'voidedAt')::timestamptz<cutoff then 'voided' when net=(original->>'total')::numeric then 'paid' when net=0 then 'issued' else 'partially_paid' end,
    'asOf',day,'balanceSemantics','business-local-day-end')
  from (select coalesce(sum(case when kind='payment' then amount else -amount end),0) net from app_private.payments where business_id=b and invoice_id=i and received_at<cutoff) ledger
$$;
create function bizpilot_api.read_records(p_business_id uuid,p_resource text,p_id uuid default null,p_limit integer default 25,p_after uuid default null,p_filters jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare v text; result jsonb; tz text; first_time timestamptz; last_time timestamptz; cutoff timestamptz; k text; begin
  v:=app_private.read_view(p_resource,p_business_id);
  if p_limit is null or p_limit not between 1 and 100 then perform app_private.fail('VALIDATION_ERROR'); end if;
  perform app_private.keys(p_filters,array['q','status','type','category','contactId','customerId','clientId','invoiceId','productId','from','to','dueBefore','moduleKey','asOf']);
  for k in select jsonb_object_keys(p_filters) loop
    perform app_private.txt(p_filters,k,200);
    if k in ('contactId','customerId','clientId','invoiceId','productId') then perform (p_filters->>k)::uuid; end if;
  end loop;
  if p_id is not null then
    if p_filters<>'{}'::jsonb then perform app_private.fail('VALIDATION_ERROR'); end if;
    return jsonb_build_object('items',jsonb_build_array(app_private.object_data(p_business_id,p_resource,p_id)));
  end if;
  select timezone into tz from app_private.business_settings where business_id=p_business_id;
  if p_filters ? 'from' then first_time:=app_private.date_value(p_filters,'from')::timestamp at time zone tz; end if;
  if p_filters ? 'to' then last_time:=(app_private.date_value(p_filters,'to')+1)::timestamp at time zone tz; end if;
  if first_time>last_time or last_time-first_time>interval '367 days' then perform app_private.fail('VALIDATION_ERROR'); end if;
  if p_filters ? 'dueBefore' then perform app_private.date_value(p_filters,'dueBefore'); end if;
  if p_filters ? 'asOf' then
    if p_resource<>'invoices' then perform app_private.fail('VALIDATION_ERROR'); end if;
    cutoff:=(app_private.date_value(p_filters,'asOf')+1)::timestamp at time zone tz;
  end if;
  execute format($query$
    select coalesce(jsonb_agg(data order by id),'[]'::jsonb) from (
      select id,data from (
        select id,business_id,created_at,case when $8 is not null then app_private.invoice_as_of(business_id,id,data,$8,$4->>'asOf') else data end data
        from bizpilot_api.%I
      ) scoped where business_id=$1 and ($2 is null or id>$2)
      and ($8 is null or (data->>'issuedAt')::timestamptz<$8)
      and ($4->>'status' is null or data->>'status'=$4->>'status')
      and ($4->>'type' is null or data->'roles' ? ($4->>'type'))
      and ($4->>'category' is null or data->>'category'=$4->>'category')
      and ($4->>'moduleKey' is null or data->>'moduleKey'=$4->>'moduleKey')
      and ($4->>'contactId' is null or data->>'contactId'=$4->>'contactId')
      and ($4->>'customerId' is null or data->>'customerId'=$4->>'customerId')
      and ($4->>'clientId' is null or data->>'clientId'=$4->>'clientId')
      and ($4->>'invoiceId' is null or data->>'invoiceId'=$4->>'invoiceId')
      and ($4->>'productId' is null or data->>'productId'=$4->>'productId')
      and ($4->>'dueBefore' is null or data->>'dueDate'<=$4->>'dueBefore')
      and ($4->>'q' is null or strpos(lower(coalesce(data->>'name',data->>'description','')),lower($4->>'q'))>0)
      and ($7='expenses' or (($5 is null or created_at >= $5) and ($6 is null or created_at < $6)))
      and ($7<>'expenses' or (($4->>'from' is null or data->>'occurredOn'>=$4->>'from') and ($4->>'to' is null or data->>'occurredOn'<=$4->>'to')))
      order by id limit $3
    ) page
  $query$,v) into result using p_business_id,p_after,p_limit,p_filters,first_time,last_time,p_resource,cutoff;
  return jsonb_build_object('items',result);
exception when data_exception then perform app_private.fail('VALIDATION_ERROR'); return null;
end $$;
alter function bizpilot_api.resolve_context(uuid) owner to bizpilot_command;
alter function bizpilot_api.list_workspaces(integer,uuid) owner to bizpilot_command;
alter function bizpilot_api.read_records(uuid,text,uuid,integer,uuid,jsonb) owner to bizpilot_command;
grant usage on schema bizpilot_api to authenticated;
revoke all on all functions in schema app_private,bizpilot_api from public,anon,authenticated;
grant execute on all functions in schema app_private to bizpilot_command;
grant execute on function bizpilot_api.projection_rows(text),bizpilot_api.resolve_context(uuid),bizpilot_api.list_workspaces(integer,uuid),bizpilot_api.read_records(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
commit;
