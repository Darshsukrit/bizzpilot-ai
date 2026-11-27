import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const stageArg = process.argv.find((a) => a.startsWith('--stage='))?.split('=')[1] ?? 'latest';
assert.ok(['stage1', 'stage3-ws1', 'stage3-ws2', 'stage3-ws3', 'stage3-ws4', 'latest'].includes(stageArg), `Unknown --stage=${stageArg}`);

const docs = ['README.md', 'AGENTS.md', ...readdirSync('docs').filter((p) => p.endsWith('.md')).map((p) => `docs/${p}`)];
let links = 0;
for (const file of docs) {
  const text = readFileSync(file, 'utf8');
  assert.equal((text.match(/^```/gm) ?? []).length % 2, 0, `Unbalanced fence: ${file}`);
  for (const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^(?:https?:|mailto:)/.test(target)) continue;
    assert.ok(existsSync(path.resolve(path.dirname(file), target)), `Broken local link: ${file} -> ${target}`);
    links++;
  }
}

const stage1Migrations = [
  '202610240001_core.sql',
  '202610240002_guards.sql',
  '202610240003_operations.sql',
  '202610240004_financial.sql',
  '202610240005_reads.sql',
  '202610240006_commands.sql',
  '202610240007_idempotency_retention.sql',
];
const stage1Expected = [
  'businesses', 'business_memberships', 'business_settings', 'business_modules',
  'contacts', 'products', 'services', 'expenses', 'sales', 'sale_items',
  'inventory_movements', 'invoices', 'invoice_items', 'payments', 'audit_events', 'idempotency_records',
].sort();

const ws1Migrations = [
  '202611260001_ws1_intelligence_foundation.sql',
  '202611260002_ws1_remediation.sql',
];
const ws2Migrations = [
  '202611270001_ws2_remediation.sql',
  '202611270002_ws2_timeout_liability.sql',
];
const ws3Migrations = [
  '202611270003_ws3_assistant_and_memory.sql',
];
const ws4Migrations = [
  '202611270004_o04_ws4_document_intelligence.sql',
];
const stage4Migrations = [
  '202611280001_stage4_business_invitations.sql',
];
const ws1Expected = [
  'ai_monthly_budgets', 'ai_usage_reservations', 'ai_usage_events',
  'conversations', 'messages', 'memory_items', 'attention_items',
].sort();
const ws4Expected = [
  'documents', 'document_chunks', 'document_jobs',
  'worker_audit_events', 'worker_request_nonces', 'worker_rate_limits', 'worker_drain_locks',
].sort();

const o04ForbiddenTables = ['documents', 'document_chunks', 'document_jobs', 'worker_audit_events', 'worker_request_nonces', 'worker_rate_limits', 'worker_drain_locks'];
const o04ForbiddenRoles = ['bizpilot_worker', 'bizpilot_worker_session', 'bizpilot_drain_session', 'bizpilot_storage_worker'];

function extractTables(migrationFiles, enforceNoO04 = true) {
  const found = [];
  for (const file of migrationFiles) {
    const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_]+)\.([a-z_]+)/gi)) {
      assert.equal(m[1].toLowerCase(), 'app_private', `Unexpected schema ${m[1]} in ${file}`);
      found.push(m[2].toLowerCase());
    }
    if (enforceNoO04) {
      for (const forbidden of o04ForbiddenTables) {
        assert.ok(!new RegExp(`create\\s+table\\s+[^;]*\\b${forbidden}\\b`, 'i').test(sql), `Forbidden O-04 table ${forbidden} in ${file}`);
      }
      for (const role of o04ForbiddenRoles) {
        assert.ok(!new RegExp(`\\b${role}\\b`, 'i').test(sql), `Forbidden O-04 role ${role} in ${file}`);
      }
    }
  }
  return found.sort();
}

const allMigrations = readdirSync('supabase/migrations').filter((p) => p.endsWith('.sql')).sort();
const knownMigrations = [...stage1Migrations, ...ws1Migrations, ...ws2Migrations, ...ws3Migrations, ...ws4Migrations, ...stage4Migrations].sort();
assert.deepEqual(allMigrations, knownMigrations, 'Unregistered migration file detected');

const stage1Tables = extractTables(stage1Migrations, true);
assert.deepEqual(stage1Tables, stage1Expected, 'Stage 1 16-table baseline drifted');

const ws1Tables = extractTables([...ws1Migrations, ...ws2Migrations, ...ws3Migrations], true);
assert.deepEqual(ws1Tables, ws1Expected, 'WS-1 7-table manifest mismatch');

const ws4Tables = extractTables(ws4Migrations, false);
assert.deepEqual(ws4Tables, ws4Expected, 'WS-4/O-04 7-table manifest mismatch');

const activeTables = stageArg === 'stage1'
  ? stage1Tables
  : ['stage3-ws1', 'stage3-ws2', 'stage3-ws3'].includes(stageArg)
    ? [...stage1Tables, ...ws1Tables].sort()
    : [...stage1Tables, ...ws1Tables, ...ws4Tables].sort();

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]
  );
}

const stage1CoreSources = [
  ...files('src').filter(
    (f) =>
      !f.startsWith('src/server/ai') &&
      !f.startsWith('src/server/documents') &&
      !f.startsWith('src/modules/ai') &&
      !f.startsWith('src/modules/documents') &&
      !f.startsWith('src/app/api/businesses/[businessId]/ai') &&
      !f.startsWith('src/app/api/businesses/[businessId]/memories') &&
      !f.startsWith('src/app/api/businesses/[businessId]/assistant') &&
      !f.startsWith('src/app/api/businesses/[businessId]/documents') &&
      !f.startsWith('src/app/api/internal/worker')
  ),
  ...stage1Migrations.map((m) => `supabase/migrations/${m}`),
  ...files('tests').filter(
    (f) =>
      !f.endsWith('ws1-database-foundation.test.ts') &&
      !f.endsWith('ws2-ai-adapters.test.ts') &&
      !f.endsWith('ws3-assistant-memory.test.ts') &&
      !f.endsWith('o08-parser-isolation.test.ts') &&
      !f.endsWith('ws4-document-intelligence.test.ts')
  ),
  ...files('scripts').filter((f) => f !== 'scripts/check-workspace.mjs'),
  'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'eslint.config.mjs', 'next-env.d.ts', '.gitignore', '.nvmrc',
].sort();
const stage1Hash = createHash('sha256');
for (const file of stage1CoreSources) stage1Hash.update(file).update('\0').update(readFileSync(file)).update('\0');

const allSources = [
  ...files('src'),
  ...files('supabase/migrations'),
  ...files('tests'),
  ...files('scripts'),
  'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'eslint.config.mjs', 'next-env.d.ts', '.gitignore', '.nvmrc',
].sort();
const wsHash = createHash('sha256');
for (const file of allSources) wsHash.update(file).update('\0').update(readFileSync(file)).update('\0');

console.log(`PASS: ${docs.length} Markdown files; ${links} relative links; balanced fences; ${allMigrations.length} migrations (stage1=16, stage3-ws1=7, total=${activeTables.length} application tables, zero O-04 objects)`);
console.log(`Stage 1 preserved core fingerprint (${stage1CoreSources.length} files, excl. versioned check-workspace.mjs): ${stage1Hash.digest('hex')}`);
console.log(`Workspace fingerprint (${allSources.length} files; docs/generated excluded): ${wsHash.digest('hex')}`);
