import { applyPatch, applySitePatch, coverage, readEffects, siteCoverage, type AnswerEffects, type Brief, type BriefPatch, type DimensionKey, type SetPatch, type SiteBrief, type SiteDimensionKey } from 'studio-shared';
import { bad, mockRoute, notFound, ok, sleep, sse } from '../../../_lib';
import { addMessage, db, latestBrief, patchBrief } from '@/lib/mock/studio/store';
import { keepEffects } from '@/lib/mock/studio/previews';
import { REVIEW, effectsFor, interviewTurn } from '@/lib/mock/studio/interviewer';
import { addSiteMessage, isSite, latest as latestSite, patchSiteBrief, siteMessages } from '@/lib/mock/studio/site/store';
import { siteEffectsFor, siteInterviewTurn } from '@/lib/mock/studio/site/interviewer';
import type { Message } from '@/lib/mock/studio/schemas';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  const m = isSite(slug) ? siteMessages(slug) : db().messages[slug];
  return m ? ok(m) : notFound('No such project');
});

type Turn = { patches: BriefPatch[]; question: string; dimension: string; suggestions: string[]; label: string; about: string };

/** What a turn needs of an app or of a website: where its brief and messages are, and its scripted interviewer. */
type Kind<B> = {
  messages: () => Message[];
  brief: () => B;
  /** Writes patches to the brief; throws when it refuses them. */
  save: (patches: BriefPatch[]) => void;
  add: (m: Omit<Message, 'id' | 'createdAt' | 'effects'> & { effects?: AnswerEffects | null }) => Message;
  keep: (id: string, effects: AnswerEffects | null) => void;
  apply: (b: B, p: BriefPatch) => B;
  coverage: (b: B) => object;
  /** The line answered asks nothing: its words are a change to the brief. */
  closing: (asked: Message | undefined) => boolean;
  turn: (b: B, asked: string | null, text: string, closing: boolean, forced?: BriefPatch[]) => Turn;
  effects: (b: B, dimension: string, suggestions: string[]) => AnswerEffects;
};

const app = (slug: string): Kind<Brief> => ({
  messages: () => db().messages[slug] ?? [],
  brief: () => latestBrief(slug)!.data,
  save: (patches) => void patchBrief(slug, patches),
  add: (m) => addMessage(slug, m),
  keep: (id, fx) => keepEffects(db().messages[slug], id, fx),
  apply: applyPatch,
  coverage,
  closing: (asked) => asked?.suggestions.length === 1 && asked.suggestions[0] === REVIEW,
  turn: (b, asked, text, closing, forced) => interviewTurn(b, (asked as DimensionKey) ?? null, text, applyPatch, closing, forced),
  effects: (b, dim, suggestions) => effectsFor(b, dim as DimensionKey, suggestions),
});

const site = (slug: string): Kind<SiteBrief> => ({
  messages: () => siteMessages(slug) ?? [],
  brief: () => latestSite(slug)!.data,
  save: (patches) => void patchSiteBrief(slug, patches),
  add: (m) => addSiteMessage(slug, m),
  keep: (id, fx) => keepEffects(siteMessages(slug) ?? undefined, id, fx),
  apply: applySitePatch,
  coverage: siteCoverage,
  closing: () => false,
  turn: (b, asked, text, _closing, forced) => siteInterviewTurn(b, (asked as SiteDimensionKey) ?? null, text, applySitePatch, forced as SetPatch[] | undefined),   // only `[]` is ever forced
  effects: (b, dim, suggestions) => siteEffectsFor(b, dim as SiteDimensionKey, suggestions),
});

/**
 * The stored effects of the suggestion a `pick` names (the real API's `applyPick`): only when the pick is the latest question's suggestion as written, it has
 * a set stored and the brief takes it; else null and the answer is read as typed.
 */
function picked<B>(k: Kind<B>, asked: Message | undefined, text: string, pick: unknown): BriefPatch[] | null {
  const p = pick as { message?: unknown; option?: unknown } | null;
  if (!asked || !p || p.message !== asked.id || !Number.isInteger(p.option) || (p.option as number) < 0 || asked.suggestions[p.option as number] !== text) return null;
  const set = readEffects(asked.effects, asked.suggestions.length)?.[p.option as number];
  if (!set) return null;
  try { set.reduce(k.apply, k.brief()); return set; } catch { return null; }
}

/**
 * One interview turn, streamed. A picked suggestion's stored effects go in first and are sent at once; then the brief patches the answer makes, the next question
 * word by word, and `question.done`. The previews follow it, a beat later, as the interviewer writes them after asking: `question.effects`, stored on the message.
 */
async function turn<B>(k: Kind<B>, req: Request) {
  const { text: said, pick } = (await req.json().catch(() => ({}))) as { text?: string; pick?: unknown };
  const text = said?.trim();
  if (!text) return bad('Write an answer first');
  const asked = [...k.messages()].reverse().find((m) => m.role === 'STUDIO');
  k.add({ role: 'PERSON', text, dimension: null, suggestions: [], label: null, about: null });
  const chosen = picked(k, asked, text, pick);
  if (chosen) { k.save(chosen); k.keep(asked!.id, null); }   // applied now: a retry does not apply them twice
  const turn = k.turn(k.brief(), asked?.dimension ?? null, text, k.closing(asked), chosen ? [] : undefined);

  return sse(async (send) => {
    for (const p of chosen ?? []) send({ type: 'brief.patch', ...p });
    await sleep(chosen ? 300 : 500);
    const applied = turn.patches.filter((p) => { try { k.save([p]); return true; } catch { return false; } });
    for (const p of applied) {
      send({ type: 'brief.patch', ...p });
      await sleep(160);
    }
    send({ type: 'coverage', ...k.coverage(k.brief()) });
    await sleep(300);
    const words = turn.question.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 2) {
      send({ type: 'question.delta', text: words.slice(i, i + 2).join('') });
      await sleep(28);
    }
    const msg = k.add({ role: 'STUDIO', text: turn.question, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label || null, about: turn.about || null });
    send({ type: 'question.done', id: msg.id, dimension: turn.dimension, suggestions: turn.suggestions, label: turn.label, about: turn.about });
    // the interviewer writes what each answer would do after it has asked: the question is already on the page
    await sleep(350);
    const effects = k.effects(k.brief(), turn.dimension, turn.suggestions);
    if (!effects.some(Boolean)) return;
    k.keep(msg.id, effects);
    send({ type: 'question.effects', id: msg.id, effects });
  }, req.signal);
}

export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) return latestSite(slug) ? turn(site(slug), req) : notFound('No such project');
  return latestBrief(slug) ? turn(app(slug), req) : notFound('No such project');
});
