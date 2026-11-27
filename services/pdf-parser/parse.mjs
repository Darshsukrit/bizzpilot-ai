import { getDocumentProxy, extractText } from 'unpdf';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MiB
const MAX_PAGES = 50;
const MAX_CHARS = 200_000;
const MIN_NON_WHITESPACE_CHARS = 50;
const PARSER_VERSION = 'unpdf-2.2.3';

function emit(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n');
}

function fail(startedAt, documentType, errorCode, status = 'failed', pageCount = 0) {
  emit({
    ok: false,
    status,
    documentType,
    pageCount,
    text: '',
    charCount: 0,
    parserVersion: PARSER_VERSION,
    durationMs: Date.now() - startedAt,
    errorCode,
  });
}

async function readStdinBounded(maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('INPUT_TOO_LARGE');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function hasPdfMagic(buf) {
  return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function isDisguisedTextOrBinary(buf) {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // MZ / PE EXE
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return true; // ZIP
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true; // ELF
  const head = buf.subarray(0, Math.min(buf.length, 256)).toString('utf8').trimStart().toLowerCase();
  if (head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('<script')) return true;
  return false;
}

async function main() {
  const startedAt = Date.now();
  const mimeArg = process.argv.find((a) => a.startsWith('--mime='))?.slice('--mime='.length) ?? '';
  const documentType = mimeArg === 'text/plain' ? 'txt' : mimeArg === 'application/pdf' ? 'pdf' : 'unknown';

  if (documentType === 'unknown') {
    fail(startedAt, 'unknown', 'UNSUPPORTED_MIME_TYPE');
    return;
  }

  let buf;
  try {
    buf = await readStdinBounded(MAX_BYTES);
  } catch (err) {
    fail(startedAt, documentType, err instanceof Error && err.message === 'INPUT_TOO_LARGE' ? 'INPUT_TOO_LARGE' : 'READ_FAILED');
    return;
  }

  if (buf.length === 0) {
    fail(startedAt, documentType, 'EMPTY_INPUT');
    return;
  }

  if (documentType === 'txt') {
    if (buf.includes(0x00) || isDisguisedTextOrBinary(buf)) {
      fail(startedAt, 'txt', 'INVALID_UTF8_TEXT');
      return;
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      fail(startedAt, 'txt', 'INVALID_UTF8_TEXT');
      return;
    }
    if (text.length > MAX_CHARS) {
      fail(startedAt, 'txt', 'CHAR_LIMIT_EXCEEDED', 'failed', 1);
      return;
    }
    const nonWs = text.replace(/\s+/g, '').length;
    if (nonWs < MIN_NON_WHITESPACE_CHARS) {
      fail(startedAt, 'txt', 'INSUFFICIENT_TEXT_CONTENT', 'failed', 1);
      return;
    }
    emit({
      ok: true,
      status: 'extracted',
      documentType: 'txt',
      pageCount: 1,
      text,
      charCount: text.length,
      parserVersion: PARSER_VERSION,
      durationMs: Date.now() - startedAt,
      errorCode: null,
    });
    return;
  }

  // PDF validation
  if (!hasPdfMagic(buf) || isDisguisedTextOrBinary(buf)) {
    fail(startedAt, 'pdf', 'INVALID_FILE_MAGIC');
    return;
  }

  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buf), {
      isEvalSupported: false,
      useSystemFonts: false,
    });
    const pageCount = Number(pdf.numPages ?? 0);
    if (!Number.isInteger(pageCount) || pageCount <= 0) {
      fail(startedAt, 'pdf', 'MALFORMED_PDF');
      return;
    }
    if (pageCount > MAX_PAGES) {
      fail(startedAt, 'pdf', 'PAGE_LIMIT_EXCEEDED', 'failed', pageCount);
      return;
    }

    const extracted = await extractText(pdf, { mergePages: true });
    const text = typeof extracted?.text === 'string' ? extracted.text : '';
    if (text.length > MAX_CHARS) {
      fail(startedAt, 'pdf', 'CHAR_LIMIT_EXCEEDED', 'failed', pageCount);
      return;
    }
    const nonWs = text.replace(/\s+/g, '').length;
    if (nonWs < MIN_NON_WHITESPACE_CHARS) {
      fail(startedAt, 'pdf', 'UNSUPPORTED_SCANNED_PDF', 'unsupported_scanned_pdf', pageCount);
      return;
    }

    emit({
      ok: true,
      status: 'extracted',
      documentType: 'pdf',
      pageCount,
      text,
      charCount: text.length,
      parserVersion: PARSER_VERSION,
      durationMs: Date.now() - startedAt,
      errorCode: null,
    });
  } catch {
    fail(startedAt, 'pdf', 'MALFORMED_PDF');
  } finally {
    if (pdf && typeof pdf.destroy === 'function') {
      try {
        await pdf.destroy();
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

main().catch(() => {
  emit({
    ok: false,
    status: 'failed',
    documentType: 'unknown',
    pageCount: 0,
    text: '',
    charCount: 0,
    parserVersion: PARSER_VERSION,
    durationMs: 0,
    errorCode: 'PARSER_INTERNAL_ERROR',
  });
});
