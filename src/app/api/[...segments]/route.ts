import 'server-only';
import { createHandler } from '../../../server/http';
import { authenticate } from '../../../server/session';
import { emitSecurityDenial } from '../../../server/security-events';

const cursorSecret = (): string => {
  const secret = process.env.BIZPILOT_CURSOR_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('BIZPILOT_CURSOR_SECRET must be at least 32 characters');
  }
  return secret;
};

export const GET = createHandler({
  authenticate: (request) => authenticate(request),
  cursorSecret,
  denial: emitSecurityDenial,
});

export const POST = createHandler({
  authenticate: (request) => authenticate(request),
  cursorSecret,
  denial: emitSecurityDenial,
});

export const PATCH = createHandler({
  authenticate: (request) => authenticate(request),
  cursorSecret,
  denial: emitSecurityDenial,
});

export const DELETE = createHandler({
  authenticate: (request) => authenticate(request),
  cursorSecret,
  denial: emitSecurityDenial,
});
