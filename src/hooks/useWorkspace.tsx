'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { bizpilotFetch } from '../lib/api';
import { getSession, supabase, isSupabaseConfigured } from '../../supabase/client';
import type { Role, ContextModule } from '../lib/contracts';

export interface WorkspaceItem {
  id: string;
  businessId: string;
  name: string;
  template: 'retail' | 'service';
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSettings {
  businessId: string;
  currency: string;
  timezone: string;
  locale: string;
  preferences?: Record<string, unknown>;
  version: number;
}

export interface UserContext {
  id: string;
  email?: string;
}

export interface WorkspaceContextType {
  // Authentication & User
  user: UserContext | null;
  isAuthenticated: boolean;

  // Workspaces list & active selection
  workspaces: WorkspaceItem[];
  currentWorkspace: WorkspaceItem | null;
  businessId: string | null;

  // Authoritative authorization derived from backend
  role: Role | null;
  modules: ContextModule[];
  hasModule: (module: ContextModule) => boolean;
  settings: BusinessSettings | null;

  // Lifecycle
  loading: boolean;
  error: string | null;
  selectWorkspace: (businessId: string) => Promise<boolean>;
  refetch: () => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextType | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [modules, setModules] = useState<ContextModule[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const selectedBusinessIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);

  const refetch = useCallback(async (overrideBusinessId?: string | null) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const session = await getSession();
      if (seq !== fetchSeqRef.current) return;
      if (!session?.user?.id) {
        selectedBusinessIdRef.current = null;
        setUser(null);
        setWorkspaces([]);
        setSelectedBusinessId(null);
        setRole(null);
        setModules([]);
        setSettings(null);
        setLoading(false);
        return;
      }

      const currentUser: UserContext = {
        id: session.user.id,
        email: session.user.email,
      };
      setUser(currentUser);

      // Fetch accessible workspaces
      const wsResponse = await bizpilotFetch<{ items: WorkspaceItem[] }>('workspaces', {
        method: 'GET',
      });
      if (seq !== fetchSeqRef.current) return;

      if (!wsResponse.ok) {
        selectedBusinessIdRef.current = null;
        setWorkspaces([]);
        setSelectedBusinessId(null);
        setRole(null);
        setModules([]);
        setSettings(null);
        setError(wsResponse.error?.code ?? 'WORKSPACES_FETCH_FAILED');
        setLoading(false);
        return;
      }

      const rawItems = (wsResponse.items ?? wsResponse.data?.items ?? []) as WorkspaceItem[];
      setWorkspaces(rawItems);

      if (rawItems.length === 0) {
        selectedBusinessIdRef.current = null;
        setSelectedBusinessId(null);
        setRole(null);
        setModules([]);
        setSettings(null);
        setLoading(false);
        return;
      }

      // Determine active business ID: prefer explicit override, then current ref if still valid, else first
      const candidateId = overrideBusinessId !== undefined ? overrideBusinessId : selectedBusinessIdRef.current;
      const activeId =
        candidateId && rawItems.some((w) => w.id === candidateId)
          ? candidateId
          : rawItems[0]!.id;

      selectedBusinessIdRef.current = activeId;
      setSelectedBusinessId(activeId);

      // Concurrently resolve membership (role), modules, and settings for active business
      const [membershipsRes, modulesRes, settingsRes] = await Promise.all([
        bizpilotFetch<{ items: Array<{ userId: string; role: Role; status: string }> }>(
          `businesses/${activeId}/memberships`,
          { method: 'GET' }
        ),
        bizpilotFetch<{ items: Array<{ moduleKey: ContextModule; enabled: boolean }> }>(
          `businesses/${activeId}/modules`,
          { method: 'GET' }
        ),
        bizpilotFetch<BusinessSettings>(`businesses/${activeId}/settings`, {
          method: 'GET',
        }),
      ]);
      if (seq !== fetchSeqRef.current) return;

      // Resolve user's role strictly from their own membership record (no fallback to another member)
      if (membershipsRes.ok) {
        const membershipItems = (membershipsRes.items ?? membershipsRes.data?.items ?? []) as Array<{
          userId: string;
          role: Role;
          status: string;
        }>;
        const myMembership = membershipItems.find((m) => m.userId === currentUser.id);
        setRole(myMembership?.role ?? null);
      } else {
        setRole(null);
      }

      // Resolve enabled modules
      if (modulesRes.ok) {
        const moduleItems = (modulesRes.items ?? modulesRes.data?.items ?? []) as Array<{
          moduleKey: ContextModule;
          enabled: boolean;
        }>;
        const enabled = moduleItems.filter((m) => m.enabled).map((m) => m.moduleKey);
        setModules(enabled);
      } else {
        setModules([]);
      }

      // Resolve settings
      if (settingsRes.ok && settingsRes.data) {
        setSettings(settingsRes.data);
      } else {
        setSettings(null);
      }

      setLoading(false);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'UNEXPECTED_ERROR');
      setLoading(false);
    }
  }, []);

  const selectWorkspace = useCallback(
    async (businessId: string): Promise<boolean> => {
      try {
        const response = await bizpilotFetch<{ businessId: string }>(
          `workspaces/${businessId}/select`,
          { method: 'POST', body: {} }
        );
        if (response.ok) {
          selectedBusinessIdRef.current = businessId;
          setSelectedBusinessId(businessId);
          await refetch(businessId);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [refetch]
  );

  useEffect(() => {
    refetch();
  }, [refetch]);

  // Handle Supabase auth state changes and cleanup listener
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    try {
      const { data: authListener } = supabase.auth.onAuthStateChange(() => {
        refetch();
      });
      return () => {
        authListener.subscription.unsubscribe();
      };
    } catch {
      // Ignored if unconfigured
    }
  }, [refetch]);

  const currentWorkspace = workspaces.find((w) => w.id === selectedBusinessId) ?? null;

  const value: WorkspaceContextType = {
    user,
    isAuthenticated: Boolean(user),
    workspaces,
    currentWorkspace,
    businessId: selectedBusinessId,
    role,
    modules,
    hasModule: (m: ContextModule) => modules.includes(m),
    settings,
    loading,
    error,
    selectWorkspace,
    refetch,
    refreshWorkspaces: refetch,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextType {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return ctx;
}
