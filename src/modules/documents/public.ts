import { z } from 'zod';
import { adminRoles, expectedVersion, inputArgs, label, type Command } from '../../shared/contracts';

const uploadIntentSchema = z.strictObject({
  title: label,
  mimeType: z.enum(['application/pdf', 'text/plain']),
  sizeBytes: z.number().int().min(1).max(10_485_760),
  checksumSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

const completeUploadSchema = z.strictObject({
  expectedVersion,
  checksumSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

const reprocessSchema = z.strictObject({
  expectedVersion,
});

const emptySchema = z.strictObject({});

export const commands: Command[] = [
  {
    method: 'POST',
    path: 'businesses/:businessId/documents/upload-intent',
    rpc: 'create_document_upload_intent',
    schema: uploadIntentSchema,
    roles: adminRoles,
    module: 'documents',
    args: inputArgs,
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/documents/:id/complete',
    rpc: 'complete_document_upload',
    schema: completeUploadSchema,
    roles: adminRoles,
    module: 'documents',
    args: (body, params) => ({
      p_document_id: params.id,
      p_expected_version: body.expectedVersion,
      p_input: body.checksumSha256 ? { checksumSha256: body.checksumSha256 } : {},
    }),
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/documents/:id/reprocess',
    rpc: 'reprocess_document',
    schema: reprocessSchema,
    roles: adminRoles,
    module: 'documents',
    args: (body, params) => ({
      p_document_id: params.id,
      p_expected_version: body.expectedVersion,
    }),
  },
  {
    method: 'DELETE',
    path: 'businesses/:businessId/documents/:id',
    rpc: 'delete_document',
    schema: emptySchema,
    roles: adminRoles,
    module: 'documents',
    args: (_body, params) => ({
      p_document_id: params.id,
    }),
  },
  {
    method: 'POST',
    path: 'businesses/:businessId/documents/:id/purge-retry',
    rpc: 'retry_document_purge',
    schema: emptySchema,
    roles: adminRoles,
    module: 'documents',
    args: (_body, params) => ({
      p_document_id: params.id,
    }),
  },
];
