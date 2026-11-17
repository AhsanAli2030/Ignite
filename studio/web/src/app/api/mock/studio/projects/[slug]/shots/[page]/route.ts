import { mockRoute, notFound } from '../../../../_lib';
import { harbourShotSvg } from '@/lib/mock/studio/harbour-preview';

type Ctx = { params: Promise<{ slug: string; page: string }> };

/** A picture of one page of a built app (`GET /projects/:slug/shots/:page`), in mock mode: Harbour Clinics' pages only, as its preview is. */
export const GET = mockRoute(async (_req: Request, { params }: Ctx) => {
  const { slug, page } = await params;
  const svg = slug === 'harbour' ? harbourShotSvg(page, 'after') : null;
  return svg ? new Response(svg, { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' } }) : notFound('No such picture');
});
