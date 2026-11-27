import { Badge } from './badge';
import type { Module } from '../../lib/contracts';

export interface ModuleBadgeProps {
  module: Module;
  enabled: boolean;
  className?: string;
}

export function ModuleBadge({ module, enabled, className }: ModuleBadgeProps) {
  const names: Record<Module, string> = {
    contacts: 'Contacts',
    expenses: 'Expenses',
    retail: 'Retail (POS & Stock)',
    service: 'Service (Invoicing)',
  };

  return (
    <Badge
      variant={enabled ? 'success' : 'outline'}
      className={className}
    >
      {names[module]}: {enabled ? 'Enabled' : 'Disabled'}
    </Badge>
  );
}
