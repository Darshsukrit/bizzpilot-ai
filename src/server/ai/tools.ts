import 'server-only';
import { z } from 'zod';
import { enforceProjection } from '../dal';
import { listResultSchema, type Context } from '../../shared/contracts';
import type { Session } from '../session';
import { callEmbeddingWithBudget, type AiProvider } from './index';
import { formatVectorLiteral } from './memory-guard';

export type ToolName =
  | 'get_sales_summary'
  | 'get_collection_summary'
  | 'get_outstanding_invoices'
  | 'get_expense_summary'
  | 'get_low_stock_products'
  | 'search_memory'
  | 'search_documents'
  | 'get_contact_operations';

export interface FactDto {
  label: string;
  value: string;
  unit: string;
  period: string;
  sourceRef: string;
}

export interface SourceDto {
  ref: string;
  type: 'structured' | 'memory' | 'document';
  recordOrDocumentId: string;
  pageOrSection?: string;
}

export interface ToolExecutionResult {
  tool: ToolName;
  rowCount: number;
  facts: FactDto[];
  sources: SourceDto[];
  evidenceSummary: string;
  memoryIds: string[];
  documentIds?: string[];
}

function moneyToCents(raw: unknown): bigint {
  if (typeof raw !== 'string') return 0n;
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return 0n;
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = BigInt(match[2] ?? '0') * 100n;
  const frac = BigInt((match[3] ?? '').padEnd(2, '0'));
  return sign * (whole + frac);
}

