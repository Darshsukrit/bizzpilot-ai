import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { commands, createHandler } from '../../src/server/http';
import { decodeCursor, encodeCursor } from '../../src/server/cursor';
import { authenticate, validateSupabaseConfig } from '../../src/server/session';
import { ApiError, databaseError } from '../../src/server/errors';
import { authorizeCommand, enforceProjection } from '../../src/server/dal';
import { date, money, positiveMoney, type Context } from '../../src/shared/contracts';

const actor=randomUUID(), business=randomUUID(), other=randomUUID();
const context: Context={ userId:actor,businessId:business,role:'member',modules:['expenses','contacts','retail','service'] };
const secret='synthetic-test-only-not-a-deployment-key-32';
const scope={ businessId:business,actorId:actor,resource:'expenses',filters:{ category:'Travel',status:'posted' } };

test('money accepts exact decimal strings at NUMERIC(19,2) boundary, never floating inputs',()=>{
  for (const valid of ['0','0.01','99999999999999999.99']) assert.equal(money.safeParse(valid).success,true);
  for (const invalid of [1.2,'1e3','NaN','Infinity','-1','0.001','100000000000000000','01']) assert.equal(money.safeParse(invalid).success,false);
  assert.equal(positiveMoney.safeParse('0.00').success,false);
  assert.equal(positiveMoney.safeParse('0.01').success,true);
});
test('date validation rejects impossible dates',()=>{
  assert.equal(date.safeParse('2026-02-29').success,false);
  assert.equal(date.safeParse('2028-02-29').success,true);
});
test('every exposed write has an explicit bounded schema, role and unique method/path',()=>{
  assert.equal(new Set(commands.map(c=>`${c.method}:${c.path}`)).size,commands.length);
  for (const c of commands) {
    assert.equal(c.schema.safeParse({ ownerId:other, businessId:other, role:'owner', receivedAt:'2000-01-01' }).success,false,c.rpc);
    assert.ok(c.roles.length);
    assert.ok(c.path==='workspaces' || c.path.startsWith('businesses/:businessId/'));
  }
});
test('sale rejects backdating, supplied totals and fractional retail quantities',()=>{
  const schema=commands.find(c=>c.rpc==='post_retail_sale')!.schema;
  const input={ items:[{ productId:other,quantity:1,discount:'0.00' }] };
  assert.equal(schema.safeParse(input).success,true);
  assert.equal(schema.safeParse({ ...input,total:'0.00' }).success,false);
  assert.equal(schema.safeParse({ ...input,occurredAt:'2020-01-01' }).success,false);
  assert.equal(schema.safeParse({ items:[{ productId:other,quantity:1.1,discount:'0' }] }).success,false);
});
test('invoice schema bounds fractional service quantities and line counts',()=>{
  const schema=commands.find(c=>c.rpc==='create_invoice_draft')!.schema;
  const item={ description:'Synthetic',quantity:'1.125',unitPrice:'0.10',discount:'0' };
  const input={ clientId:other,dueDate:'2026-12-01',items:[item] };
  assert.equal(schema.safeParse(input).success,true);
  for (const quantity of ['0','0.0001','10000.001','1e2']) assert.equal(schema.safeParse({ ...input,items:[{ ...item,quantity }] }).success,false);
  assert.equal(schema.safeParse({ ...input,items:Array(101).fill(item) }).success,false);
});
test('cursor round trip binds canonical filters regardless of property order',()=>{
  const token=encodeCursor(scope,other,secret,1000);
  assert.equal(decodeCursor(token,{ ...scope,filters:{ status:'posted',category:'Travel' } },secret,1001),other);
});
test('cursor rejects tampering, wrong tenant/actor/resource/filter/key and expiry',()=>{
  const token=encodeCursor(scope,other,secret,1000);
  for (const variant of [ { ...scope,businessId:other },{ ...scope,actorId:other },{ ...scope,resource:'sales' },{ ...scope,filters:{} } ]) {
    assert.throws(()=>decodeCursor(token,variant,secret,1001),/INVALID_CURSOR/);
  }
  assert.throws(()=>decodeCursor(`${token}a`,scope,secret,1001),/INVALID_CURSOR/);
  assert.throws(()=>decodeCursor(token,scope,secret+'different',1001),/INVALID_CURSOR/);
  assert.throws(()=>decodeCursor(token,scope,secret,86401000),/INVALID_CURSOR/);
  assert.throws(()=>encodeCursor(scope,other,'short'),/TEMPORARY_FAILURE/);
});
test('server projection defense rejects foreign expenses, memberships, cost fields and business switches',()=>{
  assert.throws(()=>enforceProjection(context,'expenses',{ businessId:business,submittedBy:other }),/TEMPORARY_FAILURE/);
  assert.throws(()=>enforceProjection(context,'memberships',{ businessId:business,userId:other }),/TEMPORARY_FAILURE/);
  assert.throws(()=>enforceProjection(context,'products',{ businessId:business,unitCost:'1.00' }),/TEMPORARY_FAILURE/);
  assert.throws(()=>enforceProjection(context,'products',{ businessId:other }),/TEMPORARY_FAILURE/);
  enforceProjection(context,'expenses',{ businessId:business,submittedBy:actor });
});
test('server role/module check blocks member correction and disabled module',()=>{
  const reverse=commands.find(c=>c.rpc==='reverse_payment')!;
  assert.throws(()=>authorizeCommand(context,reverse,{},{}),/FORBIDDEN/);
  const sale=commands.find(c=>c.rpc==='post_retail_sale')!;
  assert.throws(()=>authorizeCommand({ ...context,modules:[] },sale,{},{}),/MODULE_DISABLED/);
});
test('database diagnostics are never returned as client messages',()=>{
  const e=databaseError({ code:'XX000',message:'secret-token SQL payment-reference' });
  assert.equal(e.message,'TEMPORARY_FAILURE');
  assert.equal(databaseError({ code:'P0001',message:'secret-token' }).message,'TEMPORARY_FAILURE');
});
test('real authentication boundary rejects missing bearer without configuring or contacting a provider',async()=>{
  await assert.rejects(authenticate(new Request('http://localhost/api/workspaces')),/UNAUTHENTICATED/);
});
test('HTTP unauthenticated failure is safe, no-store and emits only redacted metadata',async()=>{
  const events: unknown[]=[];
  const handler=createHandler({ authenticate:async()=>{ throw new ApiError('UNAUTHENTICATED'); },cursorSecret:()=>secret,denial:e=>events.push(e) });
  const response=await handler(new Request('http://localhost/api/workspaces?token=do-not-log'));
  assert.equal(response.status,401);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(events[0],{event:'security_denial',category:'authentication',code:'UNAUTHENTICATED',requestId:(events[0] as {requestId:string}).requestId,method:'GET',path:'/api/workspaces',status:401,environment:'unknown'});
  assert.equal(JSON.stringify(events).includes('do-not-log'),false);
});
test('HTTP strict validation rejects attacker-supplied fields before any write RPC',async()=>{
  const calls: string[]=[];
  const handler=createHandler({ authenticate:async()=>({ userId:actor,emailVerified:true,rpc:async name=>{ calls.push(name); return context; } }),cursorSecret:()=>secret,denial:()=>{} });
  const response=await handler(new Request(`http://localhost/api/businesses/${business}/expenses`,{ method:'POST',headers:{ 'Content-Type':'application/json','Idempotency-Key':randomUUID() },body:JSON.stringify({ amount:'1.00',category:'Travel',occurredOn:'2026-10-24',submittedBy:other }) }));
  assert.equal(response.status,400);
  assert.deepEqual(calls,[]);
});
test('positive-money refinement rejects malformed lexemes without throwing',()=>{
  for (const value of ['NaN','Infinity','1e3','x','-1','1.001']) assert.equal(positiveMoney.safeParse(value).success,false);
});
test('a failed denial sink cannot leak its exception or break the safe HTTP envelope',async()=>{
  const handler=createHandler({ authenticate:async()=>{throw new ApiError('FORBIDDEN');},cursorSecret:()=>secret,denial:()=>{throw new Error('sensitive sink failure');} });
  const response=await handler(new Request('http://localhost/api/workspaces'));
  assert.equal(response.status,403); assert.equal((await response.json()).error.message,'FORBIDDEN');
});
test('structured denial events classify validation and authorization failures without user payloads',async()=>{
  const events: Array<Record<string,unknown>>=[];
  const handler=createHandler({ authenticate:async()=>({userId:actor,emailVerified:true,rpc:async name=>name==='resolve_context'?context:null}),cursorSecret:()=>secret,denial:e=>events.push(e as unknown as Record<string,unknown>)});
  const validation=await handler(new Request(`http://localhost/api/businesses/${business}/expenses?secret=not-logged`));
  assert.equal(validation.status,400);
  const body=await handler(new Request(`http://localhost/api/businesses/${business}/expenses`,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID()},body:JSON.stringify({amount:'1.00',category:'private-body-value',occurredOn:'2026-10-24',submittedBy:other})}));
  assert.equal(body.status,400);
  assert.equal(events.length,2);
  assert.equal(events[0]?.category,'validation');
  assert.equal(events[1]?.category,'validation');
  assert.equal(JSON.stringify(events).includes('private-body-value'),false);
  assert.equal(JSON.stringify(events).includes('not-logged'),false);
});
test('allowed handler operations do not emit denial events',async()=>{
  const events: unknown[]=[];
  const handler=createHandler({authenticate:async()=>({userId:actor,emailVerified:true,rpc:async name=>name==='list_workspaces'?[]:null}),cursorSecret:()=>secret,denial:e=>events.push(e)});
  const response=await handler(new Request('http://localhost/api/workspaces'));
  assert.equal(response.status,200);assert.deepEqual(events,[]);
});
test('invalid database response is a dependency failure, not a client validation error',async()=>{
  const handler=createHandler({authenticate:async()=>({userId:actor,emailVerified:true,rpc:async()=>({unexpected:'private diagnostics'})}),cursorSecret:()=>secret,denial:()=>{}});
  const response=await handler(new Request('http://localhost/api/workspaces'));
  assert.equal(response.status,503);assert.equal((await response.json()).error.code,'TEMPORARY_FAILURE');
});
test('HTTP request body cap is enforced before JSON parsing',async()=>{
  const handler=createHandler({ authenticate:async()=>({ userId:actor,emailVerified:true,rpc:async()=>null }),cursorSecret:()=>secret,denial:()=>{} });
  const response=await handler(new Request('http://localhost/api/workspaces',{ method:'POST',headers:{ 'Content-Type':'application/json','Idempotency-Key':randomUUID() },body:'x'.repeat(131073) }));
  assert.equal(response.status,413);
});

