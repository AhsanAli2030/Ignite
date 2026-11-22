import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { isSite, switchToInterview } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Drops the URL and opens the interview instead. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('Not a website');
  const r = switchToInterview(slug);
  return typeof r === 'string' ? bad(r) : ok(r);
});
