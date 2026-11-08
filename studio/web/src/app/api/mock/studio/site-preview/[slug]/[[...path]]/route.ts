import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { getSite, receive, siteBrief, siteLook, sitePlan, siteView } from '@/lib/mock/studio/site/store';
import { renderSitePage } from '@/lib/mock/studio/site/render';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/** The prototype's running site: the plan drawn in its look (the real one is gen-sites/<slug> on its own port). */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path } = await params;
  const plan = sitePlan(slug);
  const look = siteLook(slug);
  const p = getSite(slug);
  if (!plan || !look || !p?.preview) return notFound('This site isn’t built yet');
  const logo = siteView(slug).assets.find((a) => a.key === look.logo.asset);
  const html = renderSitePage({ slug, name: p.name, plan, look, path: `/${(path ?? []).join('/')}`, logoUrl: logo?.url, dark: new URL(req.url).searchParams.get('theme') === 'dark' });
  return html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('<h1>404 — This page could not be found.</h1>', { status: 404, headers: { 'content-type': 'text/html' } });
});

/** The site's form endpoint (/__forms/<key>): validates required fields and drops the message in the Inbox. */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path } = await params;
  if (path?.[0] !== '__forms' || !path[1]) return notFound();
  const form = sitePlan(slug)?.forms.find((f) => f.key === path[1]);
  if (!form) return notFound('No such form');
  const body = (await req.json().catch(() => ({}))) as Record<string, string>;
  if (body.company_website) return ok({ ok: true }); // the honeypot: a bot filled it in
  const missing = form.fields.filter((f) => f.required && !body[f.key]?.trim()).map((f) => f.label);
  if (missing.length) return bad(`Fill in: ${missing.join(', ')}`);
  const values = Object.fromEntries(form.fields.map((f) => [f.key, (body[f.key] ?? '').slice(0, 4000)]).filter(([, v]) => v));
  void siteBrief;
  return ok(receive(slug, form.key, values), 201);
});
