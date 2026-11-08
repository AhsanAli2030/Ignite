import { mockRoute, notFound, ok } from '../../../../_lib';
import { isSite, outbox } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** What visitors sent through the site's forms, newest first. */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  return isSite(slug) ? ok(outbox(slug)) : notFound('Not a website');
});
