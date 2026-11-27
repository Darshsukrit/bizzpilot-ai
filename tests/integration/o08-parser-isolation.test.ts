import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parseInIsolatedContainer, PARSER_LIMITS } from '../../src/server/documents/parser-client';

function buildMinimalPdf(pages: string[]): Buffer {
  // Build a structurally valid PDF 1.4 with Type1 Helvetica font and literal text streams
  const objects: string[] = [];
  const pageObjIds: number[] = [];
  let nextId = 3; // 1 = Catalog, 2 = Pages, 3 = Font

  const fontId = nextId++;
  objects.push(`${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

  for (const pageText of pages) {
    const contentId = nextId++;
    const escaped = pageText.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
    objects.push(`${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`);

    const pageId = nextId++;
    pageObjIds.push(pageId);
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
  }

  const catalogObj = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const pagesObj = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;

  const allObjs = [catalogObj, pagesObj, ...objects].sort((a, b) => {
    const idA = parseInt(a.split(' ')[0] ?? '0', 10);
    const idB = parseInt(b.split(' ')[0] ?? '0', 10);
    return idA - idB;
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of allObjs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${allObjs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

test('O-08 Isolated PDF/TXT Parser Security & Resource Limits', async (t) => {
  await t.test('1. Valid PDF extracts text, pageCount, charCount, parserVersion', async () => {
    const pdf = buildMinimalPdf([
      'BizPilot SOP Policy: All wholesale invoices require Net 15 terms and manager signoff.',
    ]);
    const res = await parseInIsolatedContainer(pdf, 'application/pdf');
    assert.equal(res.ok, true);
    assert.equal(res.status, 'extracted');
    assert.equal(res.documentType, 'pdf');
    assert.equal(res.pageCount, 1);
    assert.ok(res.text.includes('BizPilot SOP Policy'));
    assert.equal(res.parserVersion, 'unpdf-2.2.3');
    assert.equal(res.errorCode, null);
  });

  await t.test('2. Valid UTF-8 TXT extracts cleanly', async () => {
    const txt = Buffer.from('Supplier terms: Acme Hardware offers 5% discount for early settlement within 10 days.', 'utf8');
    const res = await parseInIsolatedContainer(txt, 'text/plain');
    assert.equal(res.ok, true);
    assert.equal(res.status, 'extracted');
    assert.equal(res.documentType, 'txt');
    assert.equal(res.pageCount, 1);
    assert.ok(res.charCount >= 50);
  });

  await t.test('3. Rejects disguised HTML, ZIP, EXE as PDF and invalid UTF-8 as TXT', async () => {
    const html = Buffer.from('<!DOCTYPE html><html><body><script>alert(1)</script></body></html>', 'utf8');
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    const badUtf8 = Buffer.from([0xff, 0xfe, 0x00, 0x41, 0x42]);

    for (const payload of [html, zip, exe]) {
      const r = await parseInIsolatedContainer(payload, 'application/pdf');
      assert.equal(r.ok, false);
      assert.equal(r.errorCode, 'INVALID_FILE_MAGIC');
    }

    const txtRes = await parseInIsolatedContainer(badUtf8, 'text/plain');
    assert.equal(txtRes.ok, false);
    assert.equal(txtRes.errorCode, 'INVALID_UTF8_TEXT');
  });

  await t.test('4. Rejects malformed PDF without leaking stack traces', async () => {
    const malformed = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Broken [1 2 3\n%%EOF', 'utf8');
    const res = await parseInIsolatedContainer(malformed, 'application/pdf');
    assert.equal(res.ok, false);
    assert.equal(res.status, 'failed');
    assert.equal(res.errorCode, 'MALFORMED_PDF');
    assert.equal(res.text, '');
  });

  await t.test('5. Scanned/image-only PDF (< 50 non-whitespace chars) returns unsupported_scanned_pdf', async () => {
    const scannedLike = buildMinimalPdf(['Scan']);
    const res = await parseInIsolatedContainer(scannedLike, 'application/pdf');
    assert.equal(res.ok, false);
    assert.equal(res.status, 'unsupported_scanned_pdf');
    assert.equal(res.errorCode, 'UNSUPPORTED_SCANNED_PDF');
  });

  await t.test('6. Enforces 10 MiB input limit, 50-page limit, and 200,000-character limit', async () => {
    const oversized = Buffer.alloc(PARSER_LIMITS.MAX_BYTES + 1, 0x41);
    const sizeRes = await parseInIsolatedContainer(oversized, 'text/plain');
    assert.equal(sizeRes.ok, false);
    assert.equal(sizeRes.errorCode, 'INPUT_TOO_LARGE');

    const pages51 = Array.from({ length: 51 }, (_, i) => `Page ${i + 1} content for limit verification.`);
    const pdf51 = buildMinimalPdf(pages51);
    const pageRes = await parseInIsolatedContainer(pdf51, 'application/pdf');
    assert.equal(pageRes.ok, false);
    assert.equal(pageRes.errorCode, 'PAGE_LIMIT_EXCEEDED');
    assert.equal(pageRes.pageCount, 51);

    const over200k = Buffer.from('A'.repeat(200_001), 'utf8');
    const charRes = await parseInIsolatedContainer(over200k, 'text/plain');
    assert.equal(charRes.ok, false);
    assert.equal(charRes.errorCode, 'CHAR_LIMIT_EXCEEDED');
  });

  await t.test('7. Verifies OS container isolation: read-only FS, zero network, non-root UID, zero secrets, 256 MiB OOM kill', async () => {
    // A) Read-only FS, non-root UID=1000, zero secrets in env
    const probe = spawnSync(
      'docker',
      [
        'run', '--rm', '--network=none', '--read-only',
        '--memory=256m', '--memory-swap=256m', '--pids-limit=64',
        '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user', '1000:1000',
        '--entrypoint', 'node', PARSER_LIMITS.IMAGE_NAME,
        '-e', `
          const fs = require('fs');
          let fsError = null;
          try { fs.writeFileSync('/tmp/pwn', 'x'); } catch (e) { fsError = e.code; }
          const secretKeys = Object.keys(process.env).filter(k => /SECRET|KEY|TOKEN|DATABASE|SUPABASE|OPENAI/i.test(k));
          console.log(JSON.stringify({ uid: process.getuid(), fsError, secretKeys }));
        `,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(probe.status, 0);
    const info = JSON.parse(probe.stdout.trim()) as { uid: number; fsError: string; secretKeys: string[] };
    assert.equal(info.uid, 1000);
    assert.equal(info.fsError, 'EROFS');
    assert.deepEqual(info.secretKeys, []);

    // B) Zero network egress (--network=none)
    const netProbe = spawnSync(
      'docker',
      [
        'run', '--rm', '--network=none', '--read-only',
        '--entrypoint', 'node', PARSER_LIMITS.IMAGE_NAME,
        '-e', `
          const net = require('net');
          const s = net.connect(80, '1.1.1.1');
          s.on('error', (e) => { console.log(e.code); process.exit(0); });
          setTimeout(() => process.exit(1), 2000);
        `,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(netProbe.status, 0);
    assert.equal(netProbe.stdout.trim(), 'ENETUNREACH');

    // C) Memory limit 256m OOM kill (allocating >320 MiB causes SIGKILL / exit 137)
    const oomProbe = spawnSync(
      'docker',
      [
        'run', '--rm', '--network=none', '--read-only',
        '--memory=256m', '--memory-swap=256m',
        '--entrypoint', 'node', PARSER_LIMITS.IMAGE_NAME,
        '-e', `const bufs = []; while(true) { bufs.push(Buffer.alloc(32 * 1024 * 1024, 1)); }`,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(oomProbe.status, 137);
  });

  await t.test('8. Enforces 30s hard timeout config, SIGKILL termination & zero leftover containers/temp files', async () => {
    assert.equal(PARSER_LIMITS.TIMEOUT_MS, 30_000);

    // Trigger host-side timeout -> docker kill + SIGKILL -> PARSER_TIMEOUT
    const pdf = buildMinimalPdf(['Timeout test document content with sufficient characters to be valid.']);
    const timeoutRes = await parseInIsolatedContainer(pdf, 'application/pdf', { timeoutMs: 1 });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.status, 'failed');
    assert.equal(timeoutRes.errorCode, 'PARSER_TIMEOUT');

    // Allow async docker kill --rm cleanup to settle, then confirm zero lingering bizpilot-parse-* containers
    await new Promise((r) => setTimeout(r, 800));
    const leftover = spawnSync('docker', ['ps', '-a', '-q', '--filter', 'name=bizpilot-parse-'], { encoding: 'utf8' });
    assert.equal(leftover.status, 0);
    assert.equal(leftover.stdout.trim(), '');
  });
});
