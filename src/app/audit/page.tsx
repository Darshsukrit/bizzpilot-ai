'use client';

import * as React from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  RotateCcw,
  Search,
  Filter,
  AlertTriangle,
  User,
  ChevronDown,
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
import { EmptyState } from '../../components/ui/empty-state';

interface AuditEvent {
  id: string;
  businessId: string;
  actorUserId: string;
  action: string;
  objectType: string;
  objectId: string | null;
  outcome: 'success' | 'failure' | 'denied' | string;
  requestId: string;
  createdAt: string;
}

export default function AuditPage() {
  const { businessId, user } = useWorkspace();
  const { role, isAdmin } = useRole();

  const [events, setEvents] = React.useState<AuditEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Filters
  const [filterOutcome, setFilterOutcome] = React.useState<string>('all');
  const [searchAction, setSearchAction] = React.useState<string>('');

  const fetchAuditEvents = React.useCallback(
    async (cursor?: string) => {
      if (!businessId) return;

      if (!cursor) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      let url = `businesses/${businessId}/audit-events?limit=25`;
      if (cursor) {
        url += `&cursor=${encodeURIComponent(cursor)}`;
      }

      const res = await bizpilotFetch<{ items: AuditEvent[]; nextCursor?: string | null }>(url);

      if (!res.ok) {
        setError(res.error?.message || 'Failed to load audit events');
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      const newItems = res.data?.items || [];
      if (!cursor) {
        setEvents(newItems);
      } else {
        setEvents((prev) => [...prev, ...newItems]);
      }

      setNextCursor(res.data?.nextCursor || null);
      setLoading(false);
      setLoadingMore(false);
    },
    [businessId]
  );

  React.useEffect(() => {
    setEvents([]);
    setNextCursor(null);
    setError(null);
    if (businessId && isAdmin) {
      fetchAuditEvents();
    } else {
      setLoading(false);
    }
  }, [businessId, isAdmin, fetchAuditEvents]);

  if (!businessId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Log</h1>
          <p className="text-sm text-muted-foreground">
            System security and operational compliance trail.
          </p>
        </div>
        <Card className="p-8 text-center">
          <h3 className="text-lg font-medium">No Workspace Selected</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Select or create a business workspace to inspect its audit log.
          </p>
        </Card>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Log</h1>
          <p className="text-sm text-muted-foreground">
            System security and operational compliance trail.
          </p>
        </div>
        <Card className="border-destructive/30 p-8 text-center bg-destructive/5">
          <ShieldAlert className="mx-auto h-12 w-12 text-destructive mb-3" />
          <h3 className="text-lg font-medium text-destructive">Restricted Access</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Access to the immutable audit event log is restricted to Administrators and Owners.
            Your current assigned role is <span className="font-semibold">{role}</span>.
          </p>
        </Card>
      </div>
    );
  }

  const filteredEvents = events.filter((ev) => {
    if (filterOutcome !== 'all' && ev.outcome !== filterOutcome) return false;
    if (searchAction.trim()) {
      const q = searchAction.toLowerCase();
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.objectType.toLowerCase().includes(q) ||
        ev.actorUserId.toLowerCase().includes(q) ||
        ev.requestId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System Audit Log</h1>
          <p className="text-sm text-muted-foreground">
            Immutable tamper-evident record of all command executions, state changes, and access denials.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchAuditEvents()}
          disabled={loading}
          className="gap-1.5 self-start"
        >
          <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm font-medium flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search action, object type, actor, or request ID..."
            value={searchAction}
            onChange={(e) => setSearchAction(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <select
            value={filterOutcome}
            onChange={(e) => setFilterOutcome(e.target.value)}
            className="rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">All Outcomes</option>
            <option value="success">Success Only</option>
            <option value="failure">Failure Only</option>
            <option value="denied">Denied / Forbidden Only</option>
          </select>
        </div>
      </div>

      {/* Events Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Audit Ledger ({filteredEvents.length} displayed)
          </CardTitle>
          <CardDescription>
            Chronological log with server-posted timestamps and correlation request IDs.
          </CardDescription>
        </CardHeader>

        {loading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Loading audit events...
          </div>
        ) : filteredEvents.length === 0 ? (
          <CardContent className="py-8">
            <EmptyState
              icon={ShieldAlert}
              title="No audit events matched"
              description="No audit logs matched your search filters, or no operational commands have been executed yet."
            />
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp (UTC)</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Actor User</TableHead>
                  <TableHead className="text-right">Request ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEvents.map((ev) => {
                  const isVoidOrReverse =
                    ev.action.includes('void') || ev.action.includes('reverse');
                  const isCreation =
                    ev.action.startsWith('create_') ||
                    ev.action.startsWith('post_') ||
                    ev.action.startsWith('record_');

                  let actionVariant: 'default' | 'secondary' | 'outline' | 'destructive' = 'secondary';
                  if (isVoidOrReverse) actionVariant = 'destructive';
                  else if (isCreation) actionVariant = 'default';

                  let outcomeVariant: 'default' | 'secondary' | 'destructive' | 'outline' = 'secondary';
                  let outcomeClass = '';

                  if (ev.outcome === 'success') {
                    outcomeVariant = 'secondary';
                    outcomeClass = 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20';
                  } else if (ev.outcome === 'denied') {
                    outcomeVariant = 'destructive';
                    outcomeClass = 'text-amber-600 bg-amber-500/10 border-amber-500/20';
                  } else if (ev.outcome === 'failure') {
                    outcomeVariant = 'destructive';
                  }

                  const isCurrentUser = ev.actorUserId === user?.id;

                  return (
                    <TableRow key={ev.id}>
                      <TableCell className="text-xs text-muted-foreground font-mono whitespace-nowrap">
                        {new Date(ev.createdAt).toLocaleString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </TableCell>
                      <TableCell>
                        <Badge variant={actionVariant} className="text-xs font-mono">
                          {ev.action}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <span className="text-xs font-semibold capitalize">
                            {ev.objectType.replace('_', ' ')}
                          </span>
                          {ev.objectId && (
                            <p className="text-[10px] font-mono text-muted-foreground">
                              {ev.objectId.slice(0, 13)}...
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={outcomeVariant} className={`text-xs font-semibold uppercase ${outcomeClass}`}>
                          {ev.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <User className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span title={ev.actorUserId}>
                            {ev.actorUserId.slice(0, 8)}...
                          </span>
                          {isCurrentUser && (
                            <Badge variant="outline" className="text-[9px] py-0 px-1">
                              You
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono text-muted-foreground">
                        <span title={`Request ID: ${ev.requestId}`}>
                          {ev.requestId.slice(0, 8)}...
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Cursor Pagination */}
        {nextCursor && (
          <div className="p-4 border-t flex justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchAuditEvents(nextCursor)}
              disabled={loadingMore}
              className="gap-1.5 text-xs"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              {loadingMore ? 'Loading next page...' : 'Load Older Events'}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
