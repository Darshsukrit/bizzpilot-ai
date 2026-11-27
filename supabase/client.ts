'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_URL ?? process.env.BIZPILOT_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY ?? process.env.BIZPILOT_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

/**
 * Checks whether the browser Supabase client is properly configured with a publishable key.
 */
export function isSupabaseConfigured(): boolean {
  const config = getSupabaseConfig();
  return Boolean(config && config.key.startsWith('sb_publishable_'));
}

/**
 * Safely resolves or initializes the browser Supabase client.
 * Throws a descriptive error only when authentication is actively attempted without valid configuration.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const config = getSupabaseConfig();
  if (!config) {
    throw new Error(
      'Missing NEXT_PUBLIC_BIZPILOT_SUPABASE_URL or NEXT_PUBLIC_BIZPILOT_SUPABASE_PUBLISHABLE_KEY. ' +
        'Please configure your Supabase environment variables.'
    );
  }

  if (!config.key.startsWith('sb_publishable_')) {
    throw new Error(
      'Invalid Supabase key: A publishable key (sb_publishable_...) is required; ' +
        'service-role keys are rejected in the browser.'
    );
  }

  cachedClient = createClient(config.url, config.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

/**
 * Browser-safe Supabase client proxy.
 * Lazily initializes on property access to avoid eager top-level exceptions when env vars are absent.
 */
export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const client = getSupabaseBrowserClient();
    const value = Reflect.get(client, prop, receiver);
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});

/**
 * Get the current Supabase access token (JWT) for attaching to API requests.
 * Returns null when no session exists or Supabase is unconfigured.
 */
export async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }
  try {
    const client = getSupabaseBrowserClient();
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Get the current Supabase session.
 * Returns null when no session exists or Supabase is unconfigured.
 */
export async function getSession() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  try {
    const client = getSupabaseBrowserClient();
    const { data } = await client.auth.getSession();
    return data.session ?? null;
  } catch {
    return null;
  }
}

/**
 * Sign out the current user.
 */
export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured()) {
    return;
  }
  const client = getSupabaseBrowserClient();
  await client.auth.signOut();
}
