import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { uuid } from '../shared/contracts';
import { ApiError } from './errors';

const payload = z.strictObject({ version: z.literal(1), businessId: uuid.nullable(), actorId: uuid,
  resource: z.string().min(1).max(50), sortBoundary: uuid,
  filterFingerprint: z.string().regex(/^[a-f0-9]{64}$/), expiresAt: z.number().int().positive() });
export type CursorScope = Pick<z.infer<typeof payload>, 'businessId' | 'actorId' | 'resource'> & { filters: Record<string, unknown> };
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map(k => `${JSON.stringify(k)}:${canonical(object[k])}`).join(',')}}`;
}
function fingerprint(filters: Record<string, unknown>) { return createHash('sha256').update(canonical(filters)).digest('hex'); }
function sign(text: string, secret: string) {
  if (Buffer.byteLength(secret) < 32) throw new ApiError('TEMPORARY_FAILURE');
  return createHmac('sha256', secret).update(text).digest();
}
export function encodeCursor(scope: CursorScope, sortBoundary: string, secret: string, now = Date.now()): string {
  const data = payload.parse({ version: 1, businessId: scope.businessId, actorId: scope.actorId, resource: scope.resource,
    sortBoundary, filterFingerprint: fingerprint(scope.filters), expiresAt: now + 86400000 });
  const text = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${text}.${sign(text, secret).toString('base64url')}`;
}
export function decodeCursor(cursor: string, scope: CursorScope, secret: string, now = Date.now()): string {
  if (Buffer.byteLength(secret) < 32) throw new ApiError('TEMPORARY_FAILURE');
  try {
    if (cursor.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
    const [text = '', mac = ''] = cursor.split('.');
    const signature = Buffer.from(mac, 'base64url');
    if (signature.toString('base64url') !== mac || signature.length !== 32 || !timingSafeEqual(signature, sign(text, secret))) throw new Error();
    const buffer = Buffer.from(text, 'base64url');
    if (buffer.toString('base64url') !== text) throw new Error();
    const data = payload.parse(JSON.parse(buffer.toString('utf8')));
    if (data.expiresAt <= now || data.expiresAt > now + 86400000 || data.businessId !== scope.businessId || data.actorId !== scope.actorId
      || data.resource !== scope.resource || data.filterFingerprint !== fingerprint(scope.filters)) throw new Error();
    return data.sortBoundary;
  } catch { throw new ApiError('INVALID_CURSOR'); }
}
