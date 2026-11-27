import { Client } from 'pg';

const socket=process.env.BIZPILOT_MAINTENANCE_SOCKET;
const database=process.env.BIZPILOT_TEST_DATABASE;
const rawLimit=process.argv[2] ?? '100';
if (!socket?.startsWith('/tmp/bizpilot-phase1a-') || database!=='bizpilot_synthetic') {
  console.error('BLOCKED: maintenance cleanup requires an explicitly owned local phase1a socket and database; no remote fallback is allowed.');
  process.exitCode=2;
} else if (!/^[1-9][0-9]{0,3}$/.test(rawLimit) || Number(rawLimit)>1000) {
  console.error('VALIDATION_ERROR: limit must be an integer from 1 to 1000');
  process.exitCode=2;
} else {
  const db=new Client({host:socket,user:'postgres',database});
  await db.connect();
  try {
    await db.query('begin');
    await db.query('set local role bizpilot_maintenance');
    const result=await db.query('select app_private.cleanup_expired_idempotency($1)::int cleaned',[Number(rawLimit)]);
    await db.query('commit');
    console.log(JSON.stringify({status:'executed',cleaned:result.rows[0].cleaned,environment:'local-synthetic'}));
  } catch {
    await db.query('rollback').catch(()=>{});
    console.error('FAILED: local maintenance cleanup did not complete');
    process.exitCode=1;
  } finally { await db.end(); }
}
