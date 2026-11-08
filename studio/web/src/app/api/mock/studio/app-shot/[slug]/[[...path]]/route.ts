import { mockRoute, notFound } from '../../../_lib';
import { harbourShotSvg } from '@/lib/mock/studio/harbour-preview';

type Ctx = { params: Promise<{ slug: string; path?: string[] }> };

/** A change's picture of a page, in mock mode (`?when=before|after`): Harbour Clinics' pages only, like its preview. */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, path = [] } = await params;
  if (slug !== 'harbour') return notFound('No pictures for this app in the prototype');
  const svg = harbourShotSvg(path.join('/'), new URL(req.url).searchParams.get('when') === 'before' ? 'before' : 'after');
  return svg ? new Response(svg, { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' } }) : notFound('No such page');
});
