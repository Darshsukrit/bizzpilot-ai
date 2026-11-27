'use client';

import { createContext, useContext } from 'react';
import { useWorkspace } from './useWorkspace';
import type { Role } from '../lib/contracts';

export interface RoleContextType {
  role: Role | null;
  isOwner: boolean;
  isAdmin: boolean;
  isMember: boolean;
  canManageSettings: boolean;
  canManageMembers: boolean;
  canAdjustInventory: boolean;
  canVoidTransactions: boolean;
  canViewCostMargin: boolean;
  canViewAllExpenses: boolean;
  loading: boolean;
  error: string | null;
  refetch: (businessId?: string) => Promise<void>;
}

const RoleContext = createContext<RoleContextType | null>(null);

function deriveRoleState(
  role: Role | null,
  loading: boolean,
  error: string | null,
  refetch: () => Promise<void>
): RoleContextType {
  const isOwner = role === 'owner';
  const isAdmin = role === 'admin' || role === 'owner';
  const isMember = role === 'member';

  return {
    role,
    isOwner,
    isAdmin,
    isMember,
    // Permissions strictly reflecting docs/SECURITY_MODEL.md
    canManageSettings: isOwner,
    canManageMembers: isOwner,
    canAdjustInventory: isAdmin,
    canVoidTransactions: isAdmin,
    canViewCostMargin: isAdmin,
    canViewAllExpenses: isAdmin,
    loading,
    error,
    refetch: async () => {
      await refetch();
    },
  };
}

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const { role, loading, error, refetch } = useWorkspace();
  const value = deriveRoleState(role, loading, error, refetch);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleContextType {
  const ctx = useContext(RoleContext);
  if (ctx) return ctx;

  // Fallback to direct useWorkspace() if RoleProvider is omitted in tree
  const { role, loading, error, refetch } = useWorkspace();
  return deriveRoleState(role, loading, error, refetch);
}
