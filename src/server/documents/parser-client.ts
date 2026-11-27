import 'server-only';
import { spawn } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';

export const PARSER_LIMITS = {
  MAX_BYTES: 10 * 1024 * 1024, // 10 MiB
  MAX_PAGES: 50,
  MAX_CHARS: 200_000,
  MEMORY_MB: 256,
  TIMEOUT_MS: 30_000,
  IMAGE_NAME: process.env.BIZPILOT_PARSER_IMAGE || 'bizpilot-pdf-parser:1.0.0',
} as const;

export const parserOutputSchema = z.object({
  ok: z.boolean(),
  status: z.enum(['extracted', 'unsupported_scanned_pdf', 'failed']),
  documentType: z.enum(['pdf', 'txt', 'unknown']),
  pageCount: z.number().int().min(0),
  text: z.string(),
  charCount: z.number().int().min(0),
  parserVersion: z.string().min(1),
  durationMs: z.number().int().min(0),
  errorCode: z.string().nullable(),
});

export type ParserOutput = z.infer<typeof parserOutputSchema>;

export async function parseInIsolatedContainer(
  buffer: Buffer,
  mimeType: 'application/pdf' | 'text/plain',
  options?: { timeoutMs?: number; extraScriptArgs?: string[] }
): Promise<ParserOutput> {
  const startedAt = Date.now();
  if (buffer.byteLength > PARSER_LIMITS.MAX_BYTES) {
    return {
      ok: false,
      status: 'failed',
      documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
      pageCount: 0,
      text: '',
      charCount: 0,
      parserVersion: 'unpdf-2.2.3',
      durationMs: Date.now() - startedAt,
      errorCode: 'INPUT_TOO_LARGE',
    };
  }

  const timeoutMs = options?.timeoutMs ?? PARSER_LIMITS.TIMEOUT_MS;
  const parserUrl = process.env.BIZPILOT_PARSER_URL?.trim();

  if (parserUrl && (!options?.extraScriptArgs || options.extraScriptArgs.length === 0)) {
    return parseViaHttpService(buffer, mimeType, parserUrl, timeoutMs, startedAt);
  }

  const containerName = `bizpilot-parse-${randomUUID().slice(0, 12)}`;

  const dockerArgs = [
    'run',
    '--rm',
    '-i',
    '--name',
    containerName,
    '--network=none',
    '--read-only',
    `--memory=${PARSER_LIMITS.MEMORY_MB}m`,
    `--memory-swap=${PARSER_LIMITS.MEMORY_MB}m`,
    '--pids-limit=64',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--user',
    '1000:1000',
    PARSER_LIMITS.IMAGE_NAME,
    `--mime=${mimeType}`,
    ...(options?.extraScriptArgs ?? []),
  ];

  return new Promise<ParserOutput>((resolve) => {
    const child = spawn('docker', dockerArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH ?? '',
        SystemRoot: process.env.SystemRoot ?? '',
      },
    });

    const stdoutChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let outputOverflow = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      const killer = spawn('docker', ['kill', containerName], { stdio: 'ignore' });
      killer.unref();
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.byteLength;
      if (stdoutBytes > 1_048_576) {
        outputOverflow = true;
        const killer = spawn('docker', ['kill', containerName], { stdio: 'ignore' });
        killer.unref();
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        return;
      }
      stdoutChunks.push(chunk);
    });
    child.stderr.on('data', () => {
      // Intentionally discard raw container stderr so internal paths/traces never leak to API consumers
    });
    child.stdin.on('error', () => {
      // Ignore EPIPE if container exits early on oversized/malformed input
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve({
        ok: false,
        status: 'failed',
        documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
        pageCount: 0,
        text: '',
        charCount: 0,
        parserVersion: 'unpdf-2.2.3',
        durationMs: Date.now() - startedAt,
        errorCode: 'PARSER_UNAVAILABLE',
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (outputOverflow) {
        resolve({
          ok: false,
          status: 'failed',
          documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
          pageCount: 0,
          text: '',
          charCount: 0,
          parserVersion: 'unpdf-2.2.3',
          durationMs: Date.now() - startedAt,
          errorCode: 'PARSER_OUTPUT_TOO_LARGE',
        });
        return;
      }
      if (timedOut) {
        resolve({
          ok: false,
          status: 'failed',
          documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
          pageCount: 0,
          text: '',
          charCount: 0,
          parserVersion: 'unpdf-2.2.3',
          durationMs: Date.now() - startedAt,
          errorCode: 'PARSER_TIMEOUT',
        });
        return;
      }
      if (code === 137) {
        resolve({
          ok: false,
          status: 'failed',
          documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
          pageCount: 0,
          text: '',
          charCount: 0,
          parserVersion: 'unpdf-2.2.3',
          durationMs: Date.now() - startedAt,
          errorCode: 'PARSER_OOM_KILLED',
        });
        return;
      }

      const raw = Buffer.concat(stdoutChunks).toString('utf8').trim();
      try {
        const parsed = parserOutputSchema.parse(JSON.parse(raw));
        resolve(parsed);
      } catch {
        resolve({
          ok: false,
          status: 'failed',
          documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
          pageCount: 0,
          text: '',
          charCount: 0,
          parserVersion: 'unpdf-2.2.3',
          durationMs: Date.now() - startedAt,
          errorCode: 'PARSER_INVALID_OUTPUT',
        });
      }
    });

    child.stdin.end(buffer);
  });
}

