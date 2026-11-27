import 'server-only';

export interface DocumentChunkInput {
  ordinal: number;
  content: string;
  pageNumber: number | null;
  sectionLabel: string | null;
  tokenEstimate: number;
}

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function chunkDocumentText(normalizedText: string): DocumentChunkInput[] {
  const TARGET_CHARS = 3200; // ~800 tokens
  const OVERLAP_CHARS = 480; // ~120 tokens
  const MAX_CHUNKS = 200;

  if (!normalizedText) return [];

  const chunks: DocumentChunkInput[] = [];
  let start = 0;
  let ordinal = 1;

  while (start < normalizedText.length && ordinal <= MAX_CHUNKS) {
    let end = Math.min(start + TARGET_CHARS, normalizedText.length);
    if (end < normalizedText.length) {
      const lastBreak = normalizedText.lastIndexOf('\n', end);
      const lastSpace = normalizedText.lastIndexOf(' ', end);
      const boundary = Math.max(lastBreak, lastSpace);
      if (boundary > start + TARGET_CHARS * 0.5) {
        end = boundary;
      }
    }

    const slice = normalizedText.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push({
        ordinal,
        content: slice,
        pageNumber: 1,
        sectionLabel: `Section ${ordinal}`,
        tokenEstimate: Math.max(1, Math.ceil(slice.length / 4)),
      });
      ordinal++;
    }

    if (end >= normalizedText.length) break;
    const nextStart = end - OVERLAP_CHARS;
    start = nextStart > start ? nextStart : end;
  }

  return chunks;
}
