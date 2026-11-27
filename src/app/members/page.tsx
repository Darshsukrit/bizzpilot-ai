'use client';

import * as React from 'react';
import {
  Users,
  UserCheck,
  UserX,
  Edit2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Info,
  UserPlus,
  Mail,
  Copy,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/card';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/table';
import { Badge } from '../../components/ui/badge';
import { RoleBadge } from '../../components/ui/role-badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/dialog';
import type { Role } from '../../lib/contracts';

interface Membership {
  id: string; // userId in projection
  userId: string;
  businessId: string;
  role: Role;
  status: 'active' | 'inactive';
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface BusinessInvitation {
  id: string;
  businessId: string;
  email: string;
  role: 'admin' | 'member';
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  version: number;
  expiresAt: string;
  createdAt: string;
}

export default function MembersPage() {
  const { businessId, user } = useWorkspace();
  const { isOwner, isAdmin } = useRole();

  const [memberships, setMemberships] = React.useState<Membership[]>([]);
  const [invitations, setInvitations] = React.useState<BusinessInvitation[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Invite Modal
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<'admin' | 'member'>('member');
  const [latestInviteLink, setLatestInviteLink] = React.useState<string | null>(null);
  const [busyInvId, setBusyInvId] = React.useState<string | null>(null);

  // Edit Member Modal
  const [editMember, setEditMember] = React.useState<Membership | null>(null);
  const [editRole, setEditRole] = React.useState<'admin' | 'member'>('member');
  const [editStatus, setEditStatus] = React.useState<'active' | 'inactive'>('active');
  const [submitting, setSubmitting] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);

  const fetchMemberships = React.useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError(null);

    const res = await bizpilotFetch<{ items: Membership[] }>(`businesses/${businessId}/memberships`);
    if (!res.ok) {
      setError(res.error?.message || 'Failed to load team memberships');
      setLoading(false);
      return;
    }

    setMemberships(res.data?.items || []);
    if (isAdmin) {
      const invRes = await bizpilotFetch<{ items: BusinessInvitation[] }>(`businesses/${businessId}/invitations?limit=50`);
      if (invRes.ok) {
        setInvitations((invRes.items ?? invRes.data?.items ?? []) as BusinessInvitation[]);
      }
    } else {
      setInvitations([]);
    }
    setLoading(false);
  }, [businessId, isAdmin]);

  React.useEffect(() => {
    if (businessId) {
      fetchMemberships();
    } else {
      setMemberships([]);
      setLoading(false);
    }
  }, [businessId, fetchMemberships]);

  const openEditModal = (member: Membership) => {
    setEditMember(member);
    setEditRole(member.role === 'admin' ? 'admin' : 'member');
    setEditStatus(member.status);
    setModalError(null);
  };

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !editMember) return;

    if (!isOwner) {
      setModalError('Only the business Owner has authority to update membership roles.');
      return;
    }

    setSubmitting(true);
    setModalError(null);

    const res = await bizpilotFetch(
      `businesses/${businessId}/memberships/${editMember.userId}`,
      {
        method: 'PATCH',
        body: {
          expectedVersion: editMember.version,
          role: editRole,
          status: editStatus,
        },
      }
    );

    if (!res.ok) {
      setModalError(res.error?.message || 'Failed to update membership');
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setEditMember(null);
    setSuccessMsg('Membership updated successfully.');
    await fetchMemberships();
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !isAdmin || !inviteEmail.trim()) return;
    setSubmitting(true);
    setModalError(null);
    setLatestInviteLink(null);

    const res = await bizpilotFetch<{ id: string; inviteToken?: string }>(
      `businesses/${businessId}/invitations`,
      {
        method: 'POST',
        body: {
          email: inviteEmail.trim(),
          role: isOwner ? inviteRole : 'member',
        },
      }
    );

    if (!res.ok) {
      setModalError(
        res.error?.code === 'CONFLICT'
          ? 'A pending invitation already exists for this email.'
          : res.error?.message || 'Failed to create invitation'
      );
      setSubmitting(false);
      return;
    }

    if (res.data?.inviteToken && typeof window !== 'undefined') {
      setLatestInviteLink(`${window.location.origin}/login?invite=${encodeURIComponent(res.data.inviteToken)}`);
    }
    setSubmitting(false);
    setInviteEmail('');
    setSuccessMsg('Invitation created.');
    await fetchMemberships();
  };

  const handleInvitationAction = async (inv: BusinessInvitation, action: 'resend' | 'revoke') => {
    if (!businessId || !isAdmin) return;
    setBusyInvId(inv.id);
    setError(null);
    const res = await bizpilotFetch<{ inviteToken?: string }>(
      `businesses/${businessId}/invitations/${inv.id}/${action}`,
      {
        method: 'POST',
        body: { expectedVersion: inv.version },
      }
    );
    if (res.ok) {
      if (action === 'resend' && res.data?.inviteToken && typeof window !== 'undefined') {
        setLatestInviteLink(`${window.location.origin}/login?invite=${encodeURIComponent(res.data.inviteToken)}`);
      }
      setSuccessMsg(`Invitation ${action === 'resend' ? 'resent' : 'revoked'}.`);
      await fetchMemberships();
    } else {
      setError(res.error?.message || `Failed to ${action} invitation`);
    }
    setBusyInvId(null);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Team Members & Access</h1>
          <p className="text-sm text-muted-foreground">
            Manage workspace memberships and role-based operational authorities.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchMemberships}
            disabled={loading}
            className="gap-1.5"
          >
            <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              onClick={() => {
                setModalError(null);
                setLatestInviteLink(null);
                setInviteRole('member');
                setInviteOpen(true);
              }}
              className="gap-1.5"
            >
              <UserPlus className="h-4 w-4" />
              Invite Member
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm font-medium flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-md bg-emerald-500/10 p-3 text-emerald-600 text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Role Authority Summary Card */}
      <Card className="bg-muted/20 border-muted">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Info className="h-4 w-4 text-primary" />
            Authority Matrix Overview
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs space-y-2 text-muted-foreground">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="rounded border bg-background p-2.5 space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <RoleBadge role="owner" /> Owner
              </span>
              <p className="text-[11px]">
                Full authority: timezone, currency, module toggles, membership assignment, financial
                corrections, and audit logs.
              </p>
            </div>
            <div className="rounded border bg-background p-2.5 space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <RoleBadge role="admin" /> Administrator
              </span>
              <p className="text-[11px]">
                Operational management: voiding sales, reversing expenses & payments, inventory
                adjustments, product unit cost visibility, audit logs.
              </p>
            </div>
            <div className="rounded border bg-background p-2.5 space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <RoleBadge role="member" /> Member
              </span>
              <p className="text-[11px]">
                Daily front-line staff: create contacts, post sales, record invoices, record own
                expenses. Unit costs shielded; corrections forbidden.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Memberships Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            Workspace Team Members ({memberships.length})
          </CardTitle>
          <CardDescription>
            Active and inactive operators assigned to this tenant workspace.
          </CardDescription>
        </CardHeader>

        {loading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Loading team roster...
          </div>
        ) : memberships.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No memberships found for this workspace.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User / Identity</TableHead>
                <TableHead>Assigned Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Enrolled At</TableHead>
                <TableHead>Version</TableHead>
                {isOwner && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {memberships.map((m) => {
                const isCurrentUser = m.userId === user?.id;

                return (
                  <TableRow key={m.userId || m.id}>
                    <TableCell>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {m.userId.slice(0, 16)}...
                          </span>
                          {isCurrentUser && (
                            <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                              You
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          ID: {m.userId}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <RoleBadge role={m.role} />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={m.status === 'active' ? 'secondary' : 'outline'}
                        className={`text-xs gap-1 ${
                          m.status === 'active'
                            ? 'text-emerald-600 bg-emerald-500/10'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {m.status === 'active' ? (
                          <UserCheck className="h-3 w-3" />
                        ) : (
                          <UserX className="h-3 w-3" />
                        )}
                        {m.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {new Date(m.createdAt).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      v{m.version}
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right">
                        {m.role === 'owner' ? (
                          <span className="text-[11px] text-muted-foreground italic">
                            Workspace Owner
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditModal(m)}
                            className="h-8 w-8 p-0"
                            title="Edit membership"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Invitations Card (Owner / Admin) */}
      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              Workspace Invitations ({invitations.length})
            </CardTitle>
            <CardDescription>
              Pending, accepted, expired, and revoked invitations. Invited users join after signing in with the matching email.
            </CardDescription>
          </CardHeader>
          {latestInviteLink && !inviteOpen && (
            <div role="status" className="mx-6 mb-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-2">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Refreshed invitation link:
              </div>
              <div className="flex items-center gap-2">
                <Input value={latestInviteLink} readOnly className="font-mono text-[11px] h-8" aria-label="Refreshed invitation link" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigator.clipboard?.writeText(latestInviteLink)}
                  className="h-8 shrink-0"
                >
                  <Copy className="h-3.5 w-3.5 mr-1" />
                  Copy
                </Button>
              </div>
            </div>
          )}
          {invitations.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No invitations sent yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs">{inv.email}</TableCell>
                    <TableCell><RoleBadge role={inv.role} /></TableCell>
                    <TableCell>
                      <Badge variant={inv.status === 'accepted' ? 'default' : inv.status === 'pending' ? 'secondary' : 'outline'}>
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {(inv.status === 'pending' || inv.status === 'expired') && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyInvId === inv.id}
                            onClick={() => handleInvitationAction(inv, 'resend')}
                            className="h-7 text-xs"
                          >
                            Resend
                          </Button>
                        )}
                        {inv.status === 'pending' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyInvId === inv.id}
                            onClick={() => handleInvitationAction(inv, 'revoke')}
                            className="h-7 text-xs text-destructive"
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" />
                            Revoke
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}

      {/* Invite Member Modal */}
      <Dialog open={inviteOpen} onOpenChange={(open) => !open && setInviteOpen(false)}>
        <DialogContent onClose={() => setInviteOpen(false)}>
          <DialogHeader>
            <DialogTitle>Invite Team Member</DialogTitle>
            <DialogDescription>
              Create a secure workspace invitation for a teammate&apos;s business email.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateInvitation} className="space-y-4 my-2">
            {modalError && (
              <div role="alert" className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {modalError}
              </div>
            )}

            {latestInviteLink && (
              <div role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-2">
                <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                  Invitation link generated (share securely with the recipient):
                </div>
                <div className="flex items-center gap-2">
                  <Input value={latestInviteLink} readOnly className="font-mono text-[11px] h-8" aria-label="Invitation link" />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigator.clipboard?.writeText(latestInviteLink)}
                    className="h-8 shrink-0"
                  >
                    <Copy className="h-3.5 w-3.5 mr-1" />
                    Copy
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="invite-email" className="text-xs font-semibold uppercase text-muted-foreground block">
                Teammate Email
              </label>
              <Input
                id="invite-email"
                type="email"
                required
                placeholder="teammate@business.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="invite-role" className="text-xs font-semibold uppercase text-muted-foreground block">
                Role
              </label>
              <select
                id="invite-role"
                value={isOwner ? inviteRole : 'member'}
                onChange={(e) => setInviteRole(e.target.value as 'admin' | 'member')}
                disabled={!isOwner || submitting}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
              >
                <option value="member">Member (Standard operational access)</option>
                {isOwner && <option value="admin">Administrator (Owner-delegated ops & AI)</option>}
              </select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)} disabled={submitting}>
                Close
              </Button>
              <Button type="submit" disabled={submitting || !inviteEmail.trim()}>
                {submitting ? 'Sending...' : 'Create Invitation'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Member Modal */}
      <Dialog open={!!editMember} onOpenChange={(open) => !open && setEditMember(null)}>
        <DialogContent onClose={() => setEditMember(null)}>
          <DialogHeader>
            <DialogTitle>Update Team Member Role</DialogTitle>
            <DialogDescription>
              Assign operational authority or update active status for user {editMember?.userId.slice(0, 8)}...
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateMember} className="space-y-4 my-2">
            {modalError && (
              <div className="rounded-md bg-destructive/10 p-2.5 text-destructive text-xs">
                {modalError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Operational Role <span className="text-destructive">*</span>
              </label>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as 'admin' | 'member')}
                disabled={submitting}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="admin">Administrator (Full operational & correction authority)</option>
                <option value="member">Member (Daily operations, costs hidden, no corrections)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Membership Status <span className="text-destructive">*</span>
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as 'active' | 'inactive')}
                disabled={submitting}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="active">Active (Access granted)</option>
                <option value="inactive">Inactive (Access suspended)</option>
              </select>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditMember(null)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Updating...' : 'Save Role Assignment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
