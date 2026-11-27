import 'server-only';
import { createHmac } from 'node:crypto';
import { ApiError } from '../errors';
import { validateSupabaseConfig } from '../session';

const STORAGE_KEY_PATTERN = /^[0-9a-f-]+\/[0-9a-f-]+\/v[0-9]+\.(pdf|txt)$/;
const BUCKET = 'bizpilot-documents';

function getStorageBaseUrl(): string {
  const { url } = validateSupabaseConfig(
    process.env.BIZPILOT_SUPABASE_URL,
    process.env.BIZPILOT_SUPABASE_PUBLISHABLE_KEY
  );
  return `${url.replace(/\/$/, '')}/storage/v1/object/${BUCKET}`;
}

function getPublishableKey(): string {
  const { key } = validateSupabaseConfig(
    process.env.BIZPILOT_SUPABASE_URL,
    process.env.BIZPILOT_SUPABASE_PUBLISHABLE_KEY
  );
  return key;
}

function mintStorageWorkerJwt(): string {
  const secret = process.env.BIZPILOT_SUPABASE_JWT_SECRET
    || (process.env.NODE_ENV !== 'production' ? 'super-secret-jwt-token-with-at-least-32-characters-long' : '');
  if (!secret || secret.length < 32) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'bizpilot_storage_worker',
      iss: 'bizpilot-worker',
      iat: now,
      exp: now + 60,
    })
  ).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function assertValidStorageKey(storageKey: string): void {
  if (!STORAGE_KEY_PATTERN.test(storageKey)) {
    throw new ApiError('VALIDATION_ERROR');
  }
}

export async function uploadDocumentToStorage(
  userBearerToken: string,
  storageKey: string,
  mimeType: 'application/pdf' | 'text/plain',
  bytes: Buffer
): Promise<void> {
  assertValidStorageKey(storageKey);
  const baseUrl = getStorageBaseUrl();
  const res = await fetch(`${baseUrl}/${storageKey}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${userBearerToken}`,
      apikey: getPublishableKey(),
      'Content-Type': mimeType,
      'x-upsert': 'false',
    },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    if (res.status === 403 || res.status === 401) throw new ApiError('FORBIDDEN');
    if (res.status === 409) throw new ApiError('CONFLICT');
    throw new ApiError('TEMPORARY_FAILURE');
  }
}

export async function downloadDocumentAsWorker(storageKey: string): Promise<Buffer> {
  assertValidStorageKey(storageKey);
  const baseUrl = getStorageBaseUrl();
  const token = mintStorageWorkerJwt();
  const res = await fetch(`${baseUrl}/${storageKey}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: getPublishableKey(),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`STORAGE_DOWNLOAD_FAILED_${res.status}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

export async function deleteDocumentAsWorker(storageKey: string): Promise<void> {
  assertValidStorageKey(storageKey);
  const baseUrl = getStorageBaseUrl();
  const token = mintStorageWorkerJwt();
  const res = await fetch(`${baseUrl}/${storageKey}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: getPublishableKey(),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`STORAGE_DELETE_FAILED_${res.status}`);
  }
}
