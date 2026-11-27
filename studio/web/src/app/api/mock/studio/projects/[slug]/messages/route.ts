import { bad, conflict, mockRoute, notFound, ok, sse, targetOf } from '../../../_lib';
import { addMessage, db, interviewOf, latestBrief } from '@/lib/mock/studio/store';
import { addSiteMessage, isSite, latest as latestSite, siteMessages } from '@/lib/mock/studio/site/store';
import { STUDIO_BUSY } from '@/lib/studio/failure';
import { paceOf, type Pace } from '@/lib/mock/studio/real-shape';
import { begin, live } from '@/lib/mock/studio/runs';
import { BRIEF_ASKING, briefReady, readPick, siteBriefReady, type InterviewEvent } from 'studio-shared';
import { Abandoned, picked, play, recordAnswer, site, type Kind } from '@/lib/mock/studio/turns';
import { changeRun, openRun } from '@/lib/mock/studio/batch-runs';

type Ctx = { params: Promise<{ slug: string }> };

/** What the route says when an app's brief is approved (the API's, word for word). */
const BRIEF_APPROVED = 'The brief is approved: ask for changes to the plan or the app.';

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  const m = isSite(slug) ? siteMessages(slug) : db().messages[slug];
  return m ? ok(m) : notFound('No such project');
});

/**
 * A turn of a website read from its address (its per-turn thread: the interview in plan mode is for a website from the interview), streamed, as a run (runs.ts): the
 * events go to this request and to a page that follows the run. Refused (409) while another run of the project is under way, as the API refuses it. The turn's script
 * is turns.ts `play`.
 */
async function turn<B>(k: Kind<B>, slug: string, text: string, raw: unknown, req: Request, pace?: Pace) {
  if (live(slug)) return conflict(STUDIO_BUSY);
  const asked = [...k.messages()].reverse().find((m) => m.role === 'STUDIO');
  const pick = readPick(raw);   // an option, several options or a value; anything else is read as typed
  const chosen = picked(k, asked, text, pick);
  const next = k.turn(chosen ? chosen.reduce(k.apply, k.brief()) : k.brief(), asked, text, k.closing(asked), chosen ? [] : undefined, pick);
  const run = begin(slug, 'turn');   // nothing below can fail before the stream that ends it
  recordAnswer(k, text);   // an answer that was never answered is replaced, as the API does
  return sse(async (send) => {
    try { await play(k, (e) => { run.emit(e); send(e); }, { turn: next, chosen, asked, pace, over: run.over }); } catch (e) { if (!(e instanceof Abandoned)) throw e; } finally { run.end(); }
  }, req.signal);
}

/**
 * A run of this request's own, streamed to it as it goes: it begins at once (nothing is awaited between the checks before it and its start, so nothing can get in
 * between), and its events reach the stream once the stream is open. The page closing does not stop it: the run goes on, and a page that comes back follows it.
 */
function streamed(req: Request, start: (emit: (e: InterviewEvent) => void) => Promise<void>) {
  let send: ((e: unknown) => void) | null = null;
  const early: InterviewEvent[] = [];
  const done = start((e) => (send ? send(e) : early.push(e)));
  return sse(async (s) => { send = s; for (const e of early.splice(0)) s(e); await done; }, req.signal);
}

/**
 * Words sent to an interview in plan mode (an app's, or a website's from the interview), taken by where it stands, as the API takes them (`appMessage`): once it is
 * done, or is an older one whose brief can be approved, they are a change to the brief (the person's message, an edit run, Studio's reply, `edit.done`: batch-runs.ts
 * `changeRun`); while it is stalled, or is an older one to wrap up, they are more of what the person wants (kept, and read with the rest: `openRun`). Refused (409)
 * while its round waits for its answers (BRIEF_ASKING: the card is where they go), while Studio reads, and once the brief is approved. `target`: what the words point at.
 */
function planMessage(slug: string, text: string, target: ReturnType<typeof targetOf>, req: Request, pace?: Pace) {
  const site_ = isSite(slug), { state } = interviewOf(slug);
  const cur = site_ ? latestSite(slug)! : latestBrief(slug)!;
  if (state === 'asking') return conflict(BRIEF_ASKING);
  if (state === 'reading' || state === 'working' || live(slug)) return conflict(STUDIO_BUSY);
  if (cur.approvedAt) return conflict(BRIEF_APPROVED);
  const ready = site_ ? siteBriefReady(latestSite(slug)!.data) : briefReady(latestBrief(slug)!.data);
  if (state === 'done' || (state === 'legacy' && ready)) return streamed(req, (emit) => changeRun(slug, text, { pace, emit, target }));
  const m = { role: 'PERSON' as const, text, dimension: null, suggestions: [], label: null, about: null };
  if (site_) addSiteMessage(slug, m); else addMessage(slug, m);
  return streamed(req, (emit) => openRun(slug, { pace, emit }));
}

export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const site_ = isSite(slug);
  if (site_ ? !latestSite(slug) : !latestBrief(slug)) return notFound('No such project');
  const { text: words, pick, target } = (await req.json().catch(() => ({}))) as { text?: string; pick?: unknown; target?: unknown };
  const text = words?.trim().slice(0, 8000);
  if (!text) return bad('Write an answer first');
  // a website read from its address keeps its per-turn thread; any other project is interviewed in plan mode
  return site_ && latestSite(slug)!.data.source ? turn(site(slug), slug, text, pick, req, paceOf(slug)) : planMessage(slug, text, targetOf(target), req, paceOf(slug));
});
