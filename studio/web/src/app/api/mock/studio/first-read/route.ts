import { firstReadRequestSchema } from 'studio-shared';
import { bad, mockRoute, ok, sleep } from '../_lib';
import { FIRST_READ_MS, checked, firstReadPace, pauseOf, readLine } from '@/lib/mock/studio/first-read';

/**
 * POST /first-read { line, kind? }: what Studio understands of the words a person is still writing on Home (spec 2026-11-17-studio-home-alive-design.md §2).
 * It answers at the pace and outcome `_firstread` has set (a key, the subscription, a failure, a refusal, nonsense, or never), and stops waiting when the page cancels the call.
 */
export const POST = mockRoute(async (req: Request) => {
  const parsed = firstReadRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad('Send { line } of up to 600 characters');
  const pace = firstReadPace();
  if (pace === 'hang') { await new Promise<void>((done) => req.signal.addEventListener('abort', () => done(), { once: true })); return new Response(null, { status: 499 }); }
  await sleep(FIRST_READ_MS[pace]);
  if (req.signal.aborted) return new Response(null, { status: 499 });
  if (pace === 'fail') return ok({ message: 'Studio could not read that' }, 502);
  if (pace === 'refuse') return ok({ message: 'Too many first reads in a minute' }, 429);
  if (pace === 'malformed') return ok({ kind: 'APP', pages: 'Bookings', people: null });
  const { line, kind } = parsed.data;
  return ok({ ...checked(readLine(line, kind), line), pauseMs: pauseOf(pace) });
});
