import 'server-only';
import {
  AI_CONSTANTS,
  AiProviderError,
  AiValidationError,
  type AiProvider,
  type LlmRequest,
  type LlmResponse,
  type EmbeddingRequest,
  type EmbeddingResponse,
} from './types';
import {
  computeLlmCostMicrousd,
  computeEmbeddingCostMicrousd,
  estimateLlmUsage,
  estimateEmbeddingUsage,
} from './pricing';

function getApiKey(): string {
  const key = process.env.BIZPILOT_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (!key || key.trim().length === 0) {
    throw new AiProviderError('OPENAI_API_KEY_NOT_CONFIGURED', 503, 'AI_CONFIG_ERROR', false);
  }
  return key.trim();
}

function getBaseUrl(): string {
  return process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTimeoutOrAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name ?? '';
  const msg = (err as { message?: string }).message ?? '';
  return name === 'TimeoutError' || name === 'AbortError' || msg.includes('timeout') || msg.includes('aborted');
}

function validatePositiveInt(value: number | undefined, fallback: number, max: number, label: string): number {
  const target = value === undefined ? fallback : value;
  if (typeof target !== 'number' || !Number.isFinite(target) || Number.isNaN(target)) {
    throw new AiValidationError(`Invalid ${label}`);
  }
  return Math.min(Math.max(1, Math.trunc(target)), max);
}

interface ResponsesOutputContent {
  type?: string;
  text?: string;
}

interface ResponsesOutputItem {
  type?: string;
  content?: ResponsesOutputContent[];
}

interface ResponsesPayload {
  status?: string;
  output_text?: string;
  output?: ResponsesOutputItem[];
  usage?: { input_tokens?: unknown; output_tokens?: unknown };
  choices?: Array<{ message?: { content?: string } }>;
}