async function parseViaHttpService(
  buffer: Buffer,
  mimeType: 'application/pdf' | 'text/plain',
  baseUrl: string,
  timeoutMs: number,
  startedAt: number
): Promise<ParserOutput> {
  const pathWithQuery = `/parse?mime=${encodeURIComponent(mimeType)}`;
  const targetUrl = `${baseUrl.replace(/\/$/, '')}${pathWithQuery}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const secret = process.env.BIZPILOT_PARSER_SECRET;
  const headers: Record<string, string> = {
    'Content-Type': mimeType,
    'x-parser-timestamp': ts,
  };
  if (secret && secret.length >= 32) {
    const bodyHash = createHash('sha256').update(buffer).digest('hex');
    const canonical = `POST\n${pathWithQuery}\n${ts}\n${bodyHash}`;
    headers['x-parser-signature'] = createHmac('sha256', secret).update(canonical).digest('hex');
  }

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 'failed',
        documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
        pageCount: 0,
        text: '',
        charCount: 0,
        parserVersion: 'unpdf-2.2.3',
        durationMs: Date.now() - startedAt,
        errorCode: 'PARSER_HTTP_ERROR',
      };
    }
    const rawText = await res.text();
    if (Buffer.byteLength(rawText, 'utf8') > 1_048_576) {
      return {
        ok: false,
        status: 'failed',
        documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
        pageCount: 0,
        text: '',
        charCount: 0,
        parserVersion: 'unpdf-2.2.3',
        durationMs: Date.now() - startedAt,
        errorCode: 'PARSER_OUTPUT_TOO_LARGE',
      };
    }
    const parsed = parserOutputSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return {
        ok: false,
        status: 'failed',
        documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
        pageCount: 0,
        text: '',
        charCount: 0,
        parserVersion: 'unpdf-2.2.3',
        durationMs: Date.now() - startedAt,
        errorCode: 'PARSER_INVALID_OUTPUT',
      };
    }
    return parsed.data;
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      ok: false,
      status: 'failed',
      documentType: mimeType === 'text/plain' ? 'txt' : 'pdf',
      pageCount: 0,
      text: '',
      charCount: 0,
      parserVersion: 'unpdf-2.2.3',
      durationMs: Date.now() - startedAt,
      errorCode: isTimeout ? 'PARSER_TIMEOUT' : 'PARSER_EXECUTION_FAILED',
    };
  }
}
