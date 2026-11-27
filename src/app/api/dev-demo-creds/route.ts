import 'server-only';

export async function GET() {
  if (process.env.NODE_ENV !== 'development') {
    return new Response(null, { status: 404 });
  }

  return Response.json(
    {
      email: process.env.BIZPILOT_DEMO_EMAIL || 'demo@bizpilot.local',
      password: process.env.BIZPILOT_DEMO_PASSWORD || 'password123',
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