function extractResponsesText(data: ResponsesPayload): string {
  if (typeof data.output_text === 'string' && data.output_text.trim().length > 0) {
    return data.output_text;
  }
  if (Array.isArray(data.output)) {
    const parts: string[] = [];
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const block of item.content) {
          if ((block?.type === 'output_text' || block?.type === 'text') && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    if (parts.length > 0) {
      return parts.join('');
    }
  }
  if (data.choices && data.choices[0]?.message?.content) {
    return data.choices[0].message.content;
  }
  return '';
}

function isValidTokenCount(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0;
}

export class OpenAIAdapter implements AiProvider {
  private customFetch?: typeof fetch;

  constructor(customFetch?: typeof fetch) {
    this.customFetch = customFetch;
  }

  async generateCompletion(req: LlmRequest): Promise<LlmResponse> {
    if (!req.prompt || req.prompt.trim().length === 0) {
      throw new AiValidationError('Prompt must not be empty');
    }

    // Strict max_output_tokens enforcement (O-02 Overrun Policy 1)
    const maxTokens = validatePositiveInt(
      req.maxOutputTokens,
      AI_CONSTANTS.DEFAULT_MAX_OUTPUT_TOKENS,
      AI_CONSTANTS.MAX_OUTPUT_TOKENS_LIMIT,
      'maxOutputTokens'
    );
    const timeoutMs = validatePositiveInt(
      req.timeoutMs,
      AI_CONSTANTS.DEFAULT_TIMEOUT_MS,
      120000,
      'timeoutMs'
    );

    const model = req.model ?? AI_CONSTANTS.PRIMARY_CHAT_MODEL;
    if (model !== AI_CONSTANTS.PRIMARY_CHAT_MODEL) {
      throw new AiValidationError(`Unsupported LLM model: ${model}`);
    }

    const apiKey = getApiKey();
    const url = `${getBaseUrl()}/responses`;

    const body: Record<string, unknown> = {
      model,
      input: req.prompt,
      max_output_tokens: maxTokens,
    };
    if (req.systemPrompt) {
      body.instructions = req.systemPrompt;
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= AI_CONSTANTS.MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        await sleep(Math.min(1000 * Math.pow(2, attempt - 1), 4000));
      }

      try {
        const fetchFn = this.customFetch ?? globalThis.fetch;
        const res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!res.ok) {
          const status = res.status;
          const retryable = status === 429 || (status >= 500 && status <= 504);
          let errorCode = 'AI_PROVIDER_ERROR';
          try {
            const errJson = (await res.json()) as { error?: { code?: string } };
            errorCode = errJson.error?.code || errorCode;
          } catch {
            // non-json error body ignored
          }

          if (retryable && attempt < AI_CONSTANTS.MAX_RETRIES) {
            continue;
          }
          throw new AiProviderError(
            `OpenAI Responses API error: ${status}`,
            status >= 500 ? 502 : status,
            errorCode,
            retryable
          );
        }

        let data: ResponsesPayload;
        try {
          data = (await res.json()) as ResponsesPayload;
        } catch {
          throw new AiProviderError('Malformed JSON response from OpenAI', 502, 'AI_INVALID_RESPONSE', false);
        }

        if (data.status === 'failed') {
          throw new AiProviderError('OpenAI response failed', 502, 'AI_INVALID_RESPONSE', false);
        }
        if (data.status === 'incomplete') {
          throw new AiProviderError('OpenAI response incomplete', 502, 'AI_INCOMPLETE_RESPONSE', false);
        }

        const content = extractResponsesText(data);
        if (!content || content.trim().length === 0) {
          throw new AiProviderError('Empty completion response from OpenAI', 502, 'AI_INVALID_RESPONSE', false);
        }

        const tokensIn = data.usage?.input_tokens;
        const tokensOut = data.usage?.output_tokens;

        if (isValidTokenCount(tokensIn) && isValidTokenCount(tokensOut)) {
          const actualMicrousd = computeLlmCostMicrousd(model, tokensIn, tokensOut);
          return {
            content,
            tokensIn,
            tokensOut,
            actualMicrousd,
            model,
            usageEstimated: false,
          };
        }

        // Fallback usage estimation if provider omits or sends invalid token counters
        const est = estimateLlmUsage(
          (req.systemPrompt?.length ?? 0) + req.prompt.length,
          maxTokens,
          model
        );
        return {
          content,
          tokensIn: est.tokensIn,
          tokensOut: est.tokensOut,
          actualMicrousd: est.estimatedCostMicrousd,
          model,
          usageEstimated: true,
        };
      } catch (err: unknown) {
        lastError = err;
        if (err instanceof AiValidationError) {
          throw err;
        }
        if (err instanceof AiProviderError && !err.retryable) {
          throw err;
        }
        if (isTimeoutOrAbortError(err)) {
          throw new AiProviderError('OpenAI request timed out', 504, 'AI_TIMEOUT', false);
        }
        if (attempt >= AI_CONSTANTS.MAX_RETRIES) {
          break;
        }
      }
    }

    if (lastError instanceof AiProviderError) throw lastError;
    const msg = lastError instanceof Error ? lastError.message : 'Unknown provider error';
    throw new AiProviderError(`OpenAI request failed: ${msg}`, 502, 'AI_PROVIDER_ERROR', false);
  }

  async generateEmbedding(req: EmbeddingRequest): Promise<EmbeddingResponse> {
    if (!req.input || req.input.trim().length === 0) {
      throw new AiValidationError('Embedding input must not be empty');
    }

    const model = req.model ?? AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL;
    if (model !== AI_CONSTANTS.PRIMARY_EMBEDDING_MODEL) {
      throw new AiValidationError(`Unsupported embedding model: ${model}`);
    }

    const dimensions = req.dimensions ?? AI_CONSTANTS.EMBEDDING_DIMENSIONS;
    if (!Number.isInteger(dimensions) || dimensions !== AI_CONSTANTS.EMBEDDING_DIMENSIONS) {
      throw new AiValidationError(`Embedding dimensions must be ${AI_CONSTANTS.EMBEDDING_DIMENSIONS}`);
    }

    const timeoutMs = validatePositiveInt(
      req.timeoutMs,
      AI_CONSTANTS.DEFAULT_TIMEOUT_MS,
      120000,
      'timeoutMs'
    );

    const apiKey = getApiKey();
    const url = `${getBaseUrl()}/embeddings`;

    const body = {
      model,
      input: req.input,
      dimensions,
    };

    let lastError: unknown;
    for (let attempt = 0; attempt <= AI_CONSTANTS.MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        await sleep(Math.min(1000 * Math.pow(2, attempt - 1), 4000));
      }

      try {
        const fetchFn = this.customFetch ?? globalThis.fetch;
        const res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!res.ok) {
          const status = res.status;
          const retryable = status === 429 || (status >= 500 && status <= 504);
          let errorCode = 'AI_PROVIDER_ERROR';
          try {
            const errJson = (await res.json()) as { error?: { code?: string } };
            errorCode = errJson.error?.code || errorCode;
          } catch {
            // ignore
          }

          if (retryable && attempt < AI_CONSTANTS.MAX_RETRIES) {
            continue;
          }
          throw new AiProviderError(
            `OpenAI Embeddings API error: ${status}`,
            status >= 500 ? 502 : status,
            errorCode,
            retryable
          );
        }

        let data: {
          data?: Array<{ embedding?: unknown }>;
          usage?: { prompt_tokens?: unknown; total_tokens?: unknown };
        };
        try {
          data = (await res.json()) as {
            data?: Array<{ embedding?: unknown }>;
            usage?: { prompt_tokens?: unknown; total_tokens?: unknown };
          };
        } catch {
          throw new AiProviderError('Malformed JSON embedding response from OpenAI', 502, 'AI_INVALID_RESPONSE', false);
        }

        const embedding = data.data?.[0]?.embedding;
        if (
          !Array.isArray(embedding) ||
          embedding.length !== AI_CONSTANTS.EMBEDDING_DIMENSIONS ||
          !embedding.every((n) => typeof n === 'number' && Number.isFinite(n))
        ) {
          throw new AiProviderError('Malformed embedding vector from OpenAI', 502, 'AI_INVALID_RESPONSE', false);
        }

        const tokensIn = data.usage?.prompt_tokens ?? data.usage?.total_tokens;
        if (isValidTokenCount(tokensIn)) {
          const actualMicrousd = computeEmbeddingCostMicrousd(model, tokensIn);
          return {
            embedding,
            tokensIn,
            actualMicrousd,
            model,
            usageEstimated: false,
          };
        }

        // Fallback usage estimation
        const est = estimateEmbeddingUsage(req.input.length, model);
        return {
          embedding,
          tokensIn: est.tokensIn,
          actualMicrousd: est.estimatedCostMicrousd,
          model,
          usageEstimated: true,
        };
      } catch (err: unknown) {
        lastError = err;
        if (err instanceof AiValidationError) {
          throw err;
        }
        if (err instanceof AiProviderError && !err.retryable) {
          throw err;
        }
        if (isTimeoutOrAbortError(err)) {
          throw new AiProviderError('OpenAI embedding request timed out', 504, 'AI_TIMEOUT', false);
        }
        if (attempt >= AI_CONSTANTS.MAX_RETRIES) {
          break;
        }
      }
    }

    if (lastError instanceof AiProviderError) throw lastError;
    const msg = lastError instanceof Error ? lastError.message : 'Unknown provider error';
    throw new AiProviderError(`OpenAI embedding request failed: ${msg}`, 502, 'AI_PROVIDER_ERROR', false);
  }
}
