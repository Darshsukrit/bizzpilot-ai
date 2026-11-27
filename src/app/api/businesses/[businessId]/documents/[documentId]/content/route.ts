import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../../../../../../server/session';
import { authorizeRead, resolveContext } from '../../../../../../../server/dal';
import { ApiError } from '../../../../../../../server/errors';
import { buildSecurityDenialEvent, emitSecurityDenial } from '../../../../../../../server/security-events';
import { listResultSchema, uuid } from '../../../../../../../shared/contracts';
import { uploadDocumentToStorage } from '../../../../../../../server/documents/storage';

const MAX_BYTES = 10 * 1024 * 1024;

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function validateMagicBytes(bytes: Buffer, mimeType: 'application/pdf' | 'text/plain'): void {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    throw new ApiError(bytes.byteLength > MAX_BYTES ? 'TOO_LARGE' : 'VALIDATION_ERROR');
  }
  if (mimeType === 'application/pdf') {
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
    }
  } else {
    if (bytes.includes(0x00)) throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
    }
  }
}

export async function POST(
  request: Request,
  contextProps: { params: Promise<{ businessId: string; documentId: string }> }
): Promise<Response> {
  const requestId = randomUUID();
  try {
    const session = await authenticate(request);
    const { businessId, documentId } = await contextProps.params;
    uuid.parse(businessId);
    uuid.parse(documentId);

    const context = await resolveContext(session, businessId);
    authorizeRead(context, 'documents');
    if (context.role === 'member') throw new ApiError('FORBIDDEN');

    const rawList = await session.rpc('read_records', {
      p_business_id: businessId,
      p_resource: 'documents',
      p_id: documentId,
      p_limit: 1,
      p_after: null,
      p_filters: {},
    });
    const doc = listResultSchema.parse(rawList).items[0];
    if (!doc) throw new ApiError('NOT_FOUND');
    if (doc.status !== 'upload_pending') throw new ApiError('CONFLICT');

    const mimeType = doc.mimeType as 'application/pdf' | 'text/plain';
    const storageKey = String(doc.storageKey);
    const expectedSize = Number(doc.sizeBytes);

    const contentLength = request.headers.get('content-length');
    if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_BYTES)) {
      throw new ApiError('TOO_LARGE');
    }

    const reader = request.body?.getReader();
    if (!reader) throw new ApiError('VALIDATION_ERROR');
    const bodyChunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      totalBytes += part.value.byteLength;
      if (totalBytes > MAX_BYTES) {
        await reader.cancel();
        throw new ApiError('TOO_LARGE');
      }
      bodyChunks.push(part.value);
    }
    const bytes = Buffer.concat(bodyChunks);
    if (bytes.byteLength !== expectedSize) throw new ApiError('VALIDATION_ERROR');
    validateMagicBytes(bytes, mimeType);

    const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? '';
    await uploadDocumentToStorage(bearer, storageKey, mimeType, bytes);

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return json({ data: { documentId, storageKey, sizeBytes: bytes.byteLength, checksumSha256: sha256 }, requestId }, 200);
  } catch (error: unknown) {
    const safe = error instanceof ApiError
      ? error
      : error instanceof z.ZodError
        ? new ApiError('VALIDATION_ERROR')
        : new ApiError('TEMPORARY_FAILURE');
    try {
      emitSecurityDenial(buildSecurityDenialEvent(request, requestId, safe));
    } catch {
      // ignore
    }
    return json({ error: { code: safe.code, message: safe.code }, requestId }, safe.status);
  }
}
