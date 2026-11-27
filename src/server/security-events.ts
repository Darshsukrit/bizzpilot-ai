import 'server-only';
import type { ApiError, ErrorCode } from './errors';

export type SecurityEventCategory = 'authentication' | 'authorization' | 'validation' | 'routing' | 'dependency' | 'internal';

export interface SecurityDenialEvent {
  event: 'security_denial';
  category: SecurityEventCategory;
  code: ErrorCode;
  requestId: string;
  method: string;
  path: string;
  status: number;
  environment: string;
}

function category(code: ErrorCode): SecurityEventCategory {
  if (code === 'UNAUTHENTICATED') return 'authentication';
  if (code === 'FORBIDDEN' || code === 'MODULE_DISABLED' || code === 'IDEMPOTENCY_KEY_REUSE' || code === 'IDEMPOTENCY_EXPIRED') return 'authorization';
  if (code === 'VALIDATION_ERROR' || code === 'INVALID_CURSOR' || code === 'TOO_LARGE' || code === 'UNSUPPORTED_MEDIA_TYPE') return 'validation';
  if (code === 'NOT_FOUND') return 'routing';
  if (code === 'TEMPORARY_FAILURE' || code === 'STOCK_LEDGER_MISMATCH') return 'dependency';
  return 'internal';
}

export function buildSecurityDenialEvent(request: Request, requestId: string, error: ApiError): SecurityDenialEvent {
  let path = '/unknown';
  try {
    const pathname = new URL(request.url).pathname;
    path = pathname.length <= 256 ? pathname : pathname.slice(0, 256);
  } catch {
    // Keep a fixed safe value if a malformed request URL reaches the handler.
  }
  return {
    event: 'security_denial',
    category: category(error.code),
    code: error.code,
    requestId,
    method: request.method.slice(0, 16),
    path,
    status: error.status,
    environment: process.env.NODE_ENV ?? 'unknown',
  };
}

export function emitSecurityDenial(event: SecurityDenialEvent): void {
  // Structured generation only. Persistence, retention and alerting are deployment concerns and remain unconfigured.
  console.warn(JSON.stringify(event));
}
