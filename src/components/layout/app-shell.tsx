'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Receipt,
  ShoppingBag,
  Package,
  Layers,
  FileText,
  CreditCard,
  Settings,
  ShieldAlert,
  Building2,
  Menu,
  X,
  ChevronDown,
  LogOut,
  PlusCircle,
  MessageSquare,
  Brain,
  Bell,
  BarChart3,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { useRole } from '../../hooks/useRole';
import { RoleBadge } from '../ui/role-badge';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import { signOut } from '../../../supabase/client';
import type { ContextModule } from '../../lib/contracts';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  module?: ContextModule;
  adminOnly?: boolean;
}

interface NavSection {
  title: string;
  module?: ContextModule;
  items: NavItem[];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    workspaces,
    currentWorkspace,
    businessId,
    modules,
    loading,
    error,
    selectWorkspace,
    refetch,
  } = useWorkspace();
  const { role, isAdmin } = useRole();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = React.useState(false);

  // Close mobile menu on route change
  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Enforce authentication redirect for protected routes
  React.useEffect(() => {
    if (!loading && !user && pathname !== '/login' && pathname !== '/privacy' && pathname !== '/terms') {
      router.replace('/login');
    }
  }, [loading, user, pathname, router]);

  const handleSignOut = async () => {
    await signOut();
    await refetch();
    router.replace('/login');
  };

  // Auth pages & public legal pages render standalone
  if (pathname === '/login' || pathname === '/privacy' || pathname === '/terms') {
    return <div className="min-h-screen bg-background">{children}</div>;
  }

  // Session verification loading state
  if (loading && !user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          <p className="text-sm text-muted-foreground font-medium">Verifying authentication session...</p>
        </div>
      </div>
    );
  }

  // Redirecting state when unauthenticated
  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          <p className="text-sm text-muted-foreground font-medium">Redirecting to login...</p>
        </div>
      </div>
    );
  }

  const navSections: NavSection[] = [
    {
      title: 'Overview',
      items: [
        { label: 'Dashboard', href: '/', icon: LayoutDashboard },
        { label: 'Analytics', href: '/analytics', icon: BarChart3, adminOnly: true },
        { label: 'Attention Queue', href: '/attention', icon: Bell },
      ],
    },
    {
      title: 'Intelligence',
      items: [
        { label: 'Assistant', href: '/assistant', icon: MessageSquare, module: 'ai' },
        { label: 'Memory', href: '/memory', icon: Brain, module: 'ai' },
        { label: 'Documents', href: '/documents', icon: FileText, module: 'documents' },
      ],
    },
    {
      title: 'Operations',
      items: [
        { label: 'Contacts', href: '/contacts', icon: Users, module: 'contacts' },
        { label: 'Expenses', href: '/expenses', icon: Receipt, module: 'expenses' },
      ],
    },
    {
      title: 'Retail',
      module: 'retail',
      items: [
        { label: 'Products', href: '/products', icon: Package, module: 'retail' },
        { label: 'Sales (POS)', href: '/sales', icon: ShoppingBag, module: 'retail' },
        { label: 'Inventory Movements', href: '/inventory', icon: Layers, module: 'retail' },
      ],
    },
    {
      title: 'Service',
      module: 'service',
      items: [
        { label: 'Services', href: '/services', icon: Layers, module: 'service' },
        { label: 'Invoices', href: '/invoices', icon: FileText, module: 'service' },
        { label: 'Payments', href: '/payments', icon: CreditCard, module: 'service' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { label: 'Settings & Modules', href: '/settings', icon: Settings, adminOnly: true },
        { label: 'Team Members', href: '/members', icon: Users, adminOnly: true },
        { label: 'Audit Log', href: '/audit', icon: ShieldAlert, adminOnly: true },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex h-14 items-center px-4 md:px-6 justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 text-muted-foreground hover:text-foreground"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link href="/" className="flex items-center gap-2">
              <span className="font-bold tracking-tight text-lg text-primary">BizPilot AI</span>
              <span className="text-xs bg-muted px-2 py-0.5 rounded font-mono text-muted-foreground hidden sm:inline">
                SaaS MVP
              </span>
            </Link>
          </div>

          {/* Workspace Switcher & User Profile */}
          <div className="flex items-center gap-3">
            {currentWorkspace ? (
              <div className="relative">
                <button
                  onClick={() => setWorkspaceDropdownOpen(!workspaceDropdownOpen)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-md border text-sm font-medium hover:bg-accent transition-colors"
                >
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span className="max-w-[140px] truncate">{currentWorkspace.name}</span>
                  <Badge variant="outline" className="text-[10px] uppercase font-mono py-0 px-1">
                    {currentWorkspace.template}
                  </Badge>
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </button>

                {workspaceDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setWorkspaceDropdownOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-64 rounded-md border bg-popover p-1 shadow-md z-50 animate-in fade-in-0 zoom-in-95">
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground flex items-center justify-between">
                        <span>Workspaces ({workspaces.length})</span>
                        <Link
                          href="/workspaces/new"
                          onClick={() => setWorkspaceDropdownOpen(false)}
                          className="text-primary hover:underline flex items-center gap-1"
                        >
                          <PlusCircle className="h-3 w-3" />
                          <span>New</span>
                        </Link>
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        {workspaces.map((ws) => (
                          <button
                            key={ws.id}
                            onClick={() => {
                              selectWorkspace(ws.id);
                              setWorkspaceDropdownOpen(false);
                            }}
                            className={cn(
                              'w-full flex items-center justify-between px-2 py-1.5 rounded text-sm text-left hover:bg-accent transition-colors',
                              ws.id === businessId && 'bg-accent/60 font-medium'
                            )}
                          >
                            <span className="truncate">{ws.name}</span>
                            <Badge variant="outline" className="text-[9px] uppercase ml-2">
                              {ws.template}
                            </Badge>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <Link href="/workspaces/new">
                <Button size="sm" variant="outline" className="text-xs">
                  <PlusCircle className="h-3.5 w-3.5 mr-1.5" />
                  Create Business
                </Button>
              </Link>
            )}

            {user && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-muted-foreground hidden md:inline max-w-[150px] truncate" title={user.email}>
                  {user.email}
                </span>

                {role ? (
                  <RoleBadge role={role} />
                ) : (
                  <Badge variant="outline" className="text-[10px] text-muted-foreground">
                    No Role
                  </Badge>
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleSignOut}
                  className="text-xs text-muted-foreground hover:text-foreground"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4 mr-1" />
                  <span className="hidden sm:inline">Sign out</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex w-64 flex-col border-r bg-muted/20 p-4 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
          <nav className="space-y-6">
            {navSections.map((section, idx) => {
              if (section.module && !modules.includes(section.module)) {
                return null;
              }
              const visibleItems = section.items.filter((item) => {
                if (item.module && !modules.includes(item.module)) return false;
                if (item.adminOnly && !isAdmin) return false;
                return true;
              });

              if (visibleItems.length === 0) return null;

              return (
                <div key={idx} className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2">
                    {section.title}
                  </h4>
                  <div className="space-y-1">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = pathname === item.href;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={cn(
                            'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                            isActive
                              ? 'bg-primary text-primary-foreground shadow-sm'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-64 max-w-[80%] bg-background p-4 flex flex-col h-full shadow-xl">
              <div className="flex items-center justify-between pb-4 border-b mb-4">
                <span className="font-bold text-primary">BizPilot AI</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-6 overflow-y-auto flex-1">
                {navSections.map((section, idx) => {
                  if (section.module && !modules.includes(section.module)) {
                    return null;
                  }
                  const visibleItems = section.items.filter((item) => {
                    if (item.module && !modules.includes(item.module)) return false;
                    if (item.adminOnly && !isAdmin) return false;
                    return true;
                  });

                  if (visibleItems.length === 0) return null;

                  return (
                    <div key={idx} className="space-y-2">
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2">
                        {section.title}
                      </h4>
                      <div className="space-y-1">
                        {visibleItems.map((item) => {
                          const Icon = item.icon;
                          const isActive = pathname === item.href;
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              className={cn(
                                'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                                isActive
                                  ? 'bg-primary text-primary-foreground'
                                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                              )}
                            >
                              <Icon className="h-4 w-4" />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Main View Area */}
        <main className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full">
          {loading ? (
            <div className="flex items-center justify-center min-h-[300px]">
              <div className="text-center space-y-2">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
                <p className="text-sm text-muted-foreground">Loading workspace context...</p>
              </div>
            </div>
          ) : error && error !== 'NO_WORKSPACE' ? (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
              <h4 className="font-semibold text-sm">Failed to load workspace</h4>
              <p className="text-xs mt-1">{error}</p>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
