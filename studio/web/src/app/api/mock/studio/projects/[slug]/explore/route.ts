import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { exploreAgain, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Explore the site again, with a new address or prompt. */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('Not a website');
  const r = exploreAgain(slug, (await req.json().catch(() => ({}))) as { url?: string; request?: string; permission?: boolean });
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
