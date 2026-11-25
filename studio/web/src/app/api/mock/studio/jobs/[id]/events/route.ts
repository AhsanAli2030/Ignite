import { mockRoute, notFound, sleep, sse } from '../../../_lib';
import { jobEvents, liveEvents } from '@/lib/mock/studio/store';
import { siteJobEvents } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Replays the job's events from Last-Event-ID (or the start), then streams new ones as they happen; its live events (the drafts) only
 * as they happen from the moment the stream opened, never replayed, as the worker's. The mock live app's address (`build.app`) is a
 * path on Studio's own origin in the script: it is made whole here, by the origin the stream was asked through, as the project's preview is.
 */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  if (siteJobEvents(id)) return siteStream(req, id);
  if (!jobEvents(id)) return notFound('No such build');
  const from = Number(req.headers.get('last-event-id') ?? new URL(req.url).searchParams.get('after') ?? 0);
  const origin = new URL(req.url).origin;
  const whole = <E extends { type: string }>(e: E): E => (e.type === 'build.app' && 'webUrl' in e && typeof e.webUrl === 'string' && e.webUrl.startsWith('/') ? { ...e, webUrl: `${origin}${e.webUrl}` } : e);
  return sse(async (send, signal) => {
    let sent = from, heard = Date.now();
    for (;;) {
      const cur = jobEvents(id)!;
      const now = Date.now();
      for (const e of liveEvents(id, heard, now)) send(e);
      heard = now;
      for (const e of cur.events) if (e.seq > sent) { send(whole(e), e.seq); sent = e.seq; }
      const finished = cur.events.some((e) => e.type === 'done') || !!cur.job.cancelledAt;
      if (finished || signal.aborted) return;
      await sleep(400);
    }
  }, req.signal);
});

function siteStream(req: Request, id: string) {
  const from = Number(req.headers.get('last-event-id') ?? new URL(req.url).searchParams.get('after') ?? 0);
  return sse(async (send, signal) => {
    let sent = from;
    for (;;) {
      const cur = siteJobEvents(id)!;
      for (const e of cur.events) if (e.seq > sent) { send(e, e.seq); sent = e.seq; }
      if (cur.finished || signal.aborted) return;
      await sleep(400);
    }
  }, req.signal);
}
