'use client';

import * as React from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { formatInr, sumMoney } from '../../lib/money';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { MoneyInput } from '../../components/ui/money-input';
import { DateInput } from '../../components/ui/date-input';
import { Badge } from '../../components/ui/badge';
import { Card, CardContent } from '../../components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { Receipt, Plus, Filter, CheckCircle, RotateCcw, AlertCircle, Edit2, ShieldAlert } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface Expense {
  id: string;
  businessId: string;
  submittedBy: string;
  amount: string;
  currency: string;
  occurredOn: string;
  category: string;
  description?: string | null;
  contactId?: string | null;
  status: 'draft' | 'posted';
  kind: 'expense' | 'reversal';
  reversesId?: string | null;
  postedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_CATEGORIES = [
  'Office Supplies',
  'Rent & Utilities',
  'Travel & Lodging',
  'Software & Subscriptions',
  'Professional Services',
  'Marketing & Advertising',
  'Maintenance & Repairs',
  'Miscellaneous',
];

export default function ExpensesPage() {
  const { businessId, user, settings } = useWorkspace();
  const { isMember, isAdmin } = useRole();

  const availableCategories = React.useMemo(() => {
    const custom = Array.isArray(settings?.preferences?.expenseCategories)
      ? (settings.preferences.expenseCategories as string[])
      : [];
    return Array.from(new Set([...DEFAULT_CATEGORIES, ...custom]));
  }, [settings]);

  const [expenses, setExpenses] = React.useState<Expense[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'draft' | 'posted'>('all');
  const [categoryFilter, setCategoryFilter] = React.useState('all');
  const [error, setError] = React.useState<string | null>(null);

  // Modal states
  const [recordOpen, setRecordOpen] = React.useState(false);
  const [editExpense, setEditExpense] = React.useState<Expense | null>(null);
  const [reverseExpense, setReverseExpense] = React.useState<Expense | null>(null);
  const [reverseReason, setReverseReason] = React.useState('');
  const [reverseError, setReverseError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Form states
  const [formAmount, setFormAmount] = React.useState('');
  const [formCategory, setFormCategory] = React.useState(DEFAULT_CATEGORIES[0]);
  const [formCustomCategory, setFormCustomCategory] = React.useState('');
  const [formOccurredOn, setFormOccurredOn] = React.useState(new Date().toISOString().slice(0, 10));
  const [formDescription, setFormDescription] = React.useState('');
  const [formIsDraft, setFormIsDraft] = React.useState(false);

  const fetchExpenses = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (categoryFilter !== 'all') params.set('category', categoryFilter);

    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await bizpilotFetch<{ items: Expense[] }>(`businesses/${businessId}/expenses${query}`, {
      method: 'GET',
    });

    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as Expense[];
      setExpenses(items);
    } else {
      setError(res.error?.message || 'Failed to load expenses');
    }
    setLoading(false);
  }, [businessId, statusFilter, categoryFilter]);

  React.useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const openRecordModal = () => {
    setFormAmount('');
    setFormCategory(DEFAULT_CATEGORIES[0]);
    setFormCustomCategory('');
    setFormOccurredOn(new Date().toISOString().slice(0, 10));
    setFormDescription('');
    setFormIsDraft(false);
    setFormError(null);
    setRecordOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditExpense(exp);
    setFormAmount(exp.amount);
    setFormCategory(DEFAULT_CATEGORIES.includes(exp.category) ? exp.category : 'Other');
    setFormCustomCategory(DEFAULT_CATEGORIES.includes(exp.category) ? '' : exp.category);
    setFormOccurredOn(exp.occurredOn);
    setFormDescription(exp.description || '');
    setFormError(null);
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;

    if (!formAmount || formAmount === '0' || formAmount === '0.00') {
      setFormError('Amount must be a positive number.');
      return;
    }

    const effectiveCategory = formCategory === 'Other' ? formCustomCategory.trim() : formCategory;
    if (!effectiveCategory) {
      setFormError('Expense category is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/expenses`, {
      method: 'POST',
      body: {
        amount: formAmount,
        category: effectiveCategory,
        occurredOn: formOccurredOn,
        description: formDescription.trim() ? formDescription.trim() : undefined,
        draft: formIsDraft,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to record expense');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setRecordOpen(false);
    await fetchExpenses();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !editExpense) return;

    const effectiveCategory = formCategory === 'Other' ? formCustomCategory.trim() : formCategory;
    if (!effectiveCategory) {
      setFormError('Expense category is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/expenses/${editExpense.id}`, {
      method: 'PATCH',
      body: {
        expectedVersion: editExpense.version,
        amount: formAmount,
        category: effectiveCategory,
        occurredOn: formOccurredOn,
        description: formDescription.trim() ? formDescription.trim() : undefined,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to update expense');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setEditExpense(null);
    await fetchExpenses();
  };

  const handlePost = async (exp: Expense) => {
    if (!businessId) return;
    setSubmitting(true);
    setActionError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/expenses/${exp.id}/post`, {
      method: 'POST',
      body: {
        expectedVersion: exp.version,
      },
    });

    if (!res.ok) {
      setActionError(res.error?.message || 'Failed to post expense');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setActionError(null);
    await fetchExpenses();
  };

  const handleReverse = async () => {
    if (!businessId || !reverseExpense) return;
    if (!reverseReason.trim()) {
      setReverseError('A reason is required to reverse an expense.');
      return;
    }

    setSubmitting(true);
    setReverseError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/expenses/${reverseExpense.id}/reverse`, {
      method: 'POST',
      body: {
        reason: reverseReason.trim(),
        confirmationToken: reverseExpense.id,
      },
    });

    if (!res.ok) {
      setReverseError(res.error?.message || 'Failed to reverse expense');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setReverseExpense(null);
    setReverseReason('');
    setReverseError(null);
    await fetchExpenses();
  };

  // Calculations using BigInt math
  const postedExpenses = expenses.filter((e) => e.status === 'posted' && e.kind === 'expense');
  const totalPostedAmount = sumMoney(postedExpenses.map((e) => e.amount));
  const draftCount = expenses.filter((e) => e.status === 'draft').length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense Management</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {isMember
              ? 'Record and view your business expense submissions.'
              : 'Track, review, approve, and manage business operating expenditures.'}
          </p>
        </div>
        <Button onClick={openRecordModal} size="sm" className="shrink-0">
          <Plus className="h-4 w-4 mr-1.5" />
          Record Expense
        </Button>
      </div>

      {/* Action error banner */}
      {actionError && (
        <div className="flex items-center justify-between rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
          <span>{actionError}</span>
          <Button variant="ghost" size="sm" onClick={() => setActionError(null)} className="h-7 text-xs">
            Dismiss
          </Button>
        </div>
      )}

      {/* Role notice for members */}
      {isMember && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 border p-3 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4 text-primary shrink-0" />
          <span>
            <strong>Member Scope:</strong> You have permission to view your own submitted expenses. Business-wide financial ledgers and corrections require Administrator or Owner privileges.
          </span>
        </div>
      )}

      {/* KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Total Posted Expenses</p>
          <p className="text-2xl font-bold font-mono mt-1 text-foreground">
            {formatInr(totalPostedAmount)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{postedExpenses.length} finalized transactions</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Pending Drafts</p>
          <p className="text-2xl font-bold font-mono mt-1 text-amber-600">{draftCount}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Awaiting posting / approval</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Currency</p>
          <p className="text-2xl font-bold font-mono mt-1 text-primary">INR (₹)</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Exact decimal precision</p>
        </Card>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            {(['all', 'posted', 'draft'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors',
                  statusFilter === s
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {s === 'all' ? 'All Status' : s}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs rounded-md border border-input bg-transparent px-2.5 py-1.5 text-foreground shadow-sm focus:outline-none"
            >
              <option value="all">All Categories</option>
              {DEFAULT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Expenses Table */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses recorded"
          description={
            statusFilter !== 'all' || categoryFilter !== 'all'
              ? 'No expenses match the selected filters.'
              : 'Capture business expenditures to track your operational burn.'
          }
          actionLabel="Record Expense"
          onAction={openRecordModal}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitter</TableHead>
                <TableHead className="text-right">Amount (₹)</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((exp) => {
                const isMyExpense = user?.id === exp.submittedBy;
                return (
                  <TableRow key={exp.id}>
                    <TableCell className="font-medium text-foreground">
                      {exp.category}
                      {exp.kind === 'reversal' && (
                        <Badge variant="destructive" className="ml-2 text-[9px] uppercase">
                          Reversal
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                      {exp.description || '—'}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {exp.occurredOn}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={exp.status === 'posted' ? 'success' : 'secondary'}
                        className="text-[10px] capitalize"
                      >
                        {exp.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {isMyExpense ? <span className="font-semibold text-primary">You</span> : 'Team Member'}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium">
                      {exp.kind === 'reversal' ? `-${formatInr(exp.amount)}` : formatInr(exp.amount)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {/* Draft actions: Edit & Post (Admin/Owner only) */}
                        {exp.status === 'draft' && isAdmin && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditModal(exp)}
                              className="h-8 w-8 p-0"
                              title="Edit draft"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handlePost(exp)}
                              disabled={submitting}
                              className="h-8 px-2 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                              title="Post expense"
                            >
                              <CheckCircle className="h-3.5 w-3.5 mr-1" />
                              Post
                            </Button>
                          </>
                        )}

                        {/* Posted actions: Reverse (Admin/Owner only) */}
                        {exp.status === 'posted' && exp.kind === 'expense' && isAdmin && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setReverseExpense(exp);
                              setReverseReason('');
                            }}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            title="Reverse expense"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Record Expense Modal */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent onClose={() => setRecordOpen(false)}>
          <DialogHeader>
            <DialogTitle>Record Business Expense</DialogTitle>
            <DialogDescription>
              Capture an operational expenditure. You can post directly or save as draft.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecord} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Amount (INR) <span className="text-destructive">*</span>
              </label>
              <MoneyInput
                value={formAmount}
                onChange={setFormAmount}
                placeholder="0.00"
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Category <span className="text-destructive">*</span>
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-sm focus:outline-none"
                disabled={submitting}
              >
                {availableCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value="Other">Custom Category...</option>
              </select>
            </div>

            {formCategory === 'Other' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Custom Category Name</label>
                <Input
                  value={formCustomCategory}
                  onChange={(e) => setFormCustomCategory(e.target.value)}
                  placeholder="e.g. Trademark Registration"
                  required
                  disabled={submitting}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Date of Occurrence <span className="text-destructive">*</span>
              </label>
              <DateInput
                value={formOccurredOn}
                onChange={setFormOccurredOn}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Description / Notes</label>
              <Input
                placeholder="Details of expense, receipt number, merchant..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="draftToggle"
                checked={formIsDraft}
                onChange={(e) => setFormIsDraft(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                disabled={submitting}
              />
              <label htmlFor="draftToggle" className="text-xs text-muted-foreground select-none cursor-pointer">
                Save as draft for review (do not finalize yet)
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Recording...' : formIsDraft ? 'Save Draft' : 'Record & Post'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Draft Modal */}
      <Dialog open={Boolean(editExpense)} onOpenChange={(open) => !open && setEditExpense(null)}>
        <DialogContent onClose={() => setEditExpense(null)}>
          <DialogHeader>
            <DialogTitle>Edit Draft Expense</DialogTitle>
            <DialogDescription>Modify amount or details before posting.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdate} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Amount (INR)</label>
              <MoneyInput
                value={formAmount}
                onChange={setFormAmount}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Category</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-sm focus:outline-none"
                disabled={submitting}
              >
                {availableCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value="Other">Custom Category...</option>
              </select>
            </div>

            {formCategory === 'Other' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Custom Category Name</label>
                <Input
                  value={formCustomCategory}
                  onChange={(e) => setFormCustomCategory(e.target.value)}
                  required
                  disabled={submitting}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Date of Occurrence</label>
              <DateInput
                value={formOccurredOn}
                onChange={setFormOccurredOn}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Description</label>
              <Input
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditExpense(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Update Draft'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reverse Expense Confirmation Modal */}
      <Dialog
        open={Boolean(reverseExpense)}
        onOpenChange={(open) => {
          if (!open) {
            setReverseExpense(null);
            setReverseError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setReverseExpense(null);
            setReverseError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Reverse Posted Expense</DialogTitle>
            <DialogDescription>
              Are you sure you want to reverse the posted expense of <strong>{reverseExpense ? formatInr(reverseExpense.amount) : ''}</strong>?
              This creates an append-only compensating reversal record without deleting historical data.
            </DialogDescription>
          </DialogHeader>

          {reverseError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {reverseError}
            </div>
          )}

          <div className="space-y-3 my-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Reason for reversal <span className="text-destructive">*</span>
            </label>
            <Input
              placeholder="e.g. Duplicate entry, incorrect vendor billing"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setReverseExpense(null); setReverseError(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleReverse} disabled={submitting}>
              {submitting ? 'Reversing...' : 'Confirm Reversal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
