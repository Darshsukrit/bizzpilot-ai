'use client';

import * as React from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { Card, CardContent } from '../../components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { Users, Plus, Search, Edit2, Archive, Phone, Mail, MapPin, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface Contact {
  id: string;
  businessId: string;
  name: string;
  roles: Array<'customer' | 'supplier' | 'client'>;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  status: 'active' | 'archived';
  version: number;
  createdAt: string;
  updatedAt: string;
}

export default function ContactsPage() {
  const { businessId } = useWorkspace();
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<'all' | 'customer' | 'supplier' | 'client'>('all');
  const [error, setError] = React.useState<string | null>(null);

  // Modals state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editContact, setEditContact] = React.useState<Contact | null>(null);
  const [archiveContact, setArchiveContact] = React.useState<Contact | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [archiveError, setArchiveError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Form fields
  const [formName, setFormName] = React.useState('');
  const [formRoles, setFormRoles] = React.useState<Array<'customer' | 'supplier' | 'client'>>(['customer']);
  const [formEmail, setFormEmail] = React.useState('');
  const [formPhone, setFormPhone] = React.useState('');
  const [formAddress, setFormAddress] = React.useState('');

  const fetchContacts = React.useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (roleFilter !== 'all') params.set('type', roleFilter);

    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await bizpilotFetch<{ items: Contact[] }>(`businesses/${businessId}/contacts${query}`, {
      method: 'GET',
    });

    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as Contact[];
      setContacts(items);
    } else {
      setError(res.error?.message || 'Failed to load contacts');
    }
    setLoading(false);
  }, [businessId, searchQuery, roleFilter]);

  React.useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  const openCreateModal = () => {
    setFormName('');
    setFormRoles(['customer']);
    setFormEmail('');
    setFormPhone('');
    setFormAddress('');
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditModal = (c: Contact) => {
    setEditContact(c);
    setFormName(c.name);
    setFormRoles([...c.roles]);
    setFormEmail(c.email || '');
    setFormPhone(c.phone || '');
    setFormAddress(c.address || '');
    setFormError(null);
  };

  const toggleRole = (r: 'customer' | 'supplier' | 'client') => {
    if (formRoles.includes(r)) {
      if (formRoles.length > 1) {
        setFormRoles(formRoles.filter((item) => item !== r));
      }
    } else {
      if (formRoles.length < 3) {
        setFormRoles([...formRoles, r]);
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;
    if (!formName.trim()) {
      setFormError('Contact name is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/contacts`, {
      method: 'POST',
      body: {
        name: formName.trim(),
        roles: formRoles,
        email: formEmail.trim() ? formEmail.trim() : null,
        phone: formPhone.trim() ? formPhone.trim() : null,
        address: formAddress.trim() ? formAddress.trim() : null,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to create contact');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setCreateOpen(false);
    await fetchContacts();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !editContact) return;

    setSubmitting(true);
    setFormError(null);

    const res = await bizpilotFetch(`businesses/${businessId}/contacts/${editContact.id}`, {
      method: 'PATCH',
      body: {
        expectedVersion: editContact.version,
        name: formName.trim(),
        roles: formRoles,
        email: formEmail.trim() ? formEmail.trim() : null,
        phone: formPhone.trim() ? formPhone.trim() : null,
        address: formAddress.trim() ? formAddress.trim() : null,
      },
    });

    if (!res.ok) {
      setFormError(res.error?.message || 'Failed to update contact');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setEditContact(null);
    await fetchContacts();
  };

  const handleArchive = async () => {
    if (!businessId || !archiveContact) return;

    setSubmitting(true);
    setArchiveError(null);
    const res = await bizpilotFetch(`businesses/${businessId}/contacts/${archiveContact.id}/archive`, {
      method: 'POST',
      body: {
        reason: archiveReason.trim() ? archiveReason.trim() : undefined,
      },
    });

    if (!res.ok) {
      setArchiveError(res.error?.message || 'Failed to archive contact');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setArchiveContact(null);
    setArchiveReason('');
    setArchiveError(null);
    await fetchContacts();
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contacts Directory</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage your customers, clients, and suppliers across your business.
          </p>
        </div>
        <Button onClick={openCreateModal} size="sm" className="shrink-0">
          <Plus className="h-4 w-4 mr-1.5" />
          Add Contact
        </Button>
      </div>

      {/* Filters & Search */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
              {(['all', 'customer', 'client', 'supplier'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRoleFilter(r)}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap',
                    roleFilter === r
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {r === 'all' ? 'All Roles' : `${r}s`}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table / Results */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center text-destructive">
          <AlertCircle className="h-8 w-8 mx-auto mb-2 text-destructive" />
          <h3 className="font-semibold">{error}</h3>
        </Card>
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No contacts found"
          description={
            searchQuery || roleFilter !== 'all'
              ? 'Try modifying your search or filter criteria.'
              : 'Add your first customer, client, or supplier to get started.'
          }
          actionLabel="Add Contact"
          onAction={openCreateModal}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Contact Name</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((contact) => (
                <TableRow key={contact.id}>
                  <TableCell className="font-medium text-foreground">
                    {contact.name}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {contact.roles.map((r) => (
                        <Badge key={r} variant="outline" className="text-[10px] uppercase font-mono">
                          {r}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    {contact.email ? (
                      <span className="flex items-center gap-1">
                        <Mail className="h-3 w-3 shrink-0" />
                        {contact.email}
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    {contact.phone ? (
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3 shrink-0" />
                        {contact.phone}
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs truncate max-w-[180px]">
                    {contact.address ? (
                      <span className="flex items-center gap-1" title={contact.address}>
                        <MapPin className="h-3 w-3 shrink-0" />
                        {contact.address}
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={contact.status === 'active' ? 'success' : 'outline'} className="text-[10px]">
                      {contact.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditModal(contact)}
                        className="h-8 w-8 p-0"
                        title="Edit contact"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      {contact.status === 'active' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setArchiveContact(contact);
                            setArchiveReason('');
                          }}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          title="Archive contact"
                        >
                          <Archive className="h-3.5 w-3.5" />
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

      {/* Create Contact Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onClose={() => setCreateOpen(false)}>
          <DialogHeader>
            <DialogTitle>Add New Contact</DialogTitle>
            <DialogDescription>
              Create a customer, supplier, or client for your transactions.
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
                Full Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Ramesh Kumar or Global Supplies Ltd"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Roles (Select 1 to 3) <span className="text-destructive">*</span>
              </label>
              <div className="flex gap-2">
                {(['customer', 'client', 'supplier'] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => toggleRole(r)}
                    className={cn(
                      'px-3 py-1.5 rounded-md border text-xs font-medium capitalize transition-all',
                      formRoles.includes(r)
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-input bg-background hover:bg-muted text-muted-foreground'
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Email</label>
                <Input
                  type="email"
                  placeholder="name@example.com"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Phone</label>
                <Input
                  placeholder="+91 98765 43210"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Billing / Physical Address</label>
              <Input
                placeholder="Street address, City, Pincode"
                value={formAddress}
                onChange={(e) => setFormAddress(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Save Contact'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Contact Modal */}
      <Dialog open={Boolean(editContact)} onOpenChange={(open) => !open && setEditContact(null)}>
        <DialogContent onClose={() => setEditContact(null)}>
          <DialogHeader>
            <DialogTitle>Edit Contact</DialogTitle>
            <DialogDescription>Update contact information.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdate} className="space-y-4 my-2">
            {formError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Full Name</label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Roles</label>
              <div className="flex gap-2">
                {(['customer', 'client', 'supplier'] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => toggleRole(r)}
                    className={cn(
                      'px-3 py-1.5 rounded-md border text-xs font-medium capitalize transition-all',
                      formRoles.includes(r)
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-input bg-background hover:bg-muted text-muted-foreground'
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Email</label>
                <Input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground">Phone</label>
                <Input
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Address</label>
              <Input
                value={formAddress}
                onChange={(e) => setFormAddress(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditContact(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Update Contact'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive Confirmation Modal */}
      <Dialog
        open={Boolean(archiveContact)}
        onOpenChange={(open) => {
          if (!open) {
            setArchiveContact(null);
            setArchiveError(null);
          }
        }}
      >
        <DialogContent
          onClose={() => {
            setArchiveContact(null);
            setArchiveError(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Archive Contact</DialogTitle>
            <DialogDescription>
              Are you sure you want to archive <strong>{archiveContact?.name}</strong>?
              Archived contacts remain in historical transactions but cannot be selected for new sales or invoices.
            </DialogDescription>
          </DialogHeader>

          {archiveError && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md border border-destructive/20 my-2">
              {archiveError}
            </div>
          )}

          <div className="space-y-3 my-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Reason for archiving (Optional)
            </label>
            <Input
              placeholder="e.g. Inactive account, duplicate contact"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setArchiveContact(null); setArchiveError(null); }} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleArchive} disabled={submitting}>
              {submitting ? 'Archiving...' : 'Archive Contact'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
