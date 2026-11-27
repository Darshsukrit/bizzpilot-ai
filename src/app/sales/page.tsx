'use client';

import * as React from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { formatInr, sumMoney, moneyToCents, centsToMoney } from '../../lib/money';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { MoneyInput } from '../../components/ui/money-input';
import { Badge } from '../../components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { ShoppingBag, Plus, Minus, Trash2, CheckCircle2, RotateCcw, Eye, Search, Receipt } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Product } from '../products/page';
import type { Contact } from '../contacts/page';

export interface SaleLineItem {
  id?: string;
  productId: string;
  name?: string;
  sku?: string;
  quantity: number;
  unitPrice?: string;
  discount: string;
  lineTotal?: string;
}

export interface Sale {
  id: string;
  businessId: string;
  customerId?: string | null;
  currency: string;
  subtotal: string;
  discount: string;
  total: string;
  status: 'posted' | 'voided';
  issuedAt: string;
  voidedAt?: string | null;
  items: SaleLineItem[];
  createdAt: string;
}

export default function SalesPage() {
  const { businessId, hasModule } = useWorkspace();
  const { isAdmin } = useRole();

  const [activeTab, setActiveTab] = React.useState<'pos' | 'history'>('pos');
  const [sales, setSales] = React.useState<Sale[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [customers, setCustomers] = React.useState<Contact[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // POS Cart State
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>('');
  const [cartItems, setCartItems] = React.useState<Array<{ product: Product; quantity: number; discount: string }>>([]);
  const [productSearch, setProductSearch] = React.useState('');
  const [cartError, setCartError] = React.useState<string | null>(null);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);
  const [submittingSale, setSubmittingSale] = React.useState(false);
  const [saleSuccessMessage, setSaleSuccessMessage] = React.useState<string | null>(null);

  // History & Void State
  const [selectedSale, setSelectedSale] = React.useState<Sale | null>(null);
  const [voidSale, setVoidSale] = React.useState<Sale | null>(null);
  const [voidReason, setVoidReason] = React.useState('');
  const [voidError, setVoidError] = React.useState<string | null>(null);
  const [voiding, setVoiding] = React.useState(false);

  const fetchData = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [salesRes, prodRes, custRes] = await Promise.all([
      bizpilotFetch<{ items: Sale[] }>(`businesses/${businessId}/sales`, { method: 'GET' }),
      bizpilotFetch<{ items: Product[] }>(`businesses/${businessId}/products`, { method: 'GET' }),
      bizpilotFetch<{ items: Contact[] }>(`businesses/${businessId}/contacts?type=customer`, { method: 'GET' }),
    ]);

    if (salesRes.ok) {
      setSales((salesRes.items ?? salesRes.data?.items ?? []) as Sale[]);
    } else {
      setError(salesRes.error?.message || 'Failed to load sales');
    }

    if (prodRes.ok) {
      setProducts((prodRes.items ?? prodRes.data?.items ?? []) as Product[]);
    }
    if (custRes.ok) {
      setCustomers((custRes.items ?? custRes.data?.items ?? []) as Contact[]);
    }

    setLoading(false);
  }, [businessId]);

  React.useEffect(() => {
    setCartItems([]);
    setSelectedCustomerId('');
    setSelectedSale(null);
    setVoidSale(null);
    setVoidReason('');
    setVoidError(null);
    setCartError(null);
    setCheckoutError(null);
    setSaleSuccessMessage(null);
    fetchData();
  }, [fetchData]);

  // Cart operations
  const addToCart = (product: Product) => {
    const existingIndex = cartItems.findIndex((it) => it.product.id === product.id);
    const currentStock = parseInt(product.stockOnHand || '0', 10);

    if (existingIndex >= 0) {
      const existing = cartItems[existingIndex]!;
      if (existing.quantity >= currentStock) {
        setCartError(`Cannot add more. Only ${currentStock} units of "${product.name}" available.`);
        return;
      }
      const updated = [...cartItems];
      updated[existingIndex] = { ...existing, quantity: existing.quantity + 1 };
      setCartItems(updated);
      setCartError(null);
    } else {
      if (currentStock < 1) {
        setCartError(`"${product.name}" is currently out of stock.`);
        return;
      }
      setCartItems([...cartItems, { product, quantity: 1, discount: '0.00' }]);
      setCartError(null);
    }
  };

  const updateQuantity = (index: number, qty: number) => {
    const item = cartItems[index]!;
    const currentStock = parseInt(item.product.stockOnHand || '0', 10);

    if (qty <= 0) {
      removeFromCart(index);
      return;
    }
    if (qty > currentStock) {
      setCartError(`Cannot set quantity to ${qty}. Only ${currentStock} units available.`);
      return;
    }

    const updated = [...cartItems];
    updated[index] = { ...item, quantity: qty };
    setCartItems(updated);
    setCartError(null);
  };

  const updateDiscount = (index: number, discount: string) => {
    const updated = [...cartItems];
    updated[index] = { ...updated[index]!, discount };
    setCartItems(updated);
  };

  const removeFromCart = (index: number) => {
    setCartItems(cartItems.filter((_, i) => i !== index));
  };

  const clearCart = () => {
    setCartItems([]);
    setSelectedCustomerId('');
    setSaleSuccessMessage(null);
  };

  // Compute Cart Totals using BigInt decimal logic
  let computedSubtotal = '0.00';
  let computedDiscount = '0.00';
  let computedTotal = '0.00';

  if (cartItems.length > 0) {
    const lineSubtotals: string[] = [];
    const lineTotals: string[] = [];
    const discounts: string[] = [];

    cartItems.forEach((it) => {
      const priceCents = moneyToCents(it.product.unitPrice) ?? 0n;
      const lineTotalCents = priceCents * BigInt(it.quantity);
      const rawDiscountCents = moneyToCents(it.discount || '0.00') ?? 0n;
      const discountCents = rawDiscountCents > lineTotalCents ? lineTotalCents : rawDiscountCents;
      const netCents = lineTotalCents - discountCents;

      lineSubtotals.push(centsToMoney(lineTotalCents));
      lineTotals.push(centsToMoney(netCents));
      discounts.push(centsToMoney(discountCents));
    });

    computedSubtotal = sumMoney(lineSubtotals);
    computedDiscount = sumMoney(discounts);
    computedTotal = sumMoney(lineTotals);
  }

  const handleCheckout = async () => {
    if (!businessId || cartItems.length === 0) return;

    setSubmittingSale(true);
    setSaleSuccessMessage(null);
    setCheckoutError(null);

    const payload = {
      customerId: selectedCustomerId || undefined,
      items: cartItems.map((it) => ({
        productId: it.product.id,
        quantity: it.quantity,
        discount: it.discount || '0.00',
      })),
    };

    const res = await bizpilotFetch(`businesses/${businessId}/sales`, {
      method: 'POST',
      body: payload,
    });

    if (!res.ok) {
      setCheckoutError(res.error?.message || 'Sale checkout failed.');
      setSubmittingSale(false);
      return;
    }

    setSubmittingSale(false);
    setCheckoutError(null);
    clearCart();
    setSaleSuccessMessage('Sale completed successfully! Inventory has been updated.');
    await fetchData();
  };

  const handleVoidSale = async () => {
    if (!businessId || !voidSale) return;
    if (!voidReason.trim()) {
      setVoidError('A reason is required to void a retail sale.');
      return;
    }

    setVoiding(true);
    setVoidError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/sales/${voidSale.id}/void`, {
      method: 'POST',
      body: {
        reason: voidReason.trim(),
        confirmationToken: voidSale.id,
      },
    });

    if (!res.ok) {
      setVoidError(res.error?.message || 'Failed to void sale');
      setVoiding(false);
      return;
    }

    setVoiding(false);
    setVoidSale(null);
    setVoidReason('');
    setVoidError(null);
    await fetchData();
  };

  const postedSales = sales.filter((s) => s.status === 'posted');
  const totalRetailRevenue = sumMoney(postedSales.map((s) => s.total));

  const filteredProducts = products.filter(
    (p) =>
      p.status === 'active' &&
      (p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(productSearch.toLowerCase()))
  );

  if (!businessId) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="No Workspace Selected"
        description="Select or create a business workspace to process retail sales."
      />
    );
  }

  if (!hasModule('retail')) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="Retail Module Disabled"
        description="The Retail module is not enabled for this workspace. Enable Retail in Settings to use POS."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Retail Point-of-Sale (POS)</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Process counter sales, update stock balances atomically, and view transaction receipts.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-muted rounded-lg shrink-0">
          <button
            onClick={() => setActiveTab('pos')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold transition-all',
              activeTab === 'pos'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            POS Checkout
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold transition-all',
              activeTab === 'history'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Sales Receipts ({sales.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm font-medium">
          {error}
        </div>
      )}

      {activeTab === 'pos' ? (
        /* POS WORKSPACE VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Product Selection Catalog */}
          <div className="lg:col-span-7 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Merchandise Selection</CardTitle>
                  <span className="text-xs text-muted-foreground">{filteredProducts.length} items available</span>
                </div>
                <div className="relative mt-2">
                  <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Search catalog by name or SKU..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="pl-9 h-9 text-sm"
                  />
                </div>
              </CardHeader>
              <CardContent className="max-h-[500px] overflow-y-auto">
                {filteredProducts.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No products found matching your search.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredProducts.map((prod) => {
                      const stock = parseInt(prod.stockOnHand || '0', 10);
                      const isOutOfStock = stock <= 0;
                      return (
                        <div
                          key={prod.id}
                          onClick={() => !isOutOfStock && !submittingSale && addToCart(prod)}
                          className={cn(
                            'p-3 rounded-lg border flex flex-col justify-between transition-all select-none',
                            isOutOfStock || submittingSale
                              ? 'opacity-50 cursor-not-allowed bg-muted/30 border-dashed'
                              : 'cursor-pointer hover:border-primary hover:shadow-sm bg-card'
                          )}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-sm truncate max-w-[160px]">{prod.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">{prod.sku}</span>
                            </div>
                            <p className="font-bold font-mono text-base text-primary mt-1">
                              {formatInr(prod.unitPrice)}
                            </p>
                          </div>

                          <div className="flex items-center justify-between mt-3 pt-2 border-t text-xs">
                            <span className="text-muted-foreground">In Stock:</span>
                            <span className={cn('font-mono font-semibold', isOutOfStock ? 'text-destructive' : 'text-foreground')}>
                              {stock} units
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right: Active Cart & Checkout */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader className="pb-3 border-b">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-primary" />
                    <span>Current Cart</span>
                  </CardTitle>
                  {cartItems.length > 0 && (
                    <Button variant="ghost" size="sm" onClick={clearCart} className="h-7 text-xs text-muted-foreground">
                      Clear
                    </Button>
                  )}
                </div>

                {/* Customer Selector (Optional) */}
                <div className="pt-2">
                  <label className="text-[11px] font-semibold uppercase text-muted-foreground block mb-1">
                    Customer (Optional)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full text-xs rounded-md border border-input bg-background p-2 text-foreground focus:outline-none"
                  >
                    <option value="">Walk-in Customer / Cash Counter</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                {cartError && (
                  <div className="flex items-center justify-between rounded-md bg-destructive/10 border border-destructive/20 p-2 text-destructive text-xs">
                    <span>{cartError}</span>
                    <button
                      type="button"
                      onClick={() => setCartError(null)}
                      className="text-destructive font-bold ml-2 text-sm leading-none"
                    >
                      ×
                    </button>
                  </div>
                )}

                {checkoutError && (
                  <div className="flex items-center justify-between rounded-md bg-destructive/10 border border-destructive/20 p-2 text-destructive text-xs">
                    <span>{checkoutError}</span>
                    <button
                      type="button"
                      onClick={() => setCheckoutError(null)}
                      className="text-destructive font-bold ml-2 text-sm leading-none"
                    >
                      ×
                    </button>
                  </div>
                )}

                {saleSuccessMessage && (
                  <div className="flex items-center gap-2 rounded-md bg-emerald-50 border border-emerald-200 p-3 text-emerald-800 text-xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>{saleSuccessMessage}</span>
                  </div>
                )}

                {cartItems.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground text-sm space-y-1">
                    <ShoppingBag className="h-8 w-8 mx-auto opacity-30" />
                    <p>Your cart is empty.</p>
                    <p className="text-xs">Click any merchandise card on the left to add items.</p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
                    {cartItems.map((item, idx) => {
                      const priceCents = moneyToCents(item.product.unitPrice) ?? 0n;
                      const lineCents = priceCents * BigInt(item.quantity);
                      const rawDiscCents = moneyToCents(item.discount || '0.00') ?? 0n;
                      const discCents = rawDiscCents > lineCents ? lineCents : rawDiscCents;
                      const netCents = lineCents - discCents;
                      const lineTotalStr = centsToMoney(netCents);

                      return (
                        <div key={item.product.id} className="p-2.5 rounded-lg border bg-muted/20 text-xs space-y-2">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="font-semibold text-foreground">{item.product.name}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {formatInr(item.product.unitPrice)} each
                              </p>
                            </div>
                            <span className="font-mono font-bold text-sm">
                              {formatInr(lineTotalStr)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t">
                            {/* Quantity Controls */}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateQuantity(idx, item.quantity - 1)}
                                className="h-6 w-6 rounded border bg-background flex items-center justify-center hover:bg-muted"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="font-mono font-bold px-1.5 min-w-[20px] text-center">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(idx, item.quantity + 1)}
                                disabled={item.quantity >= parseInt(item.product.stockOnHand || '0', 10)}
                                className="h-6 w-6 rounded border bg-background flex items-center justify-center hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                                title={
                                  item.quantity >= parseInt(item.product.stockOnHand || '0', 10)
                                    ? 'Reached available stock'
                                    : 'Add 1 more'
                                }
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            {/* Line Discount Input */}
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-muted-foreground">Disc ₹:</span>
                              <MoneyInput
                                value={item.discount}
                                onChange={(val) => updateDiscount(idx, val)}
                                className="h-6 w-20 text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => removeFromCart(idx)}
                                className="text-muted-foreground hover:text-destructive p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Totals Summary */}
                {cartItems.length > 0 && (
                  <div className="border-t pt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Subtotal ({cartItems.reduce((acc, it) => acc + it.quantity, 0)} items):</span>
                      <span className="font-mono">{formatInr(computedSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Discounts applied:</span>
                      <span className="font-mono text-emerald-600">-{formatInr(computedDiscount)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-base border-t pt-2 text-foreground">
                      <span>Net Total:</span>
                      <span className="font-mono text-primary">{formatInr(computedTotal)}</span>
                    </div>

                    <Button
                      className="w-full mt-4"
                      size="lg"
                      onClick={handleCheckout}
                      disabled={submittingSale || cartItems.length === 0}
                    >
                      {submittingSale ? (
                        <span className="flex items-center gap-2">
                          <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                          Processing Sale...
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <CheckCircle2 className="h-5 w-5" />
                          Complete Sale ({formatInr(computedTotal)})
                        </span>
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        /* SALES HISTORY & RECEIPTS VIEW */
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Total Retail Revenue</p>
              <p className="text-2xl font-bold font-mono mt-1 text-emerald-600">
                {formatInr(totalRetailRevenue)}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{postedSales.length} finalized transactions</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Voided Sales</p>
              <p className="text-2xl font-bold font-mono mt-1 text-muted-foreground">
                {sales.filter((s) => s.status === 'voided').length}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Compensated stock returns</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Stock Integrity</p>
              <p className="text-xl font-bold mt-1 text-primary">Atomic Updates</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Movements recorded per sale</p>
            </Card>
          </div>

          {loading ? (
            <div className="flex items-center justify-center p-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
            </div>
          ) : sales.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No retail sales on record"
              description="Completed sales from your POS checkout will be logged here."
              actionLabel="Go to POS Terminal"
              onAction={() => setActiveTab('pos')}
            />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sale ID</TableHead>
                    <TableHead>Issued Timestamp</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Items Count</TableHead>
                    <TableHead className="text-right">Total (₹)</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((sale) => (
                    <TableRow key={sale.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        #{sale.id.slice(0, 8)}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">
                        {new Date(sale.issuedAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="text-xs text-foreground">
                        {customers.find((c) => c.id === sale.customerId)?.name || 'Walk-in Customer'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {sale.items?.reduce((acc, it) => acc + (it.quantity || 1), 0) || sale.items?.length || 1}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold">
                        {formatInr(sale.total)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={sale.status === 'posted' ? 'success' : 'destructive'} className="text-[10px] capitalize">
                          {sale.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedSale(sale)}
                            className="h-8 w-8 p-0"
                            title="View Receipt"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {sale.status === 'posted' && isAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setVoidSale(sale);
                                setVoidReason('');
                              }}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                              title="Void Sale"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      )}

      {/* View Sale Receipt Modal */}
      {selectedSale && (
        <Dialog open={Boolean(selectedSale)} onOpenChange={(open) => !open && setSelectedSale(null)}>
          <DialogContent onClose={() => setSelectedSale(null)} className="max-w-md">
            <DialogHeader>
              <div className="flex items-center justify-between pr-6">
                <div>
                  <DialogTitle className="font-mono">Receipt #{selectedSale.id.slice(0, 8)}</DialogTitle>
                  <DialogDescription>
                    {new Date(selectedSale.issuedAt).toLocaleString()}
                  </DialogDescription>
                </div>
                <Badge variant={selectedSale.status === 'posted' ? 'success' : 'destructive'} className="uppercase">
                  {selectedSale.status}
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 my-2 text-xs">
              <div className="border rounded-md divide-y">
                {selectedSale.items?.map((it, idx) => (
                  <div key={idx} className="p-2.5 flex justify-between items-center">
                    <div>
                      <p className="font-semibold text-foreground">{it.name || 'Product'}</p>
                      <p className="font-mono text-muted-foreground">
                        {it.quantity} x {formatInr(it.unitPrice || '0.00')}
                        {it.discount && it.discount !== '0.00' ? ` (Disc: -${formatInr(it.discount)})` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-sm">
                      {formatInr(it.lineTotal || '0.00')}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 pt-2 border-t text-muted-foreground">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatInr(selectedSale.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Discount:</span>
                  <span className="font-mono">-{formatInr(selectedSale.discount)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-foreground pt-1 border-t">
                  <span>Total Paid:</span>
                  <span className="font-mono text-primary">{formatInr(selectedSale.total)}</span>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setSelectedSale(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Void Sale Modal */}
      <Dialog
        open={Boolean(voidSale)}
        onOpenChange={(open) => {
          if (!open) {
            setVoidSale(null);
            setVoidError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setVoidSale(null);
            setVoidError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Void Retail Sale</DialogTitle>
            <DialogDescription>
              Are you sure you want to void Sale #{voidSale?.id.slice(0, 8)} ({voidSale ? formatInr(voidSale.total) : ''})?
              Voiding generates compensating inventory movements that immediately return all purchased items back into stock on hand.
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
              placeholder="e.g. Customer returned items, cash counter operator mistake"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              disabled={voiding}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setVoidSale(null); setVoidError(null); }} disabled={voiding}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleVoidSale} disabled={voiding}>
              {voiding ? 'Voiding...' : 'Confirm Void & Return Stock'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
