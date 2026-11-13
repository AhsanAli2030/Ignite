/**
 * The interview's runs, played by the mock: a turn (the person's answer, read) and a new project's opening (the idea, read), each as a run (runs.ts) whose events go to the
 * request that started it and to whoever follows. What a run does to the stores is what the API does: the patches of an answer are saved when its question is asked (a picked
 * answer's own when the turn starts, sent as `saved`), so a page that joins the run in the middle, and reads the brief then, takes the run's patches from the stream once and not twice.
 */
import { applyPatch, applySitePatch, coverage, readEffects, siteCoverage, type AnswerEffects, type Brief, type BriefPatch, type DimensionKey, type InterviewEvent, type SetPatch, type SiteBrief, type SiteDimensionKey } from 'studio-shared';
import { addMessage, db, latestBrief, patchBrief } from './store';
import { keepEffects } from './previews';
import { REVIEW, effectsFor, interviewTurn } from './interviewer';
import { addSiteMessage, isSite, latest as latestSite, patchSiteBrief, siteMessages } from './site/store';
import { siteEffectsFor, siteInterviewTurn } from './site/interviewer';
import type { Message } from './schemas';
import { READING, noteFor, shaped, type Pace } from './real-shape';
import { begin } from './runs';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the real interviewer says it is writing just before a patch lands (`interview.writing`): the patch's path, the title or label of what it adds, or that it takes something out. */
function writing(p: BriefPatch): InterviewEvent {
  if (p.op === 'remove') return { type: 'interview.writing', path: p.path, remove: true };
  const v = (p.value && typeof p.value === 'object' ? p.value : {}) as { title?: unknown; label?: unknown };
  const name = [v.title, v.label].find((x): x is string => typeof x === 'string' && x.trim() !== '');
  return { type: 'interview.writing', path: p.path, ...(name ? { name: name.trim() } : {}) };
}

/** What a run throws when it finds it was abandoned (runs.ts `abandon`): it stops where it is, and writes nothing more. */
export class Abandoned extends Error {}

export type Turn = { patches: BriefPatch[]; question: string; dimension: string; suggestions: string[]; label: string; about: string };