test('supabase config validation: dev loopback HTTP accepted', () => {
  const result1 = validateSupabaseConfig('http://127.0.0.1:54321', 'sb_publishable_validKey123', 'development');
  assert.equal(result1.url, 'http://127.0.0.1:54321');
  assert.equal(result1.key, 'sb_publishable_validKey123');

  const result2 = validateSupabaseConfig('http://localhost:54321', 'sb_publishable_validKey123', 'test');
  assert.equal(result2.url, 'http://localhost:54321');

  const result3 = validateSupabaseConfig('http://[::1]:54321', 'sb_publishable_validKey123', 'development');
  assert.equal(result3.url, 'http://[::1]:54321');
});

test('supabase config validation: dev external HTTP rejected', () => {
  assert.throws(
    () => validateSupabaseConfig('http://api.supabase.example.com', 'sb_publishable_validKey123', 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
  assert.throws(
    () => validateSupabaseConfig('http://192.168.1.10:54321', 'sb_publishable_validKey123', 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
});

test('supabase config validation: prod loopback HTTP rejected', () => {
  assert.throws(
    () => validateSupabaseConfig('http://127.0.0.1:54321', 'sb_publishable_validKey123', 'production'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
  assert.throws(
    () => validateSupabaseConfig('http://localhost:54321', 'sb_publishable_validKey123', 'production'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
});

test('supabase config validation: prod HTTPS accepted', () => {
  const result = validateSupabaseConfig('https://api.bizpilot.example.com', 'sb_publishable_prodKey999', 'production');
  assert.equal(result.url, 'https://api.bizpilot.example.com');
  assert.equal(result.key, 'sb_publishable_prodKey999');
});

test('supabase config validation: service-role keys rejected', () => {
  // sb_secret_ prefix rejected
  assert.throws(
    () => validateSupabaseConfig('http://127.0.0.1:54321', 'sb_secret_adminKeySecret', 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
  // JWT service_role key rejected
  assert.throws(
    () => validateSupabaseConfig('http://127.0.0.1:54321', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.fake', 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
  // Empty or missing key rejected
  assert.throws(
    () => validateSupabaseConfig('http://127.0.0.1:54321', '', 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
  assert.throws(
    () => validateSupabaseConfig('http://127.0.0.1:54321', undefined, 'development'),
    (err: unknown) => err instanceof ApiError && err.code === 'TEMPORARY_FAILURE'
  );
});
