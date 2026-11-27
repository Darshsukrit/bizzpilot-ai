import 'server-only';
import { handleWorkerDrain } from '../../../../../server/documents/worker';

export async function POST(request: Request): Promise<Response> {
  const { status, body } = await handleWorkerDrain(request);
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
