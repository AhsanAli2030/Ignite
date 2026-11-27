import { BRIEF_UNSAVED, coverage, siteCoverage, type InterviewEvent } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, sleep, sse } from '../../../../_lib';
import { editPatches } from '@/lib/mock/studio/interviewer';
import { latestBrief, lookAfter, patchBrief } from '@/lib/mock/studio/store';
import { siteEditPatches } from '@/lib/mock/studio/site/interviewer';
import { isSite, latest as latestSite, patchSiteBrief, siteLookAfter } from '@/lib/mock/studio/site/store';
import { begin, live } from '@/lib/mock/studio/runs';
import { STUDIO_BUSY } from '@/lib/studio/failure';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Words the person wrote into the brief, read as a change to it (the API's `POST /brief/edits`): the scripted interviewer's patches
 * stream as they are made, then `coverage` and `edit.done`. It is not an answer: no message is made, so the open question stays open.
 * The patches are saved all together, as the API saves them: a brief that refuses one takes none, and the stream says `unsaved`. The
 * page closing does not cancel it. It is a run (lib/mock/studio/runs.ts), so it is refused (409) while another is under way, and refuses another meanwhile.
 */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const site = isSite(slug);
  if (!site && !latestBrief(slug)) return notFound('No such project');
  const { text } = (await req.json().catch(() => ({}))) as { text?: unknown };   // a `target` the request may carry is never a reason to refuse it (the scripted interviewer has no use for one)
  const said = typeof text === 'string' ? text.trim().slice(0, 8000) : '';
  if (!said) return bad('Write the change first');
  const patches = site ? siteEditPatches(latestSite(slug)!.data, said) : editPatches(latestBrief(slug)!.data, said);

  if (live(slug)) return conflict(STUDIO_BUSY);
  const run = begin(slug, 'edit');
  return sse(async (out) => {
    const send = (e: object) => { run.emit(e as InterviewEvent); out(e); };
    try {
      await sleep(500);
      for (const p of patches) {
        send({ type: 'brief.patch', ...p });
        await sleep(160);
      }
      if (!patches.length) return void send({ type: 'edit.done', applied: 0 });
      try {
        if (site) patchSiteBrief(slug, patches); else patchBrief(slug, patches);
      } catch {
        return void send({ type: 'error', message: BRIEF_UNSAVED, code: 'unsaved' });
      }
      send({ type: 'coverage', ...(site ? siteCoverage(latestSite(slug)!.data) : coverage(latestBrief(slug)!.data)) });
      send({ type: 'edit.done', applied: patches.length });
    } finally { run.end(); if (site) siteLookAfter(slug); else lookAfter(slug); }   // an edit that changes what the look is made from gets it made again (the API's `lookAfter`)
  }, req.signal);
});
