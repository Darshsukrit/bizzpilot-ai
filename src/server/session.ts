import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { uuid } from '../shared/contracts';
import { ApiError, databaseError } from './errors';

export interface Session {
  userId: string;
  emailVerified: boolean;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

export function isAllowedSupabaseOrigin(urlStr: string, isProduction: boolean): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && !isProduction) {
      const hostname = parsed.hostname;
      return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

export function validateSupabaseConfig(
  url?: string,
  key?: string,
  nodeEnv: string = process.env.NODE_ENV || 'development'
): { url: string; key: string } {
  // A secret/service-role key is intentionally not an accepted configuration.
  if (!url || !key || !key.startsWith('sb_publishable_')) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  const isProd = nodeEnv === 'production';
  if (!isAllowedSupabaseOrigin(url, isProd)) {
    throw new ApiError('TEMPORARY_FAILURE');
  }
  return { url, key };
}

export async function authenticate(request: Request): Promise<Session> {
  const header = request.headers.get('authorization');
  if (!header || header.length > 8192 || !/^Bearer [^\s]+$/.test(header)) throw new ApiError('UNAUTHENTICATED');
  const token = header.slice(7);
  const { url, key } = validateSupabaseConfig(
    process.env.BIZPILOT_SUPABASE_URL,
    process.env.BIZPILOT_SUPABASE_PUBLISHABLE_KEY,
    process.env.NODE_ENV
  );
  const deadline = AbortSignal.timeout(15000);
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => fetch(input, { ...init, signal: deadline }) },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous) throw new ApiError('UNAUTHENTICATED');
  const userId = uuid.parse(data.user.id);
  return { userId, emailVerified: Boolean(data.user.email_confirmed_at), rpc: async (name, args) => {
    const response = await client.schema('bizpilot_api').rpc(name, args);
    if (response.error) throw databaseError(response.error);
    return response.data as unknown;
  } };
}
