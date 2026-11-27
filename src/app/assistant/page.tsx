'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  Send,
  Plus,
  Archive,
  AlertTriangle,
  FileText,
  Database,
  Brain,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { EmptyState } from '../../components/ui/empty-state';
import { cn } from '../../lib/utils';

interface ConversationItem {
  id: string;
  businessId: string;
  title: string;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

interface FactItem {
  label: string;
  value: string;
  unit: string;
  period: string;
}

interface SourceItem {
  sourceType: 'structured_tool' | 'memory' | 'document';
  id: string;
  title: string;
  snippet?: string;
  documentId?: string;
}

interface AssistantEvidenceMeta {
  facts?: FactItem[];
  sources?: SourceItem[];
  period?: string;
}

interface MessageItem {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  evidenceMeta?: AssistantEvidenceMeta | null;
  createdAt: string;
}

interface AssistantAnswerDto {
  answer: string;
  facts: FactItem[];
  sources: SourceItem[];
  period: string;
  limitations: string[];
  uncertainty: string[];
  suggestedNextSteps: string[];
}

interface LocalTurnExtras {
  limitations?: string[];
  uncertainty?: string[];
  suggestedNextSteps?: string[];
}

export default function AssistantPage() {
  const { businessId, currentWorkspace, hasModule, loading: workspaceLoading } = useWorkspace();
  const aiEnabled = hasModule('ai');

  const [conversations, setConversations] = React.useState<ConversationItem[]>([]);
  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<MessageItem[]>([]);
  const [turnExtras, setTurnExtras] = React.useState<Record<string, LocalTurnExtras>>({});

  const [loadingConvs, setLoadingConvs] = React.useState(true);
  const [loadingMsgs, setLoadingMsgs] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [creatingConv, setCreatingConv] = React.useState(false);
  const [archivingId, setArchivingId] = React.useState<string | null>(null);

  const [convError, setConvError] = React.useState<string | null>(null);
  const [sendError, setSendError] = React.useState<string | null>(null);
  const [warning70Pct, setWarning70Pct] = React.useState(false);

  const [questionInput, setQuestionInput] = React.useState('');
  const [lastFailedQuestion, setLastFailedQuestion] = React.useState<string | null>(null);
  const [newTitle, setNewTitle] = React.useState('');
  const [showNewForm, setShowNewForm] = React.useState(false);

  const threadEndRef = React.useRef<HTMLDivElement | null>(null);

  const loadConversations = React.useCallback(async () => {
    if (!businessId || !aiEnabled) {
      setConversations([]);
      setLoadingConvs(false);
      return;
    }
    setLoadingConvs(true);
    setConvError(null);
    const res = await bizpilotFetch<{ items: ConversationItem[] }>(
      `businesses/${businessId}/conversations?status=active&limit=50`
    );
    if (res.ok) {
      const items = (res.items ?? res.data?.items ?? []) as ConversationItem[];
      setConversations(items);
      setSelectedConvId((prev) => (prev && items.some((c) => c.id === prev) ? prev : items[0]?.id ?? null));
    } else {
      setConvError(res.error?.message || 'Failed to load conversations.');
    }
    setLoadingConvs(false);
  }, [businessId, aiEnabled]);

  const loadMessages = React.useCallback(
    async (convId: string) => {
      if (!businessId || !aiEnabled) return;
      setLoadingMsgs(true);
      const res = await bizpilotFetch<{ items: MessageItem[] }>(
        `businesses/${businessId}/conversations/${convId}/messages?limit=50`
      );
      if (res.ok) {
        const items = (res.items ?? res.data?.items ?? []) as MessageItem[];
        setMessages(items);
      } else {
        setSendError(res.error?.message || 'Failed to load messages.');
      }
      setLoadingMsgs(false);
    },
    [businessId, aiEnabled]
  );

  React.useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  React.useEffect(() => {
    if (selectedConvId) {
      loadMessages(selectedConvId);
    } else {
      setMessages([]);
    }
  }, [selectedConvId, loadMessages]);

  React.useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !newTitle.trim()) return;
    setCreatingConv(true);
    setConvError(null);
    const res = await bizpilotFetch<ConversationItem>(`businesses/${businessId}/conversations`, {
      method: 'POST',
      body: { title: newTitle.trim() },
    });
    if (res.ok && res.data) {
      setNewTitle('');
      setShowNewForm(false);
      setConversations((prev) => [res.data!, ...prev]);
      setSelectedConvId(res.data.id);
    } else {
      setConvError(res.error?.message || 'Unable to create conversation.');
    }
    setCreatingConv(false);
  };

  const handleArchiveConversation = async (convId: string) => {
    if (!businessId) return;
    setArchivingId(convId);
    const res = await bizpilotFetch(`businesses/${businessId}/conversations/${convId}/archive`, {
      method: 'POST',
      body: {},
    });
    if (res.ok) {
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== convId);
        if (selectedConvId === convId) {
          setSelectedConvId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    } else {
      setConvError(res.error?.message || 'Failed to archive conversation.');
    }
    setArchivingId(null);
  };

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!businessId || !trimmed || sending) return;

    setSending(true);
    setSendError(null);
    setLastFailedQuestion(null);

    let targetConvId = selectedConvId;
    if (!targetConvId) {
      const autoTitle = trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
      const createRes = await bizpilotFetch<ConversationItem>(`businesses/${businessId}/conversations`, {
        method: 'POST',
        body: { title: autoTitle },
      });
      if (!createRes.ok || !createRes.data) {
        setSendError(createRes.error?.message || 'Could not initialize conversation.');
        setLastFailedQuestion(trimmed);
        setSending(false);
        return;
      }
      targetConvId = createRes.data.id;
      setConversations((prev) => [createRes.data!, ...prev]);
      setSelectedConvId(targetConvId);
    }

    const res = await bizpilotFetch<AssistantAnswerDto>(
      `businesses/${businessId}/assistant/questions`,
      {
        method: 'POST',
        body: { question: trimmed, conversationId: targetConvId },
      }
    );

    if (res.ok && res.data) {
      setQuestionInput('');
      if (res.warning70Pct) setWarning70Pct(true);
      await loadMessages(targetConvId);
      setTurnExtras((prev) => ({
        ...prev,
        [targetConvId]: {
          limitations: res.data!.limitations,
          uncertainty: res.data!.uncertainty,
          suggestedNextSteps: res.data!.suggestedNextSteps,
        },
      }));
    } else {
      const code = res.error?.code;
      const friendly =
        code === 'AI_BUDGET_EXCEEDED' || code === 'BUDGET_EXHAUSTED'
          ? 'Monthly AI budget cap has been reached for this business.'
          : code === 'INSUFFICIENT_DATA'
            ? 'Insufficient verified business records or citations to answer safely.'
            : code === 'MODULE_DISABLED'
              ? 'The AI Assistant module is currently disabled for this workspace.'
              : res.error?.message || 'Assistant request failed. You can retry.';
      setSendError(friendly);
      setLastFailedQuestion(trimmed);
    }
    setSending(false);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuestion(questionInput);
  };

  if (workspaceLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 rounded bg-muted animate-pulse" />
        <div className="h-[420px] rounded-xl border bg-muted/30 animate-pulse" />
      </div>
    );
  }

  if (!businessId || !currentWorkspace) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No active business workspace"
        description="Select or create a business workspace to use the grounded BizPilot AI Assistant."
      />
    );
  }

  if (!aiEnabled) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="AI Assistant module is disabled"
        description="An Owner must enable the AI module in Settings & Modules before using the Assistant."
      />
    );
  }

  const activeConversation = conversations.find((c) => c.id === selectedConvId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Grounded Assistant</h1>
          <p className="text-sm text-muted-foreground">
            Evidence-backed answers from {currentWorkspace.name} records, confirmed memories, and ready documents.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/memory">
            <Button variant="outline" size="sm">
              <Brain className="h-4 w-4 mr-1.5" />
              Memory
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setShowNewForm((prev) => !prev)}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            New Thread
          </Button>
        </div>
      </div>

      {warning70Pct && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Monthly AI usage has crossed 70% of the business budget cap.</span>
        </div>
      )}

      {showNewForm && (
        <form onSubmit={handleCreateConversation} className="flex flex-col sm:flex-row gap-2 rounded-lg border bg-card p-3">
          <label htmlFor="new-conv-title" className="sr-only">
            Conversation title
          </label>
          <Input
            id="new-conv-title"
            placeholder="Thread title (e.g., Q4 overdue invoices review)"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            maxLength={200}
            className="flex-1"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={creatingConv || !newTitle.trim()}>
              {creatingConv ? 'Creating...' : 'Create'}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowNewForm(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 min-h-[calc(100svh-16rem)]">
        {/* Conversation History Rail */}
        <aside className="rounded-xl border bg-card flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Conversations ({conversations.length})
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={loadConversations}
              aria-label="Refresh conversations"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>

          {convError && (
            <div className="p-3 text-xs text-destructive bg-destructive/10 border-b flex items-center justify-between gap-2">
              <span>{convError}</span>
              <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={loadConversations}>
                Retry
              </Button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto divide-y max-h-[300px] lg:max-h-[600px]">
            {loadingConvs ? (
              <div className="p-4 space-y-2">
                <div className="h-10 rounded bg-muted animate-pulse" />
                <div className="h-10 rounded bg-muted animate-pulse" />
                <div className="h-10 rounded bg-muted animate-pulse" />
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No active threads yet. Ask a question below to start one automatically.
              </div>
            ) : (
              conversations.map((conv) => {
                const active = conv.id === selectedConvId;
                return (
                  <div
                    key={conv.id}
                    className={cn(
                      'group flex items-center justify-between gap-2 px-3 py-2.5 text-sm transition-colors',
                      active ? 'bg-accent font-medium' : 'hover:bg-muted/50'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedConvId(conv.id)}
                      className="flex-1 text-left truncate focus:outline-none focus-visible:underline"
                    >
                      <div className="truncate">{conv.title}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {new Date(conv.updatedAt).toLocaleDateString()}
                      </div>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={archivingId === conv.id}
                      onClick={() => handleArchiveConversation(conv.id)}
                      aria-label={`Archive ${conv.title}`}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Active Chat & Evidence Panel */}
        <section className="rounded-xl border bg-card flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b flex items-center justify-between bg-muted/20">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold truncate">
                {activeConversation ? activeConversation.title : 'New Grounded Session'}
              </h2>
            </div>
            <Badge variant="outline" className="text-[11px] font-mono shrink-0">
              Allowlisted Tools + Citations
            </Badge>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[540px]">
            {loadingMsgs ? (
              <div className="space-y-3">
                <div className="h-16 w-3/4 rounded-lg bg-muted animate-pulse" />
                <div className="h-24 w-5/6 rounded-lg bg-muted animate-pulse ml-auto" />
              </div>
            ) : messages.length === 0 ? (
              <div className="py-12 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <MessageSquare className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold">Ask a grounded business question</h3>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Responses cite verified sales, invoices, expenses, stock, confirmed memories, and uploaded documents.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {[
                    'Summarize recorded sales and revenue',
                    'Which invoices are currently overdue?',
                    'Show low stock products needing reorder',
                  ].map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs"
                      onClick={() => submitQuestion(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const facts = msg.evidenceMeta?.facts ?? [];
                const sources = msg.evidenceMeta?.sources ?? [];
                const period = msg.evidenceMeta?.period;
                const isLastAssistant = !isUser && idx === messages.length - 1;
                const extras = isLastAssistant && selectedConvId ? turnExtras[selectedConvId] : undefined;

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'rounded-lg p-4 text-sm space-y-3',
                      isUser
                        ? 'bg-primary text-primary-foreground ml-8 sm:ml-16'
                        : 'bg-muted/40 border mr-2 sm:mr-8'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs opacity-75">
                      <span className="font-semibold uppercase tracking-wider">
                        {isUser ? 'You' : 'BizPilot Assistant'}
                      </span>
                      <span className="font-mono">
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>

                    {!isUser && facts.length > 0 && (
                      <div className="border-t pt-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Verified Facts
                          </span>
                          {period && (
                            <Badge variant="outline" className="text-[10px] font-mono">
                              period: {period}
                            </Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {facts.map((fact, fIdx) => (
                            <div key={fIdx} className="rounded border bg-background px-2.5 py-1.5 text-xs">
                              <div className="text-muted-foreground">{fact.label}</div>
                              <div className="font-mono font-semibold">
                                {fact.value} {fact.unit}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isUser && sources.length > 0 && (
                      <div className="border-t pt-3 space-y-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Citations & Sources ({sources.length})
                        </span>
                        <div className="space-y-1.5">
                          {sources.map((src, sIdx) => (
                            <div key={`${src.id}-${sIdx}`} className="rounded border bg-background px-2.5 py-2 text-xs space-y-1">
                              <div className="flex items-center gap-2 font-medium">
                                {src.sourceType === 'document' ? (
                                  <FileText className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                ) : src.sourceType === 'memory' ? (
                                  <Brain className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                ) : (
                                  <Database className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                                )}
                                <span className="truncate">{src.title}</span>
                                <Badge variant="secondary" className="text-[10px] font-mono ml-auto shrink-0">
                                  {src.sourceType}
                                </Badge>
                              </div>
                              {src.snippet && (
                                <p className="text-muted-foreground line-clamp-2">{src.snippet}</p>
                              )}
                              {src.sourceType === 'document' && src.documentId && (
                                <Link
                                  href={`/documents?highlight=${encodeURIComponent(src.documentId)}`}
                                  className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                                >
                                  View in Documents →
                                </Link>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isUser && extras && ((extras.limitations?.length ?? 0) > 0 || (extras.uncertainty?.length ?? 0) > 0) && (
                      <div className="border-t pt-2.5 space-y-1 text-xs text-muted-foreground">
                        {extras.limitations?.map((lim, i) => (
                          <div key={`lim-${i}`} className="flex items-start gap-1.5">
                            <HelpCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>Limitation: {lim}</span>
                          </div>
                        ))}
                        {extras.uncertainty?.map((unc, i) => (
                          <div key={`unc-${i}`} className="flex items-start gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>Uncertainty: {unc}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {!isUser && extras && (extras.suggestedNextSteps?.length ?? 0) > 0 && (
                      <div className="border-t pt-2.5 flex flex-wrap gap-1.5">
                        {extras.suggestedNextSteps!.map((step, i) => (
                          <Button
                            key={`step-${i}`}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => submitQuestion(step)}
                          >
                            {step}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="rounded-lg border bg-muted/30 p-4 mr-8 space-y-2 animate-pulse">
                <div className="h-3 w-28 rounded bg-muted" />
                <div className="h-4 w-full rounded bg-muted" />
                <div className="h-4 w-2/3 rounded bg-muted" />
              </div>
            )}
            <div ref={threadEndRef} />
          </div>

          {sendError && (
            <div
              role="alert"
              className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <span>{sendError}</span>
              {lastFailedQuestion && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => submitQuestion(lastFailedQuestion)}
                >
                  <RotateCcw className="h-3 w-3 mr-1" />
                  Retry
                </Button>
              )}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="p-3 border-t bg-background flex gap-2">
            <label htmlFor="assistant-question-input" className="sr-only">
              Ask BizPilot Assistant
            </label>
            <Input
              id="assistant-question-input"
              placeholder="Ask about sales, invoices, expenses, inventory, memories, or documents..."
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              maxLength={8000}
              disabled={sending}
              className="flex-1"
            />
            <Button type="submit" disabled={sending || !questionInput.trim()}>
              <Send className="h-4 w-4 mr-1.5" />
              {sending ? 'Sending...' : 'Ask'}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
