'use client';

import * as React from 'react';
import {
  FileText,
  Upload,
  RefreshCw,
  Trash2,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Clock,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch, bizpilotUploadBinary } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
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
import { cn } from '../../lib/utils';

type DocStatus =
  | 'upload_pending'
  | 'processing'
  | 'ready'
  | 'processing_failed'
  | 'unsupported_scanned_pdf'
  | 'deletion_pending'
  | 'deletion_failed';

interface DocumentItem {
  id: string;
  businessId: string;
  title: string;
  mimeType: 'application/pdf' | 'text/plain';
  sizeBytes: number;
  status: DocStatus;
  processingVersion: number;
  pageCount?: number | null;
  charCount?: number | null;
  lastSafeError?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface DocumentJobItem {
  id: string;
  jobType: string;
  status: 'queued' | 'processing' | 'retry_wait' | 'completed' | 'failed' | 'cancelled';
  attemptCount: number;
  lastSafeError?: string | null;
  createdAt: string;
  updatedAt: string;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MiB

const STATUS_BADGE: Record<DocStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  ready: 'default',
  processing: 'secondary',
  upload_pending: 'outline',
  deletion_pending: 'outline',
  processing_failed: 'destructive',
  unsupported_scanned_pdf: 'destructive',
  deletion_failed: 'destructive',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentsPage() {
  const { businessId, currentWorkspace, hasModule, loading: workspaceLoading } = useWorkspace();
  const { isAdmin } = useRole();
  const docsEnabled = hasModule('documents');

  const [highlightId, setHighlightId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const h = new URLSearchParams(window.location.search).get('highlight');
      if (h) setHighlightId(h);
    }
  }, []);

  const [documents, setDocuments] = React.useState<DocumentItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Upload state
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [docTitle, setDocTitle] = React.useState('');
  const [uploading, setUploading] = React.useState(false);
  const [uploadStep, setUploadStep] = React.useState<string | null>(null);

  // Inspect & Delete dialogs
  const [inspectDoc, setInspectDoc] = React.useState<DocumentItem | null>(null);
  const [inspectJobs, setInspectJobs] = React.useState<DocumentJobItem[]>([]);
  const [loadingJobs, setLoadingJobs] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<DocumentItem | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const pollCountRef = React.useRef(0);

  const fetchDocuments = React.useCallback(async () => {
    if (!businessId || !docsEnabled) {
      setDocuments([]);
      setLoading(false);
      return;
    }
    const res = await bizpilotFetch<{ items: DocumentItem[] }>(`businesses/${businessId}/documents?limit=50`);
    if (res.ok) {
      setDocuments((res.items ?? res.data?.items ?? []) as DocumentItem[]);
      setError(null);
    } else {
      setError(res.error?.message || 'Failed to load documents.');
    }
    setLoading(false);
  }, [businessId, docsEnabled]);

  React.useEffect(() => {
    setLoading(true);
    pollCountRef.current = 0;
    fetchDocuments();
  }, [fetchDocuments]);

  // Bounded polling while any document is in-flight
  React.useEffect(() => {
    const hasInFlight = documents.some(
      (d) => d.status === 'upload_pending' || d.status === 'processing' || d.status === 'deletion_pending'
    );
    if (!hasInFlight || pollCountRef.current >= 15) return;
    const timer = setTimeout(() => {
      pollCountRef.current += 1;
      fetchDocuments();
    }, 4000);
    return () => clearTimeout(timer);
  }, [documents, fetchDocuments]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_BYTES || file.size === 0) {
      setError('File size must be between 1 byte and 10 MiB.');
      setSelectedFile(null);
      return;
    }
    const mime =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        ? 'application/pdf'
        : file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')
          ? 'text/plain'
          : null;
    if (!mime) {
      setError('Only PDF (.pdf) and plain text (.txt) files are supported.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    if (!docTitle.trim()) {
      setDocTitle(file.name.slice(0, 200));
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !selectedFile || uploading || !isAdmin) return;

    const mimeType: 'application/pdf' | 'text/plain' =
      selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf')
        ? 'application/pdf'
        : 'text/plain';

    setUploading(true);
    setError(null);
    setFeedback(null);
    setUploadStep('1/3 Creating upload intent...');

    try {
      const intentRes = await bizpilotFetch<{ id: string; version: number }>(
        `businesses/${businessId}/documents/upload-intent`,
        {
          method: 'POST',
          body: {
            title: (docTitle.trim() || selectedFile.name).slice(0, 200),
            mimeType,
            sizeBytes: selectedFile.size,
          },
        }
      );

      if (!intentRes.ok || !intentRes.data?.id) {
        setError(intentRes.error?.message || 'Failed to initialize document upload.');
        setUploading(false);
        setUploadStep(null);
        return;
      }

      const docId = intentRes.data.id;
      const version = intentRes.data.version ?? 1;

      setUploadStep('2/3 Uploading encrypted content to private storage...');
      const buffer = await selectedFile.arrayBuffer();
      const uploadRes = await bizpilotUploadBinary(
        `businesses/${businessId}/documents/${docId}/content`,
        buffer,
        mimeType
      );

      if (!uploadRes.ok) {
        setError(uploadRes.error?.message || 'Content upload interrupted. You can retry with a new upload.');
        setUploading(false);
        setUploadStep(null);
        await fetchDocuments();
        return;
      }

      setUploadStep('3/3 Queuing isolated parser job...');
      const completeRes = await bizpilotFetch(`businesses/${businessId}/documents/${docId}/complete`, {
        method: 'POST',
        body: { expectedVersion: version },
      });

      if (!completeRes.ok) {
        setError(completeRes.error?.message || 'Failed to finalize document upload.');
        setUploading(false);
        setUploadStep(null);
        await fetchDocuments();
        return;
      }

      setSelectedFile(null);
      setDocTitle('');
      pollCountRef.current = 0;
      setFeedback('Document uploaded and queued for isolated parsing.');
      await fetchDocuments();
    } finally {
      setUploading(false);
      setUploadStep(null);
    }
  };

