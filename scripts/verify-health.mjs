import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

console.log('=== BIZPILOT AI: LOCAL ENVIRONMENT & DATABASE HEALTH CHECK ===');
console.log('Node version:', process.version);
console.log('Platform:', process.platform, process.arch);

// 1. Verify .env.local safely without printing secrets
if (fs.existsSync('.env.local')) {
  console.log('\n[PASS] .env.local detected. Variables configured:');
  const lines = fs.readFileSync('.env.local', 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...rest] = trimmed.split('=');
    const val = rest.join('=');
    if (val.startsWith('http://') || val.startsWith('https://')) {
      const u = new URL(val);
      console.log(`  - ${key}: ${u.protocol}//${u.host}`);
    } else {
      console.log(`  - ${key}: [PRESENT, length: ${val.length}, startsWith: ${val.slice(0, 7)}...]`);
    }
  }
} else {
  console.log('\n[FAIL] .env.local not found');
}

// 2. Verify Supabase Docker Containers
try {
  const psOutput = execSync('docker ps --filter name=supabase --format "{{.Names}}: {{.Status}} ({{.Ports}})"', { encoding: 'utf8' });
  console.log('\n[PASS] Active Supabase Docker Containers:');
  for (const line of psOutput.trim().split('\n')) {
    if (line) console.log(`  - ${line}`);
  }
} catch (err) {
  console.error('\n[FAIL] Docker inspection failed:', err.message);
}

// 3. Verify PostgreSQL TCP Socket (port 54322)
const pgReachable = await new Promise((resolve) => {
  const socket = net.createConnection({ host: '127.0.0.1', port: 54322 }, () => {
    socket.end();
    resolve(true);
  });
  socket.on('error', () => resolve(false));
});
console.log(`\nPostgreSQL TCP Port (127.0.0.1:54322): ${pgReachable ? '[PASS] REACHABLE' : '[FAIL] UNREACHABLE'}`);

// 4. Verify Supabase Auth Service Health (port 54321)
const authHealth = await new Promise((resolve) => {
  http.get('http://127.0.0.1:54321/auth/v1/health', (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => resolve({ status: res.statusCode, body: body.trim() }));
  }).on('error', (e) => resolve({ status: 0, body: e.message }));
});
console.log(`Supabase Auth Service (127.0.0.1:54321/auth/v1/health): ${authHealth.status === 200 ? '[PASS] HEALTHY (HTTP 200)' : `[FAIL] (Status ${authHealth.status}: ${authHealth.body})`}`);

// 5. Verify Next.js Dev Server (port 3000)
const nextHealth = await new Promise((resolve) => {
  http.get('http://127.0.0.1:3000/login', (res) => {
    resolve({ status: res.statusCode });
  }).on('error', (e) => resolve({ status: 0, error: e.message }));
});
console.log(`Next.js Local Server (127.0.0.1:3000/login): ${nextHealth.status === 200 ? '[PASS] READY (HTTP 200)' : `[FAIL] Status ${nextHealth.status}`}`);
