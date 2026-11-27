import { Badge } from './badge';
import type { Role } from '../../lib/contracts';

export interface RoleBadgeProps {
  role: Role | null;
  className?: string;
}

export function RoleBadge({ role, className }: RoleBadgeProps) {
  if (!role) {
    return null;
  }

  const roleLabels: Record<Role, string> = {
    owner: 'Owner',
    admin: 'Administrator',
    member: 'Member',
  };

  const variants: Record<Role, 'default' | 'secondary' | 'outline'> = {
    owner: 'default',
    admin: 'secondary',
    member: 'outline',
  };

  return (
    <Badge variant={variants[role]} className={className}>
      {roleLabels[role]}
    </Badge>
  );
}
