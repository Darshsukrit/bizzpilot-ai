import { z } from 'zod';
import { adminRoles, allRoles, expectedVersion, inputArgs, type Command } from '../../shared/contracts';

export const commands: Command[] = [
  {
    method: 'POST',
    path: 'businesses/:businessId/conversations',
    rpc: 'create_conversation',
    module: 'ai',
    roles: allRoles,
    schema: z.strictObject({ title: z.string().trim().min(1).max(200) }),
    args: inputArgs,
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/conversations/:id/archive',
    rpc: 'archive_conversation',
    module: 'ai',
    roles: allRoles,
    schema: z.strictObject({}),
    args: (_b, p) => ({ p_conversation_id: p.id }),
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/conversations/:id/messages',
    rpc: 'append_message',
    module: 'ai',
    roles: allRoles,
    schema: z.strictObject({
      role: z.enum(['user', 'assistant']),
      content: z.string().trim().min(1).max(16000),
      evidenceMeta: z.record(z.string(), z.unknown()).optional(),
    }),
    args: (b, p) => ({ p_conversation_id: p.id, p_input: b }),
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/attention/:id/dismiss',
    rpc: 'dismiss_attention_item',
    roles: adminRoles,
    schema: z.strictObject({ expectedVersion }),
    args: (b, p) => ({ p_attention_id: p.id, p_expected_version: b.expectedVersion }),
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/attention/:id/resolve',
    rpc: 'resolve_attention_item',
    roles: adminRoles,
    schema: z.strictObject({ expectedVersion }),
    args: (b, p) => ({ p_attention_id: p.id, p_expected_version: b.expectedVersion }),
  },
];
