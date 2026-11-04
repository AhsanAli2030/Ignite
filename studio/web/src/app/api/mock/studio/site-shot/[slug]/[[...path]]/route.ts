import { notFound } from '../../../_lib';
import { getSite, sitePlan, siteLook, siteView } from '@/lib/mock/studio/site/store';
import { mediaUrl, sketchSvg } from '@/lib/mock/studio/site/render';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/** A drawn stand-in for a page screenshot (the real build serves PNGs taken by the crawl). */
export async function GET(req: Request, { params }: Ctx) {
  const { slug, path } = await params;
  const plan = sitePlan(slug);
  const look = siteLook(slug);
  const p = getSite(slug);
  if (!plan || !look || !p) return notFound();
  const route = `/${(path ?? []).join('/')}`;
  const page = plan.pages.find((x) => x.path === route) ?? plan.pages[0];
  const hero = page.sections.find((s) => s.media.length)?.media[0];
  const heroUrl = hero ? (hero.startsWith('asset:') ? siteView(slug).assets.find((a) => a.key === hero.slice(6))?.url : mediaUrl(hero, slug, 1400)) : undefined;
  const svg = sketchSvg({ name: p.name, plan, look, path: page.path, mobile: new URL(req.url).searchParams.get('mode') === 'mobile', heroUrl: heroUrl?.startsWith('/') ? new URL(heroUrl, req.url).toString() : heroUrl });
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' } });
}
