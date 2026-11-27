import 'server-only';

export type AiOperation = 'assistant_chat' | 'memory_embed';

export const AI_CONSTANTS = {
  PRIMARY_CHAT_MODEL: 'gpt-5-mini',
  PRIMARY_EMBEDDING_MODEL: 'text-embedding-3-small',
  EMBEDDING_DIMENSIONS: 1536,
  DEFAULT_PRICING_VERSION: '2026-11-v2',
  MONTHLY_CAP_MICROUSD: 25_000_000n, // $25.00
  WARNING_THRESHOLD_PERCENT: 70,
  MAX_CHAT_RESERVATION_MICROUSD: 250_000n, // $0.25 (DB enforced)
  MAX_EMBED_RESERVATION_MICROUSD: 10_000n, // $0.01 (DB enforced)
  MAX_OUTPUT_TOKENS_LIMIT: 4096,
  DEFAULT_MAX_OUTPUT_TOKENS: 1024,
  DEFAULT_TIMEOUT_MS: 30000,
  MAX_RETRIES: 2,
} as const;

export interface LlmRequest {
  prompt: string;
  systemPrompt?: string;
  maxOutputTokens?: number;
  model?: string;
  timeoutMs?: number;
}

export interface LlmResponse {
  content: string;
  tokensIn: number;
  tokensOut: number;
  actualMicrousd: bigint;
  model: string;
  usageEstimated: boolean;
}

export interface EmbeddingRequest {
  input: string;
  model?: string;
  dimensions?: number;
  timeoutMs?: number;
}

export interface EmbeddingResponse {
  embedding: number[];
  tokensIn: number;
  actualMicrousd: bigint;
  model: string;
  usageEstimated: boolean;
}

export interface AiProvider {
  generateCompletion(req: LlmRequest): Promise<LlmResponse>;
  generateEmbedding(req: EmbeddingRequest): Promise<EmbeddingResponse>;
}

export interface AiBudgetContext {
  businessId: string;
  actorUserId: string;
  operation: AiOperation;
  idempotencyKey: string;
  maxMicrousd: bigint;
  pricingVersion?: string;
}

export interface AiReservationResult {
  allowed: boolean;
  reservationId: string;
  status: string;
  reservedMicrousd: string;
  warning70Pct: boolean;
  replayed: boolean;
}

export interface AiSettlementResult {
  settled: boolean;
  status: string;
  actualProviderMicrousd: string;
  overrunMicrousd: string;
  lateSettlement: boolean;
  replayed: boolean;
}

export interface AiReleaseResult {
  released: boolean;
  status: string;
  replayed: boolean;
}

export interface AiBudgetVisibility {
  businessId: string;
  budgetMonth: string;
  capMicrousd: string;
  reservedMicrousd: string;
  settledMicrousd: string;
  unreconciledLiabilityMicrousd: string;
  remainingMicrousd: string;
  warning70Pct: boolean;
  hardBlocked: boolean;
  pricingVersion: string;
  updatedAt: string;
}

export class AiBudgetExceededError extends Error {
  readonly code = 'AI_BUDGET_EXCEEDED';
  readonly status = 429;
  constructor(message = 'AI_BUDGET_EXCEEDED') {
    super(message);
    this.name = 'AiBudgetExceededError';
  }
}

export class AiProviderError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  constructor(message: string, status = 502, code = 'AI_PROVIDER_ERROR', retryable = false) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export class AiValidationError extends Error {
  readonly code = 'VALIDATION_ERROR';
  readonly status = 400;
  constructor(message = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'AiValidationError';
  }
}

export class AiForbiddenError extends Error {
  readonly code = 'FORBIDDEN';
  readonly status = 403;
  constructor(message = 'FORBIDDEN') {
    super(message);
    this.name = 'AiForbiddenError';
  }
}

export class AiModuleDisabledError extends Error {
  readonly code = 'MODULE_DISABLED';
  readonly status = 403;
  constructor(message = 'MODULE_DISABLED') {
    super(message);
    this.name = 'AiModuleDisabledError';
  }
}

export class AiAuthenticationError extends Error {
  readonly code = 'UNAUTHENTICATED';
  readonly status = 401;
  constructor(message = 'UNAUTHENTICATED') {
    super(message);
    this.name = 'AiAuthenticationError';
  }
}

export class AiConflictError extends Error {
  readonly code: string;
  readonly status = 409;
  constructor(message = 'COMMAND_IN_PROGRESS', code = 'COMMAND_IN_PROGRESS') {
    super(message);
    this.name = 'AiConflictError';
    this.code = code;
  }
}
