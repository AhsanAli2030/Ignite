import { bad, mockRoute, ok } from '../_lib';
import { FIRST_READ_MS, FIRST_READ_PACES, firstReadPace, pauseOf, setFirstReadPace, type FirstReadPace } from '@/lib/mock/studio/first-read';

/**
 * Served at /api/mock/studio/_firstread (the folder is %5Ffirstread, as %5Fscenario is). For tests and the demo page: GET says how the first read answers;
 * POST { pace } sets it: `key` (about 1 s), `subscription` (about 3.5 s, the default), `fail`, `refuse`, `malformed` (an answer Studio cannot use) or `hang` (never answers).
 * It exists only when the web app runs in mock mode (every handler under /api/mock is wrapped in `mockRoute`).
 */
const say = (pace: FirstReadPace) => ({ pace, answersInMs: FIRST_READ_MS[pace], pauseMs: pauseOf(pace), paces: FIRST_READ_PACES });

export const GET = mockRoute(() => ok(say(firstReadPace())));

export const POST = mockRoute(async (req: Request) => {
  const { pace } = (await req.json().catch(() => ({}))) as { pace?: string };
  if (!FIRST_READ_PACES.includes(pace as FirstReadPace)) return bad(`Send { pace } with one of ${FIRST_READ_PACES.join(', ')}`);
  setFirstReadPace(pace as FirstReadPace);
  return ok(say(pace as FirstReadPace));
});
