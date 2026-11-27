import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { databaseError } from '../../src/server/errors';
import type { Session } from '../../src/server/session';

const socket=process.env.BIZPILOT_TEST_SOCKET;
if (!socket?.startsWith('/tmp/bizpilot-phase1a-') || process.env.BIZPILOT_TEST_DATABASE!=='bizpilot_synthetic') {
  throw new Error('Use scripts/test-database.mjs; refusing an unknown database');
}
export async function admin<T>(fn:(db:Client)=>Promise<T>): Promise<T> {
  const db=new Client({ host:socket,user:'postgres',database:'bizpilot_synthetic' });
  await db.connect();
  try { return await fn(db); } finally { await db.end(); }
}
export async function transaction<T>(actor:string|null,fn:(db:Client)=>Promise<T>,role='authenticated'): Promise<T> {
  assert.ok(['authenticated','anon'].includes(role));
  const db=new Client({ host:socket,user:'bizpilot_test_client',database:'bizpilot_synthetic' });
  await db.connect();
  try {
    await db.query('begin');
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor ?? '']);
    const result=await fn(db);
    await db.query('commit');
    return result;
  } catch(error) { await db.query('rollback'); throw error; }
  finally { await db.end(); }
}
export async function invoke(db:Client,name:string,args:Record<string,unknown>) {
  assert.match(name,/^[a-z_]+$/);
  const entries=Object.entries(args);
  for(const [key] of entries) assert.match(key,/^p_[a-z_]+$/);
  const sql=`select bizpilot_api.${name}(${entries.map(([key],i)=>`${key} => $${i+1}`).join(',')}) as result`;
  const values=entries.map(([,value])=>value && typeof value==='object' ? JSON.stringify(value) : value);
  const response=await db.query(sql,values);
  return response.rows[0].result;
}
export async function rpc(actor:string|null,name:string,args:Record<string,unknown>) {
  return transaction(actor,db=>invoke(db,name,args));
}
export async function command(actor:string,name:string,businessId:string|null,args:Record<string,unknown>={},key=randomUUID()) {
  return rpc(actor,name,{ ...(businessId ? { p_business_id:businessId } : {}),...args,p_request_id:randomUUID(),p_idempotency_key:key });
}
export function success(result: {ok?:boolean;code?:string;data?:unknown}) {
  assert.equal(result.ok,true,JSON.stringify(result));
  return result;
}
export async function fixture(template:'retail'|'service'='retail') {
  const owner=randomUUID(),administrator=randomUUID(),member=randomUUID(),secondMember=randomUUID(),outsider=randomUUID();
  await admin(db=>db.query('insert into auth.users(id,email_confirmed_at) select unnest($1::uuid[]),now()',[ [owner,administrator,member,secondMember,outsider] ]));
  const created=await command(owner,'create_business_workspace',null,{ p_name:'SYNTHETIC business',p_template:template,p_currency:'INR',p_timezone:'Asia/Kolkata' });
  success(created); const businessId=created.object_id as string;
  await admin(db=>db.query("insert into app_private.business_memberships(business_id,user_id,role) values($1,$2,'admin'),($1,$3,'member'),($1,$4,'member')",[businessId,administrator,member,secondMember]));
  return { owner,administrator,member,secondMember,outsider,businessId };
}
export async function read(actor:string,businessId:string,resource:string,id:string|null=null,filters:Record<string,unknown>={}) {
  return rpc(actor,'read_records',{ p_business_id:businessId,p_resource:resource,p_id:id,p_filters:filters });
}
export async function product(f:Awaited<ReturnType<typeof fixture>>,stock=5,price='10.00') {
  const result=await command(f.owner,'create_product',f.businessId,{ p_input:{ name:'SYNTHETIC item',sku:randomUUID(),unitPrice:price,unitCost:'4.00' } });
  success(result);
  if(stock) success(await command(f.owner,'opening_inventory',f.businessId,{ p_product_id:result.object_id,p_delta:stock,p_reason:'SYNTHETIC opening' }));
  return result.object_id as string;
}
export async function invoice(f:Awaited<ReturnType<typeof fixture>>,price='10.00') {
  const contact=await command(f.member,'create_contact',f.businessId,{ p_input:{ name:'SYNTHETIC client',roles:['client'] } }); success(contact);
  const draft=await command(f.member,'create_invoice_draft',f.businessId,{ p_input:{ clientId:contact.object_id,dueDate:'2099-12-31',items:[{ description:'SYNTHETIC work',quantity:'1',unitPrice:price,discount:'0' }] } }); success(draft);
  const issued=await command(f.member,'issue_invoice',f.businessId,{ p_invoice_id:draft.object_id,p_expected_version:1 }); success(issued);
  return issued.object_id as string;
}
// Injected transport uses real ordinary DB role sessions, but does not pretend to verify JWTs.
export function session(actor:string): Session {
  return { userId:actor,emailVerified:true,rpc:async(name,args)=>{
    try { return await rpc(actor,name,args); }
    catch(e) { throw databaseError(e as {code?:string;message?:string}); }
  } };
}
