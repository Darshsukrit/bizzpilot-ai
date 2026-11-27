import 'server-only';
import { AI_CONSTANTS, AiValidationError } from './types';

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b(?:password|passwd|pwd|passcode|pin\s*code|cvv|cvc)\s*[:=]/i,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bsb_secret_[A-Za-z0-9_-]{12,}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i,
  /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b/, // payment card PAN
  /\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\s*[:=]\s*\S+/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

export function assertSafeMemoryContent(content: string): void {
  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.test(content)) {
      throw new AiValidationError('SENSITIVE_MEMORY_REJECTED');
    }
  }
}

export function formatVectorLiteral(embedding: number[]): string {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== AI_CONSTANTS.EMBEDDING_DIMENSIONS ||
    !embedding.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    throw new AiValidationError('INVALID_EMBEDDING_VECTOR');
  }
  return `[${embedding.join(',')}]`;
}
