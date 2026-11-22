import { mockRoute, notFound } from '../../../_lib';
import { sourceSketch } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/** A drawn stand-in for a screenshot of the source site, or its logo (the real run serves PNGs from its job folder). */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path } = await params;
  const svg = sourceSketch(slug, `/${(path ?? []).join('/')}`, new URL(req.url).searchParams.has('logo'));
  return svg ? new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' } }) : notFound();
});
