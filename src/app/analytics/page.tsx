'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  BarChart3,
  ShieldAlert,
  RotateCcw,
  AlertTriangle,
  Info,
  TrendingUp,
  Cpu,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { formatInr, moneyToCents, sumMoney, subtractMoney } from '../../lib/money';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';

interface Sale {
  id: string;
  total: string;
  status: 'posted' | 'voided';
  createdAt: string;
}

interface Invoice {
  id: string;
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
  status: 'draft' | 'posted';
  occurredOn: string;
}

interface Product {
  id: string;
  name: string;
  stockOnHand: string;
  minimumStock: string;
  status: string;
}

interface AiBudgetDto {
  businessId: string;
  budgetMonth: string;
  capMicrousd: string;
  reservedMicrousd: string;
  settledMicrousd: string;
  unreconciledLiabilityMicrousd: string;
  remainingMicrousd: string;
  warning70Pct: boolean;
  hardBlocked: boolean;
  pricingVersion: string;
}

type DateRangeKey = '7d' | '30d' | '90d' | 'all';

function isWithinRange(isoDate: string, range: DateRangeKey): boolean {
  if (range === 'all') return true;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return parsed.getTime() >= cutoff;
}

function centsToNumber(cents: bigint): number {
  return Number(cents) / 100;
}

