'use client';

import * as React from 'react';
import Link from 'next/link';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { formatInr } from '../../lib/money';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { MoneyInput } from '../../components/ui/money-input';
import { Badge } from '../../components/ui/badge';
import { Card, CardContent } from '../../components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { Package, Plus, Search, Edit2, Archive, AlertTriangle, Layers, Sliders, AlertCircle, ShieldAlert } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface Product {
  id: string;
  businessId: string;
  name: string;
  sku: string;
  unitPrice: string;
  unitCost?: string; // Restricted to Admin/Owner
  stockOnHand: string;
  minimumStock?: string | null;
  status: 'active' | 'archived';
  version: number;
  createdAt: string;
  updatedAt: string;
}

export default function ProductsPage() {
  const { businessId, hasModule } = useWorkspace();
  const { isAdmin, canViewCostMargin } = useRole();

  const [products, setProducts] = React.useState<Product[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // Modals state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editProduct, setEditProduct] = React.useState<Product | null>(null);
  const [stockModal, setStockModal] = React.useState<{ product: Product; mode: 'opening' | 'adjust' } | null>(null);
  const [stockError, setStockError] = React.useState<string | null>(null);
  const [archiveProduct, setArchiveProduct] = React.useState<Product | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [archiveError, setArchiveError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Product Form fields
  const [formName, setFormName] = React.useState('');
  const [formSku, setFormSku] = React.useState('');
  const [formUnitPrice, setFormUnitPrice] = React.useState('');
  const [formUnitCost, setFormUnitCost] = React.useState('0.00');
  const [formMinStock, setFormMinStock] = React.useState('5');

  // Stock Form fields
  const [stockQuantity, setStockQuantity] = React.useState('10');
  const [stockReason, setStockReason] = React.useState('');

  const fetchProducts = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());

    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await bizpilotFetch<{ items: Product[] }>(`businesses/${businessId}/products${query}`, {
      method: 'GET',
    });

    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as Product[];
      setProducts(items);
    } else {
      setError(res.error?.message || 'Failed to load products');
    }
    setLoading(false);
  }, [businessId, searchQuery]);

  React.useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const openCreateModal = () => {
    setFormName('');
    setFormSku('');
    setFormUnitPrice('');
    setFormUnitCost('0.00');
    setFormMinStock('5');
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditProduct(p);
    setFormName(p.name);
    setFormSku(p.sku);
    setFormUnitPrice(p.unitPrice);
    setFormUnitCost(p.unitCost || '0.00');
    setFormMinStock(p.minimumStock || '0');
    setFormError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;

    if (!formName.trim() || !formSku.trim()) {
      setFormError('Product name and SKU are required.');
      return;
    }
    if (!formUnitPrice) {
      setFormError('Unit price is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const minStockVal = Math.max(0, parseInt(formMinStock, 10) || 0);
    const res = await bizpilotFetch(`businesses/${businessId}/products`, {
      method: 'POST',
      body: {
        name: formName.trim(),
        sku: formSku.trim(),
        unitPrice: formUnitPrice,
        unitCost: formUnitCost || '0.00',
        minimumStock: minStockVal,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to create product');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setCreateOpen(false);
    await fetchProducts();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !editProduct) return;

    setSubmitting(true);
    setFormError(null);

    const minStockVal = Math.max(0, parseInt(formMinStock, 10) || 0);
    const res = await bizpilotFetch(`businesses/${businessId}/products/${editProduct.id}`, {
      method: 'PATCH',
      body: {
        expectedVersion: editProduct.version,
        name: formName.trim(),
        sku: formSku.trim(),
        unitPrice: formUnitPrice,
        unitCost: formUnitCost || '0.00',
        minimumStock: minStockVal,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to update product');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setEditProduct(null);
    await fetchProducts();
  };

  const handleStockAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !stockModal) return;
    if (!stockReason.trim()) {
      setStockError('An operational reason is required for stock movements.');
      return;
    }

    setSubmitting(true);
    setStockError(null);
    const endpoint =
      stockModal.mode === 'opening'
        ? `businesses/${businessId}/products/${stockModal.product.id}/opening-balance`
        : `businesses/${businessId}/products/${stockModal.product.id}/adjustments`;

    const body =
      stockModal.mode === 'opening'
        ? { quantity: parseInt(stockQuantity, 10) || 0, reason: stockReason.trim() }
        : { delta: parseInt(stockQuantity, 10) || 0, reason: stockReason.trim() };

    const res = await bizpilotFetch(endpoint, {
      method: 'POST',
      body,
    });

    if (!res.ok) {
      setStockError(res.error?.message || 'Failed to update stock');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setStockModal(null);
    setStockError(null);
    await fetchProducts();
  };

  const handleArchive = async () => {
    if (!businessId || !archiveProduct) return;

    setSubmitting(true);
    setArchiveError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/products/${archiveProduct.id}/archive`, {
      method: 'POST',
      body: {
        reason: archiveReason.trim() ? archiveReason.trim() : undefined,
      },
    });

    if (!res.ok) {
      setArchiveError(res.error?.message || 'Failed to archive product');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setArchiveProduct(null);
    setArchiveReason('');
    setArchiveError(null);
    await fetchProducts();
  };

  if (!businessId) {
    return (
      <EmptyState
        icon={Package}
        title="No Workspace Selected"
        description="Select or create a business workspace to view and manage products."
      />
    );
  }

  if (!hasModule('retail')) {
    return (
      <EmptyState
        icon={Package}
        title="Retail Module Disabled"
        description="The Retail module is not enabled for this workspace. Enable Retail in Settings to manage products."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Retail Product Catalog</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage physical stock on hand, retail price tags, and inventory replenishment.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreateModal} size="sm" className="shrink-0">
            <Plus className="h-4 w-4 mr-1.5" />
            Add Product
          </Button>
        )}
      </div>

      {!canViewCostMargin && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 border p-3 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4 text-primary shrink-0" />
          <span>
            <strong>Role Protection:</strong> Product unit costs and gross profit margin projections are restricted to Administrators and Owners.
          </span>
        </div>
      )}

      {/* Search Bar */}
      <Card>
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              placeholder="Search by product name or SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
          <div className="text-xs text-muted-foreground">
            {products.length} product{products.length === 1 ? '' : 's'} cataloged
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No products cataloged"
          description={
            searchQuery
              ? 'No products match your search query.'
              : 'Add your retail merchandise to begin tracking stock and making sales.'
          }
          actionLabel={isAdmin ? 'Add Product' : undefined}
          onAction={isAdmin ? openCreateModal : undefined}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Product Name</TableHead>
                <TableHead className="text-right">Retail Price (₹)</TableHead>
                {canViewCostMargin && <TableHead className="text-right">Unit Cost (₹)</TableHead>}
                <TableHead className="text-right">Stock On Hand</TableHead>
                <TableHead>Status</TableHead>
                {isAdmin && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product) => {
                const stock = parseInt(product.stockOnHand || '0', 10);
                const minStock = parseInt(product.minimumStock || '0', 10);
                const isLowStock = stock <= minStock;

                return (
                  <TableRow key={product.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {product.sku}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {product.name}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium">
                      {formatInr(product.unitPrice)}
                    </TableCell>
                    {canViewCostMargin && (
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">
                        {product.unitCost ? formatInr(product.unitCost) : '—'}
                      </TableCell>
                    )}
                    <TableCell className="text-right font-mono font-bold">
                      <div className="flex items-center justify-end gap-1.5">
                        {isLowStock && (
                          <span title="Low stock threshold reached">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                          </span>
                        )}
                        <span className={cn(stock === 0 ? 'text-destructive' : isLowStock ? 'text-amber-600' : 'text-foreground')}>
                          {stock}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={product.status === 'active' ? 'success' : 'outline'} className="text-[10px]">
                        {product.status}
                      </Badge>
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/inventory?productId=${product.id}`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                              title="View inventory movements"
                            >
                              <Layers className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setStockModal({ product, mode: 'adjust' });
                              setStockQuantity('1');
                              setStockReason('');
                            }}
                            className="h-8 w-8 p-0"
                            title="Adjust inventory"
                          >
                            <Sliders className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditModal(product)}
                            className="h-8 w-8 p-0"
                            title="Edit product"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          {product.status === 'active' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setArchiveProduct(product);
                                setArchiveReason('');
                              }}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                              title="Archive product"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Create Product Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onClose={() => setCreateOpen(false)}>
          <DialogHeader>
            <DialogTitle>Add New Retail Product</DialogTitle>
            <DialogDescription>
              Register a physical merchandise item in your retail inventory.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Product Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Basmati Rice 5kg or Cotton Crewneck T-Shirt"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                SKU / Barcode <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. BR-5KG-01"
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Retail Price (₹) <span className="text-destructive">*</span>
                </label>
                <MoneyInput
                  value={formUnitPrice}
                  onChange={setFormUnitPrice}
                  placeholder="0.00"
                  required
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Unit Cost (₹)</label>
                <MoneyInput
                  value={formUnitCost}
                  onChange={setFormUnitCost}
                  placeholder="0.00"
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Low Stock Alert Threshold</label>
              <Input
                type="number"
                min="0"
                value={formMinStock}
                onChange={(e) => setFormMinStock(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Save Product'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Product Modal */}
      <Dialog open={Boolean(editProduct)} onOpenChange={(open) => !open && setEditProduct(null)}>
        <DialogContent onClose={() => setEditProduct(null)}>
          <DialogHeader>
            <DialogTitle>Edit Product</DialogTitle>
            <DialogDescription>Update retail price, SKU, or thresholds.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdate} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Product Name</label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">SKU</label>
              <Input
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Retail Price (₹)</label>
                <MoneyInput
                  value={formUnitPrice}
                  onChange={setFormUnitPrice}
                  required
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Unit Cost (₹)</label>
                <MoneyInput
                  value={formUnitCost}
                  onChange={setFormUnitCost}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Low Stock Threshold</label>
              <Input
                type="number"
                min="0"
                value={formMinStock}
                onChange={(e) => setFormMinStock(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditProduct(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Update Product'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock Adjustment Modal */}
      <Dialog
        open={Boolean(stockModal)}
        onOpenChange={(open) => {
          if (!open) {
            setStockModal(null);
            setStockError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setStockModal(null);
            setStockError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {stockModal?.mode === 'opening' ? 'Set Opening Stock' : 'Adjust Inventory Stock'}
            </DialogTitle>
            <DialogDescription>
              Update stock for <strong>{stockModal?.product.name}</strong> (Current on hand: {stockModal?.product.stockOnHand}).
              Every stock movement is recorded in the append-only inventory ledger.
            </DialogDescription>
          </DialogHeader>

          {stockError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {stockError}
            </div>
          )}

          <form onSubmit={handleStockAction} className="space-y-4 my-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                {stockModal?.mode === 'opening' ? 'Opening Quantity (Units)' : 'Stock Delta (+/- Units)'}{' '}
                <span className="text-destructive">*</span>
              </label>
              <Input
                type="number"
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                placeholder={stockModal?.mode === 'opening' ? '100' : 'e.g. 10 or -5'}
                required
                disabled={submitting}
              />
              <p className="text-[11px] text-muted-foreground">
                {stockModal?.mode === 'opening'
                  ? 'Establishes initial inventory on hand.'
                  : 'Enter positive integer to add stock (restock), negative to deduct stock (spoilage/damage).'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Operational Reason <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Shipment received, damaged packaging, inventory count audit"
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setStockModal(null); setStockError(null); }} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Updating...' : 'Confirm Movement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive Modal */}
      <Dialog
        open={Boolean(archiveProduct)}
        onOpenChange={(open) => {
          if (!open) {
            setArchiveProduct(null);
            setArchiveError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setArchiveProduct(null);
            setArchiveError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Archive Product</DialogTitle>
            <DialogDescription>
              Are you sure you want to archive <strong>{archiveProduct?.name}</strong>?
              Archived products cannot be selected for new sales, but past transactions and movement history remain intact.
            </DialogDescription>
          </DialogHeader>

          {archiveError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {archiveError}
            </div>
          )}

          <div className="space-y-3 my-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Reason for archiving</label>
            <Input
              placeholder="e.g. Discontinued SKU, manufacturer stopped production"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setArchiveProduct(null); setArchiveError(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleArchive} disabled={submitting}>
              {submitting ? 'Archiving...' : 'Archive Product'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
