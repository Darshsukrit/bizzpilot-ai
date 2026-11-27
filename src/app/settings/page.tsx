'use client';

import * as React from 'react';
import {
  Settings as SettingsIcon,
  Layers,
  Clock,
  Coins,
  Shield,
  Save,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Tag,
  Sliders,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { bizpilotFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import type { Module } from '../../lib/contracts';

interface BusinessSettings {
  businessId: string;
  currency: 'INR';
  timezone: string;
  locale: string;
  preferences?: {
    expenseCategories?: string[];
  };
  version: number;
}

interface BusinessModule {
  id: string;
  businessId: string;
  moduleKey: Module;
  enabled: boolean;
  config: {
    lowStockThreshold?: number;
  };
  version: number;
}

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

export default function SettingsPage() {
  const { businessId, currentWorkspace, refreshWorkspaces } = useWorkspace();
  const { role, isOwner, isAdmin } = useRole();

  const [settings, setSettings] = React.useState<BusinessSettings | null>(null);
  const [modules, setModules] = React.useState<BusinessModule[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Settings form state
  const [timezone, setTimezone] = React.useState('Asia/Kolkata');
  const [categories, setCategories] = React.useState<string[]>([]);
  const [newCategory, setNewCategory] = React.useState('');
  const [savingSettings, setSavingSettings] = React.useState(false);

  // Module configuration state
  const [updatingModuleKey, setUpdatingModuleKey] = React.useState<Module | null>(null);
  const [retailThreshold, setRetailThreshold] = React.useState<string>('5');

  const fetchData = React.useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError(null);

    // Fetch settings and modules in parallel
    const [settingsRes, modulesRes] = await Promise.all([
      bizpilotFetch<BusinessSettings>(`businesses/${businessId}/settings`),
      bizpilotFetch<{ items: BusinessModule[] }>(`businesses/${businessId}/modules`),
    ]);

    if (!settingsRes.ok) {
      setError(settingsRes.error?.message || 'Failed to load business settings');
      setLoading(false);
      return;
    }

    if (!modulesRes.ok) {
      setError(modulesRes.error?.message || 'Failed to load business modules');
      setLoading(false);
      return;
    }

    const fetchedSettings = settingsRes.data;
    if (fetchedSettings) {
      setSettings(fetchedSettings);
      setTimezone(fetchedSettings.timezone || 'Asia/Kolkata');
      setCategories(fetchedSettings.preferences?.expenseCategories || []);
    }

    const fetchedModules = modulesRes.data?.items || [];
    setModules(fetchedModules);

    const retailMod = fetchedModules.find((m: BusinessModule) => m.moduleKey === 'retail');
    if (retailMod?.config?.lowStockThreshold !== undefined) {
      setRetailThreshold(String(retailMod.config.lowStockThreshold));
    }

    setLoading(false);
  }, [businessId]);

  React.useEffect(() => {
    if (businessId) {
      fetchData();
    }
  }, [businessId, fetchData]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId || !settings) return;

    setSavingSettings(true);
    setError(null);
    setSuccessMsg(null);

    const patch: {
      expectedVersion: number;
      timezone?: string;
      currency?: 'INR';
      preferences?: { expenseCategories?: string[] };
    } = {
      expectedVersion: settings.version,
      preferences: {
        expenseCategories: categories,
      },
    };

    // Only owner can patch timezone / currency
    if (isOwner) {
      patch.timezone = timezone;
      patch.currency = 'INR';
    }

    const res = await bizpilotFetch(`businesses/${businessId}/settings`, {
      method: 'PATCH',
      body: patch,
    });

    if (!res.ok) {
      setError(res.error?.message || 'Failed to save settings');
      setSavingSettings(false);
      return;
    }

    setSavingSettings(false);
    setSuccessMsg('Settings saved successfully.');
    await fetchData();
    await refreshWorkspaces();
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleToggleModule = async (mod: BusinessModule) => {
    if (!businessId) return;
    if (!isOwner) {
      setError('Only the business Owner can enable or disable modules.');
      return;
    }

    setUpdatingModuleKey(mod.moduleKey);
    setError(null);
    setSuccessMsg(null);

    const newEnabled = !mod.enabled;
    const res = await bizpilotFetch(`businesses/${businessId}/modules/${mod.moduleKey}`, {
      method: 'PATCH',
      body: {
        expectedVersion: mod.version,
        enabled: newEnabled,
        config: mod.config || {},
      },
    });

    if (!res.ok) {
      setError(res.error?.message || `Failed to ${newEnabled ? 'enable' : 'disable'} module`);
      setUpdatingModuleKey(null);
      return;
    }

    setUpdatingModuleKey(null);
    setSuccessMsg(`Module ${mod.moduleKey} ${newEnabled ? 'enabled' : 'disabled'}.`);
    await fetchData();
    refreshWorkspaces();
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleUpdateModuleConfig = async (mod: BusinessModule) => {
    if (!businessId) return;

    setUpdatingModuleKey(mod.moduleKey);
    setError(null);
    setSuccessMsg(null);

    const thresholdNum = parseInt(retailThreshold, 10);
    const newConfig = {
      ...mod.config,
      ...(mod.moduleKey === 'retail' ? { lowStockThreshold: isNaN(thresholdNum) ? 0 : thresholdNum } : {}),
    };

    const res = await bizpilotFetch(`businesses/${businessId}/modules/${mod.moduleKey}`, {
      method: 'PATCH',
      body: {
        expectedVersion: mod.version,
        enabled: mod.enabled,
        config: newConfig,
      },
    });

    if (!res.ok) {
      setError(res.error?.message || 'Failed to update module configuration');
      setUpdatingModuleKey(null);
      return;
    }

    setUpdatingModuleKey(null);
    setSuccessMsg('Module configuration updated.');
    await fetchData();
    await refreshWorkspaces();
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleAddCategory = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setError('This category already exists.');
      return;
    }
    setCategories([...categories, trimmed]);
    setNewCategory('');
  };

  const handleRemoveCategory = (catToRemove: string) => {
    setCategories(categories.filter((c) => c !== catToRemove));
  };

  if (!businessId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Business Settings</h1>
          <p className="text-sm text-muted-foreground">
            Configuration and module administration.
          </p>
        </div>
        <Card className="p-8 text-center">
          <h3 className="text-lg font-medium">No Workspace Selected</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Select or create a business workspace to manage its settings and modules.
          </p>
        </Card>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Business Settings</h1>
          <p className="text-sm text-muted-foreground">
            Configuration and module administration.
          </p>
        </div>
        <Card className="border-destructive/30 p-8 text-center bg-destructive/5">
          <Shield className="mx-auto h-12 w-12 text-destructive mb-3" />
          <h3 className="text-lg font-medium text-destructive">Restricted Access</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Business settings and module configuration are restricted to Administrators and Owners.
            Your current role is <span className="font-semibold">{role}</span>.
          </p>
        </Card>
      </div>
    );
  }

  const moduleDescriptions: Record<Module, { title: string; desc: string }> = {
    contacts: {
      title: 'Contacts Directory',
      desc: 'Shared counterparty ledger for customers, suppliers, and service clients.',
    },
    expenses: {
      title: 'Operational Expenses',
      desc: 'Expense recording, category tracking, receipt documentation, and reversals.',
    },
    retail: {
      title: 'Retail Operations & POS',
      desc: 'Physical product catalog, stock-on-hand tracking, Point-of-Sale checkout, and inventory movements.',
    },
    service: {
      title: 'Services & Client Billing',
      desc: 'Service catalog, professional invoicing, payment recording, and accounts receivable.',
    },
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Business Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage workspace localization, operational modules, and expense taxonomies.
        </p>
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

      {loading ? (
        <div className="space-y-4">
          <div className="h-48 bg-muted rounded-lg animate-pulse" />
          <div className="h-48 bg-muted rounded-lg animate-pulse" />
        </div>
      ) : (
        <>
          {/* General & Localization Form */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <SettingsIcon className="h-4 w-4 text-primary" />
                Workspace Localization & Preferences
              </CardTitle>
              <CardDescription>
                System timezone, immutable currency base, and custom business metadata.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleSaveSettings}>
              <CardContent className="space-y-6">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase text-muted-foreground">
                      Workspace Name
                    </label>
                    <Input value={currentWorkspace?.name || ''} disabled className="bg-muted/50" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5">
                      <Coins className="h-3.5 w-3.5" />
                      Authoritative Currency
                    </label>
                    <Input value="INR (₹ Indian Rupee)" disabled className="bg-muted/50" />
                    <p className="text-[11px] text-muted-foreground">
                      Locked to INR per platform charter (DECISIONS.md).
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Operating Timezone
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      disabled={!isOwner || savingSettings}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
                    >
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                    {!isOwner && (
                      <p className="text-[11px] text-muted-foreground">
                        Timezone modification requires Owner role.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase text-muted-foreground">
                      System Locale
                    </label>
                    <Input value={settings?.locale || 'en-IN'} disabled className="bg-muted/50" />
                  </div>
                </div>

                {/* Expense Categories Taxonomy */}
                <div className="space-y-3 pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-semibold flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-primary" />
                        Allowed Expense Categories
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Categories available when recording business expenditures.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {categories.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">
                        No custom categories defined. Default categories apply.
                      </p>
                    ) : (
                      categories.map((cat) => (
                        <Badge
                          key={cat}
                          variant="secondary"
                          className="px-2.5 py-1 text-xs gap-1.5 items-center"
                        >
                          {cat}
                          <button
                            type="button"
                            onClick={() => handleRemoveCategory(cat)}
                            className="text-muted-foreground hover:text-destructive"
                            title={`Remove ${cat}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))
                    )}
                  </div>

                  <div className="flex gap-2 max-w-sm pt-2">
                    <Input
                      placeholder="Add category (e.g. Utilities)"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCategory();
                        }
                      }}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddCategory}
                      className="h-8 px-2.5 text-xs gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="bg-muted/10 border-t py-3 flex justify-end">
                <Button type="submit" disabled={savingSettings} className="gap-2">
                  <Save className="h-4 w-4" />
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </Button>
              </CardFooter>
            </form>
          </Card>

          {/* Module Toggles & Configuration */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" />
                Operational Business Modules
              </CardTitle>
              <CardDescription>
                Enable or configure domain modules for retail, services, and operations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {modules.map((mod) => {
                  const info = moduleDescriptions[mod.moduleKey] || {
                    title: mod.moduleKey,
                    desc: 'Operational subsystem',
                  };
                  const isUpdating = updatingModuleKey === mod.moduleKey;

                  return (
                    <Card
                      key={mod.id}
                      className={`border transition-colors ${
                        mod.enabled ? 'border-primary/30 bg-card' : 'border-dashed bg-muted/20 opacity-80'
                      }`}
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-sm font-semibold">{info.title}</CardTitle>
                            <span className="font-mono text-[10px] text-muted-foreground uppercase">
                              Key: {mod.moduleKey}
                            </span>
                          </div>
                          <Badge variant={mod.enabled ? 'default' : 'outline'}>
                            {mod.enabled ? 'Enabled' : 'Disabled'}
                          </Badge>
                        </div>
                        <CardDescription className="text-xs pt-1">{info.desc}</CardDescription>
                      </CardHeader>

                      <CardContent className="pt-2 text-xs space-y-3">
                        {/* Special configuration for Retail module */}
                        {mod.moduleKey === 'retail' && (
                          <div className="rounded border p-2.5 bg-muted/30 space-y-2">
                            <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                              <Sliders className="h-3 w-3" />
                              Low Stock Alert Threshold
                            </label>
                            <div className="flex gap-2">
                              <Input
                                type="number"
                                min={0}
                                max={100000}
                                value={retailThreshold}
                                onChange={(e) => setRetailThreshold(e.target.value)}
                                disabled={!mod.enabled || isUpdating}
                                className="h-7 text-xs w-28"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleUpdateModuleConfig(mod)}
                                disabled={!mod.enabled || isUpdating}
                                className="h-7 text-[11px] px-2"
                              >
                                {isUpdating ? 'Saving...' : 'Update'}
                              </Button>
                            </div>
                            <p className="text-[10px] text-muted-foreground">
                              Products with stock at or below this count trigger alerts.
                            </p>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-muted-foreground font-mono">
                            v{mod.version}
                          </span>
                          {!(['contacts', 'expenses', 'retail', 'service'] as string[]).includes(mod.moduleKey) ? (
                            <span className="text-[11px] text-muted-foreground italic">
                              Managed by platform provisioning
                            </span>
                          ) : isOwner ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={mod.enabled ? 'outline' : 'default'}
                              onClick={() => handleToggleModule(mod)}
                              disabled={isUpdating}
                              className="h-7 text-xs"
                            >
                              {isUpdating
                                ? 'Updating...'
                                : mod.enabled
                                ? 'Disable Module'
                                : 'Enable Module'}
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground italic">
                              Owner authorization required to toggle
                            </span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