export default function AnalyticsPage() {
  const { businessId, currentWorkspace, hasModule, loading: workspaceLoading } = useWorkspace();
  const { isAdmin } = useRole();

  const [dateRange, setDateRange] = React.useState<DateRangeKey>('30d');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isTruncated, setIsTruncated] = React.useState(false);

  const [sales, setSales] = React.useState<Sale[]>([]);
  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [expenses, setExpenses] = React.useState<Expense[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [aiBudget, setAiBudget] = React.useState<AiBudgetDto | null>(null);

  const fetchAnalytics = React.useCallback(async () => {
    if (!businessId || !isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setIsTruncated(false);

    const errors: string[] = [];
    let truncated = false;
    const jobs: Promise<void>[] = [];

    if (hasModule('retail')) {
      jobs.push(
        bizpilotFetch<{ items: Sale[] }>(`businesses/${businessId}/sales?limit=100`).then((res) => {
          if (res.ok) {
            const items = (res.items ?? res.data?.items ?? []) as Sale[];
            if (items.length >= 100) truncated = true;
            setSales(items);
          } else {
            errors.push(res.error?.message || 'Failed to load sales');
          }
        })
      );
      jobs.push(
        bizpilotFetch<{ items: Product[] }>(`businesses/${businessId}/products?limit=100`).then((res) => {
          if (res.ok) {
            const items = (res.items ?? res.data?.items ?? []) as Product[];
            if (items.length >= 100) truncated = true;
            setProducts(items);
          } else {
            errors.push(res.error?.message || 'Failed to load products');
          }
        })
      );
    } else {
      setSales([]);
      setProducts([]);
    }

    if (hasModule('service')) {
      jobs.push(
        bizpilotFetch<{ items: Invoice[] }>(`businesses/${businessId}/invoices?limit=100`).then((res) => {
          if (res.ok) {
            const items = (res.items ?? res.data?.items ?? []) as Invoice[];
            if (items.length >= 100) truncated = true;
            setInvoices(items);
          } else {
            errors.push(res.error?.message || 'Failed to load invoices');
          }
        })
      );
    } else {
      setInvoices([]);
    }

    if (hasModule('expenses')) {
      jobs.push(
        bizpilotFetch<{ items: Expense[] }>(`businesses/${businessId}/expenses?limit=100`).then((res) => {
          if (res.ok) {
            const items = (res.items ?? res.data?.items ?? []) as Expense[];
            if (items.length >= 100) truncated = true;
            setExpenses(items);
          } else {
            errors.push(res.error?.message || 'Failed to load expenses');
          }
        })
      );
    } else {
      setExpenses([]);
    }

    if (hasModule('ai')) {
      jobs.push(
        bizpilotFetch<AiBudgetDto>(`businesses/${businessId}/ai/budget`).then((res) => {
          if (res.ok && res.data) {
            setAiBudget(res.data);
          } else {
            setAiBudget(null);
            if (res.error?.code !== 'FORBIDDEN' && res.error?.code !== 'MODULE_DISABLED') {
              errors.push(res.error?.message || 'Failed to load AI budget');
            }
          }
        })
      );
    } else {
      setAiBudget(null);
    }

    await Promise.allSettled(jobs);
    if (errors.length > 0) setError(errors[0] ?? 'Failed to load analytics');
    setIsTruncated(truncated);
    setLoading(false);
  }, [businessId, isAdmin, hasModule]);

  React.useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (workspaceLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 rounded bg-muted animate-pulse" />
        <div className="h-80 rounded-xl border bg-muted/30 animate-pulse" />
      </div>
    );
  }

  if (!businessId || !currentWorkspace) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No active business workspace"
        description="Select a business workspace to view executive analytics."
      />
    );
  }

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner or Administrator access required"
        description="Business financial analytics and AI budget ledgers are restricted to Owners and Administrators."
      />
    );
  }

  const filteredSales = sales.filter((s) => s.status === 'posted' && isWithinRange(s.createdAt, dateRange));
  const filteredInvoices = invoices.filter((i) => i.status !== 'voided' && isWithinRange(i.createdAt, dateRange));
  const filteredExpenses = expenses.filter((e) => e.status === 'posted' && isWithinRange(e.occurredOn, dateRange));

  const retailRevenue = sumMoney(filteredSales.map((s) => s.total));
  const serviceBilled = sumMoney(filteredInvoices.map((i) => i.total));
  const serviceCollected = sumMoney(filteredInvoices.map((i) => i.paid));
  const outstandingReceivables = sumMoney(filteredInvoices.map((i) => i.outstanding));
  const totalRecordedInflow = sumMoney([retailRevenue, serviceCollected]);
  const totalExpenses = sumMoney(filteredExpenses.map((e) => e.amount));
  const netCashflow = subtractMoney(totalRecordedInflow, totalExpenses);

  const lowStockCount = products.filter(
    (p) => p.status === 'active' && Number(p.stockOnHand) <= Number(p.minimumStock)
  ).length;

  // Build daily Revenue vs Expense chart data strictly from actual recorded dates
  const dailyMap = new Map<string, { date: string; inflowCents: bigint; expenseCents: bigint }>();
  for (const s of filteredSales) {
    const day = s.createdAt.slice(0, 10);
    const entry = dailyMap.get(day) ?? { date: day, inflowCents: 0n, expenseCents: 0n };
    entry.inflowCents += moneyToCents(s.total) ?? 0n;
    dailyMap.set(day, entry);
  }
  for (const inv of filteredInvoices) {
    const day = inv.createdAt.slice(0, 10);
    const entry = dailyMap.get(day) ?? { date: day, inflowCents: 0n, expenseCents: 0n };
    entry.inflowCents += moneyToCents(inv.paid) ?? 0n;
    dailyMap.set(day, entry);
  }
  for (const exp of filteredExpenses) {
    const day = exp.occurredOn.slice(0, 10);
    const entry = dailyMap.get(day) ?? { date: day, inflowCents: 0n, expenseCents: 0n };
    entry.expenseCents += moneyToCents(exp.amount) ?? 0n;
    dailyMap.set(day, entry);
  }

  const cashflowSeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      inflow: centsToNumber(d.inflowCents),
      expenses: centsToNumber(d.expenseCents),
    }));

  // Expense category breakdown from actual expenses
  const categoryMap = new Map<string, bigint>();
  for (const exp of filteredExpenses) {
    const cat = exp.category || 'Uncategorized';
    categoryMap.set(cat, (categoryMap.get(cat) ?? 0n) + (moneyToCents(exp.amount) ?? 0n));
  }
  const expenseByCategory = Array.from(categoryMap.entries())
    .map(([category, cents]) => ({ category, amount: centsToNumber(cents) }))
    .sort((a, b) => b.amount - a.amount);

  const budgetCapUsd = aiBudget ? Number(aiBudget.capMicrousd) / 1_000_000 : null;
  const budgetUsedUsd = aiBudget
    ? (Number(aiBudget.settledMicrousd) + Number(aiBudget.reservedMicrousd)) / 1_000_000
    : null;
  const budgetPct =
    budgetCapUsd && budgetCapUsd > 0 && budgetUsedUsd !== null
      ? Math.min(100, Math.round((budgetUsedUsd / budgetCapUsd) * 100))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Executive Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Verified operational and financial metrics for {currentWorkspace.name}. Zero estimated or synthetic KPIs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="analytics-date-range" className="sr-only">
            Date range
          </label>
          <select
            id="analytics-date-range"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All recorded</option>
          </select>
          <Button variant="outline" size="sm" onClick={fetchAnalytics}>
            <RotateCcw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {isTruncated && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Totals reflect up to the latest 100 records per module. Additional historical records exist beyond this page limit.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={fetchAnalytics}>
            Retry
          </Button>
        </div>
      )}

      {/* Provenance Legend */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Info className="h-3.5 w-3.5 shrink-0" />
        <span>Metric classification:</span>
        <Badge variant="default" className="text-[10px]">Actual Data</Badge>
        <Badge variant="secondary" className="text-[10px]">Calculated Metric</Badge>
        <Badge variant="outline" className="text-[10px]">Unavailable Data</Badge>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-28 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-28 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-28 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-28 rounded-xl border bg-muted/30 animate-pulse" />
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>Recorded Inflow</CardDescription>
                  <Badge variant="default" className="text-[10px]">Actual Data</Badge>
                </div>
                <CardTitle className="text-2xl font-mono">
                  {hasModule('retail') || hasModule('service') ? formatInr(totalRecordedInflow) : 'Unavailable'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Retail POS ({formatInr(retailRevenue)}) + Collected Invoices ({formatInr(serviceCollected)})
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>Recorded Expenses</CardDescription>
                  <Badge variant={hasModule('expenses') ? 'default' : 'outline'} className="text-[10px]">
                    {hasModule('expenses') ? 'Actual Data' : 'Unavailable Data'}
                  </Badge>
                </div>
                <CardTitle className="text-2xl font-mono">
                  {hasModule('expenses') ? formatInr(totalExpenses) : 'Module Disabled'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {filteredExpenses.length} posted expense(s) in window
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>Net Operating Cashflow</CardDescription>
                  <Badge variant="secondary" className="text-[10px]">Calculated Metric</Badge>
                </div>
                <CardTitle className="text-2xl font-mono">
                  {netCashflow.isNegative ? `-${formatInr(netCashflow.result)}` : formatInr(netCashflow.result)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Recorded inflow minus recorded expenses (BigInt exact)
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>Outstanding Receivables</CardDescription>
                  <Badge variant={hasModule('service') ? 'default' : 'outline'} className="text-[10px]">
                    {hasModule('service') ? 'Actual Data' : 'Unavailable Data'}
                  </Badge>
                </div>
                <CardTitle className="text-2xl font-mono">
                  {hasModule('service') ? formatInr(outstandingReceivables) : 'Module Disabled'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {hasModule('service')
                  ? `Billed: ${formatInr(serviceBilled)} · Low stock items: ${hasModule('retail') ? lowStockCount : 'N/A'}`
                  : `Low stock items: ${hasModule('retail') ? lowStockCount : 'Unavailable'}`}
              </CardContent>
            </Card>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                      Recorded Inflow vs. Expenses
                    </CardTitle>
                    <CardDescription>Grouped by actual transaction date</CardDescription>
                  </div>
                  <Badge variant="default" className="text-[10px]">Actual Data</Badge>
                </div>
              </CardHeader>
              <CardContent>
                {cashflowSeries.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground border border-dashed rounded-lg">
                    Unavailable: No recorded transactions in the selected date range.
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={cashflowSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="inflow" name="Inflow" fill="#059669" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Expenses by Category</CardTitle>
                    <CardDescription>Posted expenses grouped by recorded category</CardDescription>
                  </div>
                  <Badge variant={hasModule('expenses') ? 'default' : 'outline'} className="text-[10px]">
                    {hasModule('expenses') ? 'Actual Data' : 'Unavailable Data'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {!hasModule('expenses') ? (
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground border border-dashed rounded-lg">
                    Expenses module is disabled for this workspace.
                  </div>
                ) : expenseByCategory.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground border border-dashed rounded-lg">
                    No posted expenses in the selected date range.
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={expenseByCategory} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis dataKey="category" type="category" width={110} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="amount" name="Amount" fill="#334155" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* AI Budget Ledger */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-blue-600" />
                    AI Monthly Budget Ledger
                  </CardTitle>
                  <CardDescription>
                    Server-enforced micro-USD reservation and settlement ledger
                  </CardDescription>
                </div>
                <Badge variant={aiBudget ? 'default' : 'outline'} className="text-[10px]">
                  {aiBudget ? 'Actual Data' : 'Unavailable Data'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              {!hasModule('ai') || !aiBudget ? (
                <div className="text-sm text-muted-foreground">
                  AI budget ledger is unavailable (AI module disabled or no budget record).
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-mono">
                      Month: {aiBudget.budgetMonth} · Used: ${budgetUsedUsd?.toFixed(4)} / ${budgetCapUsd?.toFixed(2)}
                    </span>
                    <div className="flex items-center gap-2">
                      {aiBudget.warning70Pct && <Badge variant="secondary">70%+ Warning</Badge>}
                      {aiBudget.hardBlocked && <Badge variant="destructive">Hard Blocked</Badge>}
                      <Badge variant="outline" className="font-mono">
                        {budgetPct ?? 0}%
                      </Badge>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${budgetPct ?? 0}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Pricing version: {aiBudget.pricingVersion}</span>
                    <Link href="/assistant" className="text-primary hover:underline">
                      Open Assistant →
                    </Link>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
