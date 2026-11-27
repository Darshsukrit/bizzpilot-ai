import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const reserve = createServer();
await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
const address = reserve.address();
const port = address.port;
await new Promise(resolve => reserve.close(resolve));
const require = createRequire(import.meta.url);
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'ignore', 'ignore'],
});
const exit = new Promise(resolve => child.once('exit', resolve));
const base = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Local Next server exited before smoke check');
    try { ready = (await fetch(`${base}/api/workspaces`, { signal: AbortSignal.timeout(2000) })).status === 401; }
    catch { /* Startup is bounded by deadline. */ }
    if (ready) break;
    await delay(150);
  }
  assert.equal(ready, true, 'Local built server did not become ready');
  const b = randomUUID();
  const routes = [['GET','workspaces'], ['POST','workspaces'], ['GET',`businesses/${b}/expenses`],
    ['POST',`businesses/${b}/sales`], ['PATCH',`businesses/${b}/settings`], ['GET',`businesses/${b}/audit-events`]];
  let checked = 0;
  for (const [method,route] of routes) {
    const response = await fetch(`${base}/api/${route}`, { method, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 401, `${method} ${route}`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const value = await response.json();
    assert.equal(value.error.code, 'UNAUTHENTICATED');
    assert.match(value.requestId, /^[0-9a-f-]{36}$/);
    checked++;
  }
  console.log(`PASS: ${checked} live local HTTP authentication smoke checks; no provider contacted`);
} finally {
  child.kill('SIGTERM');
  await Promise.race([exit, delay(5000)]);
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  console.log('Stopped owned local Next server');
}
