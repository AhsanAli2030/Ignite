/**
 * Same-origin proxy for uploaded files.
 *
 * The API serves `/uploads/:key` behind the normal auth guard, and the web app
 * runs on a different port — so a bare `<img src="http://localhost:3001/...">`
 * would not carry the session cookie and every image would 401. Routing
 * through here makes the request same-origin (cookie sent normally) while the
 * file stays fully guarded: this handler forwards the caller's own cookie, so
 * an unauthenticated visitor gets whatever the API decides, never the bytes.
 *
 * Deliberately NOT solved by making the API route public — that would mint a
 * permanent unauthenticated URL for every file an app ever stores.
 */
const API_URL = process.env.APP_API_PROXY || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;

  const upstream = await fetch(`${API_URL}/apis/v1/uploads/${encodeURIComponent(key)}`, {
    headers: { cookie: request.headers.get('cookie') ?? '' },
    cache: 'no-store',
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(null, { status: upstream.status });
  }

  return new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      // Private: the response depends on who asked, so a shared cache must
      // never hand one user's file to another.
      'cache-control': 'private, max-age=300',
    },
  });
}
