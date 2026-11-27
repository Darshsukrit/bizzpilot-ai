'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../../components/ui/card';
import { Input } from '../../../components/ui/input';
import { Button } from '../../../components/ui/button';
import { bizpilotFetch } from '../../../lib/api';
import { useWorkspace } from '../../../hooks/useWorkspace';
import { Building2, AlertCircle, ShoppingBag, Briefcase, Check } from 'lucide-react';
import { cn } from '../../../lib/utils';

export default function NewWorkspacePage() {
  const router = useRouter();
  const { user, loading: workspaceLoading, refetch, selectWorkspace } = useWorkspace();

  const [name, setName] = React.useState('');
  const [template, setTemplate] = React.useState<'retail' | 'service'>('service');
  const [timezone, setTimezone] = React.useState('Asia/Kolkata');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!workspaceLoading && !user) {
      router.replace('/login');
    }
  }, [workspaceLoading, user, router]);

  if (workspaceLoading || !user) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="text-center space-y-2">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Verifying authentication...</p>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please provide a business name.');
      return;
    }

    setLoading(true);
    setError(null);

    const response = await bizpilotFetch<{ id?: string; businessId?: string }>('workspaces', {
      method: 'POST',
      body: {
        name: name.trim(),
        template,
        currency: 'INR',
        timezone: timezone.trim(),
      },
    });

    if (!response.ok) {
      setError(response.error?.message || response.error?.code || 'Failed to create workspace');
      setLoading(false);
      return;
    }

    await refetch();
    const createdId = response.data?.businessId ?? response.data?.id;
    if (createdId) {
      await selectWorkspace(createdId);
    }
    router.push('/');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Create Business Workspace</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Set up a new isolated organization for your retail or service operations.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <CardTitle className="text-lg">Business Details</CardTitle>
            <CardDescription>
              Each workspace maintains its own customers, products/services, inventory, invoices, and settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {error && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-destructive text-sm">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Business Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Acme Retailers or Apex Consulting"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
                required
              />
            </div>

            {/* Template Selection */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Business Template <span className="text-destructive">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div
                  onClick={() => setTemplate('service')}
                  className={cn(
                    'flex flex-col p-4 rounded-lg border-2 cursor-pointer transition-all hover:border-primary/50 relative',
                    template === 'service' ? 'border-primary bg-primary/5' : 'border-border'
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Briefcase className="h-5 w-5 text-primary" />
                      <span className="font-semibold text-sm">Service Business</span>
                    </div>
                    {template === 'service' && (
                      <div className="h-5 w-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                        <Check className="h-3 w-3" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    For client consulting, maintenance, agencies, and professional services. Features service catalog, milestone billing, invoices, and partial payment tracking.
                  </p>
                </div>

                <div
                  onClick={() => setTemplate('retail')}
                  className={cn(
                    'flex flex-col p-4 rounded-lg border-2 cursor-pointer transition-all hover:border-primary/50 relative',
                    template === 'retail' ? 'border-primary bg-primary/5' : 'border-border'
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="h-5 w-5 text-primary" />
                      <span className="font-semibold text-sm">Retail Business</span>
                    </div>
                    {template === 'retail' && (
                      <div className="h-5 w-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                        <Check className="h-3 w-3" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    For stores selling physical goods. Features product catalog, stock on hand, automated inventory movements, POS sales entry, and void corrections.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Operating Currency
                </label>
                <Input value="INR (₹) — Indian Rupee" disabled className="bg-muted text-muted-foreground" />
                <p className="text-[11px] text-muted-foreground">Fixed for MVP release per system specification.</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Business Timezone
                </label>
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  disabled={loading}
                  placeholder="e.g. Asia/Kolkata"
                  required
                />
                <p className="text-[11px] text-muted-foreground">Controls transaction cutoff boundaries.</p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-end gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  Creating Workspace...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  Create Workspace
                </span>
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
