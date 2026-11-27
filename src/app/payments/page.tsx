'use client';

import * as React from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { formatInr, sumMoney } from '../../lib/money';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { Card } from '../../components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { CreditCard, RotateCcw, AlertCircle } from 'lucide-react';
import type { Invoice } from '../invoices/page';

export interface Payment {
  id: string;
  businessId: string;
  invoiceId: string;
  amount: string;
  method: 'cash' | 'bank' | 'card' | 'other';
  reference?: string | null;
  kind: 'payment' | 'reversal';
  reversesId?: string | null;
  receivedAt: string;
  createdAt: string;
}

export default function PaymentsPage() {
  const { businessId, hasModule } = useWorkspace();
  const { isAdmin } = useRole();

  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Reversal state
  const [reversePayment, setReversePayment] = React.useState<Payment | null>(null);
  const [reverseReason, setReverseReason] = React.useState('');
  const [reverseError, setReverseError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const fetchPayments = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [payRes, invRes] = await Promise.all([
      bizpilotFetch<{ items: Payment[] }>(`businesses/${businessId}/payments`, { method: 'GET' }),
      bizpilotFetch<{ items: Invoice[] }>(`businesses/${businessId}/invoices`, { method: 'GET' }),
    ]);

    if (payRes.ok) {
      const items = (payRes.items ?? payRes.data?.items ?? []) as Payment[];
      setPayments(items);
    } else {
      setError(payRes.error?.message || 'Failed to load payments');
    }

    if (invRes.ok) {
      setInvoices((invRes.items ?? invRes.data?.items ?? []) as Invoice[]);
    }

    setLoading(false);
  }, [businessId]);

  React.useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const handleReverse = async () => {
    if (!businessId || !reversePayment) return;
    if (!reverseReason.trim()) {
      setReverseError('A reason is required to reverse a payment.');
      return;
    }

    setSubmitting(true);
    setReverseError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/payments/${reversePayment.id}/reverse`, {
      method: 'POST',
      body: {
        reason: reverseReason.trim(),
        confirmationToken: reversePayment.id,
      },
    });

    if (!res.ok) {
      setReverseError(res.error?.message || 'Failed to reverse payment');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setReversePayment(null);
    setReverseReason('');
    setReverseError(null);
    await fetchPayments();
  };

  const directPayments = payments.filter((p) => p.kind === 'payment');
  const totalCollected = sumMoney(directPayments.map((p) => p.amount));

  if (!businessId) {
    return (
      <EmptyState
        icon={CreditCard}
        title="No Workspace Selected"
        description="Select or create a business workspace to view payment collections."
      />
    );
  }

  if (!hasModule('service')) {
    return (
      <EmptyState
        icon={CreditCard}
        title="Service Module Disabled"
        description="The Service module is not enabled for this workspace. Enable Service in Settings to view payments."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Payment Collections</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Audit ledger of client payments received and append-only reversals.
        </p>
      </div>

      {/* KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Total Inward Collections</p>
          <p className="text-2xl font-bold font-mono mt-1 text-emerald-600">
            {formatInr(totalCollected)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{directPayments.length} recorded payments</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Payment Reversals</p>
          <p className="text-2xl font-bold font-mono mt-1 text-muted-foreground">
            {payments.filter((p) => p.kind === 'reversal').length}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Compensating entries</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Integrity Model</p>
          <p className="text-xl font-bold mt-1 text-primary">Append-Only</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Zero destructive deletes</p>
        </Card>
      </div>

      {/* Payments Table */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : payments.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No payments recorded"
          description="Inward payments recorded against invoices will appear here."
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received Date</TableHead>
                <TableHead>Invoice #</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference / UTR</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead className="text-right">Amount (₹)</TableHead>
                {isAdmin && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => {
                const invoice = invoices.find((inv) => inv.id === p.invoiceId);
                const invNum = invoice?.invoiceNumber || (p.invoiceId ? p.invoiceId.slice(0, 8) : '—');

                return (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {new Date(p.receivedAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="font-mono font-medium">
                      #{invNum}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] uppercase font-mono">
                        {p.method}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {p.reference || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={p.kind === 'payment' ? 'success' : 'destructive'}
                        className="text-[10px] capitalize"
                      >
                        {p.kind}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium">
                      {p.kind === 'reversal' ? `-${formatInr(p.amount)}` : formatInr(p.amount)}
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right">
                        {p.kind === 'payment' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setReversePayment(p);
                              setReverseReason('');
                            }}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            title="Reverse payment"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Reverse Payment Modal */}
      <Dialog
        open={Boolean(reversePayment)}
        onOpenChange={(open) => {
          if (!open) {
            setReversePayment(null);
            setReverseError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setReversePayment(null);
            setReverseError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Reverse Payment</DialogTitle>
            <DialogDescription>
              Are you sure you want to reverse this payment of <strong>{reversePayment ? formatInr(reversePayment.amount) : ''}</strong>?
              This creates an append-only compensating reversal record and restores the invoice's outstanding balance.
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
              placeholder="e.g. Bounced cheque, bank chargeback, customer error"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setReversePayment(null); setReverseError(null); }} disabled={submitting}>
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