/** What a turn needs of an app or of a website: where its brief and messages are, and its scripted interviewer. */
export type Kind<B> = {
  site: boolean;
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

export const app = (slug: string): Kind<Brief> => ({
  site: false,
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

export const site = (slug: string): Kind<SiteBrief> => ({
  site: true,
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
export function picked<B>(k: Kind<B>, asked: Message | undefined, text: string, pick: unknown): BriefPatch[] | null {
  const p = pick as { message?: unknown; option?: unknown } | null;
  if (!asked || !p || p.message !== asked.id || !Number.isInteger(p.option) || (p.option as number) < 0 || asked.suggestions[p.option as number] !== text) return null;
  const set = readEffects(asked.effects, asked.suggestions.length)?.[p.option as number];
  if (!set) return null;
  try { set.reduce(k.apply, k.brief()); return set; } catch { return null; }
}

/**
 * Plays one run into `emit`: a picked suggestion's stored effects go first (`chosen`): they are saved and sent at once, as `saved`; then what Studio thinks, the brief patches the
 * answer makes, the lead and the question as they are said, and `question.done`. The patches the answer makes are saved with the question, as the API saves them. The previews follow a beat later, as the
 * interviewer writes them after asking: `question.effects`, stored on the message. With a `pace` (real-shape.ts) the question is in its pieces and the wait is as long as
 * the real one; without, the short script every other mock run keeps. `think` and `lag`: what it thinks, and how long it takes to start, when the question's own are not
 * the case (an opening reads an idea, and a new run takes a moment to begin).
 */
export async function play<B>(k: Kind<B>, emit: (e: InterviewEvent) => void, o: { turn: Turn; chosen: BriefPatch[] | null; asked?: Message; pace?: Pace; think?: string[]; lag?: number; over?: () => boolean }) {
  const { turn, chosen, pace } = o;
  const send = (e: object) => emit(e as InterviewEvent);
  const nap = async (ms: number) => { await sleep(ms); if (o.over?.()) throw new Abandoned(); };
  const real = pace && turn.suggestions[0] !== REVIEW ? shaped(turn.dimension, k.site) : undefined;
  const q = real ? { text: real.q, suggestions: real.s.map((x) => x.t), lead: real.lead, details: real.s.map((x) => x.d ?? null), label: real.label } : { text: turn.question, suggestions: turn.suggestions, lead: undefined, details: undefined, label: turn.label };
  const x = pace === 'slow' ? 4 : 1;
  // what the interviewer says it wrote down goes with the first patch of the answer (the real one writes it with `update_brief`)
  let note = pace ? noteFor(o.asked?.dimension) : undefined;
  const noted = () => { const n = note; note = undefined; return n ? { note: n } : {}; };

  // a picked answer's stored effects are saved as the turn starts, as the API does, and sent as saved: a page that joins the run reads the brief with them in
  if (chosen) {
    k.save(chosen);
    if (o.asked) k.keep(o.asked.id, null);
  }
  let b = k.brief();
  for (const p of chosen ?? []) send({ type: 'brief.patch', ...p, saved: true, ...noted() });
  if (pace) {
    await nap((o.lag ?? 1400) * x);
    for (const text of o.think ?? real?.think ?? READING) { send({ type: 'interview.thinking', text }); await nap(2400 * x); }
  } else await nap(chosen ? 300 : 500);
  const applied = turn.patches.filter((p) => { try { b = k.apply(b, p); return true; } catch { return false; } });
  // the real interviewer's order: it writes the patches and then the question in one reply, saying each as it is written, and only when the reply is complete do its calls run:
  // the patches land in a burst, then the question is asked
  if (pace) {
    for (const p of applied) { send(writing(p)); await nap(600); }
    send({ type: 'interview.writing', path: 'ask' });
    await nap(600);
  }
  for (const p of applied) {
    send({ type: 'brief.patch', ...p, ...noted() });
    await nap(pace ? 40 : 160);
  }
  send({ type: 'coverage', ...k.coverage(b) });
  await nap(pace ? 500 : 300);
  // what streams is what is said before the question when it has pieces (a line each), else the question itself
  const words = (q.lead ? q.lead.join('\n') : q.text).split(/(\s+)/);
  for (let i = 0; i < words.length && words[0]; i += 2) {
    send({ type: 'question.delta', text: words.slice(i, i + 2).join('') });
    await nap(28);
  }
  // asked: what the answer wrote is in the brief from now on
  if (applied.length) k.save(applied);
  const msg = k.add({ role: 'STUDIO', text: q.text, dimension: turn.dimension, suggestions: q.suggestions, label: q.label || null, about: turn.about || null, lead: q.lead, details: q.details });
  send({ type: 'question.done', id: msg.id, dimension: turn.dimension, suggestions: q.suggestions, label: q.label, about: turn.about, ...(q.lead ? { text: q.text, lead: q.lead, details: q.details } : {}) });
  // the interviewer writes what each answer would do after it has asked: the question is already on the page
  await nap(350);
  const effects = k.effects(k.brief(), turn.dimension, q.suggestions);
  if (!effects.some(Boolean)) return;
  k.keep(msg.id, effects);
  send({ type: 'question.effects', id: msg.id, effects });
}

/** The idea as a sentence of the brief: what Studio writes first, before it asks anything. */
const sentence = (idea: string) => `${idea.trim().replace(/[.!?]+$/, '')}.`;

/**
 * A new project's opening, as a run: the store made the project with its first question already asked; here it is taken back, and Studio reads the idea, writes what
 * it can into the brief and asks it again, as the real interviewer does. The messages and the project say Studio is thinking meanwhile (runs.ts).
 */
export function opening(slug: string, pace: Pace) {
  const go = <B>(k: Kind<B>, patches: BriefPatch[]) => {
    const first = k.messages().pop()!;
    const run = begin(slug, 'opening');
    const turn = { patches, question: first.text, dimension: first.dimension ?? 'roles', suggestions: first.suggestions, label: '', about: first.about ?? '' };
    void play(k, run.emit, { turn, chosen: null, pace, think: ['Reading what you want to build', 'Deciding what to ask first'], lag: 3000, over: run.over })
      .catch((e: unknown) => { if (!(e instanceof Abandoned)) console.warn('the mock’s opening stopped:', e); })
      .then(run.end);
  };
  if (isSite(slug)) go(site(slug), [{ path: 'site.oneLiner', value: sentence(latestSite(slug)!.data.site.oneLiner) }]);
  else go(app(slug), [{ path: 'app.oneLiner', value: sentence(latestBrief(slug)!.data.app.oneLiner) }]);
}
