import 'server-only';
import {
  AI_CONSTANTS,
  AiConflictError,
  AiProviderError,
  AiValidationError,
  type AiProvider,
  type LlmRequest,
  type LlmResponse,
  type EmbeddingRequest,
  type EmbeddingResponse,
  type AiBudgetContext,
  type AiReservationResult,
  type AiSettlementResult,
} from './types';
import {
  dbReserveAiBudget,
  dbSettleAiBudget,
  dbReleaseAiBudget,
  dbMarkAiBudgetAmbiguousTimeout,
} from './db';

export interface ExecuteAiCompletionResult {
  response: LlmResponse;
  reservation: AiReservationResult;
  settlement: AiSettlementResult;
  warning70Pct: boolean;
}

export interface ExecuteAiEmbeddingResult {
  response: EmbeddingResponse;
  reservation: AiReservationResult;
  settlement: AiSettlementResult;
  warning70Pct: boolean;
}

export async function executeAiCompletion(
  provider: AiProvider,
  ctx: AiBudgetContext,
  req: LlmRequest
): Promise<ExecuteAiCompletionResult> {
  if (ctx.operation !== 'assistant_chat') {
    throw new AiValidationError("Operation for completion must be 'assistant_chat'");
  }

  // 1. Cap reservation request at DB limit
  const maxMicrousd = ctx.maxMicrousd > AI_CONSTANTS.MAX_CHAT_RESERVATION_MICROUSD
    ? AI_CONSTANTS.MAX_CHAT_RESERVATION_MICROUSD
    : ctx.maxMicrousd;

  const pricingVersion = ctx.pricingVersion ?? AI_CONSTANTS.DEFAULT_PRICING_VERSION;

  // 2. Reserve budget atomically before any provider outbound call
  const reservation = await dbReserveAiBudget(
    ctx.businessId,
    ctx.actorUserId,
    ctx.operation,
    pricingVersion,
    maxMicrousd,
    ctx.idempotencyKey
  );

  // Prevent duplicate outbound provider calls for in-flight reservations
  if (reservation.replayed && reservation.status === 'active') {
    throw new AiConflictError('COMMAND_IN_PROGRESS', 'COMMAND_IN_PROGRESS');
  }

  // If this was an idempotent replay of an already finished reservation, return deterministic status without calling provider
  if (reservation.replayed && reservation.status !== 'active') {
    return {
      response: {
        content: '',
        tokensIn: 0,
        tokensOut: 0,
        actualMicrousd: 0n,
        model: req.model ?? AI_CONSTANTS.PRIMARY_CHAT_MODEL,
        usageEstimated: false,
      },
      reservation,
      settlement: {
        settled: reservation.status === 'settled' || reservation.status === 'settled_late',
        status: reservation.status,
        actualProviderMicrousd: '0',
        overrunMicrousd: '0',
        lateSettlement: reservation.status === 'settled_late',
        replayed: true,
      },
      warning70Pct: reservation.warning70Pct,
    };
  }

  // 3. Invoke provider inside try/catch to handle release vs ambiguous timeout liability
  let response: LlmResponse;
  try {
    response = await provider.generateCompletion(req);
  } catch (providerError) {
    try {
      if (providerError instanceof AiProviderError && providerError.code === 'AI_TIMEOUT') {
        await dbMarkAiBudgetAmbiguousTimeout(reservation.reservationId, ctx.actorUserId);
      } else {
        await dbReleaseAiBudget(reservation.reservationId, ctx.actorUserId);
      }
    } catch {
      // accounting error suppressed so primary provider error propagates
    }
    throw providerError;
  }

  // 4. Settle actual provider cost (100% unclamped recording)
  const settlement = await dbSettleAiBudget(
    reservation.reservationId,
    ctx.actorUserId,
    response.model,
    response.tokensIn,
    response.tokensOut,
    response.actualMicrousd,
    response.usageEstimated
  );

  return {
    response,
    reservation,
    settlement,
    warning70Pct: reservation.warning70Pct,
  };
}

export async function executeAiEmbedding(
  provider: AiProvider,
  ctx: AiBudgetContext,
  req: EmbeddingRequest
): Promise<ExecuteAiEmbeddingResult> {
  if (ctx.operation !== 'memory_embed') {
    throw new AiValidationError("Operation for embedding must be 'memory_embed'");
  }

  const maxMicrousd = ctx.maxMicrousd > AI_CONSTANTS.MAX_EMBED_RESERVATION_MICROUSD
    ? AI_CONSTANTS.MAX_EMBED_RESERVATION_MICROUSD
    : ctx.maxMicrousd;

  const pricingVersion = ctx.pricingVersion ?? AI_CONSTANTS.DEFAULT_PRICING_VERSION;

  // 1. Reserve budget atomically
  const reservation = await dbReserveAiBudget(
    ctx.businessId,
    ctx.actorUserId,
    ctx.operation,
    pricingVersion,
    maxMicrousd,
    ctx.idempotencyKey
  );

  // Prevent duplicate outbound provider calls for in-flight reservations
  if (reservation.replayed && reservation.status === 'active') {
    throw new AiConflictError('COMMAND_IN_PROGRESS', 'COMMAND_IN_PROGRESS');
  }

  if (reservation.replayed && reservation.status !== 'active') {
    return {
      response: {
        embedding: [],
        tokensIn: 0,
        actualMicrousd: 0n,
        model: req.model ?? AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL,
        usageEstimated: false,
      },
      reservation,
      settlement: {
        settled: reservation.status === 'settled' || reservation.status === 'settled_late',
        status: reservation.status,
        actualProviderMicrousd: '0',
        overrunMicrousd: '0',
        lateSettlement: reservation.status === 'settled_late',
        replayed: true,
      },
      warning70Pct: reservation.warning70Pct,
    };
  }

  // 2. Invoke provider
  let response: EmbeddingResponse;
  try {
    response = await provider.generateEmbedding(req);
  } catch (providerError) {
    try {
      if (providerError instanceof AiProviderError && providerError.code === 'AI_TIMEOUT') {
        await dbMarkAiBudgetAmbiguousTimeout(reservation.reservationId, ctx.actorUserId);
      } else {
        await dbReleaseAiBudget(reservation.reservationId, ctx.actorUserId);
      }
    } catch {
      // accounting error suppressed so primary provider error propagates
    }
    throw providerError;
  }

  // 3. Settle actual cost
  const settlement = await dbSettleAiBudget(
    reservation.reservationId,
    ctx.actorUserId,
    response.model,
    response.tokensIn,
    0,
    response.actualMicrousd,
    response.usageEstimated
  );

  return {
    response,
    reservation,
    settlement,
    warning70Pct: reservation.warning70Pct,
  };
}
