import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLlmCostMicrousd, computeEmbeddingCostMicrousd } from '../../src/server/ai/pricing';
import { AI_CONSTANTS } from '../../src/server/ai/types';
import { GET as healthGet } from '../../src/app/api/health/route';
import { parseInIsolatedContainer } from '../../src/server/documents/parser-client';

test('stage4: gpt-5-mini pricing reflects verified $0.25/1M in and $2.00/1M out', () => {
  assert.equal(AI_CONSTANTS.DEFAULT_PRICING_VERSION, '2026-11-v2');
  assert.equal(computeLlmCostMicrousd('gpt-5-mini', 1000, 1000), 2250n);
  assert.equal(computeLlmCostMicrousd('gpt-5-mini', 1_000_000, 1_000_000), 2_250_000n);
  assert.equal(computeEmbeddingCostMicrousd('text-embedding-3-small', 1_000_000), 20_000n);
});

test('stage4: /api/health returns safe 200 JSON without secrets', async () => {
  const res = await healthGet();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = (await res.json()) as { ok: boolean; status: string; timestamp: string };
  assert.equal(body.ok, true);
  assert.equal(body.status, 'healthy');
  assert.ok(typeof body.timestamp === 'string' && body.timestamp.length > 0);
});

test('stage4: parser-client HTTP transport enforces HMAC auth and parses response', async () => {
  const { createServer } = await import('node:http');
  const { createHash, createHmac } = await import('node:crypto');
  const secret = 'stage4-test-parser-secret-32-chars-minimum';
  let sawValidHmac = false;

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const buf = Buffer.concat(chunks);
    const ts = String(req.headers['x-parser-timestamp'] || '');
    const sig = String(req.headers['x-parser-signature'] || '');
    const expected = createHmac('sha256', secret)
      .update(`${req.method}\n${req.url}\n${ts}\n${createHash('sha256').update(buf).digest('hex')}`)
      .digest('hex');

    if (sig !== expected) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'UNAUTHENTICATED' }));
      return;
    }
    sawValidHmac = true;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      status: 'extracted',
      documentType: 'txt',
      pageCount: 1,
      text: buf.toString('utf8'),
      charCount: buf.length,
      parserVersion: 'unpdf-2.2.3',
      durationMs: 2,
      errorCode: null,
    }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const prevUrl = process.env.BIZPILOT_PARSER_URL;
  const prevSecret = process.env.BIZPILOT_PARSER_SECRET;

  try {
    process.env.BIZPILOT_PARSER_URL = `http://127.0.0.1:${addr.port}`;
    process.env.BIZPILOT_PARSER_SECRET = secret;
    const sample = Buffer.from('Stage 4 HTTP parser verification payload with enough characters for extraction.', 'utf8');
    const out = await parseInIsolatedContainer(sample, 'text/plain');
    assert.equal(sawValidHmac, true);
    assert.equal(out.ok, true);
    assert.equal(out.status, 'extracted');
    assert.equal(out.text, sample.toString('utf8'));

    // Wrong secret fails closed with PARSER_HTTP_ERROR
    process.env.BIZPILOT_PARSER_SECRET = 'wrong-secret-at-least-32-chars-long-xx';
    const failOut = await parseInIsolatedContainer(sample, 'text/plain');
    assert.equal(failOut.ok, false);
    assert.equal(failOut.errorCode, 'PARSER_HTTP_ERROR');
  } finally {
    process.env.BIZPILOT_PARSER_URL = prevUrl;
    process.env.BIZPILOT_PARSER_SECRET = prevSecret;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
