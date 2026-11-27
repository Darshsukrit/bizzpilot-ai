import { z } from 'zod';
import { adminRoles, allRoles, expectedVersion, inputArgs, label, moduleKey, type Command } from '../../shared/contracts';

const preferences = z.strictObject({ expenseCategories: z.array(z.string().trim().min(1).max(100)).max(50).optional() });
const config = z.strictObject({ lowStockThreshold: z.number().int().min(0).max(100000).optional() });
const timezone = z.string().max(100).refine(v => {
  try { new Intl.DateTimeFormat('en', { timeZone: v }).format(); return true; } catch { return false; }
});
export const commands: Command[] = [
  { method: 'POST', path: 'workspaces', rpc: 'create_business_workspace', roles: allRoles,
    schema: z.strictObject({ name: label, template: z.enum(['retail', 'service']), currency: z.literal('INR'), timezone }),
    args: b => ({ p_name: b.name, p_template: b.template, p_currency: b.currency, p_timezone: b.timezone }) },
  { method: 'PATCH', path: 'businesses/:businessId/settings', rpc: 'update_business_settings', roles: adminRoles,
    schema: z.strictObject({ expectedVersion, timezone: timezone.optional(), currency: z.literal('INR').optional(), preferences: preferences.optional() }),
    args: ({ expectedVersion, ...p }) => ({ p_expected_version: expectedVersion, p_patch: p }) },
  { method: 'PATCH', path: 'businesses/:businessId/modules/:moduleKey', rpc: 'configure_business_module', roles: adminRoles,
    schema: z.strictObject({ expectedVersion, enabled: z.boolean(), config }),
    args: (b, p) => ({ p_module: moduleKey.parse(p.moduleKey), p_enabled: b.enabled, p_config: b.config, p_expected_version: b.expectedVersion }) },
  { method: 'PATCH', path: 'businesses/:businessId/memberships/:id', rpc: 'update_business_membership', roles: ['owner'],
    schema: z.strictObject({ expectedVersion, role: z.enum(['admin', 'member']), status: z.enum(['active', 'inactive']) }),
    args: (b, p) => ({ p_user_id: p.id, p_role: b.role, p_status: b.status, p_expected_version: b.expectedVersion }) },
  { method: 'POST', path: 'businesses/:businessId/invitations', rpc: 'create_business_invitation', roles: adminRoles,
    schema: z.strictObject({ email: z.string().trim().email().max(320), role: z.enum(['admin', 'member']) }),
    args: inputArgs },
  { method: 'POST', path: 'businesses/:businessId/invitations/:id/revoke', rpc: 'revoke_business_invitation', roles: adminRoles,
    schema: z.strictObject({ expectedVersion }),
    args: (b, p) => ({ p_invitation_id: p.id, p_expected_version: b.expectedVersion }) },
  { method: 'POST', path: 'businesses/:businessId/invitations/:id/resend', rpc: 'resend_business_invitation', roles: adminRoles,
    schema: z.strictObject({ expectedVersion }),
    args: (b, p) => ({ p_invitation_id: p.id, p_expected_version: b.expectedVersion }) },
];
