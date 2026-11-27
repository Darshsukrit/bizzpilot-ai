import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, chownSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Never use DATABASE_URL/PGHOST: this runner owns a fresh, socket-only synthetic cluster.
const mode = process.argv[2] ?? 'all';
if (!['all', 'integration', 'security', 'migrate'].includes(mode)) throw new Error('Invalid test mode');
const bin = '/usr/lib/postgresql/15/bin';
if (!existsSync(path.join(bin, 'initdb'))) throw new Error('Local PostgreSQL 15 tools missing; no tests executed');
const root = mkdtempSync(path.join(tmpdir(), 'bizpilot-phase1a-'));
const socket = path.join(root, 'socket');
const data = path.join(root, 'data');
mkdirSync(socket);
const asRoot = process.getuid?.() === 0;
if (asRoot) {
  const uid = Number(execFileSync('id', ['-u', 'postgres'], { encoding: 'utf8' }).trim());
  const gid = Number(execFileSync('id', ['-g', 'postgres'], { encoding: 'utf8' }).trim());
  chownSync(root, uid, gid);
  chownSync(socket, uid, gid);
}
function pg(program, args) {
  return execFileSync(asRoot ? 'runuser' : path.join(bin, program),
    asRoot ? ['-u', 'postgres', '--', path.join(bin, program), ...args] : args,
    { encoding: 'utf8', timeout: 30000, cwd: '/tmp', env: { PATH: process.env.PATH, LANG: 'C.UTF-8' } });
}
function sql(args) {
  return pg('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-U', 'postgres', '-d', 'bizpilot_synthetic', ...args]);
}
let started = false;
try {
  pg('initdb', ['-D', data, '-U', 'postgres', '--auth-local=trust', '--auth-host=reject', '--no-locale', '-E', 'UTF8']);
  pg('pg_ctl', ['-D', data, '-l', path.join(root, 'server.log'), '-o', `-k ${socket} -c listen_addresses='' -c unix_socket_permissions=0700`, '-w', 'start']);
  started = true;
  pg('createdb', ['-h', socket, '-U', 'postgres', 'bizpilot_synthetic']);
  sql(['-f', path.resolve('tests/database/auth-fixture.sql')]);
  for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) {
    sql(['-f', path.resolve('supabase/migrations', file)]);
    console.log(`Applied ${file}`);
  }
  console.log(`Database: ${pg('postgres', ['--version']).trim()}; fixture: phase1a-synthetic-v1; TCP disabled`);
  if (mode !== 'migrate') {
    const files = readdirSync('tests/database').filter(f => f.endsWith('.test.ts') && (mode === 'all' || f.startsWith(mode))).map(f => `tests/database/${f}`);
    if (!files.length) throw new Error('No selected database tests');
    const child = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--test', '--test-concurrency=1', ...files], {
      stdio: 'inherit', timeout: 210000,
      env: { ...process.env, BIZPILOT_TEST_SOCKET: socket, BIZPILOT_TEST_DATABASE: 'bizpilot_synthetic' },
    });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  }
} finally {
  if (started) pg('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  console.log(`Stopped owned test cluster. Synthetic diagnostic files retained at ${root}`);
}
