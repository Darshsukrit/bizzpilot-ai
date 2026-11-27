begin;
create function app_private.retail_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
declare p app_private.products; s app_private.sales; item jsonb; lines jsonb:='[]'; line jsonb;
  id uuid:=gen_random_uuid(); q numeric; d numeric; gross numeric:=0; discounts numeric:=0; net numeric:=0; reason text; delta numeric;
begin
  perform app_private.require_access(b,'retail',op<>'post_retail_sale');
  if op in ('adjust_inventory','opening_inventory') then
    perform app_private.keys(j,array['id','delta','reason'],array['id','delta','reason']);
    if jsonb_typeof(j->'delta')<>'number' or (j->>'delta') !~ '^-?[0-9]{1,6}$' then perform app_private.fail('VALIDATION_ERROR'); end if;
    delta:=(j->>'delta')::numeric; reason:=app_private.txt(j,'reason',500);
    if delta=0 or abs(delta)>100000 or (op='opening_inventory' and delta<0) then perform app_private.fail('VALIDATION_ERROR'); end if;
    select * into p from app_private.products where business_id=b and products.id=(j->>'id')::uuid and status='active' for update;
    if p.id is null then perform app_private.fail('NOT_FOUND'); end if;
    if op='opening_inventory' and exists(select 1 from app_private.inventory_movements where business_id=b and product_id=p.id) then perform app_private.fail('CONFLICT'); end if;
    if p.stock_on_hand+delta<0 then perform app_private.fail('INSUFFICIENT_STOCK'); end if;
    insert into app_private.inventory_movements(id,business_id,product_id,actor_user_id,movement_type,quantity_delta,reason)
      values(id,b,p.id,auth.uid(),case when op='opening_inventory' then 'opening_balance' else 'manual_adjustment' end,delta,reason);
    update app_private.products set stock_on_hand=stock_on_hand+delta,version=version+1,updated_at=now() where business_id=b and products.id=p.id;
    return id;
  elsif op='void_retail_sale' then
    perform app_private.keys(j,array['id','reason','confirmationToken'],array['id','reason','confirmationToken']);
    select * into s from app_private.sales where business_id=b and sales.id=(j->>'id')::uuid for update;
    if s.id is null then perform app_private.fail('NOT_FOUND'); end if;
    reason:=app_private.confirm(j,s.id);
    if s.status<>'posted' then perform app_private.fail('CONFLICT'); end if;
    for item in select to_jsonb(i) from app_private.sale_items i where business_id=b and sale_id=s.id order by product_id loop
      perform 1 from app_private.products where business_id=b and products.id=(item->>'product_id')::uuid for update;
      insert into app_private.inventory_movements(business_id,product_id,sale_id,actor_user_id,movement_type,quantity_delta,reason)
        values(b,(item->>'product_id')::uuid,s.id,auth.uid(),'void_reversal',(item->>'quantity')::numeric,reason);
      update app_private.products set stock_on_hand=stock_on_hand+(item->>'quantity')::numeric,version=version+1,updated_at=now()
        where business_id=b and products.id=(item->>'product_id')::uuid;
    end loop;
    update app_private.sales set status='voided',voided_at=now(),void_reason=reason where business_id=b and sales.id=s.id;
    return s.id;
  end if;
  perform app_private.keys(j,array['items','customerId'],array['items']);
  if jsonb_typeof(j->'items')<>'array' or jsonb_array_length(j->'items') not between 1 and 100 then perform app_private.fail('VALIDATION_ERROR'); end if;
  perform app_private.check_contact(b,(j->>'customerId')::uuid,'customer');
  if (select count(distinct v->>'productId') from jsonb_array_elements(j->'items') v)<>jsonb_array_length(j->'items') then perform app_private.fail('VALIDATION_ERROR'); end if;
  for item in select value from jsonb_array_elements(j->'items') order by value->>'productId' loop
    perform app_private.keys(item,array['productId','quantity','discount'],array['productId','quantity','discount']);
    q:=app_private.quantity(item,'quantity',true); d:=app_private.amount(item,'discount');
    select * into p from app_private.products where business_id=b and products.id=(item->>'productId')::uuid and status='active' for update;
    if p.id is null then perform app_private.fail('NOT_FOUND'); end if;
    if p.stock_on_hand<q then perform app_private.fail('INSUFFICIENT_STOCK'); end if;
    if d>q*p.unit_price then perform app_private.fail('INVALID_DISCOUNT'); end if;
    gross:=gross+round(q*p.unit_price,2); discounts:=discounts+d; net:=net+round(q*p.unit_price-d,2);
    lines:=lines||jsonb_build_array(jsonb_build_object('productId',p.id,'name',p.name,'sku',p.sku,'quantity',q,'unitPrice',p.unit_price,'discount',d,'total',round(q*p.unit_price-d,2)));
  end loop;
  insert into app_private.sales(id,business_id,customer_id,actor_user_id,subtotal,discount,total)
    values(id,b,(j->>'customerId')::uuid,auth.uid(),gross,discounts,net);
  for line in select value from jsonb_array_elements(lines) loop
    insert into app_private.sale_items(business_id,sale_id,product_id,name,sku,quantity,unit_price,discount,line_total)
      values(b,id,(line->>'productId')::uuid,line->>'name',line->>'sku',(line->>'quantity')::numeric,(line->>'unitPrice')::numeric,(line->>'discount')::numeric,(line->>'total')::numeric);
    insert into app_private.inventory_movements(business_id,product_id,sale_id,actor_user_id,movement_type,quantity_delta,reason)
      values(b,(line->>'productId')::uuid,id,auth.uid(),'sale',-(line->>'quantity')::numeric,'sale');
    update app_private.products set stock_on_hand=stock_on_hand-(line->>'quantity')::numeric,version=version+1,updated_at=now()
      where business_id=b and products.id=(line->>'productId')::uuid;
  end loop;
  return id;
