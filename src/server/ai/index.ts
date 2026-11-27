import 'server-only';
import {
  type AiProvider,
  type LlmRequest,
  type EmbeddingRequest,
  type AiBudgetContext,
  type AiBudgetVisibility,
} from './types';
import { OpenAIAdapter } from './openai-adapter';
import {
  executeAiCompletion,
  executeAiEmbedding,
  type ExecuteAiCompletionResult,
  type ExecuteAiEmbeddingResult,
} from './budget-engine';
import { dbGetAiMonthlyBudget } from './db';

export * from './types';
export * from './pricing';
export type { ExecuteAiCompletionResult, ExecuteAiEmbeddingResult } from './budget-engine';

let globalProviderInstance: AiProvider | null = null;

function resolveProvider(): AiProvider {
  if (!globalProviderInstance) {
    globalProviderInstance = new OpenAIAdapter();
  }
  return globalProviderInstance;
}

export async function callLlmWithBudget(
  ctx: AiBudgetContext,
  req: LlmRequest,
  provider?: AiProvider
): Promise<ExecuteAiCompletionResult> {
  return executeAiCompletion(provider ?? resolveProvider(), ctx, req);
}

export async function callEmbeddingWithBudget(
  ctx: AiBudgetContext,
  req: EmbeddingRequest,
  provider?: AiProvider
): Promise<ExecuteAiEmbeddingResult> {
  return executeAiEmbedding(provider ?? resolveProvider(), ctx, req);
}

export async function getBudgetVisibility(
  businessId: string,
  actorUserId: string
): Promise<AiBudgetVisibility | null> {
  return dbGetAiMonthlyBudget(businessId, actorUserId);
}
