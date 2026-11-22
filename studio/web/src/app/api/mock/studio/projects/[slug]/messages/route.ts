import { bad, conflict, mockRoute, notFound, ok, sse } from '../../../_lib';
import { db, latestBrief, lookAfter } from '@/lib/mock/studio/store';
import { isSite, latest as latestSite, siteMessages } from '@/lib/mock/studio/site/store';
import { STUDIO_BUSY } from '@/lib/studio/failure';
import { paceOf, type Pace } from '@/lib/mock/studio/real-shape';
import { begin, live } from '@/lib/mock/studio/runs';
import { readPick } from 'studio-shared';
import { Abandoned, app, picked, play, recordAnswer, site, type Kind } from '@/lib/mock/studio/turns';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  const m = isSite(slug) ? siteMessages(slug) : db().messages[slug];
  return m ? ok(m) : notFound('No such project');
});

/**
 * One interview turn, streamed, as a run (runs.ts): the events go to this request and to a page that follows the run. Refused (409) while another run of the project
 * is under way, as the API refuses it. The turn's script is turns.ts `play`.
 */
async function turn<B>(k: Kind<B>, slug: string, req: Request, pace?: Pace) {
  const { text: said, pick: raw } = (await req.json().catch(() => ({}))) as { text?: string; pick?: unknown };
  const text = said?.trim();
  if (!text) return bad('Write an answer first');
  if (live(slug)) return conflict(STUDIO_BUSY);
  const asked = [...k.messages()].reverse().find((m) => m.role === 'STUDIO');
  const pick = readPick(raw);   // an option, several options or a value; anything else is read as typed
  const chosen = picked(k, asked, text, pick);
  const next = k.turn(chosen ? chosen.reduce(k.apply, k.brief()) : k.brief(), asked, text, k.closing(asked), chosen ? [] : undefined, pick);
  const run = begin(slug, 'turn');   // nothing below can fail before the stream that ends it
  recordAnswer(k, text);   // an answer that was never answered is replaced, as the API does
  return sse(async (send) => {
    try { await play(k, (e) => { run.emit(e); send(e); }, { turn: next, chosen, asked, pace, over: run.over }); } catch (e) { if (!(e instanceof Abandoned)) throw e; } finally { run.end(); if (!k.site) lookAfter(slug); }   // the look for the brief as it is now, once it is open for review (the API's `lookAfter`)
  }, req.signal);
}

export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) return latestSite(slug) ? turn(site(slug), slug, req, paceOf(slug)) : notFound('No such project');
  return latestBrief(slug) ? turn(app(slug), slug, req, paceOf(slug)) : notFound('No such project');
});