end $$;

create function app_private.invoice_paid(b uuid,i uuid) returns numeric language sql stable set search_path=pg_catalog,pg_temp as $$
  select coalesce(sum(case when kind='payment' then amount else -amount end),0)::numeric(19,2)
  from app_private.payments where business_id=b and invoice_id=i
$$;
create function app_private.invoice_lines(b uuid,i uuid,items jsonb) returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
<<invoice_lines>>
declare item jsonb; q numeric; price numeric; d numeric; gross numeric:=0; discounts numeric:=0; total numeric:=0; begin
  if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 100 then perform app_private.fail('VALIDATION_ERROR'); end if;
  for item in select value from jsonb_array_elements(items) loop
    perform app_private.keys(item,array['serviceId','description','quantity','unitPrice','discount'],array['description','quantity','unitPrice','discount']);
    if item->>'serviceId' is not null and not exists(select 1 from app_private.services where business_id=b and id=(item->>'serviceId')::uuid and status='active') then perform app_private.fail('NOT_FOUND'); end if;
    q:=app_private.quantity(item,'quantity',false); price:=app_private.amount(item,'unitPrice'); d:=app_private.amount(item,'discount');
    if d>q*price then perform app_private.fail('INVALID_DISCOUNT'); end if;
    gross:=gross+round(q*price,2); discounts:=discounts+d; total:=total+round(q*price-d,2);
    insert into app_private.invoice_items(business_id,invoice_id,service_id,description,quantity,unit_price,discount,line_total)
      values(b,i,(item->>'serviceId')::uuid,app_private.txt(item,'description',500),q,price,d,round(q*price-d,2));
  end loop;
  update app_private.invoices set subtotal=gross,discount=discounts,total=invoice_lines.total where business_id=b and id=i;
end $$;

create function app_private.billing_command(op text,b uuid,j jsonb) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
declare inv app_private.invoices; payment app_private.payments; id uuid:=gen_random_uuid(); input jsonb; client jsonb;
  tz text; due date; paid numeric; amount numeric; reason text;
