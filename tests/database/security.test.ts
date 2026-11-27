import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createHandler } from '../../src/server/http';
import { admin, command, fixture, invoice, invoke, product, read, rpc, session, success, transaction } from './helpers';

test('SEC-03/PHASE1A-08: exactly 16 core tables, forced RLS, non-login/non-owner/non-bypass definers and no private grants',async()=>{
  const result=await admin(db=>db.query(`select c.relname,c.relrowsecurity,c.relforcerowsecurity,
    pg_get_userbyid(c.relowner) owner from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='app_private' and c.relkind='r' order by c.relname`));
  assert.equal(result.rows.length,16);
  for(const row of result.rows) { assert.equal(row.relrowsecurity,true); assert.equal(row.relforcerowsecurity,true); assert.notEqual(row.owner,'bizpilot_command'); }
  const functions=await admin(db=>db.query(`select p.proname,p.prosecdef,p.proconfig,r.rolname,r.rolsuper,r.rolbypassrls,r.rolcanlogin,
    has_function_privilege('anon',p.oid,'EXECUTE') anon_execute,
    has_function_privilege('authenticated',p.oid,'EXECUTE') user_execute,n.nspname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner
    where n.nspname in ('app_private','bizpilot_api')`));
  for(const row of functions.rows) {
    assert.equal(row.anon_execute,false,row.proname);
    if(row.nspname==='app_private') assert.equal(row.user_execute,false,row.proname);
    if(row.prosecdef) {
      assert.equal(row.rolsuper,false,row.proname); assert.equal(row.rolbypassrls,false,row.proname); assert.equal(row.rolcanlogin,false,row.proname);
      assert.ok(row.proconfig.includes('search_path=pg_catalog, pg_temp'),row.proname);
    }
  }
});
test('AUTH-01: missing actor, anon role and unverified identities cannot create workspaces',async()=>{
  const args={p_name:'SYNTHETIC',p_template:'retail',p_currency:'INR',p_timezone:'UTC',p_request_id:randomUUID(),p_idempotency_key:randomUUID()};
  assert.equal((await rpc(null,'create_business_workspace',args)).code,'UNAUTHENTICATED');
  await assert.rejects(transaction(null,db=>invoke(db,'create_business_workspace',args),'anon'),{code:'42501'});
  const actor=randomUUID(); await admin(db=>db.query('insert into auth.users(id) values($1)',[actor]));
  assert.equal((await rpc(actor,'create_business_workspace',args)).code,'FORBIDDEN');
});
test('SEC-01: ordinary login cannot select or mutate any private table, or invoke private helpers',async()=>{
  const f=await fixture();
  const tables=await admin(db=>db.query("select tablename from pg_tables where schemaname='app_private'"));
  for(const {tablename} of tables.rows) {
    for(const query of [`select * from app_private.${tablename}`,`insert into app_private.${tablename} default values`,`delete from app_private.${tablename}`]) {
      await assert.rejects(transaction(f.member,db=>db.query(query)),{code:'42501'});
    }
  }
  await assert.rejects(transaction(f.member,db=>db.query('update app_private.products set stock_on_hand=999')),{code:'42501'});
  await assert.rejects(transaction(f.member,db=>db.query('select app_private.actor_role($1)',[f.businessId])),{code:'42501'});
  await assert.rejects(transaction(f.member,db=>db.query('set role bizpilot_command')),{code:'42501'});
  await assert.rejects(transaction(f.member,db=>db.query('create function bizpilot_api.evil() returns integer language sql as $$select 1$$')),{code:'42501'});
});
test('SEC-01/02: safe views, RPC lookups and joins do not expose another tenant',async()=>{
  const a=await fixture(),b=await fixture(); const pa=await product(a,0),pb=await product(b,0);
  const own=await transaction(a.member,db=>db.query('select data from bizpilot_api.products_public'));
  assert.deepEqual(own.rows.map(r=>r.data.id),[pa]);
  const cross=await transaction(a.member,db=>db.query('select count(*)::int n from bizpilot_api.products_public where id=$1',[pb]));
  assert.equal(cross.rows[0].n,0);
  await assert.rejects(read(a.member,a.businessId,'products',pb),/NOT_FOUND/);
  await assert.rejects(read(a.member,b.businessId,'products',pb),/NOT_FOUND/);
  const joined=await transaction(a.member,db=>db.query('select p.id from bizpilot_api.products_public p join bizpilot_api.workspaces w on w.business_id=p.business_id where w.business_id=$1',[b.businessId]));
  assert.equal(joined.rowCount,0);
});
test('SEC-04: direct cost projections are empty for Members and populated for Owner/Admin',async()=>{
  const f=await fixture(); const p=await product(f,0);
  const member=await transaction(f.member,db=>db.query('select data from bizpilot_api.products_restricted where id=$1',[p]));
  assert.equal(member.rowCount,0);
  for(const actor of [f.owner,f.administrator]) {
    const allowed=await transaction(actor,db=>db.query('select data from bizpilot_api.products_restricted where id=$1',[p]));
    assert.equal(allowed.rows[0].data.unitCost,'4.00');
  }
  const publicData=(await read(f.member,f.businessId,'products',p)).items[0];
  assert.equal('unitCost' in publicData,false); assert.equal('margin' in publicData,false);
  const f2=await fixture('service');
  success(await command(f2.owner,'create_service',f2.businessId,{p_input:{name:'SYNTHETIC',unitPrice:'5.00',unitCost:'3.00'}}));
  assert.equal((await transaction(f2.member,db=>db.query('select count(*)::int n from bizpilot_api.services_restricted'))).rows[0].n,0);
});
test('expense ownership holds for list/detail/count/sum/filter and admin ledger; foreign and missing IDs are indistinguishable',async()=>{
  const f=await fixture();
  const input={p_input:{amount:'13.37',category:'SYNTHETIC',occurredOn:'2026-10-24',description:'SYNTHETIC private note'}};
  const mine=await command(f.member,'record_expense',f.businessId,input); success(mine);
  const other=await command(f.secondMember,'record_expense',f.businessId,{p_input:{...input.p_input,amount:'999.00'}}); success(other);
  assert.deepEqual((await read(f.member,f.businessId,'expenses')).items.map((x:{id:string})=>x.id),[mine.object_id]);
  assert.equal((await read(f.administrator,f.businessId,'expenses')).items.length,2);
  const aggregate=await transaction(f.member,db=>db.query("select count(*)::int n,sum((data->>'amount')::numeric)::text amount from bizpilot_api.expenses where data->>'category'=$1",['SYNTHETIC']));
  assert.deepEqual(aggregate.rows[0],{n:1,amount:'13.37'});
  for(const id of [other.object_id,randomUUID()]) await assert.rejects(read(f.member,f.businessId,'expenses',id),/NOT_FOUND/);
  assert.equal((await command(f.member,'record_expense',f.businessId,{p_input:{...input.p_input,submittedBy:f.secondMember}})).code,'VALIDATION_ERROR');
  assert.equal((await command(f.member,'update_expense',f.businessId,{p_expense_id:other.object_id,p_expected_version:1,p_patch:{amount:'1'}})).code,'FORBIDDEN');
});
test('SEC-02: cross-business contact references are rejected by commands and composite foreign keys',async()=>{
  const a=await fixture(),b=await fixture();
  const contact=await command(b.member,'create_contact',b.businessId,{p_input:{name:'SYNTHETIC foreign',roles:['supplier']}}); success(contact);
  assert.equal((await command(a.member,'record_expense',a.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24',contactId:contact.object_id}})).code,'NOT_FOUND');
  await assert.rejects(admin(db=>db.query(`insert into app_private.expenses(business_id,submitted_by,amount,occurred_on,category,contact_id,status,posted_at)
    values($1,$2,1,'2026-10-24','SYNTHETIC',$3,'posted',now())`,[a.businessId,a.member,contact.object_id])),{code:'23503'});
});
test('SEC-02: Member privileged operations and Admin membership management fail before target lookup',async()=>{
  const f=await fixture();
  const denied:[string,Record<string,unknown>][]=[
    ['create_product',{p_input:{}}],['create_service',{p_input:{}}],
    ['adjust_inventory',{p_product_id:randomUUID(),p_delta:1,p_reason:'SYNTHETIC'}],
    ['void_retail_sale',{p_sale_id:randomUUID(),p_reason:'SYNTHETIC',p_confirmation:randomUUID()}],
    ['reverse_payment',{p_payment_id:randomUUID(),p_reason:'SYNTHETIC',p_confirmation:randomUUID()}],
    ['reverse_expense',{p_expense_id:randomUUID(),p_reason:'SYNTHETIC',p_confirmation:randomUUID()}],
    ['update_business_settings',{p_expected_version:1,p_patch:{timezone:'UTC'}}],
  ];
  for(const [name,args] of denied) assert.equal((await command(f.member,name,f.businessId,args)).code,'FORBIDDEN',name);
  const args={p_user_id:f.member,p_role:'admin',p_status:'active',p_expected_version:1};
  assert.equal((await command(f.administrator,'update_business_membership',f.businessId,args)).code,'FORBIDDEN');
  success(await command(f.owner,'update_business_membership',f.businessId,args));
  assert.equal((await command(f.owner,'update_business_membership',f.businessId,{...args,p_user_id:f.owner,p_role:'member'})).code,'FORBIDDEN');
});
test('SEC-06: disabled modules block direct views, reads, writes and previous idempotency replays',async()=>{
  const f=await fixture(); const key=randomUUID(); const input={p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24'}};
  success(await command(f.member,'record_expense',f.businessId,input,key));
  const args={p_module:'expenses',p_enabled:false,p_config:{},p_expected_version:1};
  assert.equal((await command(f.administrator,'configure_business_module',f.businessId,args)).code,'FORBIDDEN');
  success(await command(f.owner,'configure_business_module',f.businessId,args));
  assert.equal((await command(f.member,'record_expense',f.businessId,input,key)).code,'MODULE_DISABLED');
  await assert.rejects(read(f.member,f.businessId,'expenses'),/MODULE_DISABLED/);
  assert.equal((await transaction(f.member,db=>db.query('select count(*)::int n from bizpilot_api.expenses'))).rows[0].n,0);
});
test('SEC-02: role demotion prevents replay of a prior sensitive catalog response; inactive membership loses reads',async()=>{
  const f=await fixture(); const key=randomUUID(); const input={p_input:{name:'SYNTHETIC',sku:'SYNTHETIC',unitPrice:'1',unitCost:'0.25'}};
  success(await command(f.administrator,'create_product',f.businessId,input,key));
  success(await command(f.owner,'update_business_membership',f.businessId,{p_user_id:f.administrator,p_role:'member',p_status:'active',p_expected_version:1}));
  assert.equal((await command(f.administrator,'create_product',f.businessId,input,key)).code,'FORBIDDEN');
  success(await command(f.owner,'update_business_membership',f.businessId,{p_user_id:f.administrator,p_role:'member',p_status:'inactive',p_expected_version:2}));
  await assert.rejects(read(f.administrator,f.businessId,'products'),/NOT_FOUND/);
});
test('API-01: actor-scoped keys do not collide and expired records reject instead of duplicating',async()=>{
  const f=await fixture(); const key=randomUUID(); const input={p_input:{amount:'1.00',category:'SYNTHETIC',occurredOn:'2026-10-24'}};
  const first=await command(f.member,'record_expense',f.businessId,input,key),second=await command(f.secondMember,'record_expense',f.businessId,input,key);
  success(first);success(second);assert.notEqual(first.object_id,second.object_id);
  await admin(db=>db.query("update app_private.idempotency_records set created_at=now()-interval '31 days',expires_at=now()-interval '1 day' where business_id=$1 and actor_user_id=$2 and key=$3",[f.businessId,f.member,key]));
  assert.equal((await command(f.member,'record_expense',f.businessId,input,key)).code,'IDEMPOTENCY_EXPIRED');
  assert.equal((await read(f.member,f.businessId,'expenses')).items.length,1);
});
test('SEC-06: ordinary authenticated callers cannot execute the maintenance cleanup function',async()=>{
  const f=await fixture();
  await assert.rejects(transaction(f.member,db=>db.query('select app_private.cleanup_expired_idempotency(1000)')),{code:'42501'});
  const role=await admin(db=>db.query("select rolcanlogin,rolbypassrls from pg_roles where rolname='bizpilot_maintenance'"));
  assert.deepEqual(role.rows[0],{rolcanlogin:false,rolbypassrls:false});
});
test('FIN-01: fault after financial writes rolls back stock, sale, audit and idempotency',async()=>{
  const f=await fixture(); const p=await product(f,2); const key=randomUUID();
  await admin(db=>db.query(`create function app_private.synthetic_fault() returns trigger language plpgsql as $$begin
    if new.action='post_retail_sale' then raise exception 'SYNTHETIC_INJECTED'; end if; return new; end$$;
    create trigger synthetic_fault before insert on app_private.audit_events for each row execute function app_private.synthetic_fault();`));
  try {
    const result=await command(f.member,'post_retail_sale',f.businessId,{p_items:[{productId:p,quantity:1,discount:'0'}],p_customer_id:null},key);
    assert.equal(result.code,'TEMPORARY_FAILURE');
    assert.equal((await read(f.member,f.businessId,'products',p)).items[0].stockOnHand,'2');
    assert.equal((await read(f.member,f.businessId,'sales')).items.length,0);
    const counts=await admin(db=>db.query('select count(*)::int n from app_private.idempotency_records where business_id=$1 and key=$2',[f.businessId,key]));
    assert.equal(counts.rows[0].n,0);
  } finally { await admin(db=>db.query('drop trigger synthetic_fault on app_private.audit_events; drop function app_private.synthetic_fault()')); }
});
test('FIN-05: append-only triggers reject even maintenance edits/deletion of posted history',async()=>{
  const f=await fixture('service'); const id=await invoice(f);
  const payment=await command(f.member,'record_payment',f.businessId,{p_invoice_id:id,p_amount:'1',p_method:'cash',p_reference:null}); success(payment);
  await assert.rejects(admin(db=>db.query('update app_private.payments set amount=2 where id=$1',[payment.object_id])),/IMMUTABLE_RECORD/);
  await assert.rejects(admin(db=>db.query('delete from app_private.payments where id=$1',[payment.object_id])),/IMMUTABLE_RECORD/);
  await assert.rejects(admin(db=>db.query('update app_private.invoices set total=1,subtotal=1 where id=$1',[id])),/IMMUTABLE_RECORD/);
  await assert.rejects(admin(db=>db.query('delete from app_private.invoice_items where invoice_id=$1',[id])),/IMMUTABLE_RECORD/);
});
test('FIN-06: direct RPC input rejects float JSON, excessive scale, injected timestamps and stock assignment',async()=>{
  const f=await fixture();
  for(const patch of [{amount:1.1},{amount:'1.001'},{amount:'1e2'},{amount:'NaN'},{receivedAt:'2000-01-01'}]) {
    assert.equal((await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24',...patch}})).code,'VALIDATION_ERROR');
  }
  assert.equal((await command(f.owner,'create_product',f.businessId,{p_input:{name:'SYNTHETIC',sku:'SYNTHETIC',unitPrice:'1',unitCost:'0',stockOnHand:1}})).code,'VALIDATION_ERROR');
  const draft=await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24',draft:true}});success(draft);
  assert.equal((await command(f.owner,'update_expense',f.businessId,{p_expense_id:draft.object_id,p_expected_version:1,p_patch:{description:{unsafe:'not a string'}}})).code,'VALIDATION_ERROR');
});
test('API-02/SEC-01: real HTTP handler plus ordinary SQL sessions enforce ownership, tenant context and pagination',async()=>{
  const f=await fixture(); const g=await fixture(); const denied: unknown[]=[];
  const handler=createHandler({authenticate:async()=>session(f.member),cursorSecret:()=> 'SYNTHETIC-only-long-key-for-cursor-tests',denial:e=>denied.push(e)});
  const headers={'Content-Type':'application/json','Idempotency-Key':randomUUID()};
  const result=await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses`,{method:'POST',headers,body:JSON.stringify({amount:'2.50',category:'SYNTHETIC',occurredOn:'2026-10-24'})}));
  assert.equal(result.status,201); const saved=await result.json();
  const own=await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses/${saved.data.id}`));
  assert.equal(own.status,200); assert.equal((await own.json()).data.amount,'2.50');
  const page=await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses?limit=1`));
  const pageData=await page.json(); assert.equal(page.status,200); assert.ok(pageData.nextCursor);
  const invalid=await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses?limit=1&category=other&cursor=${pageData.nextCursor}`));
  assert.equal(invalid.status,400); assert.equal((await invalid.json()).error.code,'INVALID_CURSOR');
  assert.equal((await handler(new Request(`http://localhost/api/businesses/${g.businessId}/expenses`))).status,404);
  assert.equal((await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses?timezone=UTC`))).status,400);
  assert.equal((await handler(new Request(`http://localhost/api/businesses/${f.businessId}/expenses?limit=1&limit=2`))).status,400);
  assert.equal((await handler(new Request(`http://localhost/api/businesses/${f.businessId}/dashboard`))).status,404);
  const workspaces=await handler(new Request('http://localhost/api/workspaces?limit=1'));
  assert.equal(workspaces.status,200);const workspacePage=await workspaces.json();assert.ok(workspacePage.nextCursor);
  const nextWorkspacePage=await handler(new Request(`http://localhost/api/workspaces?limit=1&cursor=${workspacePage.nextCursor}`));
  assert.equal(nextWorkspacePage.status,200);assert.equal((await nextWorkspacePage.json()).items.length,0);
  assert.ok(denied.length>=4);
  for(const event of denied) {
    assert.deepEqual(Object.keys(event as object).sort(),['category','code','environment','event','method','path','requestId','status']);
    assert.equal(JSON.stringify(event).includes('SYNTHETIC'),false);
  }
});
test('SEC-03: attacker search_path/temp objects and projection-name injection cannot redirect reads',async()=>{
  const f=await fixture();const p=await product(f,0);
  const result=await transaction(f.member,async db=>{
    await db.query("create temporary table products(id uuid,unit_cost numeric); insert into products values(gen_random_uuid(),999); set local search_path=pg_temp,public");
    return invoke(db,'read_records',{p_business_id:f.businessId,p_resource:'products',p_id:p});
  });
  assert.equal(result.items[0].unitPrice,'10.00');assert.equal('unitCost' in result.items[0],false);
  await assert.rejects(rpc(f.member,'projection_rows',{p_projection:'products_public; select * from app_private.products'}),/NOT_FOUND/);
});
test('SEC-02: a command waiting behind membership revocation rechecks authorization after the lock',async()=>{
  const f=await fixture();let waiting: ReturnType<typeof command> | undefined;
  await transaction(f.owner,async db=>{
    success(await invoke(db,'update_business_membership',{p_business_id:f.businessId,p_user_id:f.member,p_role:'member',p_status:'inactive',p_expected_version:1,p_request_id:randomUUID(),p_idempotency_key:randomUUID()}));
    waiting=command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24'}});
    await new Promise(resolve=>setTimeout(resolve,100));
  });
  assert.equal((await waiting).code,'NOT_FOUND');
  assert.equal((await read(f.owner,f.businessId,'expenses')).items.length,0);
});
test('OPS-01: audit projections contain no expense description, correction reason or payment reference',async()=>{
  const f=await fixture();
  success(await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24',description:'SYNTHETIC-private-payload'}}));
  assert.equal((await command(f.member,'adjust_inventory',f.businessId,{p_product_id:randomUUID(),p_delta:1,p_reason:'SYNTHETIC-private-denial-reason'})).code,'FORBIDDEN');
  const events=await read(f.administrator,f.businessId,'audit_events');
  assert.ok(events.items.length>=2); assert.equal(JSON.stringify(events).includes('SYNTHETIC-private-payload'),false);
  assert.equal(JSON.stringify(events).includes('SYNTHETIC-private-denial-reason'),false);
  assert.equal(events.items.filter((e:{outcome:string;action:string})=>e.outcome==='denied' && e.action==='adjust_inventory').length,1);
  await assert.rejects(read(f.member,f.businessId,'audit_events'),/FORBIDDEN/);
});
