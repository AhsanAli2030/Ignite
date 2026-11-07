import { applyPatch, coverage, type DimensionKey } from 'studio-shared';
import { bad, notFound, ok, sleep, sse } from '../../../_lib';
import { addMessage, db, latestBrief, patchBrief } from '@/lib/mock/studio/store';
import { REVIEW, interviewTurn } from '@/lib/mock/studio/interviewer';
import { addSiteMessage, isSite, latest as latestSite, patchSiteBrief, siteMessages } from '@/lib/mock/studio/site/store';
import { siteInterviewTurn } from '@/lib/mock/studio/site/interviewer';
import { applySitePatch, siteCoverage, type SiteDimensionKey } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const { slug } = await params;
  const m = isSite(slug) ? siteMessages(slug) : db().messages[slug];
  return m ? ok(m) : notFound('No such project');
}

/** One interview turn, streamed: brief patches first, then the next question word by word. */
export async function POST(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (isSite(slug)) return siteTurn(req, slug);
  const brief = latestBrief(slug);
  if (!brief) return notFound('No such project');
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return bad('Write an answer first');

  const asked = [...(db().messages[slug] ?? [])].reverse().find((m) => m.role === 'STUDIO');
  addMessage(slug, { role: 'PERSON', text: text.trim(), dimension: null, suggestions: [], label: null, about: null });
  // the closing line asks nothing: words sent after it are a change to the brief
  const turn = interviewTurn(brief.data, (asked?.dimension as DimensionKey) ?? null, text.trim(), applyPatch, asked?.suggestions.length === 1 && asked.suggestions[0] === REVIEW);

  return sse(async (send) => {
    await sleep(500);
    if (turn.patches.length) patchBrief(slug, turn.patches);
    for (const p of turn.patches) {
      send({ type: 'brief.patch', ...p });
      await sleep(160);
    }
    const cov = coverage(latestBrief(slug)!.data);
    send({ type: 'coverage', ...cov });
    await sleep(300);
    const words = turn.question.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 2) {
      send({ type: 'question.delta', text: words.slice(i, i + 2).join('') });
      await sleep(28);
    }
    const msg = addMessage(slug, { role: 'STUDIO', text: turn.question, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label || null, about: turn.about || null });
    send({ type: 'question.done', id: msg.id, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label, about: turn.about });
  }, req.signal);
}

/** A website's interview turn: the same stream, over the site Brief. */
async function siteTurn(req: Request, slug: string) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return bad('Write an answer first');
  const asked = [...(siteMessages(slug) ?? [])].reverse().find((m) => m.role === 'STUDIO');
  addSiteMessage(slug, { role: 'PERSON', text: text.trim(), dimension: null, suggestions: [], label: null, about: null });
  const turn = siteInterviewTurn(latestSite(slug)!.data, (asked?.dimension as SiteDimensionKey) ?? null, text.trim(), applySitePatch);
  return sse(async (send) => {
    await sleep(600);
    const applied = turn.patches.filter((p) => { try { patchSiteBrief(slug, [p]); return true; } catch { return false; } });
    for (const p of applied) {
      send({ type: 'brief.patch', path: p.path, value: p.value });
      await sleep(160);
    }
    send({ type: 'coverage', ...siteCoverage(latestSite(slug)!.data) });
    await sleep(300);
    const words = turn.question.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 2) {
      send({ type: 'question.delta', text: words.slice(i, i + 2).join('') });
      await sleep(28);
    }
    const msg = addSiteMessage(slug, { role: 'STUDIO', text: turn.question, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label || null, about: turn.about || null });
    send({ type: 'question.done', id: msg.id, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label, about: turn.about });
  }, req.signal);
}
