'use client';

import * as React from 'react';
import {
  Brain,
  Plus,
  Search,
  CheckCircle2,
  RefreshCw,
  Trash2,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { EmptyState } from '../../components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/dialog';

type MemoryStatus = 'pending_confirmation' | 'active' | 'superseded' | 'expired';
type MemoryScope = 'business' | 'user';
type MemoryCategory = 'preference' | 'terminology' | 'decision' | 'workflow_note';

interface MemoryItem {
  id: string;
  businessId: string;
  scope: MemoryScope;
  ownerUserId: string | null;
  category: MemoryCategory;
  provenance: string;
  status: MemoryStatus;
  content: string;
  normalizedKey: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const STATUS_BADGE: Record<MemoryStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  active: 'default',
  pending_confirmation: 'secondary',
  superseded: 'outline',
  expired: 'destructive',
};

export default function MemoryPage() {
  const { businessId, currentWorkspace, hasModule, loading: workspaceLoading } = useWorkspace();
  const { isAdmin } = useRole();
  const aiEnabled = hasModule('ai');

  const [memories, setMemories] = React.useState<MemoryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<string>('all');
  const [scopeFilter, setScopeFilter] = React.useState<string>('all');

  // Create modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newScope, setNewScope] = React.useState<MemoryScope>('user');
  const [newCategory, setNewCategory] = React.useState<MemoryCategory>('workflow_note');
  const [newContent, setNewContent] = React.useState('');
  const [newKey, setNewKey] = React.useState('');
  const [submittingCreate, setSubmittingCreate] = React.useState(false);

  // Supersede modal
  const [supersedeTarget, setSupersedeTarget] = React.useState<MemoryItem | null>(null);
  const [supersedeContent, setSupersedeContent] = React.useState('');
  const [submittingSupersede, setSubmittingSupersede] = React.useState(false);

  // Forget/Delete modal
  const [deleteTarget, setDeleteTarget] = React.useState<MemoryItem | null>(null);
  const [submittingDelete, setSubmittingDelete] = React.useState(false);

  const [busyId, setBusyId] = React.useState<string | null>(null);

  const fetchMemories = React.useCallback(async () => {
    if (!businessId || !aiEnabled) {
      setMemories([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ limit: '50' });
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (scopeFilter !== 'all') params.set('scope', scopeFilter);

    const res = await bizpilotFetch<{ items: MemoryItem[] }>(
      `businesses/${businessId}/memories?${params.toString()}`
    );
    if (res.ok) {
      setMemories((res.items ?? res.data?.items ?? []) as MemoryItem[]);
    } else {
      setError(res.error?.message || 'Failed to load memories.');
    }
    setLoading(false);
  }, [businessId, aiEnabled, searchQuery, statusFilter, scopeFilter]);

  React.useEffect(() => {
    fetchMemories();
  }, [fetchMemories]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !newContent.trim()) return;
    setSubmittingCreate(true);
    setError(null);
    setFeedback(null);

    const res = await bizpilotFetch<MemoryItem>(`businesses/${businessId}/memories`, {
      method: 'POST',
      body: {
        scope: isAdmin ? newScope : 'user',
        category: newCategory,
        content: newContent.trim(),
        ...(newKey.trim() ? { normalizedKey: newKey.trim() } : {}),
      },
    });

    if (res.ok) {
      setCreateOpen(false);
      setNewContent('');
      setNewKey('');
      setFeedback('Memory saved.');
      await fetchMemories();
    } else {
      setError(
        res.error?.message === 'SENSITIVE_MEMORY_REJECTED'
          ? 'Memory rejected: secrets, passwords, or payment credentials cannot be stored.'
          : res.error?.message || 'Failed to create memory.'
      );
    }
    setSubmittingCreate(false);
  };

  const handleConfirm = async (item: MemoryItem) => {
    if (!businessId) return;
    setBusyId(item.id);
    setError(null);
    setFeedback(null);

    const res = await bizpilotFetch<MemoryItem>(
      `businesses/${businessId}/memories/${item.id}/confirm`,
      {
        method: 'POST',
        body: { expectedVersion: item.version },
      }
    );
    if (res.ok) {
      setFeedback('Pending memory confirmed and activated.');
      await fetchMemories();
    } else {
      setError(res.error?.message || 'Failed to confirm memory.');
    }
    setBusyId(null);
  };

  const handleSupersede = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !supersedeTarget || !supersedeContent.trim()) return;
    setSubmittingSupersede(true);
    setError(null);
    setFeedback(null);

    const res = await bizpilotFetch(
      `businesses/${businessId}/memories/${supersedeTarget.id}/supersede`,
      {
        method: 'POST',
        body: {
          expectedVersion: supersedeTarget.version,
          content: supersedeContent.trim(),
          ...(supersedeTarget.normalizedKey ? { normalizedKey: supersedeTarget.normalizedKey } : {}),
        },
      }
    );

    if (res.ok) {
      setSupersedeTarget(null);
      setSupersedeContent('');
      setFeedback('Memory superseded with updated version.');
      await fetchMemories();
    } else {
      setError(
        res.error?.message === 'SENSITIVE_MEMORY_REJECTED'
          ? 'Updated content rejected: sensitive credentials are not permitted.'
          : res.error?.message || 'Failed to supersede memory.'
      );
    }
    setSubmittingSupersede(false);
  };

  const handleForget = async () => {
    if (!businessId || !deleteTarget) return;
    setSubmittingDelete(true);
    setError(null);
    setFeedback(null);

    const res = await bizpilotFetch(`businesses/${businessId}/memories/${deleteTarget.id}`, {
      method: 'DELETE',
    });

    if (res.ok) {
      setDeleteTarget(null);
      setFeedback('Memory forgotten and removed from retrieval.');
      await fetchMemories();
    } else {
      setError(res.error?.message || 'Failed to forget memory.');
    }
    setSubmittingDelete(false);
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
        icon={Brain}
        title="No active business workspace"
        description="Select a business workspace to view and manage confirmed memories."
      />
    );
  }

  if (!aiEnabled) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Memory module is disabled"
        description="An Owner must enable the AI module in Settings & Modules before managing memories."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Memory Lifecycle</h1>
          <p className="text-sm text-muted-foreground">
            Confirm, supersede, search, and forget explicit business and personal workflow memories.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchMemories}>
            <RotateCcw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            Add Memory
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_160px] gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <label htmlFor="memory-search" className="sr-only">
            Search memories
          </label>
          <Input
            id="memory-search"
            placeholder="Search memory content..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        <div>
          <label htmlFor="memory-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="memory-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="pending_confirmation">Pending confirmation</option>
            <option value="active">Active</option>
            <option value="superseded">Superseded</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        <div>
          <label htmlFor="memory-scope-filter" className="sr-only">
            Filter by scope
          </label>
          <select
            id="memory-scope-filter"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All scopes</option>
            <option value="business">Business</option>
            <option value="user">User</option>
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
          <Button variant="outline" size="sm" onClick={fetchMemories}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-24 rounded-xl border bg-muted/30 animate-pulse" />
        </div>
      ) : memories.length === 0 ? (
        <EmptyState
          icon={Brain}
          title="No memories match these filters"
          description="Create an explicit memory or adjust your search and status filters."
          actionLabel="Add Memory"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {memories.map((item) => {
            const canMutate = item.scope === 'user' || isAdmin;
            const isBusy = busyId === item.id;

            return (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={STATUS_BADGE[item.status]}>{item.status}</Badge>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {item.scope}
                    </Badge>
                    <Badge variant="secondary" className="text-[11px]">
                      {item.category}
                    </Badge>
                    {item.normalizedKey && (
                      <span className="text-xs font-mono text-muted-foreground">
                        key: {item.normalizedKey}
                      </span>
                    )}
                    <span className="text-xs font-mono text-muted-foreground">v{item.version}</span>
                  </div>

                  <p className="text-sm leading-relaxed">{item.content}</p>

                  <div className="text-xs text-muted-foreground font-mono">
                    Provenance: {item.provenance} · Updated {new Date(item.updatedAt).toLocaleString()}
                  </div>
                </div>

                {canMutate && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.status === 'pending_confirmation' && (
                      <Button
                        size="sm"
                        variant="default"
                        disabled={isBusy}
                        onClick={() => handleConfirm(item)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                        Confirm
                      </Button>
                    )}

                    {item.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => {
                          setSupersedeTarget(item);
                          setSupersedeContent(item.content);
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5 mr-1" />
                        Supersede
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Forget
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Memory Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onClose={() => setCreateOpen(false)}>
          <DialogHeader>
            <DialogTitle>Add Explicit Memory</DialogTitle>
            <DialogDescription>
              Store a durable preference, terminology note, or decision. Secrets and credentials are automatically blocked.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 mt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="create-memory-scope" className="text-xs font-medium">
                  Scope
                </label>
                <select
                  id="create-memory-scope"
                  value={isAdmin ? newScope : 'user'}
                  onChange={(e) => setNewScope(e.target.value as MemoryScope)}
                  disabled={!isAdmin}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="user">User (Private)</option>
                  {isAdmin && <option value="business">Business (Shared)</option>}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="create-memory-category" className="text-xs font-medium">
                  Category
                </label>
                <select
                  id="create-memory-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="workflow_note">Workflow Note</option>
                  <option value="preference">Preference</option>
                  <option value="terminology">Terminology</option>
                  <option value="decision">Decision</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-memory-key" className="text-xs font-medium">
                Normalized Key (optional)
              </label>
              <Input
                id="create-memory-key"
                placeholder="e.g., invoice_payment_terms"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                maxLength={200}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-memory-content" className="text-xs font-medium">
                Memory Content
              </label>
              <textarea
                id="create-memory-content"
                rows={4}
                required
                maxLength={4000}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="e.g., Standard B2B invoice terms are Net 15 days."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingCreate || !newContent.trim()}>
                {submittingCreate ? 'Saving...' : 'Save Memory'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supersede Memory Dialog */}
      <Dialog open={Boolean(supersedeTarget)} onOpenChange={(open) => !open && setSupersedeTarget(null)}>
        <DialogContent onClose={() => setSupersedeTarget(null)}>
          <DialogHeader>
            <DialogTitle>Supersede Active Memory</DialogTitle>
            <DialogDescription>
              The existing record (v{supersedeTarget?.version}) will be marked superseded and replaced by this new active memory.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSupersede} className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <label htmlFor="supersede-memory-content" className="text-xs font-medium">
                Updated Memory Content
              </label>
              <textarea
                id="supersede-memory-content"
                rows={4}
                required
                maxLength={4000}
                value={supersedeContent}
                onChange={(e) => setSupersedeContent(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSupersedeTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingSupersede || !supersedeContent.trim()}>
                {submittingSupersede ? 'Superseding...' : 'Confirm Supersede'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Forget / Tombstone Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent onClose={() => setDeleteTarget(null)}>
          <DialogHeader>
            <DialogTitle>Forget Memory</DialogTitle>
            <DialogDescription>
              This immediately excludes the memory from assistant retrieval and marks it forgotten.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-md border bg-muted/40 p-3 text-sm my-2">
            {deleteTarget?.content}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={submittingDelete}
              onClick={handleForget}
            >
              {submittingDelete ? 'Forgetting...' : 'Forget Memory'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
