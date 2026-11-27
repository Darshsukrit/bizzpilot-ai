import 'server-only';

const statuses = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, MODULE_DISABLED: 403,
  VALIDATION_ERROR: 400, INVALID_CURSOR: 400, CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSE: 409, IDEMPOTENCY_EXPIRED: 409, COMMAND_IN_PROGRESS: 409,
  INSUFFICIENT_STOCK: 422, INVALID_DISCOUNT: 422, INVALID_DUE_DATE: 422,
  OVERPAYMENT: 422, IMMUTABLE_RECORD: 409, INVALID_PAYMENT: 422,
  INVALID_EXPENSE: 422, STOCK_LEDGER_MISMATCH: 503,
  AI_BUDGET_EXCEEDED: 429, AI_PROVIDER_ERROR: 502, AI_INCOMPLETE_RESPONSE: 502, AI_INVALID_RESPONSE: 502, AI_TIMEOUT: 504, AI_CONFIG_ERROR: 503,
  INSUFFICIENT_DATA: 422, RATE_LIMITED: 429, PURGE_PENDING: 409,
  TEMPORARY_FAILURE: 503, TOO_LARGE: 413, UNSUPPORTED_MEDIA_TYPE: 415,
} as const;
export type ErrorCode = keyof typeof statuses;
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: string) {
    const safe = Object.hasOwn(statuses, code) ? code as ErrorCode : 'TEMPORARY_FAILURE';
    super(safe);
    this.code = safe;
    this.status = statuses[safe];
  }
}
export function databaseError(error: { code?: string; message?: string }): ApiError {
  if (error.code === 'P0001') return new ApiError(error.message ?? 'TEMPORARY_FAILURE');
  if (error.code === '42501') return new ApiError('FORBIDDEN');
  if (error.code === '23505') return new ApiError('CONFLICT');
  if (error.code?.startsWith('22')) return new ApiError('VALIDATION_ERROR');
  return new ApiError('TEMPORARY_FAILURE');
}
