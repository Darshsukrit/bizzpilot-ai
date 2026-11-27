import { getAccessToken } from '../../supabase/client';

export interface BizpilotApiError {
  code: string;
  message: string;
}

export interface BizpilotApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  items?: unknown[];
  nextCursor?: string | null;
  replayed?: boolean;
  warning70Pct?: boolean;
  error?: BizpilotApiError;
  requestId: string;
}

export interface BizpilotFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback UUID v4 generator
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Typed fetch wrapper for the BizPilot API.
 *
 * - Attaches `Authorization: Bearer <supabase-jwt>` on every request
 * - Automatically attaches a valid UUID `Idempotency-Key` on POST/PATCH writes
 * - Parses error responses into { code, message }
 * - Returns `requestId` for support correlation
 * - Handles both single-object ({ data }) and list ({ items, nextCursor }) backend responses
 * - Never surfaces raw database diagnostics to the client
 */
export async function bizpilotFetch<T = unknown>(
  path: string,
  options: BizpilotFetchOptions = {}
): Promise<BizpilotApiResponse<T>> {
  const { method = 'GET', body, idempotencyKey } = options;

  try {
    const token = await getAccessToken();
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (body) {
      headers['Content-Type'] = 'application/json';
    }

    // Every POST, PATCH, or DELETE requires an idempotency key
    if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
      headers['Idempotency-Key'] = idempotencyKey || generateUUID();
    }

    const response = await fetch(`/api/${path.replace(/^\//, '')}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      json = {};
    }

    const obj = (json && typeof json === 'object') ? (json as Record<string, unknown>) : {};
    const result: BizpilotApiResponse<T> = {
      ok: response.ok,
      requestId: typeof obj.requestId === 'string' ? obj.requestId : '',
    };

    if (obj.data !== undefined) {
      result.data = obj.data as T;
    } else if (Array.isArray(obj.items)) {
      result.items = obj.items;
      result.nextCursor = typeof obj.nextCursor === 'string' ? obj.nextCursor : null;
      result.data = { items: obj.items, nextCursor: result.nextCursor } as unknown as T;
    }

    if (obj.nextCursor !== undefined) {
      result.nextCursor = typeof obj.nextCursor === 'string' ? obj.nextCursor : null;
    }

    if (typeof obj.replayed === 'boolean') {
      result.replayed = obj.replayed;
    }

    if (typeof obj.warning70Pct === 'boolean') {
      result.warning70Pct = obj.warning70Pct;
    }

    if (obj.error && typeof obj.error === 'object') {
      const err = obj.error as Record<string, unknown>;
      result.error = {
        code: typeof err.code === 'string' ? err.code : 'TEMPORARY_FAILURE',
        message: typeof err.message === 'string' ? err.message : String(err.code ?? 'Error'),
      };
    } else if (!response.ok) {
      result.error = {
        code: 'TEMPORARY_FAILURE',
        message: `HTTP_${response.status}`,
      };
    }

    return result;
  } catch (err) {
    return {
      ok: false,
      requestId: '',
      error: {
        code: 'NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Network request failed',
      },
    };
  }
}

export async function bizpilotUploadBinary<T = unknown>(
  path: string,
  bytes: ArrayBuffer | Uint8Array,
  contentType: 'application/pdf' | 'text/plain'
): Promise<BizpilotApiResponse<T>> {
  try {
    const token = await getAccessToken();
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
      'Content-Type': contentType,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(`/api/${path.replace(/^\//, '')}`, {
      method: 'POST',
      headers,
      body: bytes instanceof Uint8Array ? new Uint8Array(bytes) : bytes,
      credentials: 'include',
    });
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      json = {};
    }
    const obj = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
    const result: BizpilotApiResponse<T> = {
      ok: response.ok,
      requestId: typeof obj.requestId === 'string' ? obj.requestId : '',
      ...(obj.data !== undefined ? { data: obj.data as T } : {}),
    };
    if (obj.error && typeof obj.error === 'object') {
      const err = obj.error as Record<string, unknown>;
      result.error = {
        code: typeof err.code === 'string' ? err.code : 'TEMPORARY_FAILURE',
        message: typeof err.message === 'string' ? err.message : String(err.code ?? 'Error'),
      };
    } else if (!response.ok) {
      result.error = { code: 'TEMPORARY_FAILURE', message: `HTTP_${response.status}` };
    }
    return result;
  } catch (err) {
    return {
      ok: false,
      requestId: '',
      error: { code: 'NETWORK_ERROR', message: err instanceof Error ? err.message : 'Upload failed' },
    };
  }
}
