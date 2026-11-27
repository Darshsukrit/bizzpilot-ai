'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  RotateCcw,
  Sliders,
  Package,
  AlertTriangle,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/table';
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

interface Product {
  id: string;
  name: string;
  sku: string;
  stockOnHand: string;
  minimumStock: string;
  unitPrice: string;
  unitCost?: string;
  status: string;
  version: number;
}

interface InventoryMovement {
  id: string;
  businessId: string;
  productId: string;
  saleId: string | null;
  movementType: 'sale' | 'void_compensation' | 'opening_balance' | 'adjustment' | string;
  quantityDelta: string;
  createdAt: string;
}

function InventoryContent() {
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get('productId');

  const { businessId, hasModule } = useWorkspace();
  const { isAdmin } = useRole();

  const [products, setProducts] = React.useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = React.useState<string>(initialProductId || '');
  const [movements, setMovements] = React.useState<InventoryMovement[]>([]);
  const [loadingProducts, setLoadingProducts] = React.useState(true);
  const [loadingMovements, setLoadingMovements] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Stock Adjustment modal state
  const [adjustModalOpen, setAdjustModalOpen] = React.useState(false);
  const [adjustDelta, setAdjustDelta] = React.useState('');
  const [adjustReason, setAdjustReason] = React.useState('');
  const [adjustSubmitting, setAdjustSubmitting] = React.useState(false);
  const [adjustError, setAdjustError] = React.useState<string | null>(null);

  const fetchProducts = React.useCallback(async () => {
    if (!businessId) return;
    setLoadingProducts(true);
    setError(null);

    const res = await bizpilotFetch<{ items: Product[] }>(`businesses/${businessId}/products?limit=100`);
    if (!res.ok) {
      setError(res.error?.message || 'Failed to fetch retail products');
      setLoadingProducts(false);
      return;
    }

    const items = res.data?.items || [];
    setProducts(items);
    setLoadingProducts(false);

    // Auto-select initial product or first product
    if (initialProductId && items.some((p: Product) => p.id === initialProductId)) {
      setSelectedProductId(initialProductId);
    } else if (items.length > 0 && !selectedProductId && items[0]) {
      setSelectedProductId(items[0].id);
    }
  }, [businessId, initialProductId, selectedProductId]);

  const fetchMovements = React.useCallback(async (productId: string) => {
    if (!businessId || !productId) return;
    setLoadingMovements(true);
    setError(null);

    const res = await bizpilotFetch<{ items: InventoryMovement[] }>(
      `businesses/${businessId}/products/${productId}/inventory-movements?limit=100`
    );

    if (!res.ok) {
      setError(res.error?.message || 'Failed to fetch inventory movements');
      setMovements([]);
      setLoadingMovements(false);
      return;
    }

    setMovements(res.data?.items || []);
    setLoadingMovements(false);
  }, [businessId]);

  React.useEffect(() => {
    setProducts([]);
    setMovements([]);
    setSelectedProductId(initialProductId || '');
    setError(null);
    if (businessId) {
      fetchProducts();
    } else {
      setLoadingProducts(false);
    }
  }, [businessId, initialProductId]);

  React.useEffect(() => {
    if (selectedProductId) {
      fetchMovements(selectedProductId);
    } else {
      setMovements([]);
    }
  }, [selectedProductId, fetchMovements]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !selectedProductId) return;

    const delta = parseInt(adjustDelta, 10);
    if (Number.isNaN(delta) || delta === 0) {
      setAdjustError('Delta must be a non-zero integer (e.g. +5 or -3).');
      return;
    }

    if (!adjustReason.trim()) {
      setAdjustError('A valid operational reason is required for inventory adjustments.');
      return;
    }

    setAdjustSubmitting(true);
    setAdjustError(null);

    const res = await bizpilotFetch(
      `businesses/${businessId}/products/${selectedProductId}/adjustments`,
      {
        method: 'POST',
        body: {
          delta,
          reason: adjustReason.trim(),
        },
      }
    );

    if (!res.ok) {
      setAdjustError(res.error?.message || 'Failed to record inventory adjustment');
      setAdjustSubmitting(false);
      return;
    }

    setAdjustSubmitting(false);
    setAdjustModalOpen(false);
    setAdjustDelta('');
    setAdjustReason('');

    // Refresh products and movements
    await fetchProducts();
    await fetchMovements(selectedProductId);
  };

  if (!businessId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory Movements</h1>
          <p className="text-sm text-muted-foreground">
            Append-only physical inventory transaction ledger.
          </p>
        </div>
        <Card className="border-dashed p-8 text-center">
          <Layers className="mx-auto h-12 w-12 text-muted-foreground/60 mb-3" />
          <h3 className="text-lg font-medium">No Workspace Selected</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Select or create a business workspace to view inventory movements.
          </p>
        </Card>
      </div>
    );
  }

  if (!hasModule('retail')) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory Movements</h1>
          <p className="text-sm text-muted-foreground">
            Append-only physical inventory transaction ledger.
          </p>
        </div>
        <Card className="border-dashed p-8 text-center">
          <Layers className="mx-auto h-12 w-12 text-muted-foreground/60 mb-3" />
          <h3 className="text-lg font-medium">Retail Module Disabled</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1 mb-4">
            The Retail module is currently not enabled for this workspace. Enable Retail in
            Administration to track stock movements and products.
          </p>
        </Card>
      </div>
    );
  }

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const isLowStock =
    selectedProduct &&
    parseInt(selectedProduct.stockOnHand, 10) <= parseInt(selectedProduct.minimumStock, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory Movements</h1>
          <p className="text-sm text-muted-foreground">
            Strict append-only audit trail of physical product stock changes.
          </p>
        </div>
        {isAdmin && selectedProduct && (
          <Button onClick={() => setAdjustModalOpen(true)} className="gap-2 self-start">
            <Sliders className="h-4 w-4" />
            Adjust Stock
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm font-medium">
          {error}
        </div>
      )}

      {/* Product Selection and Overview */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-1">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" />
              Select Product
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {loadingProducts ? (
              <div className="space-y-2">
                <div className="h-8 bg-muted rounded animate-pulse" />
                <div className="h-8 bg-muted rounded animate-pulse" />
              </div>
            ) : products.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No products found in this workspace. Create products in the Catalog first.
              </p>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Active Products ({products.length})
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Stock: {p.stockOnHand}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </CardContent>
        </Card>

        {selectedProduct ? (
          <Card className="md:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-bold">{selectedProduct.name}</CardTitle>
                <p className="text-xs font-mono text-muted-foreground">SKU: {selectedProduct.sku}</p>
              </div>
              <Badge variant={selectedProduct.status === 'active' ? 'secondary' : 'outline'}>
                {selectedProduct.status}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
                <div className="rounded-lg border p-3 bg-muted/20">
                  <span className="text-xs text-muted-foreground font-medium">Stock on Hand</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-bold tracking-tight">
                      {selectedProduct.stockOnHand}
                    </span>
                    <span className="text-xs text-muted-foreground">units</span>
                  </div>
                </div>

                <div className="rounded-lg border p-3 bg-muted/20">
                  <span className="text-xs text-muted-foreground font-medium">Minimum Threshold</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-bold tracking-tight">
                      {selectedProduct.minimumStock}
                    </span>
                    <span className="text-xs text-muted-foreground">units</span>
                  </div>
                </div>

                <div className="rounded-lg border p-3 bg-muted/20 col-span-2 sm:col-span-1">
                  <span className="text-xs text-muted-foreground font-medium">Inventory Health</span>
                  <div className="mt-1">
                    {isLowStock ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive">
                        <AlertTriangle className="h-3.5 w-3.5" /> Low Stock
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600">Healthy</span>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="md:col-span-2 flex items-center justify-center p-8">
            <p className="text-sm text-muted-foreground">
              Select a product to inspect its movement history.
            </p>
          </Card>
        )}
      </div>

      {/* Movements Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Movement Audit Trail</CardTitle>
              <p className="text-xs text-muted-foreground">
                All inward, outward, and compensating inventory operations for this product.
              </p>
            </div>
            {selectedProductId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchMovements(selectedProductId)}
                disabled={loadingMovements}
                className="gap-1.5 text-xs h-8"
              >
                <RotateCcw className={`h-3.5 w-3.5 ${loadingMovements ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            )}
          </div>
        </CardHeader>

        {loadingMovements ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Loading movement history...
          </div>
        ) : movements.length === 0 ? (
          <CardContent className="py-8">
            <EmptyState
              icon={Layers}
              title="No movements recorded"
              description="No physical inventory movements have been registered for this product yet."
              actionLabel={isAdmin ? 'Record Stock Adjustment' : undefined}
              onAction={isAdmin ? () => setAdjustModalOpen(true) : undefined}
            />
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp (UTC)</TableHead>
                <TableHead>Movement Type</TableHead>
                <TableHead className="text-right">Quantity Delta</TableHead>
                <TableHead>Reference / Sale</TableHead>
                <TableHead className="text-right">Movement ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((m) => {
                const deltaNum = parseInt(m.quantityDelta, 10);
                const isPositive = deltaNum > 0;

                let typeVariant: 'default' | 'secondary' | 'destructive' | 'outline' = 'secondary';
                let typeLabel = m.movementType;

                if (m.movementType === 'sale') {
                  typeVariant = 'destructive';
                  typeLabel = 'Retail Sale';
                } else if (m.movementType === 'void_compensation') {
                  typeVariant = 'default';
                  typeLabel = 'Void Return';
                } else if (m.movementType === 'opening_balance') {
                  typeVariant = 'secondary';
                  typeLabel = 'Opening Inventory';
                } else if (m.movementType === 'adjustment') {
                  typeVariant = 'outline';
                  typeLabel = 'Manual Adjustment';
                }

                return (
                  <TableRow key={m.id}>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {new Date(m.createdAt).toLocaleString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </TableCell>
                    <TableCell>
                      <Badge variant={typeVariant} className="text-xs font-medium">
                        {typeLabel}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          isPositive ? 'text-emerald-600' : 'text-destructive'
                        }`}
                      >
                        {isPositive ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                        {isPositive ? `+${m.quantityDelta}` : m.quantityDelta}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {m.saleId ? (
                        <span title={`Linked Sale ID: ${m.saleId}`}>
                          Sale #{m.saleId.slice(0, 8)}...
                        </span>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs font-mono text-muted-foreground">
                      {m.id.slice(0, 8)}...
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Adjust Stock Modal */}
      <Dialog open={adjustModalOpen} onOpenChange={setAdjustModalOpen}>
        <DialogContent onClose={() => setAdjustModalOpen(false)}>
          <DialogHeader>
            <DialogTitle>Adjust Product Inventory</DialogTitle>
            <DialogDescription>
              Record an audit-compliant manual inventory change for {selectedProduct?.name} ({selectedProduct?.sku}).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAdjustSubmit} className="space-y-4 my-2">
            {adjustError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {adjustError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Quantity Delta (+ / -) <span className="text-destructive">*</span>
              </label>
              <Input
                type="number"
                placeholder="e.g. 10 to add, -3 to write off breakage"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                required
                disabled={adjustSubmitting}
              />
              <p className="text-xs text-muted-foreground">
                Current stock: <span className="font-semibold">{selectedProduct?.stockOnHand}</span>.
                Positive adds stock; negative reduces stock.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Audit Reason <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Damaged inventory write-off, Supplier shipment received"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                required
                disabled={adjustSubmitting}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdjustModalOpen(false)}
                disabled={adjustSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={adjustSubmitting}>
                {adjustSubmitting ? 'Recording Adjustment...' : 'Confirm Stock Adjustment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm text-muted-foreground">
          Loading inventory movements...
        </div>
      }
    >
      <InventoryContent />
    </React.Suspense>
  );
}
