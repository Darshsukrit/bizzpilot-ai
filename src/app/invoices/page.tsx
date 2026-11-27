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
import { FileText, Plus, CreditCard, CheckCircle, Ban, Eye, Trash2, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Contact } from '../contacts/page';
import type { Service } from '../services/page';

export interface InvoiceItemRow {
  id?: string;
  serviceId?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  lineTotal?: string;
}

export interface Invoice {
  id: string;
  businessId: string;
  clientId: string;
  clientSnapshot?: Record<string, unknown> | null;
  invoiceNumber?: string | null;
  dueDate: string;
  issuedAt?: string | null;
  voidedAt?: string | null;
  currency: string;
  notes?: string | null;
  subtotal: string;
  discount: string;
  total: string;
  paid: string;
  outstanding: string;
  status: 'draft' | 'issued' | 'partially_paid' | 'paid' | 'voided';
  version: number;
  items: InvoiceItemRow[];
  createdAt: string;
  updatedAt: string;
}

export default function InvoicesPage() {
  const { businessId, hasModule } = useWorkspace();
  const { isAdmin } = useRole();

  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [services, setServices] = React.useState<Service[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<string>('all');
  const [error, setError] = React.useState<string | null>(null);

  // Modals state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingDraft, setEditingDraft] = React.useState<Invoice | null>(null);
  const [selectedInvoice, setSelectedInvoice] = React.useState<Invoice | null>(null);
  const [paymentOpen, setPaymentOpen] = React.useState(false);
  const [voidOpen, setVoidOpen] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [payError, setPayError] = React.useState<string | null>(null);
  const [voidError, setVoidError] = React.useState<string | null>(null);

  // Invoice Draft Builder State
  const [formClientId, setFormClientId] = React.useState('');
  const [formDueDate, setFormDueDate] = React.useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [formNotes, setFormNotes] = React.useState('');
  const [formItems, setFormItems] = React.useState<InvoiceItemRow[]>([
    { description: '', quantity: '1.000', unitPrice: '0.00', discount: '0.00' },
  ]);

  // Payment Recording State
  const [payAmount, setPayAmount] = React.useState('');
  const [payMethod, setPayMethod] = React.useState<'bank' | 'cash' | 'card' | 'other'>('bank');
  const [payReference, setPayReference] = React.useState('');

  const fetchInvoices = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status', statusFilter);

    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await bizpilotFetch<{ items: Invoice[] }>(`businesses/${businessId}/invoices${query}`, {
      method: 'GET',
    });

    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as Invoice[];
      setInvoices(items);
    } else {
      setError(res.error?.message || 'Failed to load invoices');
    }
    setLoading(false);
  }, [businessId, statusFilter]);

  // Pre-load contacts & services for draft builder (reset on workspace switch)
  React.useEffect(() => {
    setInvoices([]);
    setContacts([]);
    setServices([]);
    setSelectedInvoice(null);
    setCreateOpen(false);
    setPaymentOpen(false);
    setVoidOpen(false);
    setFormError(null);
    setActionError(null);
    setPayError(null);
    setVoidError(null);
    if (!businessId) return;
    bizpilotFetch<{ items: Contact[] }>(`businesses/${businessId}/contacts`, { method: 'GET' }).then((r) => {
      if (r.ok) setContacts((r.items ?? r.data?.items ?? []) as Contact[]);
    });
    bizpilotFetch<{ items: Service[] }>(`businesses/${businessId}/services`, { method: 'GET' }).then((r) => {
      if (r.ok) setServices((r.items ?? r.data?.items ?? []) as Service[]);
    });
  }, [businessId]);

  React.useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const openCreateModal = () => {
    setEditingDraft(null);
    setFormClientId(contacts[0]?.id || '');
    setFormDueDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setFormNotes('');
    setFormItems([{ description: '', quantity: '1.000', unitPrice: '0.00', discount: '0.00' }]);
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditDraftModal = (inv: Invoice) => {
    setEditingDraft(inv);
    setFormClientId(inv.clientId);
    setFormDueDate(inv.dueDate);
    setFormNotes(inv.notes || '');
    setFormItems(
      inv.items && inv.items.length > 0
        ? inv.items.map((it) => ({
            serviceId: it.serviceId,
            description: it.description,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            discount: it.discount || '0.00',
          }))
        : [{ description: '', quantity: '1.000', unitPrice: '0.00', discount: '0.00' }]
    );
    setFormError(null);
    setCreateOpen(true);
  };

  const handleServiceSelect = (index: number, serviceId: string) => {
    const s = services.find((item) => item.id === serviceId);
    if (!s) return;
    const updated = [...formItems];
    updated[index] = {
      ...updated[index]!,
      serviceId: s.id,
      description: s.name + (s.description ? ` - ${s.description}` : ''),
      unitPrice: s.unitPrice,
    };
    setFormItems(updated);
  };

  const updateItem = (index: number, field: keyof InvoiceItemRow, val: string) => {
    const updated = [...formItems];
    updated[index] = { ...updated[index]!, [field]: val };
    setFormItems(updated);
  };

  const addItem = () => {
    setFormItems([...formItems, { description: '', quantity: '1.000', unitPrice: '0.00', discount: '0.00' }]);
  };

  const removeItem = (index: number) => {
    if (formItems.length > 1) {
      setFormItems(formItems.filter((_, i) => i !== index));
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;

    if (!formClientId) {
      setFormError('Please select a client.');
      return;
    }

    const qtyPattern = /^(0|[1-9][0-9]{0,4})(\.[0-9]{1,3})?$/;
    for (let i = 0; i < formItems.length; i++) {
      const item = formItems[i]!;
      if (!item.description.trim()) {
        setFormError(`Line item ${i + 1} requires a description.`);
        return;
      }
      if (!qtyPattern.test(item.quantity) || parseFloat(item.quantity) <= 0) {
        setFormError(`Line item ${i + 1} requires a valid positive quantity (up to 3 decimal places, e.g. 1.5).`);
        return;
      }
      if (!item.unitPrice || item.unitPrice === '0.00') {
        setFormError(`Line item ${i + 1} requires a valid unit price.`);
        return;
      }
    }

    setSubmitting(true);
    setFormError(null);

    const endpoint = editingDraft
      ? `businesses/${businessId}/invoices/${editingDraft.id}`
      : `businesses/${businessId}/invoices`;
    const res = await bizpilotFetch(endpoint, {
      method: editingDraft ? 'PATCH' : 'POST',
      body: {
        ...(editingDraft ? { expectedVersion: editingDraft.version } : {}),
        clientId: formClientId,
        dueDate: formDueDate,
        notes: formNotes.trim() ? formNotes.trim() : undefined,
        items: formItems.map((item) => ({
          serviceId: item.serviceId || undefined,
          description: item.description.trim(),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: item.discount || '0.00',
        })),
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || (editingDraft ? 'Failed to update invoice draft' : 'Failed to create invoice draft'));
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setCreateOpen(false);
    setEditingDraft(null);
    await fetchInvoices();
  };

  const handleIssueInvoice = async (inv: Invoice) => {
    if (!businessId) return;
    setSubmitting(true);
    setActionError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/invoices/${inv.id}/issue`, {
      method: 'POST',
      body: {
        expectedVersion: inv.version,
      },
    });

    if (!res.ok) {
      setActionError(res.error?.message || 'Failed to issue invoice');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setActionError(null);
    setSelectedInvoice(null);
    await fetchInvoices();
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !selectedInvoice) return;

    if (!payAmount || payAmount === '0.00' || parseFloat(payAmount) <= 0) {
      setPayError('Please enter a valid payment amount greater than zero.');
      return;
    }

    setSubmitting(true);
    setPayError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/invoices/${selectedInvoice.id}/payments`, {
      method: 'POST',
      body: {
        amount: payAmount,
        method: payMethod,
        reference: payReference.trim() ? payReference.trim() : undefined,
      },
    });

    if (!res.ok) {
      setPayError(res.error?.message || 'Failed to record payment');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setPaymentOpen(false);
    setPayError(null);
    setSelectedInvoice(null);
    await fetchInvoices();
  };

  const handleVoidInvoice = async () => {
    if (!businessId || !selectedInvoice) return;
    if (!voidReason.trim()) {
      setVoidError('A reason is required to void an invoice.');
      return;
    }

    setSubmitting(true);
    setVoidError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/invoices/${selectedInvoice.id}/void`, {
      method: 'POST',
      body: {
        reason: voidReason.trim(),
        confirmationToken: selectedInvoice.id,
      },
    });

    if (!res.ok) {
      setVoidError(res.error?.message || 'Failed to void invoice');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setVoidOpen(false);
    setVoidError(null);
    setSelectedInvoice(null);
    await fetchInvoices();
  };

  // KPI Calculations
  const issuedInvoices = invoices.filter((i) => i.status !== 'draft' && i.status !== 'voided');
  const totalReceivables = sumMoney(issuedInvoices.map((i) => i.outstanding));
  const totalInvoiced = sumMoney(issuedInvoices.map((i) => i.total));
  const draftCount = invoices.filter((i) => i.status === 'draft').length;

  if (!businessId) {
    return (
      <EmptyState
        icon={FileText}
        title="No Workspace Selected"
        description="Select or create a business workspace to manage invoices."
      />
    );
  }

  if (!hasModule('service')) {
    return (
      <EmptyState
        icon={FileText}
        title="Service Module Disabled"
        description="The Service module is not enabled for this workspace. Enable Service in Settings to manage invoices."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Invoice Management</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Create milestone drafts, issue formal client invoices, and track outstanding balances.
          </p>
        </div>
        <Button onClick={openCreateModal} size="sm" className="shrink-0">
          <Plus className="h-4 w-4 mr-1.5" />
          Create Invoice Draft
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

      {/* KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Outstanding Receivables</p>
          <p className="text-2xl font-bold font-mono mt-1 text-amber-600">
            {formatInr(totalReceivables)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Pending collection from clients</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Total Invoiced (Gross)</p>
          <p className="text-2xl font-bold font-mono mt-1 text-foreground">
            {formatInr(totalInvoiced)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{issuedInvoices.length} issued invoices</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Draft Invoices</p>
          <p className="text-2xl font-bold font-mono mt-1 text-primary">{draftCount}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Unissued drafts in review</p>
        </Card>
      </div>

      {/* Filter Tabs */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-1.5">
          {(['all', 'issued', 'partially_paid', 'paid', 'draft', 'voided'] as const).map((s) => (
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
              {s.replace('_', ' ')}
            </button>
          ))}
        </CardContent>
      </Card>

      {/* Invoices Table */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No invoices found"
          description={
            statusFilter !== 'all'
              ? 'No invoices match the selected status filter.'
              : 'Create your first invoice draft to begin billing clients.'
          }
          actionLabel="Create Invoice Draft"
          onAction={openCreateModal}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice #</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total (₹)</TableHead>
                <TableHead className="text-right">Paid (₹)</TableHead>
                <TableHead className="text-right">Outstanding (₹)</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => {
                const client = contacts.find((c) => c.id === inv.clientId);
                const snapshotObj = inv.clientSnapshot as Record<string, unknown> | null;
                const clientName = client?.name || (typeof snapshotObj?.name === 'string' ? snapshotObj.name : 'Client');

                const statusVariants: Record<string, 'default' | 'secondary' | 'outline' | 'success' | 'destructive'> = {
                  draft: 'secondary',
                  issued: 'default',
                  partially_paid: 'outline',
                  paid: 'success',
                  voided: 'destructive',
                };

                return (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono font-medium text-foreground">
                      {inv.invoiceNumber || <span className="text-muted-foreground italic">Draft</span>}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {clientName}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {inv.dueDate}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariants[inv.status] || 'outline'} className="text-[10px] capitalize">
                        {inv.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium">
                      {formatInr(inv.total)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground">
                      {formatInr(inv.paid)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-amber-600">
                      {inv.status === 'voided' ? '—' : formatInr(inv.outstanding)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedInvoice(inv)}
                          className="h-8 w-8 p-0"
                          title="View Invoice"
                          aria-label="View Invoice"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>

                        {inv.status === 'draft' && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditDraftModal(inv)}
                              disabled={submitting}
                              className="h-8 px-2 text-xs"
                              title="Edit Draft"
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleIssueInvoice(inv)}
                              disabled={submitting}
                              className="h-8 px-2 text-xs text-primary hover:bg-primary/10"
                              title="Issue Invoice"
                            >
                              <CheckCircle className="h-3.5 w-3.5 mr-1" />
                              Issue
                            </Button>
                          </>
                        )}

                        {(inv.status === 'issued' || inv.status === 'partially_paid') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setPayAmount(inv.outstanding);
                              setPaymentOpen(true);
                            }}
                            className="h-8 px-2 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                            title="Record Payment"
                          >
                            <CreditCard className="h-3.5 w-3.5 mr-1" />
                            Pay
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

      {/* Invoice Detail Modal */}
      {selectedInvoice && !paymentOpen && !voidOpen && (
        <Dialog open={Boolean(selectedInvoice)} onOpenChange={(open) => !open && setSelectedInvoice(null)}>
          <DialogContent onClose={() => setSelectedInvoice(null)} className="max-w-2xl">
            <DialogHeader>
              <div className="flex items-center justify-between pr-6">
                <div>
                  <DialogTitle className="text-xl font-mono">
                    {selectedInvoice.invoiceNumber || 'Draft Invoice'}
                  </DialogTitle>
                  <DialogDescription>
                    Due on {selectedInvoice.dueDate} • Status: <span className="capitalize font-semibold">{selectedInvoice.status.replace('_', ' ')}</span>
                  </DialogDescription>
                </div>
                <Badge variant={selectedInvoice.status === 'paid' ? 'success' : 'default'} className="uppercase">
                  {selectedInvoice.status.replace('_', ' ')}
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 my-2">
              {/* Client Info */}
              <div className="rounded-lg bg-muted/40 p-3 border text-xs">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                  Client Snapshot
                </span>
                <p className="font-medium text-sm text-foreground">
                  {contacts.find((c) => c.id === selectedInvoice.clientId)?.name ||
                    (typeof (selectedInvoice.clientSnapshot as Record<string, unknown> | null)?.name === 'string'
                      ? ((selectedInvoice.clientSnapshot as Record<string, unknown>).name as string)
                      : 'Client')}
                </p>
                {selectedInvoice.notes && (
                  <p className="text-muted-foreground mt-1 italic">"{selectedInvoice.notes}"</p>
                )}
              </div>

              {/* Line Items */}
              <div className="border rounded-md overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead>Service / Description</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                      <TableHead className="text-right">Discount</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedInvoice.items?.map((it, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="text-xs font-medium">{it.description}</TableCell>
                        <TableCell className="text-right text-xs font-mono">{it.quantity}</TableCell>
                        <TableCell className="text-right text-xs font-mono">{formatInr(it.unitPrice)}</TableCell>
                        <TableCell className="text-right text-xs font-mono text-muted-foreground">{formatInr(it.discount)}</TableCell>
                        <TableCell className="text-right text-xs font-mono font-medium">{formatInr(it.lineTotal || '0.00')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Financial Totals */}
              <div className="flex justify-end pt-2">
                <div className="w-64 space-y-1 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal:</span>
                    <span className="font-mono">{formatInr(selectedInvoice.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatInr(selectedInvoice.discount)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm border-t pt-1">
                    <span>Grand Total:</span>
                    <span className="font-mono">{formatInr(selectedInvoice.total)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600 font-medium">
                    <span>Total Paid:</span>
                    <span className="font-mono">{formatInr(selectedInvoice.paid)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-amber-600 border-t pt-1">
                    <span>Balance Due:</span>
                    <span className="font-mono">{formatInr(selectedInvoice.outstanding)}</span>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="flex justify-between items-center w-full">
              <div>
                {isAdmin && selectedInvoice.status !== 'voided' && selectedInvoice.paid === '0.00' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      setVoidReason('');
                      setVoidOpen(true);
                    }}
                  >
                    <Ban className="h-4 w-4 mr-1" />
                    Void Invoice
                  </Button>
                )}
              </div>

              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setSelectedInvoice(null)}>
                  Close
                </Button>

                {selectedInvoice.status === 'draft' && (
                  <Button size="sm" onClick={() => handleIssueInvoice(selectedInvoice)} disabled={submitting}>
                    <CheckCircle className="h-4 w-4 mr-1" />
                    Issue Invoice
                  </Button>
                )}

                {(selectedInvoice.status === 'issued' || selectedInvoice.status === 'partially_paid') && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setPayAmount(selectedInvoice.outstanding);
                      setPaymentOpen(true);
                    }}
                  >
                    <CreditCard className="h-4 w-4 mr-1" />
                    Record Payment
                  </Button>
                )}
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Record Payment Dialog */}
      <Dialog
        open={paymentOpen}
        onOpenChange={(open) => {
          setPaymentOpen(open);
          if (!open) setPayError(null);
        }}
      >
        <DialogContent
          onClose={() => {
            setPaymentOpen(false);
            setPayError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              Record an inward client payment for Invoice #{selectedInvoice?.invoiceNumber}.
            </DialogDescription>
          </DialogHeader>

          {payError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {payError}
            </div>
          )}

          <form onSubmit={handleRecordPayment} className="space-y-4 my-2">
            <div className="rounded-md bg-muted/40 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Invoice Amount:</span>
                <span className="font-mono font-medium">{selectedInvoice ? formatInr(selectedInvoice.total) : ''}</span>
              </div>
              <div className="flex justify-between font-semibold text-amber-600">
                <span>Maximum Acceptable Balance:</span>
                <span className="font-mono">{selectedInvoice ? formatInr(selectedInvoice.outstanding) : ''}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Payment Amount (₹) <span className="text-destructive">*</span>
              </label>
              <MoneyInput
                value={payAmount}
                onChange={setPayAmount}
                required
                disabled={submitting}
              />
              <p className="text-[10px] text-muted-foreground">Overpayment is automatically rejected by backend invariant.</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Payment Method <span className="text-destructive">*</span>
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'cash' | 'bank' | 'card' | 'other')}
                className="w-full text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-sm focus:outline-none"
                disabled={submitting}
              >
                <option value="bank">Bank Transfer / NEFT / IMPS</option>
                <option value="cash">Cash Counter</option>
                <option value="card">Card / POS</option>
                <option value="other">Other / Cheque</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Reference / Transaction ID</label>
              <Input
                placeholder="UTR number, cheque number, or receipt ref"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setPaymentOpen(false); setPayError(null); }} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Recording...' : 'Record Payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Void Invoice Confirmation */}
      <Dialog
        open={voidOpen}
        onOpenChange={(open) => {
          setVoidOpen(open);
          if (!open) setVoidError(null);
        }}
      >
        <DialogContent
          onClose={() => {
            setVoidOpen(false);
            setVoidError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Void Invoice</DialogTitle>
            <DialogDescription>
              Are you sure you want to void Invoice #{selectedInvoice?.invoiceNumber}?
              Invoices can only be voided if zero net payments have been collected.
            </DialogDescription>
          </DialogHeader>

          {voidError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {voidError}
            </div>
          )}

          <div className="space-y-3 my-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Reason for voiding <span className="text-destructive">*</span>
            </label>
            <Input
              placeholder="e.g. Cancelled project, billing error"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setVoidOpen(false); setVoidError(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleVoidInvoice} disabled={submitting}>
              {submitting ? 'Voiding...' : 'Confirm Void'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Invoice Draft Builder Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onClose={() => setCreateOpen(false)} className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Invoice Draft</DialogTitle>
            <DialogDescription>
              Build a service invoice draft. When issued, client details and line totals are snapshot immutably.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateDraft} className="space-y-5 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Client <span className="text-destructive">*</span>
                </label>
                <select
                  value={formClientId}
                  onChange={(e) => setFormClientId(e.target.value)}
                  className="w-full text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-sm focus:outline-none"
                  required
                  disabled={submitting}
                >
                  <option value="">Select a client...</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.roles.join(', ')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Payment Due Date <span className="text-destructive">*</span>
                </label>
                <DateInput
                  value={formDueDate}
                  onChange={setFormDueDate}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Notes / Terms</label>
              <Input
                placeholder="Payment within 15 days, bank transfer details..."
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                disabled={submitting}
              />
            </div>

            {/* Line Items */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Line Items ({formItems.length})
                </label>
                <Button type="button" variant="outline" size="sm" onClick={addItem} className="h-7 text-xs">
                  <Plus className="h-3 w-3 mr-1" />
                  Add Line Item
                </Button>
              </div>

              <div className="space-y-3 border rounded-lg p-3 bg-muted/20">
                {formItems.map((item, idx) => (
                  <div key={idx} className="space-y-2 p-3 bg-background rounded-md border text-xs">
                    <div className="flex items-center justify-between pb-1">
                      <span className="font-semibold text-muted-foreground">Item #{idx + 1}</span>
                      {formItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="text-destructive hover:underline flex items-center gap-1"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Select from Services Catalog</label>
                        <select
                          value={item.serviceId || ''}
                          onChange={(e) => handleServiceSelect(idx, e.target.value)}
                          className="w-full rounded border border-input bg-background p-1.5 text-xs"
                        >
                          <option value="">Custom Service Item</option>
                          {services.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({formatInr(s.unitPrice)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Description *</label>
                        <Input
                          placeholder="Line item description"
                          value={item.description}
                          onChange={(e) => updateItem(idx, 'description', e.target.value)}
                          className="h-8 text-xs"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Quantity (max 3 dec)</label>
                        <Input
                          type="text"
                          placeholder="1.000"
                          value={item.quantity}
                          onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                          className="h-8 text-xs font-mono"
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Unit Rate (₹)</label>
                        <MoneyInput
                          value={item.unitPrice}
                          onChange={(val) => updateItem(idx, 'unitPrice', val)}
                          className="h-8 text-xs font-mono"
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Fixed Discount (₹)</label>
                        <MoneyInput
                          value={item.discount}
                          onChange={(val) => updateItem(idx, 'discount', val)}
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating Draft...' : 'Save Invoice Draft'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
