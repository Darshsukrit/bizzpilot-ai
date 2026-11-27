'use client';

import * as React from 'react';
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
import { Layers, Plus, Search, Edit2, Archive, AlertCircle, ShieldAlert } from 'lucide-react';

export interface Service {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  unitPrice: string;
  unitCost?: string; // Restricted to Owner/Admin
  status: 'active' | 'archived';
  version: number;
  createdAt: string;
  updatedAt: string;
}

export default function ServicesPage() {
  const { businessId, hasModule } = useWorkspace();
  const { isAdmin, canViewCostMargin } = useRole();

  const [services, setServices] = React.useState<Service[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // Modals state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editService, setEditService] = React.useState<Service | null>(null);
  const [archiveService, setArchiveService] = React.useState<Service | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [archiveError, setArchiveError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Form states
  const [formName, setFormName] = React.useState('');
  const [formDescription, setFormDescription] = React.useState('');
  const [formUnitPrice, setFormUnitPrice] = React.useState('');
  const [formUnitCost, setFormUnitCost] = React.useState('0.00');

  const fetchServices = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());

    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await bizpilotFetch<{ items: Service[] }>(`businesses/${businessId}/services${query}`, {
      method: 'GET',
    });

    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as Service[];
      setServices(items);
    } else {
      setError(res.error?.message || 'Failed to load services');
    }
    setLoading(false);
  }, [businessId, searchQuery]);

  React.useEffect(() => {
    fetchServices();
  }, [fetchServices]);

  const openCreateModal = () => {
    setFormName('');
    setFormDescription('');
    setFormUnitPrice('');
    setFormUnitCost('0.00');
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditModal = (s: Service) => {
    setEditService(s);
    setFormName(s.name);
    setFormDescription(s.description || '');
    setFormUnitPrice(s.unitPrice);
    setFormUnitCost(s.unitCost || '0.00');
    setFormError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;

    if (!formName.trim()) {
      setFormError('Service name is required.');
      return;
    }
    if (!formUnitPrice || formUnitPrice === '0' || formUnitPrice === '0.00') {
      setFormError('Unit price must be greater than zero.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/services`, {
      method: 'POST',
      body: {
        name: formName.trim(),
        description: formDescription.trim() ? formDescription.trim() : undefined,
        unitPrice: formUnitPrice,
        unitCost: formUnitCost || '0.00',
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to create service');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setCreateOpen(false);
    await fetchServices();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !editService) return;

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/services/${editService.id}`, {
      method: 'PATCH',
      body: {
        expectedVersion: editService.version,
        name: formName.trim(),
        description: formDescription.trim() ? formDescription.trim() : undefined,
        unitPrice: formUnitPrice,
        unitCost: formUnitCost || '0.00',
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to update service');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setEditService(null);
    await fetchServices();
  };

  const handleArchive = async () => {
    if (!businessId || !archiveService) return;

    setSubmitting(true);
    setArchiveError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/services/${archiveService.id}/archive`, {
      method: 'POST',
      body: {
        reason: archiveReason.trim() ? archiveReason.trim() : undefined,
      },
    });

    if (!res.ok) {
      setArchiveError(res.error?.message || 'Failed to archive service');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setArchiveService(null);
    setArchiveReason('');
    setArchiveError(null);
    await fetchServices();
  };

  if (!businessId) {
    return (
      <EmptyState
        icon={Layers}
        title="No Workspace Selected"
        description="Select or create a business workspace to manage services."
      />
    );
  }

  if (!hasModule('service')) {
    return (
      <EmptyState
        icon={Layers}
        title="Service Module Disabled"
        description="The Service module is not enabled for this workspace. Enable Service in Settings to manage offerings."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Services Catalog</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure billable services, hourly packages, and consulting offerings.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreateModal} size="sm" className="shrink-0">
            <Plus className="h-4 w-4 mr-1.5" />
            Add Service
          </Button>
        )}
      </div>

      {!canViewCostMargin && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 border p-3 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4 text-primary shrink-0" />
          <span>
            <strong>Role Protection:</strong> Direct unit cost and profit margin fields are restricted to business Administrators and Owners.
          </span>
        </div>
      )}

      {/* Search Bar */}
      <Card>
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              placeholder="Search services..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
          <div className="text-xs text-muted-foreground">
            {services.length} active service{services.length === 1 ? '' : 's'}
          </div>
        </CardContent>
      </Card>

      {/* Services Table */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : services.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No services found"
          description={
            searchQuery
              ? 'No services match your search term.'
              : 'Add your professional services to start issuing client invoices.'
          }
          actionLabel={isAdmin ? 'Add Service' : undefined}
          onAction={isAdmin ? openCreateModal : undefined}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Unit Rate (₹)</TableHead>
                {canViewCostMargin && <TableHead className="text-right">Unit Cost (₹)</TableHead>}
                <TableHead>Status</TableHead>
                {isAdmin && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.map((service) => (
                <TableRow key={service.id}>
                  <TableCell className="font-medium text-foreground">
                    {service.name}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[300px] truncate">
                    {service.description || '—'}
                  </TableCell>
                  <TableCell className="text-right font-mono font-medium">
                    {formatInr(service.unitPrice)}
                  </TableCell>
                  {canViewCostMargin && (
                    <TableCell className="text-right font-mono text-xs text-muted-foreground">
                      {service.unitCost ? formatInr(service.unitCost) : '—'}
                    </TableCell>
                  )}
                  <TableCell>
                    <Badge variant={service.status === 'active' ? 'success' : 'outline'} className="text-[10px]">
                      {service.status}
                    </Badge>
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(service)}
                          className="h-8 w-8 p-0"
                          title="Edit service"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        {service.status === 'active' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setArchiveService(service);
                              setArchiveReason('');
                            }}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            title="Archive service"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Create Service Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onClose={() => setCreateOpen(false)}>
          <DialogHeader>
            <DialogTitle>Add New Service</DialogTitle>
            <DialogDescription>
              Define a service rate to use in client invoices and milestone contracts.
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
                Service Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Legal Consulting (Hourly) or Design Retainer"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Description</label>
              <Input
                placeholder="Deliverables, scope, or hourly rate terms"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Billable Rate (₹) <span className="text-destructive">*</span>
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
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Unit Cost (₹)
                </label>
                <MoneyInput
                  value={formUnitCost}
                  onChange={setFormUnitCost}
                  placeholder="0.00"
                  disabled={submitting}
                />
                <p className="text-[10px] text-muted-foreground">Restricted to Admins and Owners.</p>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Save Service'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Service Modal */}
      <Dialog open={Boolean(editService)} onOpenChange={(open) => !open && setEditService(null)}>
        <DialogContent onClose={() => setEditService(null)}>
          <DialogHeader>
            <DialogTitle>Edit Service</DialogTitle>
            <DialogDescription>Modify service details and pricing.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdate} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Service Name</label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Billable Rate (₹)</label>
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

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditService(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Update Service'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive Service Modal */}
      <Dialog
        open={Boolean(archiveService)}
        onOpenChange={(open) => {
          if (!open) {
            setArchiveService(null);
            setArchiveError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setArchiveService(null);
            setArchiveError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Archive Service</DialogTitle>
            <DialogDescription>
              Are you sure you want to archive <strong>{archiveService?.name}</strong>?
              Archived services cannot be selected for new invoices, but existing issued invoices remain intact.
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
              placeholder="e.g. Discontinued package, replaced with new offering"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setArchiveService(null); setArchiveError(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleArchive} disabled={submitting}>
              {submitting ? 'Archiving...' : 'Archive Service'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
