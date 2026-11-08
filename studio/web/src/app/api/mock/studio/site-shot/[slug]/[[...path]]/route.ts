import { mockRoute, notFound } from '../../../_lib';
import { getSite, sitePlan, siteLook, siteView } from '@/lib/mock/studio/site/store';
import { mediaUrl, sketchSvg } from '@/lib/mock/studio/site/render';
import { shotOf } from '@/lib/mock/studio/site/shots';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/**
 * A page screenshot as the mock has it (the real build serves PNGs taken by the crawl): the committed picture of a site's home
 * page (desktop) while the site is the seed's, else a drawn stand-in sketch of the page as the plan has it now.
 */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path } = await params;
  const plan = sitePlan(slug);
  const look = siteLook(slug);
  const p = getSite(slug);
  if (!plan || !look || !p) return notFound();
  const route = `/${(path ?? []).join('/')}`;
  const mobile = new URL(req.url).searchParams.get('mode') === 'mobile';
  const shot = route === '/' && !mobile ? shotOf(slug, plan, look) : null;
  if (shot) return new Response(new Uint8Array(shot), { headers: { 'content-type': 'image/webp', 'cache-control': 'no-store' } });
  const page = plan.pages.find((x) => x.path === route) ?? plan.pages[0];
  const hero = page.sections.find((s) => s.media.length)?.media[0];
  const heroUrl = hero ? (hero.startsWith('asset:') ? siteView(slug).assets.find((a) => a.key === hero.slice(6))?.url : mediaUrl(hero, slug, 1400)) : undefined;
  const svg = sketchSvg({ name: p.name, plan, look, path: page.path, mobile, heroUrl: heroUrl?.startsWith('/') ? new URL(heroUrl, req.url).toString() : heroUrl });
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' } });
});
