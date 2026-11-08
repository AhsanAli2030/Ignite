import { mockRoute, notFound, ok } from '../../../_lib';
import { isSite, siteView } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** The website's plan and look (null before the Plan stage), its pages for the preview and its uploads. */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  return isSite(slug) ? ok(siteView(slug)) : notFound('Not a website');
});