  const openInspect = async (doc: DocumentItem) => {
    setInspectDoc(doc);
    setInspectJobs([]);
    if (!businessId) return;
    setLoadingJobs(true);
    const res = await bizpilotFetch<{ items: DocumentJobItem[] }>(
      `businesses/${businessId}/documents/${doc.id}/jobs?limit=20`
    );
    if (res.ok) {
      setInspectJobs((res.items ?? res.data?.items ?? []) as DocumentJobItem[]);
    }
    setLoadingJobs(false);
  };

  const handleReprocess = async (doc: DocumentItem) => {
    if (!businessId || !isAdmin) return;
    setBusyId(doc.id);
    setError(null);
    setFeedback(null);
    const res = await bizpilotFetch(`businesses/${businessId}/documents/${doc.id}/reprocess`, {
      method: 'POST',
      body: { expectedVersion: doc.version },
    });
    if (res.ok) {
      pollCountRef.current = 0;
      setFeedback(`Reprocessing queued for "${doc.title}".`);
      await fetchDocuments();
    } else {
      setError(res.error?.message || 'Failed to queue document reprocess.');
    }
    setBusyId(null);
  };

  const handlePurgeRetry = async (doc: DocumentItem) => {
    if (!businessId || !isAdmin) return;
    setBusyId(doc.id);
    setError(null);
    setFeedback(null);
    const res = await bizpilotFetch(`businesses/${businessId}/documents/${doc.id}/purge-retry`, {
      method: 'POST',
      body: {},
    });
    if (res.ok) {
      pollCountRef.current = 0;
      setFeedback(`Purge retry queued for "${doc.title}".`);
      await fetchDocuments();
    } else {
      setError(res.error?.message || 'Failed to queue purge retry.');
    }
    setBusyId(null);
  };

