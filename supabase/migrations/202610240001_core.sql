-- Fresh-schema migration. Auth identities/roles belong to Supabase, not this application.
begin;
create schema app_private;
create schema bizpilot_api;
revoke all on schema app_private, bizpilot_api from public;
create role bizpilot_command nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role bizpilot_authz nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema app_private, bizpilot_api, auth to bizpilot_command;
grant usage on schema app_private, auth to bizpilot_authz;
grant execute on function auth.uid() to bizpilot_command, bizpilot_authz;
alter default privileges in schema app_private revoke execute on functions from public;
alter default privileges in schema bizpilot_api revoke execute on functions from public;

create domain app_private.money as numeric(19,2)
  check (value >= 0 and value <> 'NaN'::numeric);
create domain app_private.label as text check (length(btrim(value)) between 1 and 200);

create table app_private.businesses (
  id uuid primary key default gen_random_uuid(), name app_private.label not null,
  template text not null check (template in ('retail','service')),
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table app_private.business_memberships (
  business_id uuid not null references app_private.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner','admin','member')),
  status text not null default 'active' check (status in ('active','inactive')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (business_id,user_id), check (role <> 'owner' or status = 'active')
);
create unique index one_owner on app_private.business_memberships(business_id) where role='owner';
create index membership_actor on app_private.business_memberships(user_id,business_id);
create table app_private.business_settings (
  business_id uuid primary key references app_private.businesses(id),
  currency text not null default 'INR' check (currency='INR'), timezone text not null,
  locale text not null default 'en-IN' check (locale='en-IN'),
  preferences jsonb not null default '{}' check (jsonb_typeof(preferences)='object'),
  version integer not null default 1 check (version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table app_private.business_modules (
  business_id uuid not null references app_private.businesses(id),
  module_key text not null check (module_key in ('contacts','expenses','retail','service')),
  enabled boolean not null, config jsonb not null default '{}' check (jsonb_typeof(config)='object'),
  version integer not null default 1 check (version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (business_id,module_key)
);
create table app_private.contacts (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  name app_private.label not null, roles text[] not null,
  email text check (length(email)<=320), phone text check (length(phone)<=50), address text check (length(address)<=1000),
  status text not null default 'active' check (status in ('active','archived')),
  version integer not null default 1 check (version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(business_id,id), check (cardinality(roles) between 1 and 3 and roles <@ array['customer','supplier','client']::text[])
);
create table app_private.products (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  name app_private.label not null, sku app_private.label not null,
  unit_price app_private.money not null, unit_cost app_private.money not null,
  stock_on_hand numeric(19,0) not null default 0 check (stock_on_hand>=0 and stock_on_hand<>'NaN'::numeric),
  minimum_stock numeric(19,0) not null default 0 check (minimum_stock between 0 and 100000),
  status text not null default 'active' check (status in ('active','archived')),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(business_id,id)
);
create unique index active_product_sku on app_private.products(business_id,lower(sku)) where status='active';
create table app_private.services (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  name app_private.label not null, description text not null default '' check (length(description)<=500),
  unit_price app_private.money not null check(unit_price>0), unit_cost app_private.money not null,
  status text not null default 'active' check (status in ('active','archived')),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(business_id,id)
);
create table app_private.expenses (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  submitted_by uuid not null, amount app_private.money not null check (amount>0),
  currency text not null default 'INR' check(currency='INR'), occurred_on date not null check (isfinite(occurred_on)),
  category text not null check(length(btrim(category)) between 1 and 100),
  description text not null default '' check(length(description)<=1000), contact_id uuid,
  status text not null check(status in ('draft','posted')),
  kind text not null default 'expense' check(kind in ('expense','reversal')), reverses_id uuid,
  reason text check(length(btrim(reason)) between 1 and 500), posted_at timestamptz,
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(business_id,id), unique(business_id,reverses_id),
  foreign key(business_id,submitted_by) references app_private.business_memberships(business_id,user_id),
  foreign key(business_id,contact_id) references app_private.contacts(business_id,id),
  foreign key(business_id,reverses_id) references app_private.expenses(business_id,id),
  check ((status='draft')=(posted_at is null)),
  check ((kind='expense' and reverses_id is null) or (kind='reversal' and reverses_id is not null and reverses_id<>id and reason is not null and status='posted'))
);
create table app_private.sales (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  customer_id uuid, actor_user_id uuid not null,
  currency text not null default 'INR' check(currency='INR'),
  subtotal app_private.money not null, discount app_private.money not null, total app_private.money not null,
  status text not null default 'posted' check(status in ('posted','voided')),
  issued_at timestamptz not null default now(), created_at timestamptz not null default now(),
  voided_at timestamptz, void_reason text check(length(btrim(void_reason)) between 1 and 500),
  unique(business_id,id), check(discount<=subtotal and total=subtotal-discount),
  check ((status='voided')=(voided_at is not null and void_reason is not null)),
  foreign key(business_id,customer_id) references app_private.contacts(business_id,id),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id)
);
create table app_private.sale_items (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  sale_id uuid not null, product_id uuid not null, name app_private.label not null, sku app_private.label not null,
  quantity numeric(19,0) not null check(quantity between 1 and 100000),
  unit_price app_private.money not null, discount app_private.money not null, line_total app_private.money not null,
  created_at timestamptz not null default now(), unique(business_id,id), unique(business_id,sale_id,product_id),
  foreign key(business_id,sale_id) references app_private.sales(business_id,id),
  foreign key(business_id,product_id) references app_private.products(business_id,id),
  check(discount<=quantity*unit_price and line_total=round(quantity*unit_price-discount,2))
);
create table app_private.inventory_movements (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  product_id uuid not null, sale_id uuid, actor_user_id uuid not null,
  movement_type text not null check(movement_type in ('opening_balance','manual_adjustment','sale','void_reversal')),
  quantity_delta numeric(19,0) not null check(quantity_delta<>0 and quantity_delta between -100000 and 100000),
  reason text not null check(length(btrim(reason)) between 1 and 500), created_at timestamptz not null default now(),
  unique(business_id,id), unique(business_id,product_id,sale_id,movement_type),
  foreign key(business_id,product_id) references app_private.products(business_id,id),
  foreign key(business_id,sale_id) references app_private.sales(business_id,id),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id),
  check((movement_type in ('sale','void_reversal'))=(sale_id is not null)),
  check(movement_type<>'sale' or quantity_delta<0), check(movement_type<>'void_reversal' or quantity_delta>0)
);

create table app_private.invoices (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  client_id uuid not null, client_snapshot jsonb, invoice_number text,
  due_date date not null check(isfinite(due_date)), issued_at timestamptz,
  currency text not null default 'INR' check(currency='INR'), notes text not null default '' check(length(notes)<=2000),
  subtotal app_private.money not null, discount app_private.money not null, total app_private.money not null,
  status text not null default 'draft' check(status in ('draft','issued','partially_paid','paid','voided')),
  version integer not null default 1 check(version>0), actor_user_id uuid not null,
  voided_at timestamptz, void_reason text check(length(btrim(void_reason)) between 1 and 500),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(business_id,id), unique(business_id,invoice_number),
  foreign key(business_id,client_id) references app_private.contacts(business_id,id),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id),
  check(discount<=subtotal and total=subtotal-discount),
  check((status='draft' and issued_at is null and invoice_number is null and client_snapshot is null) or
        (status<>'draft' and issued_at is not null and invoice_number is not null and client_snapshot is not null)),
  check((status='voided')=(voided_at is not null and void_reason is not null))
);
create table app_private.invoice_items (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  invoice_id uuid not null, service_id uuid, description text not null check(length(btrim(description)) between 1 and 500),
  quantity numeric(19,3) not null check(quantity>0 and quantity<=10000),
  unit_price app_private.money not null, discount app_private.money not null, line_total app_private.money not null,
  created_at timestamptz not null default now(), unique(business_id,id),
  foreign key(business_id,invoice_id) references app_private.invoices(business_id,id),
  foreign key(business_id,service_id) references app_private.services(business_id,id),
  check(discount<=quantity*unit_price and line_total=round(quantity*unit_price-discount,2))
);
create table app_private.payments (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  invoice_id uuid not null, actor_user_id uuid not null, amount app_private.money not null check(amount>0),
  method text not null check(method in ('cash','bank','card','other')), reference text check(length(reference)<=200),
  kind text not null default 'payment' check(kind in ('payment','reversal')), reverses_id uuid,
  reason text check(length(btrim(reason)) between 1 and 500),
  received_at timestamptz not null default now(), created_at timestamptz not null default now(),
  unique(business_id,id), unique(business_id,invoice_id,id), unique(business_id,reverses_id),
  foreign key(business_id,invoice_id) references app_private.invoices(business_id,id),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id),
  foreign key(business_id,invoice_id,reverses_id) references app_private.payments(business_id,invoice_id,id),
  check((kind='payment' and reverses_id is null) or (kind='reversal' and reverses_id is not null and reverses_id<>id and reason is not null))
);
create table app_private.audit_events (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  actor_user_id uuid not null, action text not null check(length(action)<=100),
  object_type text not null check(length(object_type)<=100), object_id uuid not null,
  outcome text not null check(outcome in ('success','denied')), request_id uuid not null,
  created_at timestamptz not null default now(), unique(business_id,id),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id)
);
create table app_private.idempotency_records (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references app_private.businesses(id),
  actor_user_id uuid not null, operation text not null, key uuid not null,
  request_hash text not null check(length(request_hash)=64),
  status text not null check(status in ('started','committed')),
  result jsonb, created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '30 days',
  unique(business_id,actor_user_id,operation,key),
  foreign key(business_id,actor_user_id) references app_private.business_memberships(business_id,user_id),
  check((status='committed')=(result is not null)), check(expires_at>created_at)
);

-- A private, actor-bound reader avoids recursive membership policies. It has no write rights.
create function app_private.actor_role(b uuid) returns text language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
  select m.role from app_private.business_memberships m join app_private.businesses w on w.id=m.business_id
  where m.business_id=b and m.user_id=auth.uid() and m.status='active' and w.status='active'
$$;
create function app_private.can_access(b uuid, module text default null) returns boolean language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
  select auth.uid() is not null and app_private.actor_role(b) is not null
    and (module is null or exists(select 1 from app_private.business_modules m where m.business_id=b and m.module_key=module and m.enabled))
$$;
create function app_private.created_by_actor(b uuid) returns boolean language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
  select exists(select 1 from app_private.businesses where id=b and created_by=auth.uid())
$$;
alter function app_private.actor_role(uuid) owner to bizpilot_authz;
alter function app_private.can_access(uuid,text) owner to bizpilot_authz;
alter function app_private.created_by_actor(uuid) owner to bizpilot_authz;
grant select on app_private.businesses, app_private.business_memberships, app_private.business_modules to bizpilot_authz;
grant execute on function app_private.actor_role(uuid), app_private.can_access(uuid,text), app_private.created_by_actor(uuid) to bizpilot_command;

do $$ declare t text; begin
  foreach t in array array['businesses','business_memberships','business_settings','business_modules','contacts','products','services','expenses','sales','sale_items','inventory_movements','invoices','invoice_items','payments','audit_events','idempotency_records'] loop
    execute format('alter table app_private.%I enable row level security',t);
    execute format('alter table app_private.%I force row level security',t);
    execute format('revoke all on app_private.%I from public,anon,authenticated',t);
    execute format('grant select,insert on app_private.%I to bizpilot_command',t);
  end loop;
  foreach t in array array['businesses','business_memberships','business_modules'] loop
    execute format('create policy authz_lookup on app_private.%I for select to bizpilot_authz using(true)',t);
  end loop;
  foreach t in array array['contacts','products','services','expenses','sales','inventory_movements','invoices','payments','audit_events'] loop
    execute format('create index on app_private.%I (business_id,created_at,id)',t);
  end loop;
end $$;
grant update on app_private.business_memberships,app_private.business_settings,app_private.business_modules,
  app_private.contacts,app_private.products,app_private.services,app_private.expenses,app_private.sales,
  app_private.invoices,app_private.idempotency_records to bizpilot_command;
grant delete on app_private.invoice_items to bizpilot_command;

create policy business_read on app_private.businesses for select to bizpilot_command
  using(app_private.can_access(id) or created_by=auth.uid());
create policy business_create on app_private.businesses for insert to bizpilot_command with check(created_by=auth.uid());
create policy membership_read on app_private.business_memberships for select to bizpilot_command
  using((user_id=auth.uid() and status='active') or app_private.actor_role(business_id) in ('owner','admin'));
create policy membership_create on app_private.business_memberships for insert to bizpilot_command
  with check(user_id=auth.uid() and role='owner' and app_private.created_by_actor(business_id));
create policy membership_update on app_private.business_memberships for update to bizpilot_command
  using(app_private.actor_role(business_id)='owner' and role<>'owner') with check(role<>'owner');
create policy settings_read on app_private.business_settings for select to bizpilot_command using(app_private.can_access(business_id));
create policy settings_write on app_private.business_settings for all to bizpilot_command
  using(app_private.actor_role(business_id) in ('owner','admin')) with check(app_private.actor_role(business_id) in ('owner','admin'));
create policy modules_read on app_private.business_modules for select to bizpilot_command using(app_private.can_access(business_id));
create policy modules_write on app_private.business_modules for all to bizpilot_command
  using(app_private.actor_role(business_id) in ('owner','admin')) with check(app_private.actor_role(business_id) in ('owner','admin'));
create policy contacts_access on app_private.contacts to bizpilot_command
  using(app_private.can_access(business_id,'contacts')) with check(app_private.can_access(business_id,'contacts'));
create policy products_read on app_private.products for select to bizpilot_command using(app_private.can_access(business_id,'retail'));
-- Stock updates by Member are only reachable inside the sale command; no direct caller grant.
create policy products_write on app_private.products to bizpilot_command
  using(app_private.can_access(business_id,'retail')) with check(app_private.can_access(business_id,'retail'));
create policy services_read on app_private.services for select to bizpilot_command using(app_private.can_access(business_id,'service'));
create policy services_write on app_private.services to bizpilot_command
  using(app_private.can_access(business_id,'service') and app_private.actor_role(business_id) in ('owner','admin'))
  with check(app_private.can_access(business_id,'service') and app_private.actor_role(business_id) in ('owner','admin'));
create policy expense_read on app_private.expenses for select to bizpilot_command
  using(app_private.can_access(business_id,'expenses') and (submitted_by=auth.uid() or app_private.actor_role(business_id) in ('owner','admin')));
create policy expense_insert on app_private.expenses for insert to bizpilot_command
  with check(app_private.can_access(business_id,'expenses') and (submitted_by=auth.uid() or (kind='reversal' and app_private.actor_role(business_id) in ('owner','admin'))));
create policy expense_update on app_private.expenses for update to bizpilot_command
  using(app_private.can_access(business_id,'expenses') and app_private.actor_role(business_id) in ('owner','admin'))
  with check(app_private.can_access(business_id,'expenses') and app_private.actor_role(business_id) in ('owner','admin'));
do $$ declare t text; m text; begin
  foreach t in array array['sales','sale_items','inventory_movements','invoices','invoice_items','payments'] loop
    m:=case when t in ('sales','sale_items','inventory_movements') then 'retail' else 'service' end;
    execute format('create policy tenant_module on app_private.%I to bizpilot_command using(app_private.can_access(business_id,%L)) with check(app_private.can_access(business_id,%L))',t,m,m);
  end loop;
end $$;
create policy audit_read on app_private.audit_events for select to bizpilot_command using(app_private.actor_role(business_id) in ('owner','admin'));
create policy audit_insert on app_private.audit_events for insert to bizpilot_command with check(app_private.can_access(business_id) and actor_user_id=auth.uid());
create policy idempotency_actor on app_private.idempotency_records to bizpilot_command
  using(app_private.can_access(business_id) and actor_user_id=auth.uid()) with check(app_private.can_access(business_id) and actor_user_id=auth.uid());
create index expense_owner_date on app_private.expenses(business_id,submitted_by,occurred_on,id);
create index sale_items_parent on app_private.sale_items(business_id,sale_id);
create index invoice_items_parent on app_private.invoice_items(business_id,invoice_id);
create index payment_ledger on app_private.payments(business_id,invoice_id);
create index movement_product on app_private.inventory_movements(business_id,product_id,created_at,id);
commit;
