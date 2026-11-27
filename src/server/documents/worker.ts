import 'server-only';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { ApiError } from '../errors';
import { callEmbeddingWithBudget, type AiProvider } from '../ai';
import { formatVectorLiteral } from '../ai/memory-guard';
import { parseInIsolatedContainer } from './parser-client';
import { chunkDocumentText, normalizeExtractedText } from './chunker';
import { deleteDocumentAsWorker, downloadDocumentAsWorker } from './storage';

let workerPool: Pool | null = null;

function resolveWorkerDatabaseUrl(): string {
  const configured = process.env.BIZPILOT_WORKER_DATABASE_URL;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  return 'postgresql://bizpilot_drain_session:bizpilot_drain_local_dev@127.0.0.1:54322/postgres';
}

export function getWorkerPool(): Pool {
  if (!workerPool) {
    workerPool = new Pool({
      connectionString: resolveWorkerDatabaseUrl(),
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return workerPool;
}

export async function closeWorkerPool(): Promise<void> {
  if (workerPool) {
    await workerPool.end();
    workerPool = null;
  }
}

function verifyWorkerSignature(params: {
  method: string;
  path: string;
  timestamp: string;
  nonce: string;
  bodyBytes: Buffer;
  signatureHex: string;
}): boolean {
  const secrets = [
    process.env.BIZPILOT_WORKER_SECRET,
    process.env.BIZPILOT_WORKER_SECRET_PREVIOUS,
  ].filter((s): s is string => typeof s === 'string' && s.length >= 32);

  if (secrets.length === 0) {
    if (process.env.NODE_ENV === 'production') return false;
    secrets.push('bizpilot-local-worker-secret-min-32-chars-dev');
  }

  const tsSec = Number(params.timestamp);
  if (!Number.isInteger(tsSec)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsSec) > 60) return false;

  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(params.nonce)) return false;

  const bodyHash = createHash('sha256').update(params.bodyBytes).digest('hex');
  const canonical = `${params.method.toUpperCase()}\n${params.path}\n${params.timestamp}\n${params.nonce}\n${bodyHash}`;

  let provided: Buffer;
  try {
    provided = Buffer.from(params.signatureHex, 'hex');
  } catch {
    return false;
  }
  if (provided.length !== 32) return false;

  return secrets.some((secret) => {
    const expected = createHmac('sha256', secret).update(canonical).digest();
    return timingSafeEqual(expected, provided);
  });
}

export interface DrainSummary {
  processed: number;
  completed: number;
  failed: number;
}

export async function handleWorkerDrain(
  request: Request,
  options?: { embeddingProvider?: AiProvider; maxJobs?: number }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const requestId = randomUUID();
  const url = new URL(request.url);

  // Never accept browser JWTs on internal worker endpoint
  if (request.headers.get('authorization')) {
    return { status: 403, body: { error: { code: 'FORBIDDEN', message: 'FORBIDDEN' }, requestId } };
  }

  const timestamp = request.headers.get('x-worker-timestamp') ?? '';
  const nonce = request.headers.get('x-worker-nonce') ?? '';
  const signature = request.headers.get('x-worker-signature') ?? '';
  const bodyBytes = Buffer.from(await request.arrayBuffer());

  if (
    !verifyWorkerSignature({
      method: request.method,
      path: url.pathname,
      timestamp,
      nonce,
      bodyBytes,
      signatureHex: signature,
    })
  ) {
    return { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'UNAUTHENTICATED' }, requestId } };
  }

  const pool = getWorkerPool();
  const client = await pool.connect();
  const holderId = `drain-${randomUUID().slice(0, 8)}`;
  let lockAcquired = false;

  try {
    const rl = await client.query<{ ok: boolean }>(
      `select app_private.check_worker_rate_limit('worker_drain', 10, 60) as ok`
    );
    if (!rl.rows[0]?.ok) {
      return { status: 429, body: { error: { code: 'RATE_LIMITED', message: 'RATE_LIMITED' }, requestId } };
    }

    const nc = await client.query<{ ok: boolean }>(
      `select app_private.consume_worker_nonce($1, 120) as ok`,
      [nonce]
    );
    if (!nc.rows[0]?.ok) {
      return { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'UNAUTHENTICATED' }, requestId } };
    }

    const lk = await client.query<{ ok: boolean }>(
      `select app_private.acquire_drain_lock('worker_drain', $1, 60) as ok`,
      [holderId]
    );
    if (!lk.rows[0]?.ok) {
      return { status: 409, body: { error: { code: 'CONFLICT', message: 'CONFLICT' }, requestId } };
    }
    lockAcquired = true;

    const maxJobs = Math.min(options?.maxJobs ?? 5, 20);
    const summary: DrainSummary = { processed: 0, completed: 0, failed: 0 };

    for (let i = 0; i < maxJobs; i++) {
      const claimToken = randomBytes(32).toString('hex');
      const claimTokenHash = createHash('sha256').update(claimToken).digest('hex');

      const claimRes = await client.query<{
        job: {
          jobId: string;
          businessId: string;
          documentId: string;
          jobType: 'ingest' | 'reprocess' | 'purge';
          targetProcessingVersion: number;
          storageKey: string;
          mimeType: 'application/pdf' | 'text/plain';
          sizeBytes: number;
          checksumSha256: string | null;
          uploaderId: string;
        } | null;
      }>(`select app_private.claim_document_job($1, $2, 120) as job`, [holderId, claimTokenHash]);

      const job = claimRes.rows[0]?.job;
      if (!job) break;
      summary.processed++;

      if (job.jobType === 'purge') {
        try {
          await deleteDocumentAsWorker(job.storageKey);
          const pRes = await client.query<{ ok: boolean }>(`select app_private.complete_document_purge($1, $2) as ok`, [
            job.jobId,
            claimTokenHash,
          ]);
          if (pRes.rows[0]?.ok) summary.completed++;
          else summary.failed++;
        } catch (err) {
          const safeErr = err instanceof Error
            ? err.message.replace(/[^A-Za-z0-9_:-]/g, '_').slice(0, 100) || 'PURGE_FAILED'
            : 'PURGE_FAILED';
          await client.query(`select app_private.fail_document_job($1, $2, $3, 'deletion_failed')`, [
            job.jobId,
            claimTokenHash,
            safeErr,
          ]);
          summary.failed++;
        }
        continue;
      }

      // ingest or reprocess
      try {
        const bytes = await downloadDocumentAsWorker(job.storageKey);
        if (bytes.byteLength === 0 || bytes.byteLength > 10_485_760) {
          await client.query(`select app_private.fail_document_job($1, $2, 'INVALID_FILE_SIZE', 'processing_failed')`, [
            job.jobId,
            claimTokenHash,
          ]);
          summary.failed++;
          continue;
        }

        const actualSha256 = createHash('sha256').update(bytes).digest('hex');
        if (job.checksumSha256 && job.checksumSha256 !== actualSha256) {
          await client.query(`select app_private.fail_document_job($1, $2, 'CHECKSUM_MISMATCH', 'processing_failed')`, [
            job.jobId,
            claimTokenHash,
          ]);
          summary.failed++;
          continue;
        }

        const parsed = await parseInIsolatedContainer(bytes, job.mimeType);
        if (!parsed.ok) {
          const terminal = parsed.status === 'unsupported_scanned_pdf' ? 'unsupported_scanned_pdf' : 'processing_failed';
          await client.query(`select app_private.fail_document_job($1, $2, $3, $4)`, [
            job.jobId,
            claimTokenHash,
            parsed.errorCode ?? 'PARSER_FAILED',
            terminal,
          ]);
          summary.failed++;
          continue;
        }

        const normalized = normalizeExtractedText(parsed.text);
        const chunks = chunkDocumentText(normalized);
        if (chunks.length === 0) {
          await client.query(`select app_private.fail_document_job($1, $2, 'EMPTY_CHUNKS', 'processing_failed')`, [
            job.jobId,
            claimTokenHash,
          ]);
          summary.failed++;
          continue;
        }

        const chunkRows = [];
        for (const chunk of chunks) {
          const embIdemKey = createHash('sha256')
            .update(`doc-chunk:${job.businessId}:${job.documentId}:v${job.targetProcessingVersion}:${chunk.ordinal}`)
            .digest();
          embIdemKey[6] = ((embIdemKey[6] ?? 0) & 0x0f) | 0x40;
          embIdemKey[8] = ((embIdemKey[8] ?? 0) & 0x3f) | 0x80;
          const hex = embIdemKey.subarray(0, 16).toString('hex');
          const chunkUuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;

          const embRes = await callEmbeddingWithBudget(
            {
              businessId: job.businessId,
              actorUserId: job.uploaderId,
              operation: 'memory_embed',
              idempotencyKey: chunkUuid,
              maxMicrousd: 10_000n,
            },
            { input: chunk.content },
            options?.embeddingProvider
          );

          chunkRows.push({
            ordinal: chunk.ordinal,
            content: chunk.content,
            pageNumber: chunk.pageNumber,
            sectionLabel: chunk.sectionLabel,
            embedding: formatVectorLiteral(embRes.response.embedding),
            embeddingModel: embRes.response.model,
            tokenEstimate: chunk.tokenEstimate,
          });
        }

        const cRes = await client.query<{ ok: boolean }>(
          `select app_private.complete_document_job($1, $2, $3, $4, $5, $6::jsonb) as ok`,
          [
            job.jobId,
            claimTokenHash,
            parsed.pageCount,
            parsed.charCount,
            actualSha256,
            JSON.stringify(chunkRows),
          ]
        );
        if (cRes.rows[0]?.ok) summary.completed++;
        else summary.failed++;
      } catch (err) {
        const safeErr = err instanceof Error ? err.message.replace(/[^A-Za-z0-9_:-]/g, '_').slice(0, 100) : 'INGEST_FAILED';
        await client.query(`select app_private.fail_document_job($1, $2, $3, null)`, [
          job.jobId,
          claimTokenHash,
          safeErr || 'INGEST_FAILED',
        ]);
        summary.failed++;
      }
    }

    return { status: 200, body: { data: summary, requestId } };
  } finally {
    if (lockAcquired) {
      try {
        await client.query(`select app_private.release_drain_lock('worker_drain', $1)`, [holderId]);
      } catch {
        // ignore lock release failure on shutdown
      }
    }
    client.release();
  }
}
