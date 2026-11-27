import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin, command, fixture, invoice, invoke, product, read, rpc, success, transaction } from './helpers';

test('AUTH-02: workspace creates owner, settings, four modules, audit and idempotency atomically',async()=>{
  const f=await fixture();
  const result=await admin(db=>db.query(`select
    (select count(*)::int from app_private.business_memberships where business_id=$1 and role='owner') owners,
    (select count(*)::int from app_private.business_settings where business_id=$1) settings,
    (select count(*)::int from app_private.business_modules where business_id=$1) modules,
    (select count(*)::int from app_private.audit_events where business_id=$1) audits,
    (select count(*)::int from app_private.idempotency_records where business_id=$1) retries`,[f.businessId]));
  assert.deepEqual(result.rows[0],{owners:1,settings:1,modules:4,audits:1,retries:1});
});
test('workspace rejects unsupported currency/timezone without partial business creation',async()=>{
  const f=await fixture();
  const before=(await rpc(f.owner,'list_workspaces',{})).length;
  for(const input of [{p_currency:'USD',p_timezone:'Asia/Kolkata'},{p_currency:'INR',p_timezone:'Mars/Olympus'}]) {
    const result=await command(f.owner,'create_business_workspace',null,{p_name:'SYNTHETIC invalid',p_template:'retail',...input});
    assert.equal(result.code,'VALIDATION_ERROR');
  }
  assert.equal((await rpc(f.owner,'list_workspaces',{})).length,before);
});
test('FIN-01: sale totals, item snapshots, movement and stock commit together and replay once',async()=>{
  const f=await fixture(); const a=await product(f,5,'12.34'),b=await product(f,5,'0.10'); const key=randomUUID();
  const input={p_items:[{productId:a,quantity:2,discount:'0.68'},{productId:b,quantity:3,discount:'0.00'}],p_customer_id:null};
  const sale=await command(f.member,'post_retail_sale',f.businessId,input,key); success(sale);
  assert.equal(sale.data.total,'24.30'); assert.equal(sale.data.subtotal,'24.98');
  assert.equal(sale.data.items.length,2); assert.ok(Date.parse(sale.data.issuedAt)<=Date.now());
  const replay=await command(f.member,'post_retail_sale',f.businessId,input,key); success(replay);
  assert.equal(replay.replayed,true); assert.equal(replay.object_id,sale.object_id);
  assert.equal((await read(f.member,f.businessId,'products',a)).items[0].stockOnHand,'3');
  assert.equal((await read(f.member,f.businessId,'inventory_movements',null,{productId:a})).items.length,2);
});
test('FIN-01: failed multi-line sale rolls back all writes including audit/idempotency',async()=>{
  const f=await fixture(); const a=await product(f,5),b=await product(f,1); const key=randomUUID();
  const result=await command(f.member,'post_retail_sale',f.businessId,{p_items:[{productId:a,quantity:2,discount:'0'},{productId:b,quantity:2,discount:'0'}],p_customer_id:null},key);
  assert.equal(result.code,'INSUFFICIENT_STOCK');
  assert.equal((await read(f.member,f.businessId,'products',a)).items[0].stockOnHand,'5');
  assert.equal((await read(f.member,f.businessId,'sales')).items.length,0);
  const check=await admin(db=>db.query('select count(*)::int n from app_private.idempotency_records where business_id=$1 and key=$2',[f.businessId,key]));
  assert.equal(check.rows[0].n,0);
});
test('FIN-03: sale void preserves original items and adds compensating movements exactly once',async()=>{
  const f=await fixture(); const p=await product(f,3);
  const sale=await command(f.member,'post_retail_sale',f.businessId,{p_items:[{productId:p,quantity:2,discount:'0'}],p_customer_id:null}); success(sale);
  const input={p_sale_id:sale.object_id,p_reason:'SYNTHETIC correction',p_confirmation:sale.object_id};
  const result=await command(f.administrator,'void_retail_sale',f.businessId,input); success(result);
  assert.equal(result.data.status,'voided'); assert.deepEqual(result.data.items,sale.data.items);
  assert.equal((await read(f.owner,f.businessId,'products',p)).items[0].stockOnHand,'3');
  assert.equal((await read(f.owner,f.businessId,'inventory_movements',null,{productId:p})).items.length,3);
  assert.equal((await command(f.owner,'void_retail_sale',f.businessId,input)).code,'CONFLICT');
});
test('FIN-02: concurrent sales cannot oversell the last unit',async()=>{
  const f=await fixture(); const p=await product(f,1);
  const input={p_items:[{productId:p,quantity:1,discount:'0'}],p_customer_id:null};
  const results=await Promise.all([command(f.member,'post_retail_sale',f.businessId,input),command(f.secondMember,'post_retail_sale',f.businessId,input)]);
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.equal(results.find(r=>!r.ok).code,'INSUFFICIENT_STOCK');
  assert.equal((await read(f.member,f.businessId,'products',p)).items[0].stockOnHand,'0');
});
test('FIN-04/06: exact half rounding and immutable invoice snapshots survive service/contact edits',async()=>{
  const f=await fixture('service');
  const c=await command(f.owner,'create_contact',f.businessId,{p_input:{name:'SYNTHETIC original',roles:['client']}}); success(c);
  const s=await command(f.owner,'create_service',f.businessId,{p_input:{name:'SYNTHETIC service',unitPrice:'0.01',unitCost:'0'}}); success(s);
  const draft=await command(f.member,'create_invoice_draft',f.businessId,{p_input:{clientId:c.object_id,dueDate:'2099-12-31',items:[{serviceId:s.object_id,description:'Original snapshot',quantity:'0.500',unitPrice:'0.01',discount:'0'}]}}); success(draft);
  assert.equal(draft.data.total,'0.01'); assert.equal(draft.data.invoiceNumber,null);
  const issued=await command(f.member,'issue_invoice',f.businessId,{p_invoice_id:draft.object_id,p_expected_version:1}); success(issued);
  success(await command(f.owner,'update_service',f.businessId,{p_service_id:s.object_id,p_expected_version:1,p_patch:{unitPrice:'99.99'}}));
  success(await command(f.owner,'update_contact',f.businessId,{p_contact_id:c.object_id,p_expected_version:1,p_patch:{name:'SYNTHETIC changed'}}));
  const current=(await read(f.member,f.businessId,'invoices',draft.object_id)).items[0];
  assert.equal(current.clientSnapshot.name,'SYNTHETIC original'); assert.equal(current.items[0].unitPrice,'0.01');
  assert.equal((await command(f.member,'update_invoice_draft',f.businessId,{p_invoice_id:draft.object_id,p_expected_version:2,p_patch:{notes:'no'}})).code,'CONFLICT');
});
test('FIN-05: partial payments, overpayment, full reversal and zero-net-paid void',async()=>{
  const f=await fixture('service'); const id=await invoice(f,'10.00');
  const one=await command(f.member,'record_payment',f.businessId,{p_invoice_id:id,p_amount:'4.25',p_method:'cash',p_reference:null}); success(one);
  assert.equal(one.data.invoice.outstanding,'5.75'); assert.equal(one.data.invoice.status,'partially_paid');
  const two=await command(f.member,'record_payment',f.businessId,{p_invoice_id:id,p_amount:'5.75',p_method:'bank',p_reference:null}); success(two);
  assert.equal(two.data.invoice.status,'paid');
  assert.equal((await command(f.member,'record_payment',f.businessId,{p_invoice_id:id,p_amount:'0.01',p_method:'cash',p_reference:null})).code,'OVERPAYMENT');
  assert.equal((await command(f.owner,'void_invoice',f.businessId,{p_invoice_id:id,p_reason:'SYNTHETIC',p_confirmation:id})).code,'CONFLICT');
  for(const payment of [one,two]) success(await command(f.administrator,'reverse_payment',f.businessId,{p_payment_id:payment.object_id,p_reason:'SYNTHETIC',p_confirmation:payment.object_id}));
  const current=(await read(f.member,f.businessId,'invoices',id)).items[0];
  assert.equal(current.paid,'0.00'); assert.equal(current.outstanding,'10.00'); assert.equal(current.status,'issued');
  assert.equal((await read(f.member,f.businessId,'payments',null,{invoiceId:id})).items.length,4);
  success(await command(f.owner,'void_invoice',f.businessId,{p_invoice_id:id,p_reason:'SYNTHETIC',p_confirmation:id}));
});
test('FIN-05: concurrent partial payments cannot exceed the invoice balance',async()=>{
  const f=await fixture('service'); const id=await invoice(f);
  const input={p_invoice_id:id,p_amount:'6.00',p_method:'cash',p_reference:null};
  const results=await Promise.all([command(f.member,'record_payment',f.businessId,input),command(f.secondMember,'record_payment',f.businessId,input)]);
  assert.equal(results.filter(r=>r.ok).length,1); assert.equal(results.find(r=>!r.ok).code,'OVERPAYMENT');
  assert.equal((await read(f.member,f.businessId,'invoices',id)).items[0].outstanding,'4.00');
});
test('API-01: same key with a changed fingerprint conflicts; a held duplicate returns retryable in-progress',async()=>{
  const f=await fixture(); const key=randomUUID(); const input={p_input:{amount:'1.00',category:'SYNTHETIC',occurredOn:'2026-10-24'}};
  const first=await command(f.member,'record_expense',f.businessId,input,key); success(first);
  assert.equal((await command(f.member,'record_expense',f.businessId,{p_input:{...input.p_input,amount:'2.00'}},key)).code,'IDEMPOTENCY_KEY_REUSE');
  const pendingKey=randomUUID();
  await transaction(f.member,async db=>{
    const result=await invoke(db,'record_expense',{p_business_id:f.businessId,...input,p_request_id:randomUUID(),p_idempotency_key:pendingKey}); success(result);
    const duplicate=await command(f.member,'record_expense',f.businessId,input,pendingKey);
    assert.equal(duplicate.code,'COMMAND_IN_PROGRESS');
  });
  const replay=await command(f.member,'record_expense',f.businessId,input,pendingKey); success(replay); assert.equal(replay.replayed,true);
});
test('API-01: bounded retention cleanup redacts eligible responses but preserves replay-blocking tombstones and in-progress rows',async()=>{
  const f=await fixture(); const key=randomUUID();
  const committed=await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24'}},key); success(committed);
  await admin(db=>db.query(`update app_private.idempotency_records set created_at=now()-interval '31 days',expires_at=now()-interval '1 day' where business_id=$1 and actor_user_id=$2 and key=$3`,[f.businessId,f.member,key]));
  await admin(db=>db.query(`insert into app_private.idempotency_records(business_id,actor_user_id,operation,key,request_hash,status,result,created_at,expires_at)
    values($1,$2,'synthetic_started',$3,repeat('a',64),'started',null,now()-interval '2 days',now()+interval '1 day')`,[f.businessId,f.member,randomUUID()]));
  await admin(async db=>{
    await db.query('set role bizpilot_maintenance');
    const result=await db.query('select app_private.cleanup_expired_idempotency(1000)::int cleaned');
    assert.ok(result.rows[0].cleaned>=1);
  });
  const state=await admin(db=>db.query(`select status,result,request_hash from app_private.idempotency_records where business_id=$1 and actor_user_id=$2 and key=$3`,[f.businessId,f.member,key]));
  assert.equal(state.rows[0].status,'expired');assert.equal(state.rows[0].result,null);assert.match(state.rows[0].request_hash,/^[0-9a-f]{64}$/);
  assert.equal((await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24'}},key)).code,'IDEMPOTENCY_EXPIRED');
  const started=await admin(db=>db.query(`select status from app_private.idempotency_records where business_id=$1 and actor_user_id=$2 and operation='synthetic_started'`,[f.businessId,f.member]));
  assert.equal(started.rows[0].status,'started');
});
test('FIN-06: expense drafts are versioned; posted history is corrected with a linked full reversal',async()=>{
  const f=await fixture();
  const draft=await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1.00',category:'SYNTHETIC',occurredOn:'2026-10-24',draft:true}}); success(draft);
  const input={p_expense_id:draft.object_id,p_expected_version:1,p_patch:{amount:'2.25'}};
  success(await command(f.owner,'update_expense',f.businessId,input));
  assert.equal((await command(f.owner,'update_expense',f.businessId,input)).code,'CONFLICT');
  success(await command(f.administrator,'post_expense',f.businessId,{p_expense_id:draft.object_id,p_expected_version:2}));
  assert.equal((await command(f.owner,'update_expense',f.businessId,{...input,p_expected_version:3})).code,'CONFLICT');
  const reversed=await command(f.owner,'reverse_expense',f.businessId,{p_expense_id:draft.object_id,p_reason:'SYNTHETIC correction',p_confirmation:draft.object_id}); success(reversed);
  assert.equal(reversed.data.amount,'2.25'); assert.equal(reversed.data.submittedBy,f.member); assert.equal(reversed.data.kind,'reversal');
  assert.equal((await read(f.member,f.businessId,'expenses')).items.length,2);
  assert.equal((await read(f.secondMember,f.businessId,'expenses')).items.length,0);
});
test('API-01: workspace replay is owner-safe and JSON object key order is canonical',async()=>{
  const f=await fixture(); const key=randomUUID();
  const input={p_name:'SYNTHETIC retry',p_template:'service',p_currency:'INR',p_timezone:'UTC'};
  const created=await command(f.owner,'create_business_workspace',null,input,key);success(created);
  const replay=await command(f.owner,'create_business_workspace',null,input,key);success(replay);
  assert.equal(replay.object_id,created.object_id);assert.equal(replay.replayed,true);
  const page=await rpc(f.owner,'list_workspaces',{p_limit:1});assert.equal(page.length,1);
  const next=await rpc(f.owner,'list_workspaces',{p_limit:1,p_after:page[0].id});assert.equal(next.length,1);assert.notEqual(page[0].id,next[0].id);
  assert.equal((await command(f.owner,'create_business_workspace',null,{...input,p_name:'SYNTHETIC different'},key)).code,'IDEMPOTENCY_KEY_REUSE');
  const expenseKey=randomUUID();
  success(await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1.00',category:'SYNTHETIC',occurredOn:'2026-10-24'}},expenseKey));
  const same=await command(f.member,'record_expense',f.businessId,{p_input:{occurredOn:'2026-10-24',category:'SYNTHETIC',amount:'1.00'}},expenseKey);
  success(same);assert.equal(same.replayed,true);
});
test('FIN-04: draft replacement is versioned, computes exact totals and cannot overwrite a stale draft',async()=>{
  const f=await fixture('service');
  const c=await command(f.owner,'create_contact',f.businessId,{p_input:{name:'SYNTHETIC client',roles:['client']}});success(c);
  const draft=await command(f.member,'create_invoice_draft',f.businessId,{p_input:{clientId:c.object_id,dueDate:'2099-12-31',items:[{description:'SYNTHETIC',quantity:'2',unitPrice:'3.33',discount:'0.01'}]}});success(draft);
  const input={p_invoice_id:draft.object_id,p_expected_version:1,p_patch:{items:[{description:'SYNTHETIC replacement',quantity:'1.125',unitPrice:'2.00',discount:'0.25'}]}};
  const updated=await command(f.secondMember,'update_invoice_draft',f.businessId,input);success(updated);
  assert.equal(updated.data.total,'2.00');assert.equal(updated.data.items.length,1);assert.equal(updated.data.version,2);
  assert.equal((await command(f.member,'update_invoice_draft',f.businessId,input)).code,'CONFLICT');
  assert.equal((await command(f.member,'issue_invoice',f.businessId,{p_invoice_id:draft.object_id,p_expected_version:1})).code,'CONFLICT');
  success(await command(f.member,'issue_invoice',f.businessId,{p_invoice_id:draft.object_id,p_expected_version:2}));
});
test('FIN-06: expense period uses its classification date, never its server posting date',async()=>{
  const f=await fixture();
  success(await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2020-02-29'}}));
  assert.equal((await read(f.member,f.businessId,'expenses',null,{from:'2020-02-29',to:'2020-02-29'})).items.length,1);
  assert.equal((await read(f.member,f.businessId,'expenses',null,{from:'2020-03-01',to:'2020-03-01'})).items.length,0);
});
test('FIN-05: invoice as-of balance is calculated from event timestamps in stored business timezone',async()=>{
  const f=await fixture('service');const id=await invoice(f);
  const one=await command(f.member,'record_payment',f.businessId,{p_invoice_id:id,p_amount:'4.25',p_method:'cash',p_reference:null});success(one);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const history=await read(f.member,f.businessId,'invoices',null,{asOf:today,status:'partially_paid'});
  assert.equal(history.items[0].paid,'4.25');assert.equal(history.items[0].outstanding,'5.75');assert.equal(history.items[0].asOf,today);
  assert.equal((await read(f.member,f.businessId,'invoices',null,{asOf:'1900-01-01'})).items.length,0);
  await assert.rejects(read(f.member,f.businessId,'expenses',null,{asOf:today}),/VALIDATION_ERROR/);
});
test('catalog/contact archive preserves references; stale settings fail and Admin cannot change security configuration',async()=>{
  const f=await fixture(); const p=await product(f,0);
  const contact=await command(f.member,'create_contact',f.businessId,{p_input:{name:'SYNTHETIC supplier',roles:['supplier']}});success(contact);
  const expense=await command(f.member,'record_expense',f.businessId,{p_input:{amount:'1',category:'SYNTHETIC',occurredOn:'2026-10-24',contactId:contact.object_id}});success(expense);
  success(await command(f.member,'archive_contact',f.businessId,{p_contact_id:contact.object_id,p_reason:null}));
  assert.equal((await read(f.member,f.businessId,'contacts',null,{q:'supplier',type:'supplier',status:'archived'})).items.length,1);
  assert.equal((await read(f.member,f.businessId,'expenses',expense.object_id)).items[0].contactId,contact.object_id);
  success(await command(f.owner,'archive_product',f.businessId,{p_product_id:p,p_reason:null}));
  assert.equal((await command(f.owner,'adjust_inventory',f.businessId,{p_product_id:p,p_delta:1,p_reason:'SYNTHETIC'})).code,'NOT_FOUND');
  success(await command(f.administrator,'update_business_settings',f.businessId,{p_expected_version:1,p_patch:{preferences:{expenseCategories:['SYNTHETIC']}}}));
  assert.equal((await command(f.owner,'update_business_settings',f.businessId,{p_expected_version:1,p_patch:{timezone:'UTC'}})).code,'CONFLICT');
  assert.equal((await command(f.administrator,'update_business_settings',f.businessId,{p_expected_version:2,p_patch:{timezone:'UTC'}})).code,'FORBIDDEN');
});
