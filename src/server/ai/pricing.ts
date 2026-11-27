import 'server-only';
import { AI_CONSTANTS, AiValidationError } from './types';

// Pricing rates in micro-USD per 1,000 tokens (integer BigInt math only)
// 1 USD = 1,000,000 micro-USD
// gpt-5-mini (verified openai.com/api/pricing): $0.25 / 1M in = 250 micro-USD / 1k in; $2.00 / 1M out = 2000 micro-USD / 1k out
// text-embedding-3-small: $0.02 / 1M in = 20 micro-USD / 1k in
const RATES = {
  'gpt-5-mini': {
    inputPer1k: 250n,
    outputPer1k: 2000n,
  },
  'text-embedding-3-small': {
    inputPer1k: 20n,
    outputPer1k: 0n,
  },
} as const;

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  return (numerator + denominator - 1n) / denominator;
}

function assertNonNegativeInteger(value: number, label: string): bigint {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new AiValidationError(`Invalid ${label}: must be a non-negative integer`);
  }
  return BigInt(value);
}

export function computeLlmCostMicrousd(
  model: string,
  tokensIn: number,
  tokensOut: number
): bigint {
  if (!Object.hasOwn(RATES, model) || model !== AI_CONSTANTS.PRIMARY_CHAT_MODEL) {
    throw new AiValidationError(`Unsupported LLM model for pricing: ${model}`);
  }
  const rate = RATES[AI_CONSTANTS.PRIMARY_CHAT_MODEL];
  const inTokens = assertNonNegativeInteger(tokensIn, 'tokensIn');
  const outTokens = assertNonNegativeInteger(tokensOut, 'tokensOut');

  const inCost = ceilDiv(inTokens * rate.inputPer1k, 1000n);
  const outCost = ceilDiv(outTokens * rate.outputPer1k, 1000n);

  return inCost + outCost;
}

export function computeEmbeddingCostMicrousd(
  model: string,
  tokensIn: number
): bigint {
  if (!Object.hasOwn(RATES, model) || model !== AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL) {
    throw new AiValidationError(`Unsupported embedding model for pricing: ${model}`);
  }
  const rate = RATES[AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL];
  const inTokens = assertNonNegativeInteger(tokensIn, 'tokensIn');

  return ceilDiv(inTokens * rate.inputPer1k, 1000n);
}

export function estimateLlmUsage(
  inputChars: number,
  maxOutputTokens: number,
  model: string = AI_CONSTANTS.PRIMARY_CHAT_MODEL
): { tokensIn: number; tokensOut: number; estimatedCostMicrousd: bigint } {
  const safeChars = typeof inputChars === 'number' && Number.isFinite(inputChars) && inputChars >= 0 ? inputChars : 0;
  assertNonNegativeInteger(maxOutputTokens, 'maxOutputTokens');
  // Deterministic charter formula: ceil(input_chars / 4)
  const tokensIn = Math.max(1, Math.ceil(safeChars / 4));
  const tokensOut = Math.max(1, maxOutputTokens);
  const estimatedCostMicrousd = computeLlmCostMicrousd(model, tokensIn, tokensOut);

  return { tokensIn, tokensOut, estimatedCostMicrousd };
}

export function estimateEmbeddingUsage(
  inputChars: number,
  model: string = AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL
): { tokensIn: number; estimatedCostMicrousd: bigint } {
  const safeChars = typeof inputChars === 'number' && Number.isFinite(inputChars) && inputChars >= 0 ? inputChars : 0;
  const tokensIn = Math.max(1, Math.ceil(safeChars / 4));
  const estimatedCostMicrousd = computeEmbeddingCostMicrousd(model, tokensIn);

  return { tokensIn, estimatedCostMicrousd };
}
