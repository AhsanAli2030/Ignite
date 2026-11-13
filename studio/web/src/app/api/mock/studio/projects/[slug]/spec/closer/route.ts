import { mockRoute, ok, sleep } from '../../../../_lib';
import { HARBOUR_CLOSER } from '@/lib/mock/studio/harbour-closer';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * One page of the plan looked at more closely (`?page=<id>`, lib/studio/closer.ts), as a generation pass would write it the
 * first time the page is opened. The mock's is a fixture behind a wait; null for a page nobody has written one for. The API
 * has no such read yet: the page asks for it in mock mode only.
 */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const page = new URL(req.url).searchParams.get('page') ?? '';
  const closer = slug === 'harbour' ? HARBOUR_CLOSER[page] ?? null : null;
  if (closer) await sleep(1600);   // about what a first look takes; the client keeps it after
  return ok(closer);
});
