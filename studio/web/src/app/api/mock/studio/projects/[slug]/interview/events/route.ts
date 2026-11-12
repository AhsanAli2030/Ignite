import { mockRoute, notFound, sse } from '../../../../_lib';
import { latestBrief } from '@/lib/mock/studio/store';
import { isSite, latest as latestSite } from '@/lib/mock/studio/site/store';
import { follow } from '@/lib/mock/studio/runs';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * The interview run under way for the project (the API's `GET /projects/:slug/interview/events`): its events from the start, then live, and the stream ends with
 * the run. With no run it ends at once, with nothing. The page going away stops the following, not the run.
 */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!(isSite(slug) ? latestSite(slug) : latestBrief(slug))) return notFound('No such project');
  return sse((send, signal) => new Promise<void>((done) => {
    const stop = follow(slug, send, done);
    signal.addEventListener('abort', () => { stop(); done(); }, { once: true });
  }), req.signal);
});
