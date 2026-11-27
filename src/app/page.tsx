'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  TrendingDown,
  Receipt,
  ShoppingBag,
  Package,
  FileText,
  Users,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { useRole } from '../hooks/useRole';
import { bizpilotFetch } from '../lib/api';
import { formatInr, sumMoney, subtractMoney } from '../lib/money';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { RoleBadge } from '../components/ui/role-badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../components/ui/table';

interface Sale {
  id: string;
  customerId: string | null;
  total: string;
  status: 'posted' | 'voided';
  createdAt: string;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  stockOnHand: string;
  minimumStock: string;
  unitPrice: string;
  status: string;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  clientId: string;
  clientSnapshot: { name: string };
  dueDate: string;
  total: string;
  paid: string;
  outstanding: string;
  status: 'draft' | 'issued' | 'partially_paid' | 'paid' | 'voided';
  createdAt: string;
}

interface Expense {
  id: string;
  amount: string;
  category: string;
  description: string;
  status: 'draft' | 'posted';
  occurredOn: string;
}

interface Contact {
  id: string;
  name: string;
  roles: string[];
}

export default function HomePage() {
  const { currentWorkspace, businessId, hasModule, loading: workspaceLoading } = useWorkspace();
  const { role } = useRole();

  const [loading, setLoading] = React.useState(true);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [isTruncated, setIsTruncated] = React.useState(false);
  const [sales, setSales] = React.useState<Sale[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [expenses, setExpenses] = React.useState<Expense[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);

  const fetchDashboardData = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFetchError(null);
    setIsTruncated(false);

    const errors: string[] = [];
    let truncated = false;
    const promises: Promise<unknown>[] = [];

    // Contacts
    if (hasModule('contacts')) {
      promises.push(
        bizpilotFetch<{ items: Contact[] }>(`businesses/${businessId}/contacts?limit=50`).then((res) => {
          if (res.ok) {
            const items = res.data?.items || [];
            if (items.length >= 50) truncated = true;
            setContacts(items);
          } else {
            errors.push(res.error?.message || 'Failed to load contacts');
          }
        })
      );
    }

    // Retail: Sales & Products
    if (hasModule('retail')) {
      promises.push(
        bizpilotFetch<{ items: Sale[] }>(`businesses/${businessId}/sales?limit=25`).then((res) => {
          if (res.ok) {
            const items = res.data?.items || [];
            if (items.length >= 25) truncated = true;
            setSales(items);
          } else {
            errors.push(res.error?.message || 'Failed to load sales');
          }
        })
      );
      promises.push(
        bizpilotFetch<{ items: Product[] }>(`businesses/${businessId}/products?limit=50`).then((res) => {
          if (res.ok) {
            const items = res.data?.items || [];
            if (items.length >= 50) truncated = true;
            setProducts(items);
          } else {
            errors.push(res.error?.message || 'Failed to load products');
          }
        })
      );
    }

    // Service: Invoices
    if (hasModule('service')) {
      promises.push(
        bizpilotFetch<{ items: Invoice[] }>(`businesses/${businessId}/invoices?limit=25`).then((res) => {
          if (res.ok) {
            const items = res.data?.items || [];
            if (items.length >= 25) truncated = true;
            setInvoices(items);
          } else {
            errors.push(res.error?.message || 'Failed to load invoices');
          }
        })
      );
    }

    // Expenses
    if (hasModule('expenses')) {
      promises.push(
        bizpilotFetch<{ items: Expense[] }>(`businesses/${businessId}/expenses?limit=25`).then((res) => {
          if (res.ok) {
            const items = res.data?.items || [];
            if (items.length >= 25) truncated = true;
            setExpenses(items);
          } else {
            errors.push(res.error?.message || 'Failed to load expenses');
          }
        })
      );
    }

    await Promise.allSettled(promises);
    if (errors.length > 0) setFetchError(errors[0] ?? 'Failed to load dashboard data');
    setIsTruncated(truncated);
    setLoading(false);
  }, [businessId, hasModule]);

  React.useEffect(() => {
    if (businessId) {
      fetchDashboardData();
    } else {
      setSales([]);
      setProducts([]);
      setInvoices([]);
      setExpenses([]);
      setContacts([]);
      setFetchError(null);
      setIsTruncated(false);
      setLoading(false);
    }
  }, [businessId, fetchDashboardData]);

  // Financial Metric Computations (Strict BigInt decimal strings)
  const activeRetailSales = sales.filter((s) => s.status === 'posted');
  const retailRevenue = sumMoney(activeRetailSales.map((s) => s.total));

  const serviceCollected = sumMoney(
    invoices
      .filter((i) => i.status !== 'voided')
      .map((i) => i.paid)
  );

  const totalGrossRevenue = sumMoney([retailRevenue, serviceCollected]);

  const postedExpenses = expenses.filter((e) => e.status === 'posted');
  const totalExpenses = sumMoney(postedExpenses.map((e) => e.amount));

  const netCash = subtractMoney(totalGrossRevenue, totalExpenses);

  const outstandingInvoices = invoices.filter(
    (i) => i.status === 'issued' || i.status === 'partially_paid'
  );
  const totalReceivables = sumMoney(outstandingInvoices.map((i) => i.outstanding));

  const lowStockProducts = products.filter(
    (p) => p.status === 'active' && parseInt(p.stockOnHand, 10) <= parseInt(p.minimumStock, 10)
  );

  const contactMap = React.useMemo(() => {
    const map = new Map<string, string>();
    contacts.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [contacts]);

  const hasAnyData =
    sales.length > 0 || invoices.length > 0 || expenses.length > 0 || products.length > 0;

  if (workspaceLoading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 bg-muted rounded animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-muted rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Workspace Overview Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              {currentWorkspace ? currentWorkspace.name : 'Business Dashboard'}
            </h1>
            {currentWorkspace && (
              <Badge variant="outline" className="uppercase font-mono text-xs">
                {currentWorkspace.template}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time operating position, revenue, expenditures, and action items.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground border rounded-lg px-3 py-1.5 bg-muted/20">
            <span>Role:</span>
            <RoleBadge role={role} />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDashboardData}
            disabled={loading}
            className="gap-1.5 h-8 text-xs"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Cards Ribbon (Exact Decimal Money, No Floating Point) */}
      {!workspaceLoading && !businessId ? (
        <Card className="p-8 text-center space-y-3">
          <h2 className="text-lg font-semibold">No Workspace Selected</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Create or select a business workspace to view your operating position, revenue, and action items.
          </p>
          <Link href="/workspaces/new">
            <Button size="sm">Create Business Workspace</Button>
          </Link>
        </Card>
      ) : (
        <>
          {fetchError && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{fetchError}</span>
            </div>
          )}
          {isTruncated && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>Summary figures reflect the latest 25–50 records per module. Open individual ledgers for full history.</span>
            </div>
          )}
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Gross Revenue */}
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Gross Inflow</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tracking-tight font-mono text-foreground">
            {formatInr(totalGrossRevenue)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {hasModule('retail') && hasModule('service')
              ? 'Combined POS sales & paid invoices'
              : hasModule('retail')
              ? 'Total settled POS retail sales'
              : 'Collected service invoice billing'}
          </p>
        </Card>

        {/* Operating Expenses */}
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Posted Expenses</span>
            <Receipt className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold tracking-tight font-mono text-foreground">
            {formatInr(totalExpenses)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {postedExpenses.length} posted operational expenditure records
          </p>
        </Card>

        {/* Net Cash Operating Position */}
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Position</span>
            {netCash.isNegative ? (
              <TrendingDown className="h-4 w-4 text-destructive" />
            ) : (
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            )}
          </div>
          <div
            className={`text-2xl font-bold tracking-tight font-mono ${
              netCash.isNegative ? 'text-destructive' : 'text-emerald-600'
            }`}
          >
            {netCash.isNegative ? '-' : '+'}
            {formatInr(netCash.result)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Inflow minus posted operational expenses
          </p>
        </Card>

        {/* Action Alerts (Receivables or Low Stock) */}
        {hasModule('service') ? (
          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">Receivables</span>
              <FileText className="h-4 w-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold tracking-tight font-mono text-amber-600">
              {formatInr(totalReceivables)}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {outstandingInvoices.length} outstanding client invoices
            </p>
          </Card>
        ) : (
          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">Stock Alerts</span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  lowStockProducts.length > 0 ? 'text-destructive' : 'text-muted-foreground'
                }`}
              />
            </div>
            <div
              className={`text-2xl font-bold tracking-tight ${
                lowStockProducts.length > 0 ? 'text-destructive' : 'text-foreground'
              }`}
            >
              {lowStockProducts.length}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {lowStockProducts.length > 0
                ? 'Products at or below minimum threshold'
                : 'All physical product inventory healthy'}
            </p>
          </Card>
        )}
      </div>

      {/* Quick Operations Ribbon */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-xs font-semibold uppercase text-muted-foreground mr-2">
          Quick Launch:
        </span>
        {hasModule('retail') && (
          <Link href="/sales">
            <Button size="sm" className="gap-1.5 h-8 text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              Open Retail POS
            </Button>
          </Link>
        )}
        {hasModule('service') && (
          <Link href="/invoices">
            <Button size="sm" className="gap-1.5 h-8 text-xs">
              <FileText className="h-3.5 w-3.5" />
              New Invoice
            </Button>
          </Link>
        )}
        {hasModule('expenses') && (
          <Link href="/expenses">
            <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs">
              <Receipt className="h-3.5 w-3.5" />
              Record Expense
            </Button>
          </Link>
        )}
        {hasModule('contacts') && (
          <Link href="/contacts">
            <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs">
              <Users className="h-3.5 w-3.5" />
              Add Contact
            </Button>
          </Link>
        )}
        {hasModule('retail') && (
          <Link href="/products">
            <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs">
              <Package className="h-3.5 w-3.5" />
              Product Catalog
            </Button>
          </Link>
        )}
      </div>

      {/* Empty State Onboarding Guide (When workspace is newly created) */}
      {!hasAnyData && !loading && (
        <Card className="border-primary/20 bg-primary/5 p-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                <h3 className="font-semibold text-base">Welcome to your BizPilot AI Workspace</h3>
              </div>
              <p className="text-sm text-muted-foreground max-w-xl">
                Your workspace is active and isolated under Row Level Security. Begin operations by
                populating your contacts and catalog items.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/contacts">
                <Button size="sm" className="gap-1.5 text-xs">
                  Step 1: Add Contacts
                </Button>
              </Link>
              {hasModule('retail') ? (
                <Link href="/products">
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                    Step 2: Add Products
                  </Button>
                </Link>
              ) : (
                <Link href="/services">
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                    Step 2: Add Services
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Main Operational Panels */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Retail Panel: Recent POS Sales */}
        {hasModule('retail') && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-primary" />
                  Recent Retail Sales
                </CardTitle>
                <CardDescription className="text-xs">
                  Latest POS checkout transactions
                </CardDescription>
              </div>
              <Link href="/sales">
                <Button variant="ghost" size="sm" className="gap-1 text-xs h-7 text-primary">
                  View POS <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {sales.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No retail sales recorded yet. Use the POS terminal to process transactions.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Receipt / Time</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sales.slice(0, 5).map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="text-xs font-mono">
                          #{s.id.slice(0, 8)}...
                        </TableCell>
                        <TableCell className="text-xs">
                          {s.customerId ? contactMap.get(s.customerId) || 'Client' : 'Walk-in'}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={s.status === 'posted' ? 'secondary' : 'destructive'}
                            className="text-[10px]"
                          >
                            {s.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono font-bold">
                          {formatInr(s.total)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* Service Panel: Outstanding Invoices */}
        {hasModule('service') && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Accounts Receivable Pipeline
                </CardTitle>
                <CardDescription className="text-xs">
                  Issued client invoices pending payment
                </CardDescription>
              </div>
              <Link href="/invoices">
                <Button variant="ghost" size="sm" className="gap-1 text-xs h-7 text-primary">
                  All Invoices <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {outstandingInvoices.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  All issued invoices are paid in full or no invoices created yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead className="text-right">Outstanding</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {outstandingInvoices.slice(0, 5).map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="text-xs font-mono font-semibold">
                          {inv.invoiceNumber}
                        </TableCell>
                        <TableCell className="text-xs">
                          {inv.clientSnapshot?.name || 'Client'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground font-mono">
                          {inv.dueDate}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono font-bold text-amber-600">
                          {formatInr(inv.outstanding)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* Inventory Watchlist (Retail) */}
        {hasModule('retail') && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  Low Inventory Watchlist
                </CardTitle>
                <CardDescription className="text-xs">
                  Products at or below reorder threshold
                </CardDescription>
              </div>
              <Link href="/inventory">
                <Button variant="ghost" size="sm" className="gap-1 text-xs h-7 text-primary">
                  Movements <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {lowStockProducts.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  All active merchandise inventory levels are healthy.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead className="text-right">Stock</TableHead>
                      <TableHead className="text-right">Threshold</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockProducts.slice(0, 5).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs font-medium">{p.name}</TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {p.sku}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono font-bold text-destructive">
                          {p.stockOnHand}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono text-muted-foreground">
                          {p.minimumStock}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* Recent Operational Expenses */}
        {hasModule('expenses') && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-primary" />
                  Recent Operational Expenses
                </CardTitle>
                <CardDescription className="text-xs">
                  Latest expenditure records and disbursements
                </CardDescription>
              </div>
              <Link href="/expenses">
                <Button variant="ghost" size="sm" className="gap-1 text-xs h-7 text-primary">
                  All Expenses <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {expenses.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No business expenditures recorded yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expenses.slice(0, 5).map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {e.occurredOn}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">
                            {e.category}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs truncate max-w-[120px]">
                          {e.description}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono font-bold">
                          {formatInr(e.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Security Architecture Attestation Footer */}
      <Card className="bg-muted/10 border-muted">
        <CardContent className="py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Tenant-isolated workspace • Server-enforced PostgreSQL Row Level Security (RLS)
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span>Base Currency: INR (₹)</span>
            <span>Client Math: BigInt Cents</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
