'use client';

import { useCallback } from 'react';
import { bizpilotFetch, type BizpilotApiResponse, type BizpilotFetchOptions } from '../lib/api';

/**
 * Thin hook around bizpilotFetch. Returns the typed response plus a
 * convenience `call` helper. Callers manage their own loading/error state
 * via React Query/SWR or useState as decided per page.
 */
export function useApi() {
  const call = useCallback(
    async <T = unknown>(path: string, options?: BizpilotFetchOptions): Promise<BizpilotApiResponse<T>> => {
      return bizpilotFetch<T>(path, options);
    },
    []
  );

  return { call };
}