function centsToMoney(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

const documentSearchRowSchema = z.array(
  z.object({
    chunkId: z.string().uuid(),
    documentId: z.string().uuid(),
    documentTitle: z.string(),
    ordinal: z.number().int(),
    pageNumber: z.number().int().nullable().optional(),
    sectionLabel: z.string().nullable().optional(),
    content: z.string(),
    score: z.number(),
  })
);

const memorySearchRowSchema = z.array(
  z.object({
    id: z.string().uuid(),
    scope: z.enum(['business', 'user']),
    category: z.string(),
    provenance: z.string(),
    content: z.string(),
    normalizedKey: z.string().nullable().optional(),
    score: z.number(),
    updatedAt: z.string(),
  })
);

export async function runAllowlistedTool(
  tool: ToolName,
  session: Session,
  context: Context,
  question: string,
  idempotencyKey: string,
  provider?: AiProvider
): Promise<ToolExecutionResult> {
  const periodLabel = 'current-recorded';

  if (tool === 'get_sales_summary') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'sales',
      p_id: null,
      p_limit: 50,
      p_after: null,
      p_filters: { status: 'posted' },
    });
    const parsed = listResultSchema.parse(raw);
    let totalCents = 0n;
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'sales', item);
      totalCents += moneyToCents(item.total);
      if (typeof item.id === 'string') {
        sources.push({ ref: `sale:${item.id.slice(0, 8)}`, type: 'structured', recordOrDocumentId: item.id });
      }
    }
    const totalStr = centsToMoney(totalCents);
    const facts: FactDto[] = parsed.items.length > 0
      ? [
          { label: 'Recorded Sales Total', value: totalStr, unit: 'INR', period: periodLabel, sourceRef: 'tool:get_sales_summary' },
          { label: 'Posted Sale Count', value: String(parsed.items.length), unit: 'count', period: periodLabel, sourceRef: 'tool:get_sales_summary' },
        ]
      : [];
    return {
      tool,
      rowCount: parsed.items.length,
      facts,
      sources,
      evidenceSummary: `Sales(${parsed.items.length} posted): INR ${totalStr}`,
      memoryIds: [],
    };
  }

  if (tool === 'get_collection_summary') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'payments',
      p_id: null,
      p_limit: 50,
      p_after: null,
      p_filters: {},
    });
    const parsed = listResultSchema.parse(raw);
    let netCents = 0n;
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'payments', item);
      const amt = moneyToCents(item.amount);
      netCents += item.kind === 'reversal' ? -amt : amt;
      if (typeof item.id === 'string') {
        sources.push({ ref: `payment:${item.id.slice(0, 8)}`, type: 'structured', recordOrDocumentId: item.id });
      }
    }
    const netStr = centsToMoney(netCents);
    const facts: FactDto[] = parsed.items.length > 0
      ? [
          { label: 'Net Inward Collections', value: netStr, unit: 'INR', period: periodLabel, sourceRef: 'tool:get_collection_summary' },
          { label: 'Payment Ledger Entries', value: String(parsed.items.length), unit: 'count', period: periodLabel, sourceRef: 'tool:get_collection_summary' },
        ]
      : [];
    return {
      tool,
      rowCount: parsed.items.length,
      facts,
      sources,
      evidenceSummary: `Collections(${parsed.items.length} entries): INR ${netStr}`,
      memoryIds: [],
    };
  }

  if (tool === 'get_outstanding_invoices') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'invoices',
      p_id: null,
      p_limit: 50,
      p_after: null,
      p_filters: {},
    });
    const parsed = listResultSchema.parse(raw);
    let outstandingCents = 0n;
    let openCount = 0;
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'invoices', item);
      if (item.status === 'issued' || item.status === 'partially_paid') {
        openCount++;
        outstandingCents += moneyToCents(item.outstanding);
        if (typeof item.id === 'string') {
          sources.push({ ref: `invoice:${String(item.invoiceNumber ?? item.id.slice(0, 8))}`, type: 'structured', recordOrDocumentId: item.id });
        }
      }
    }
    const outStr = centsToMoney(outstandingCents);
    const facts: FactDto[] = openCount > 0
      ? [
          { label: 'Outstanding Invoices Total', value: outStr, unit: 'INR', period: periodLabel, sourceRef: 'tool:get_outstanding_invoices' },
          { label: 'Open Invoice Count', value: String(openCount), unit: 'count', period: periodLabel, sourceRef: 'tool:get_outstanding_invoices' },
        ]
      : [];
    return {
      tool,
      rowCount: openCount,
      facts,
      sources,
      evidenceSummary: `Outstanding Invoices(${openCount} open): INR ${outStr}`,
      memoryIds: [],
    };
  }

  if (tool === 'get_expense_summary') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'expenses',
      p_id: null,
      p_limit: 50,
      p_after: null,
      p_filters: { status: 'posted' },
    });
    const parsed = listResultSchema.parse(raw);
    let expenseCents = 0n;
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'expenses', item);
      const amt = moneyToCents(item.amount);
      expenseCents += item.kind === 'reversal' ? -amt : amt;
      if (typeof item.id === 'string') {
        sources.push({ ref: `expense:${item.id.slice(0, 8)}`, type: 'structured', recordOrDocumentId: item.id });
      }
    }
    const expStr = centsToMoney(expenseCents);
    const facts: FactDto[] = parsed.items.length > 0
      ? [
          {
            label: context.role === 'member' ? 'Your Posted Expenses' : 'Recorded Expenses Total',
            value: expStr,
            unit: 'INR',
            period: periodLabel,
            sourceRef: 'tool:get_expense_summary',
          },
          { label: 'Posted Expense Entries', value: String(parsed.items.length), unit: 'count', period: periodLabel, sourceRef: 'tool:get_expense_summary' },
        ]
      : [];
    return {
      tool,
      rowCount: parsed.items.length,
      facts,
      sources,
      evidenceSummary: `Expenses(${parsed.items.length} posted): INR ${expStr}`,
      memoryIds: [],
    };
  }

  if (tool === 'get_low_stock_products') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'products',
      p_id: null,
      p_limit: 50,
      p_after: null,
      p_filters: { status: 'active' },
    });
    const parsed = listResultSchema.parse(raw);
    const lowItems: string[] = [];
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'products', item);
      const stock = Number(item.stockOnHand ?? 0);
      const min = Number(item.minimumStock ?? 0);
      if (Number.isFinite(stock) && Number.isFinite(min) && stock <= min) {
        lowItems.push(`${String(item.name ?? 'Product')} (${stock}/${min})`);
        if (typeof item.id === 'string') {
          sources.push({ ref: `product:${String(item.sku ?? item.id.slice(0, 8))}`, type: 'structured', recordOrDocumentId: item.id });
        }
      }
    }
    const facts: FactDto[] = lowItems.length > 0
      ? [{ label: 'Low Stock Products Count', value: String(lowItems.length), unit: 'count', period: periodLabel, sourceRef: 'tool:get_low_stock_products' }]
      : [];
    return {
      tool,
      rowCount: lowItems.length,
      facts,
      sources,
      evidenceSummary: lowItems.length > 0 ? `Low Stock(${lowItems.length}): ${lowItems.slice(0, 10).join(', ')}` : 'Low Stock: 0 items',
      memoryIds: [],
    };
  }

  if (tool === 'get_contact_operations') {
    const raw = await session.rpc('read_records', {
      p_business_id: context.businessId,
      p_resource: 'contacts',
      p_id: null,
      p_limit: 10,
      p_after: null,
      p_filters: { status: 'active' },
    });
    const parsed = listResultSchema.parse(raw);
    const names: string[] = [];
    const sources: SourceDto[] = [];
    for (const item of parsed.items) {
      enforceProjection(context, 'contacts', item);
      names.push(String(item.name ?? 'Contact'));
      if (typeof item.id === 'string') {
        sources.push({ ref: `contact:${item.id.slice(0, 8)}`, type: 'structured', recordOrDocumentId: item.id });
      }
    }
    const facts: FactDto[] = parsed.items.length > 0
      ? [{ label: 'Active Contacts Returned', value: String(parsed.items.length), unit: 'count', period: periodLabel, sourceRef: 'tool:get_contact_operations' }]
      : [];
    return {
      tool,
      rowCount: parsed.items.length,
      facts,
      sources,
      evidenceSummary: `Contacts(${parsed.items.length}): ${names.join(', ')}`,
      memoryIds: [],
    };
  }

  if (tool === 'search_documents') {
    const embedRes = await callEmbeddingWithBudget(
      {
        businessId: context.businessId,
        actorUserId: context.userId,
        operation: 'memory_embed',
        idempotencyKey,
        maxMicrousd: 10000n,
      },
      { input: question },
      provider
    );
    const vecLiteral = embedRes.response.embedding.length > 0 ? formatVectorLiteral(embedRes.response.embedding) : null;
    const raw = await session.rpc('search_documents', {
      p_business_id: context.businessId,
      p_query: question.slice(0, 2000),
      p_query_embedding: vecLiteral,
      p_limit: 8,
    });
    const rows = documentSearchRowSchema.parse(raw);
    const sources: SourceDto[] = rows.map((r) => ({
      ref: `doc:${r.documentId.slice(0, 8)}#c${r.ordinal}`,
      type: 'document',
      recordOrDocumentId: r.documentId,
      pageOrSection: r.pageNumber ? `page ${r.pageNumber} (${r.documentTitle})` : r.documentTitle,
    }));
    const documentIds = Array.from(new Set(rows.map((r) => r.documentId)));
    const summaryLines = rows.map(
      (r) => `[doc:${r.documentId.slice(0, 8)}#c${r.ordinal}|${r.documentTitle}] ${r.content}`
    );
    return {
      tool,
      rowCount: rows.length,
      facts: [],
      sources,
      evidenceSummary: summaryLines.length > 0 ? `Documents(${rows.length} chunks):\n${summaryLines.join('\n')}` : 'Documents: 0 matches',
      memoryIds: [],
      documentIds,
    };
  }

  // search_memory: hybrid vector + PostgreSQL FTS retrieval
  const embedRes = await callEmbeddingWithBudget(
    {
      businessId: context.businessId,
      actorUserId: context.userId,
      operation: 'memory_embed',
      idempotencyKey,
      maxMicrousd: 10000n,
    },
    { input: question },
    provider
  );
  const vecLiteral = embedRes.response.embedding.length > 0 ? formatVectorLiteral(embedRes.response.embedding) : null;
  const raw = await session.rpc('search_memory_items', {
    p_business_id: context.businessId,
    p_query: question.slice(0, 2000),
    p_query_embedding: vecLiteral,
    p_category: null,
    p_limit: 8,
  });
  const rows = memorySearchRowSchema.parse(raw);
  const sources: SourceDto[] = rows.map((r) => ({
    ref: `memory:${r.id.slice(0, 8)}`,
    type: 'memory',
    recordOrDocumentId: r.id,
    pageOrSection: `${r.scope}/${r.category}`,
  }));
  const memoryIds = rows.map((r) => r.id);
  const summaryLines = rows.map((r) => `[${r.id.slice(0, 8)}|${r.scope}|${r.provenance}] ${r.content}`);
  return {
    tool,
    rowCount: rows.length,
    facts: [],
    sources,
    evidenceSummary: summaryLines.length > 0 ? `Memories(${rows.length}):\n${summaryLines.join('\n')}` : 'Memories: 0 matches',
    memoryIds,
  };
}