begin
  perform app_private.require_access(b,'service',op in ('reverse_payment','void_invoice'));
  if op='create_invoice_draft' then
    perform app_private.keys(j,array['clientId','items','dueDate','notes'],array['clientId','items','dueDate']);
    perform app_private.check_contact(b,(j->>'clientId')::uuid,'client');
    due:=app_private.date_value(j,'dueDate');
    insert into app_private.invoices(id,business_id,client_id,due_date,notes,subtotal,discount,total,actor_user_id)
      values(id,b,(j->>'clientId')::uuid,due,coalesce(app_private.txt(j,'notes',2000,true),''),0,0,0,auth.uid());
    perform app_private.invoice_lines(b,id,j->'items'); return id;
  end if;
  if op='reverse_payment' then
    perform app_private.keys(j,array['id','reason','confirmationToken'],array['id','reason','confirmationToken']);
    select * into payment from app_private.payments where business_id=b and payments.id=(j->>'id')::uuid;
    if payment.id is null then perform app_private.fail('NOT_FOUND'); end if;
    reason:=app_private.confirm(j,payment.id);
    if payment.kind<>'payment' or exists(select 1 from app_private.payments where business_id=b and reverses_id=payment.id) then perform app_private.fail('CONFLICT'); end if;
    select * into inv from app_private.invoices where business_id=b and invoices.id=payment.invoice_id for update;
  else
    select * into inv from app_private.invoices where business_id=b and invoices.id=(j->>'id')::uuid for update;
  end if;
  if inv.id is null then perform app_private.fail('NOT_FOUND'); end if;
  if op='update_invoice_draft' then
    perform app_private.keys(j,array['id','expectedVersion','clientId','items','dueDate','notes'],array['id','expectedVersion']);
    perform app_private.assert_version(inv.version,j->'expectedVersion');
    if inv.status<>'draft' then perform app_private.fail('CONFLICT'); end if;
    input:=jsonb_build_object('clientId',inv.client_id,'dueDate',inv.due_date::text,'notes',inv.notes)||(j-array['id','expectedVersion']);
    perform app_private.check_contact(b,(input->>'clientId')::uuid,'client');
    update app_private.invoices set client_id=(input->>'clientId')::uuid,due_date=app_private.date_value(input,'dueDate'),notes=coalesce(app_private.txt(input,'notes',2000,true),''),version=version+1,updated_at=now() where business_id=b and invoices.id=inv.id;
    if j ? 'items' then
      delete from app_private.invoice_items where business_id=b and invoice_id=inv.id;
      perform app_private.invoice_lines(b,inv.id,j->'items');
    end if;
    return inv.id;
  elsif op='issue_invoice' then
    perform app_private.keys(j,array['id','expectedVersion'],array['id','expectedVersion']);
    perform app_private.assert_version(inv.version,j->'expectedVersion');
    if inv.status<>'draft' then perform app_private.fail('CONFLICT'); end if;
    select timezone into tz from app_private.business_settings where business_id=b;
    if inv.due_date<(now() at time zone tz)::date then perform app_private.fail('INVALID_DUE_DATE'); end if;
    perform app_private.check_contact(b,inv.client_id,'client');
    select jsonb_build_object('name',name,'email',email,'address',address) into client from app_private.contacts where business_id=b and contacts.id=inv.client_id;
    update app_private.invoices set status=case when total=0 then 'paid' else 'issued' end,invoice_number='INV-'||upper(replace(inv.id::text,'-','')),
      issued_at=now(),client_snapshot=client,version=version+1,updated_at=now() where business_id=b and invoices.id=inv.id;
    return inv.id;
  end if;
  paid:=app_private.invoice_paid(b,inv.id);
  if op='void_invoice' then
    perform app_private.keys(j,array['id','reason','confirmationToken'],array['id','reason','confirmationToken']); reason:=app_private.confirm(j,inv.id);
    if inv.status in ('draft','voided') or paid<>0 then perform app_private.fail('CONFLICT'); end if;
    update app_private.invoices set status='voided',voided_at=now(),void_reason=reason,version=version+1,updated_at=now() where business_id=b and invoices.id=inv.id;
    return inv.id;
  end if;
  if inv.status in ('draft','voided') then perform app_private.fail('CONFLICT'); end if;
  if op='record_payment' then
    perform app_private.keys(j,array['id','amount','method','reference'],array['id','amount','method']);
    amount:=app_private.amount(j,'amount',true);
    if amount>inv.total-paid then perform app_private.fail('OVERPAYMENT'); end if;
    insert into app_private.payments(id,business_id,invoice_id,actor_user_id,amount,method,reference)
      values(id,b,inv.id,auth.uid(),amount,app_private.txt(j,'method',10),app_private.txt(j,'reference',200,true));
    paid:=paid+amount;
  elsif op='reverse_payment' then
    insert into app_private.payments(id,business_id,invoice_id,actor_user_id,amount,method,kind,reverses_id,reason)
      values(id,b,inv.id,auth.uid(),payment.amount,payment.method,'reversal',payment.id,reason);
    paid:=paid-payment.amount;
  else perform app_private.fail('NOT_FOUND'); end if;
  update app_private.invoices set status=case when paid=total then 'paid' when paid=0 then 'issued' else 'partially_paid' end,version=version+1,updated_at=now() where business_id=b and invoices.id=inv.id;
  return id;
end $$;
revoke all on all functions in schema app_private from public,anon,authenticated;
grant execute on all functions in schema app_private to bizpilot_command;
commit;
