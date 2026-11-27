'use client';

import * as React from 'react';
import {
  Bell,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ShieldAlert,
  FileText,
  Package,
  Cpu,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { EmptyState } from '../../components/ui/empty-state';

type AttentionStatus = 'open' | 'dismissed' | 'resolved';
type AttentionSourceType = 'invoice' | 'product' | 'ai_budget' | 'document';

interface AttentionItem {
  id: string;
  businessId: string;
  sourceType: AttentionSourceType;
  sourceId: string;
  kind: string;
  title: string;
  dataRef?: Record<string, unknown> | null;
  status: AttentionStatus;
  version: number;
  createdAt: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

const STATUS_BADGE: Record<AttentionStatus, 'default' | 'secondary' | 'outline'> = {
  open: 'default',
  resolved: 'secondary',
  dismissed: 'outline',
};

export default function AttentionPage() {
  const { businessId, currentWorkspace, loading: workspaceLoading } = useWorkspace();
  const { isAdmin, isMember } = useRole();

  const [items, setItems] = React.useState<AttentionItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [statusFilter, setStatusFilter] = React.useState<string>('all');
  const [sourceFilter, setSourceFilter] = React.useState<string>('all');

  const fetchAttention = React.useCallback(async () => {
    if (!businessId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ limit: '50' });
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (sourceFilter !== 'all') params.set('sourceType', sourceFilter);

    const res = await bizpilotFetch<{ items: AttentionItem[] }>(
      `businesses/${businessId}/attention?${params.toString()}`
    );
    if (res.ok) {
      setItems((res.items ?? res.data?.items ?? []) as AttentionItem[]);
    } else {
      setError(res.error?.message || 'Failed to load attention queue.');
    }
    setLoading(false);
  }, [businessId, statusFilter, sourceFilter]);

  React.useEffect(() => {
    fetchAttention();
  }, [fetchAttention]);

  const handleAction = async (item: AttentionItem, action: 'dismiss' | 'resolve') => {
    if (!businessId || !isAdmin) return;
    setBusyId(item.id);
    setError(null);
    setFeedback(null);

    const res = await bizpilotFetch<AttentionItem>(
      `businesses/${businessId}/attention/${item.id}/${action}`,
      {
        method: 'POST',
        body: { expectedVersion: item.version },
      }
    );
    if (res.ok) {
      setFeedback(`Attention item marked ${action === 'dismiss' ? 'dismissed' : 'resolved'}.`);
      await fetchAttention();
    } else {
      setError(
        res.error?.code === 'CONFLICT'
          ? 'This attention item was updated elsewhere. Refreshed list is recommended.'
          : res.error?.message || `Failed to ${action} attention item.`
      );
    }
    setBusyId(null);
  };

  if (workspaceLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 rounded bg-muted animate-pulse" />
        <div className="h-64 rounded-xl border bg-muted/30 animate-pulse" />
      </div>
    );
  }

  if (!businessId || !currentWorkspace) {
    return (
      <EmptyState
        icon={Bell}
        title="No active business workspace"
        description="Select a business workspace to review operational attention items."
      />
    );
  }

  const openCount = items.filter((i) => i.status === 'open').length;
  const resolvedCount = items.filter((i) => i.status === 'resolved').length;
  const dismissedCount = items.filter((i) => i.status === 'dismissed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attention Queue</h1>
          <p className="text-sm text-muted-foreground">
            Operational alerts for {currentWorkspace.name} (low stock, overdue invoices, AI budget thresholds, and documents).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isMember && (
            <Badge variant="outline" className="text-xs">
              Read-only Member View
            </Badge>
          )}
          <Button variant="outline" size="sm" onClick={fetchAttention}>
            <RotateCcw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground uppercase tracking-wider">Open Alerts</div>
          <div className="text-2xl font-bold font-mono mt-1">{openCount}</div>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground uppercase tracking-wider">Resolved</div>
          <div className="text-2xl font-bold font-mono mt-1">{resolvedCount}</div>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground uppercase tracking-wider">Dismissed</div>
          <div className="text-2xl font-bold font-mono mt-1">{dismissedCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
        <div>
          <label htmlFor="attention-status-filter" className="text-xs font-medium block mb-1">
            Status
          </label>
          <select
            id="attention-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>

        <div>
          <label htmlFor="attention-source-filter" className="text-xs font-medium block mb-1">
            Source Type
          </label>
          <select
            id="attention-source-filter"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All sources</option>
            <option value="product">Product / Stock</option>
            <option value="document">Document</option>
            {isAdmin && <option value="invoice">Invoice</option>}
            {isAdmin && <option value="ai_budget">AI Budget</option>}
          </select>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={fetchAttention}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-24 rounded-xl border bg-muted/30 animate-pulse" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No attention items found"
          description="Operational alerts appear here when stock drops below threshold, invoices become overdue, or AI budget thresholds trigger."
        />
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {items.map((item) => {
            const isBusy = busyId === item.id;
            const SourceIcon =
              item.sourceType === 'product'
                ? Package
                : item.sourceType === 'ai_budget'
                  ? Cpu
                  : item.sourceType === 'document'
                    ? FileText
                    : ShieldAlert;

            return (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SourceIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="font-semibold text-sm">{item.title}</span>
                    <Badge variant={STATUS_BADGE[item.status]}>{item.status}</Badge>
                    {item.kind && <Badge variant="secondary">{item.kind}</Badge>}
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {item.sourceType}
                    </Badge>
                    <span className="text-xs font-mono text-muted-foreground">v{item.version}</span>
                  </div>

                  {item.dataRef && Object.keys(item.dataRef).length > 0 && (
                    <p className="text-xs font-mono text-muted-foreground">
                      {Object.entries(item.dataRef)
                        .map(([k, v]) => `${k}: ${String(v)}`)
                        .join(' · ')}
                    </p>
                  )}

                  <div className="text-xs text-muted-foreground font-mono">
                    Created {new Date(item.createdAt).toLocaleString()}
                  </div>
                </div>

                {isAdmin && item.status === 'open' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="default"
                      disabled={isBusy}
                      onClick={() => handleAction(item, 'resolve')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => handleAction(item, 'dismiss')}
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1" />
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
