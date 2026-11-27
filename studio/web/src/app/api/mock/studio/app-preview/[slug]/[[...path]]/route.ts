import { mockRoute, notFound } from '../../../_lib';
import { harbourPreviewHtml } from '@/lib/mock/studio/harbour-preview';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/** The running app, in mock mode: Harbour Clinics' pages (its only mocked app), at the paths the real app has. */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path = [] } = await params;
  if (slug !== 'harbour') return notFound('No preview for this app in the prototype');
  const here = new URL(req.url).pathname;
  const base = here.slice(0, here.length - path.join('/').length).replace(/\/$/, '');
  if (!path.length) return Response.redirect(new URL(`${base}/today`, req.url), 307);   // the front desk lands on Today
  if (path.join('/') === 'favicon.ico') return new Response(null, { status: 204 });   // the live window asks for it to know the app is up (live-window.tsx), as a real app answers
  const html = harbourPreviewHtml(path.join('/'), base);
  return html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }) : notFound('No such page');
});