  const handleDelete = async () => {
    if (!businessId || !deleteTarget || !isAdmin) return;
    setBusyId(deleteTarget.id);
    setError(null);
    setFeedback(null);
    const res = await bizpilotFetch(`businesses/${businessId}/documents/${deleteTarget.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setDeleteTarget(null);
      pollCountRef.current = 0;
      setFeedback('Document excluded from retrieval and queued for physical purge.');
      await fetchDocuments();
    } else {
      setError(res.error?.message || 'Failed to delete document.');
    }
    setBusyId(null);
  };

  if (workspaceLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 rounded bg-muted animate-pulse" />
        <div className="h-64 rounded-xl border bg-muted/30 animate-pulse" />
      </div>
    );
  }

  if (!businessId || !currentWorkspace) {
    return (
      <EmptyState
        icon={FileText}
        title="No active business workspace"
        description="Select a business workspace to view and manage uploaded documents."
      />
    );
  }

  if (!docsEnabled) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Documents module is disabled"
        description="Enable the Documents module for this workspace before uploading or retrieving documents."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Document Intelligence</h1>
          <p className="text-sm text-muted-foreground">
            Upload PDF or TXT files (up to 10 MiB, 50 pages) for isolated parsing and grounded Assistant citations.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchDocuments}>
          <RotateCcw className="h-4 w-4 mr-1.5" />
          Refresh
        </Button>
      </div>

      {isAdmin && (
        <form onSubmit={handleUpload} className="rounded-xl border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Upload className="h-4 w-4 text-primary" />
            Upload Document (PDF / TXT)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <div className="space-y-1">
              <label htmlFor="doc-file-input" className="text-xs font-medium block">
                Select File (max 10 MiB)
              </label>
              <Input
                id="doc-file-input"
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                disabled={uploading}
                onChange={handleFileChange}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="doc-title-input" className="text-xs font-medium block">
                Document Title
              </label>
              <Input
                id="doc-title-input"
                placeholder="e.g., Supplier Contract 2026"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                maxLength={200}
                disabled={uploading}
              />
            </div>
            <Button type="submit" disabled={uploading || !selectedFile}>
              <Upload className="h-4 w-4 mr-1.5" />
              {uploading ? 'Uploading...' : 'Upload'}
            </Button>
          </div>
          {uploadStep && (
            <div role="status" className="text-xs font-mono text-primary flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 animate-spin" />
              <span>{uploadStep}</span>
            </div>
          )}
        </form>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={fetchDocuments}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-20 rounded-xl border bg-muted/30 animate-pulse" />
          <div className="h-20 rounded-xl border bg-muted/30 animate-pulse" />
        </div>
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents uploaded yet"
          description={
            isAdmin
              ? 'Upload a PDF or TXT document above to index it for the grounded BizPilot Assistant.'
              : 'No business documents have been uploaded by an Administrator yet.'
          }
        />
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {documents.map((doc) => {
            const isBusy = busyId === doc.id;
            const highlighted = highlightId === doc.id;
            return (
              <div
                key={doc.id}
                className={cn(
                  'p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                  highlighted && 'bg-primary/5 ring-1 ring-primary/30'
                )}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="font-semibold text-sm truncate">{doc.title}</span>
                    <Badge variant={STATUS_BADGE[doc.status]}>{doc.status}</Badge>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {doc.mimeType === 'application/pdf' ? 'PDF' : 'TXT'} · {formatBytes(doc.sizeBytes)}
                    </Badge>
                    <span className="text-xs font-mono text-muted-foreground">v{doc.version}</span>
                  </div>

                  {doc.lastSafeError && (
                    <p className="text-xs text-destructive font-mono">Error: {doc.lastSafeError}</p>
                  )}

                  <div className="text-xs text-muted-foreground font-mono">
                    {doc.pageCount ? `${doc.pageCount} page(s) · ` : ''}
                    {doc.charCount ? `${doc.charCount.toLocaleString()} chars · ` : ''}
                    Updated {new Date(doc.updatedAt).toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => openInspect(doc)}>
                    <Eye className="h-3.5 w-3.5 mr-1" />
                    Details
                  </Button>

                  {isAdmin && (doc.status === 'processing_failed' || doc.status === 'unsupported_scanned_pdf') && (
                    <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handleReprocess(doc)}>
                      <RefreshCw className="h-3.5 w-3.5 mr-1" />
                      Reprocess
                    </Button>
                  )}

                  {isAdmin && (doc.status === 'deletion_failed' || doc.status === 'deletion_pending') && (
                    <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handlePurgeRetry(doc)}>
                      <RefreshCw className="h-3.5 w-3.5 mr-1" />
                      Purge Retry
                    </Button>
                  )}

                  {isAdmin && doc.status !== 'deletion_pending' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(doc)}
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inspect Details & Jobs Dialog */}
      <Dialog open={Boolean(inspectDoc)} onOpenChange={(open) => !open && setInspectDoc(null)}>
        <DialogContent onClose={() => setInspectDoc(null)}>
          <DialogHeader>
            <DialogTitle>{inspectDoc?.title}</DialogTitle>
            <DialogDescription>
              Document metadata and background ingestion job history.
            </DialogDescription>
          </DialogHeader>

          {inspectDoc && (
            <div className="space-y-3 text-sm mt-2">
              <div className="grid grid-cols-2 gap-2 text-xs rounded-lg border p-3 bg-muted/20 font-mono">
                <div>Status: {inspectDoc.status}</div>
                <div>Version: v{inspectDoc.version}</div>
                <div>Size: {formatBytes(inspectDoc.sizeBytes)}</div>
                <div>Proc Ver: {inspectDoc.processingVersion}</div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Processing Jobs
                </h3>
                {loadingJobs ? (
                  <div className="h-16 rounded bg-muted animate-pulse" />
                ) : inspectJobs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No background jobs recorded yet.</p>
                ) : (
                  <div className="divide-y rounded border max-h-48 overflow-y-auto">
                    {inspectJobs.map((job) => (
                      <div key={job.id} className="p-2 text-xs flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-medium">{job.jobType}</span> · attempts: {job.attemptCount}
                          {job.lastSafeError && <div className="text-destructive">{job.lastSafeError}</div>}
                        </div>
                        <Badge variant="outline">{job.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setInspectDoc(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent onClose={() => setDeleteTarget(null)}>
          <DialogHeader>
            <DialogTitle>Delete Document</DialogTitle>
            <DialogDescription>
              This immediately excludes the document from Assistant search and schedules permanent storage purge.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border bg-muted/40 p-3 text-sm my-2 font-medium">
            {deleteTarget?.title}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busyId === deleteTarget?.id} onClick={handleDelete}>
              {busyId === deleteTarget?.id ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
