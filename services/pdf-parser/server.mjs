import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT || 8080);
const MAX_BYTES = 10 * 1024 * 1024; // 10 MiB
const MAX_STDOUT_BYTES = 1_048_576; // 1 MiB
const TIMEOUT_MS = 30_000;

function verifyHmac(req, bodyBuf) {
  const secret = process.env.BIZPILOT_PARSER_SECRET;
  if (!secret || secret.length < 32) {
    return process.env.NODE_ENV !== 'production';
  }
  const ts = String(req.headers['x-parser-timestamp'] || '');
  const sigHex = String(req.headers['x-parser-signature'] || '');
  const tsNum = Number(ts);
  if (!Number.isInteger(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 60) {
    return false;
  }
  const bodyHash = createHash('sha256').update(bodyBuf).digest('hex');
  const canonical = `${req.method}\n${req.url}\n${ts}\n${bodyHash}`;
  let provided;
  try {
    provided = Buffer.from(sigHex, 'hex');
  } catch {
    return false;
  }
  if (provided.length !== 32) return false;
  const expected = createHmac('sha256', secret).update(canonical).digest();
  return timingSafeEqual(expected, provided);
}

function runCliParser(buf, mimeType) {
  return new Promise((resolve) => {
    const child = spawn('node', ['/app/parse.mjs', `--mime=${mimeType}`], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH ?? '', NODE_ENV: process.env.NODE_ENV ?? 'production' },
    });
    const chunks = [];
    let total = 0;
    let overflow = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
    }, TIMEOUT_MS);

    child.stdout.on('data', (c) => {
      total += c.byteLength;
      if (total > MAX_STDOUT_BYTES) {
        overflow = true;
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        return;
      }
      chunks.push(c);
    });

    child.on('close', () => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ ok: false, status: 'failed', documentType: mimeType === 'text/plain' ? 'txt' : 'pdf', pageCount: 0, text: '', charCount: 0, parserVersion: 'unpdf-2.2.3', durationMs: TIMEOUT_MS, errorCode: 'PARSER_TIMEOUT' });
        return;
      }
      if (overflow) {
        resolve({ ok: false, status: 'failed', documentType: mimeType === 'text/plain' ? 'txt' : 'pdf', pageCount: 0, text: '', charCount: 0, parserVersion: 'unpdf-2.2.3', durationMs: 0, errorCode: 'PARSER_OUTPUT_TOO_LARGE' });
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8').trim()));
      } catch {
        resolve({ ok: false, status: 'failed', documentType: mimeType === 'text/plain' ? 'txt' : 'pdf', pageCount: 0, text: '', charCount: 0, parserVersion: 'unpdf-2.2.3', durationMs: 0, errorCode: 'PARSER_EXECUTION_FAILED' });
      }
    });

    child.stdin.end(buf);
  });
}

export function createParserServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method !== 'POST' || url.pathname !== '/parse') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'NOT_FOUND' }));
      return;
    }

    const mime = url.searchParams.get('mime');
    if (mime !== 'application/pdf' && mime !== 'text/plain') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'UNSUPPORTED_MIME_TYPE' }));
      return;
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'INPUT_TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    }

    const bodyBuf = Buffer.concat(chunks);
    if (!verifyHmac(req, bodyBuf)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'UNAUTHENTICATED' }));
      return;
    }

    const result = await runCliParser(bodyBuf, mime);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createParserServer().listen(PORT, '0.0.0.0', () => {
    console.log(`bizpilot-pdf-parser HTTP listening on :${PORT}`);
  });
}
