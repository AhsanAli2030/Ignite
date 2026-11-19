/**
 * The interview's runs, played by the mock: a turn (the person's answer, read) and a new project's opening (the idea, read), each as a run (runs.ts) whose events go to the
 * request that started it and to whoever follows. What a run does to the stores is what the API does: the patches of an answer are saved when its question is asked (a picked
 * answer's own when the turn starts, sent as `saved`), so a page that joins the run in the middle, and reads the brief then, takes the run's patches from the stream once and not twice.
 */
import { answerText, applyPatch, applySitePatch, controlOf, coverage, readAskControl, readEffects, siteCoverage, type AnswerEffects, type AnswerPick, type AskControl, type Brief, type BriefPatch, type DimensionKey, type InterviewEvent, type SetPatch, type SiteBrief, type SiteDimensionKey } from 'studio-shared';
import { addMessage, db, latestBrief, patchBrief } from './store';
import { keepEffects } from './previews';
import { REVIEW, effectsFor, interviewTurn } from './interviewer';
import { held, scriptEffects, scriptTurn, stepIndex } from './interview-script';
import { addSiteMessage, isSite, latest as latestSite, patchSiteBrief, siteMessages } from './site/store';
import { siteEffectsFor, siteInterviewTurn } from './site/interviewer';
import type { Message } from './schemas';
import { READING, noteFor, shaped, type Pace } from './real-shape';
import { begin } from './runs';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the real interviewer says it is writing just before a patch lands (`interview.writing`): the patch's path, the name it gives it (a scripted turn's own, else the title or label of what it adds), or that it takes something out. */
function writing(p: BriefPatch, named?: string): InterviewEvent {
  if (p.op === 'remove') return { type: 'interview.writing', path: p.path, remove: true };
  const v = (p.value && typeof p.value === 'object' ? p.value : {}) as { title?: unknown; label?: unknown };
  const name = named?.trim() || [v.title, v.label].find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim();
  return { type: 'interview.writing', path: p.path, ...(name ? { name } : {}) };
}

/** What a run throws when it finds it was abandoned (runs.ts `abandon`): it stops where it is, and writes nothing more. */
export class Abandoned extends Error {}

/**
 * One turn: the patches an answer makes and the question asked after it. `control` and `focus`: how the question is answered and the words of it that it is about. A scripted
 * question (interview-script.ts) brings its own pieces: `step` names it, `lead` and `details` are its pieces, `think` and `note` what Studio thinks and says of the answer, and
 * `names` the name each patch is said by (`interview.writing`).
 */
export type Turn = {
  patches: BriefPatch[]; question: string; dimension: string; suggestions: string[]; label: string; about: string; control?: AskControl; focus?: string;
  step?: string; lead?: string[]; details?: (string | null)[]; think?: string[]; note?: string; names?: Map<BriefPatch, string>;
};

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
  /** `asked`: the question answered; `forced`: the patches are these (the answer picked a suggestion, whose stored effects `brief` has already), `pick`: what the answer picked, when it did. */
  turn: (b: B, asked: Message | undefined, text: string, closing: boolean, forced?: BriefPatch[], pick?: AnswerPick | null) => Turn;
  /** What each of the question's suggestions would do (`preview_answers`). */
  effects: (b: B, turn: Turn, suggestions: string[]) => AnswerEffects;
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
  turn: (b, asked, text, closing, forced, pick) => scriptTurn(b, asked, text, pick ?? null, forced !== undefined) ?? interviewTurn(b, (asked?.dimension as DimensionKey) ?? null, text, applyPatch, closing, forced),
  effects: (b, turn, suggestions) => (turn.step ? scriptEffects(b, turn.step) : effectsFor(b, turn.dimension as DimensionKey, suggestions)),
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
  turn: (b, asked, text, _closing, forced) => siteInterviewTurn(b, (asked?.dimension as SiteDimensionKey) ?? null, text, applySitePatch, forced as SetPatch[] | undefined),   // only `[]` is ever forced
  effects: (b, turn, suggestions) => siteEffectsFor(b, turn.dimension as SiteDimensionKey, suggestions),
});

/** The pick an answer's body carries, when it is one of the three the API reads (`option`, `options`, `value`: exactly one of them, and the message it answers); else null: the answer is read as typed. */
export function readPick(raw: unknown): AnswerPick | null {
  const p = raw as { message?: unknown; option?: unknown; options?: unknown; value?: unknown } | null;
  if (!p || typeof p !== 'object' || typeof p.message !== 'string') return null;
  const has = [p.option, p.options, p.value].filter((x) => x !== undefined);
  if (has.length !== 1) return null;
  if (Number.isInteger(p.option)) return { message: p.message, option: p.option as number };
  if (Array.isArray(p.options) && p.options.every((i) => Number.isInteger(i))) return { message: p.message, options: p.options as number[] };
  return typeof p.value === 'number' && Number.isFinite(p.value) ? { message: p.message, value: p.value } : null;
}

/**
 * The stored effects of what a `pick` names (the real API's `applyPick`), as the one list the brief takes: only when the pick is what it says (the latest question's, and the answer's words are
 * `answerText` of it), every suggestion it names has a set stored (`options`: all or nothing, in the order of the question's options, joined), and the brief takes them; else null and the answer is read as
 * typed. A `value` applies nothing: the turn records the number. `options: []` ("None of these") applies nothing and is no failure: `[]`.
 */
export function picked<B>(k: Kind<B>, asked: Message | undefined, text: string, pick: AnswerPick | null): BriefPatch[] | null {
  const control = asked && controlOf(asked);
  if (!asked || !pick || !control || pick.message !== asked.id || 'value' in pick || answerText(control, asked.suggestions, pick) !== text) return null;
  const sets = readEffects(asked.effects, asked.suggestions.length);
  const at = 'options' in pick ? [...pick.options].sort((a, b) => a - b) : [pick.option];
  const chosen = sets && at.map((i) => sets[i]);
  if (!chosen || chosen.some((set) => !set)) return null;
  const patches = (chosen as BriefPatch[][]).flat();
  try { patches.reduce(k.apply, k.brief()); return patches; } catch { return null; }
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
  // a scripted question brings its own pieces; any other has the real shape the prototype wrote for its dimension, when it has one and the run is paced
  const real = !turn.step && pace && turn.suggestions[0] !== REVIEW ? shaped(turn.dimension, k.site) : undefined;
  const q = turn.step ? { text: turn.question, suggestions: turn.suggestions, lead: turn.lead, details: turn.details, label: turn.label, control: turn.control, focus: turn.focus }
    : real ? { text: real.q, suggestions: real.s.map((x) => x.t), lead: real.lead, details: real.s.map((x) => x.d ?? null), label: real.label, control: real.control, focus: real.focus }
    : { text: turn.question, suggestions: turn.suggestions, lead: undefined, details: undefined, label: turn.label, control: turn.control, focus: turn.focus };
  const x = pace === 'slow' ? 4 : 1;
  // what the interviewer says it wrote down goes with the first patch of the answer (the real one writes it with `update_brief`)
  let note = pace ? turn.note ?? noteFor(o.asked?.dimension) : undefined;
  const noted = () => { const n = note; note = undefined; return n ? { note: n } : {}; };

  // a picked answer's stored effects are saved as the turn starts, as the API does, and sent as saved: a page that joins the run reads the brief with them in
  if (chosen) {
    if (chosen.length) k.save(chosen);   // "None of these" applies nothing
    if (o.asked) k.keep(o.asked.id, null);
  }
  let b = k.brief();
  for (const p of chosen ?? []) send({ type: 'brief.patch', ...p, saved: true, ...noted() });
  if (pace) {
    await nap((o.lag ?? 1400) * x);
    for (const text of o.think ?? turn.think ?? real?.think ?? READING) { send({ type: 'interview.thinking', text }); await nap(2400 * x); }
  } else await nap(chosen ? 300 : 500);
  const applied = turn.patches.filter((p) => { try { b = k.apply(b, p); return true; } catch { return false; } });
  // the real interviewer's order: it writes the patches and then the question in one reply, saying each as it is written, and only when the reply is complete do its calls run:
  // the patches land in a burst, then the question is asked
  if (pace) {
    for (const p of applied) { send(writing(p, turn.names?.get(p))); await nap(600); }
    send({ type: 'interview.writing', path: 'ask' });
    await nap(600);
  }
  for (const p of applied) {
    send({ type: 'brief.patch', ...p, ...noted() });
    await nap(pace ? 40 : 160);
  }
  const cov = k.coverage(b) as { total?: number };
  send({ type: 'coverage', ...cov, ...(typeof cov.total === 'number' ? { total: held(stepIndex(turn.step), cov.total) } : {}) });   // a scripted question's own, until the last is answered
  await nap(pace ? 500 : 300);
  // what streams is what is said before the question when it has pieces (a line each), else the question itself
  const words = (q.lead ? q.lead.join('\n') : q.text).split(/(\s+)/);
  for (let i = 0; i < words.length && words[0]; i += 2) {
    send({ type: 'question.delta', text: words.slice(i, i + 2).join('') });
    await nap(28);
  }
  // asked: what the answer wrote is in the brief from now on
  if (applied.length) k.save(applied);
  const how = { ...(q.control ? { control: q.control } : {}), ...(q.focus ? { focus: q.focus } : {}) };   // how it is answered, and what it is about; a question from before controls has neither
  const msg = k.add({ role: 'STUDIO', text: q.text, dimension: turn.dimension, suggestions: q.suggestions, label: q.label || null, about: turn.about || null, lead: q.lead, details: q.details, ...how });
  send({ type: 'question.done', id: msg.id, dimension: turn.dimension, suggestions: q.suggestions, label: q.label, about: turn.about, ...(q.lead ? { text: q.text, lead: q.lead, details: q.details } : {}), ...how });
  // the interviewer writes what each answer would do after it has asked: the question is already on the page
  await nap(350);
  // a number has no answers to preview, and words' starters are whole answers the interviewer records itself: only the other controls have effects
  const effects = q.control?.kind === 'number' || q.control?.kind === 'words' ? [] : k.effects(k.brief(), turn, q.suggestions);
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
    const turn = { patches, question: first.text, dimension: first.dimension ?? 'roles', suggestions: first.suggestions, label: '', about: first.about ?? '', control: readAskControl(first.control, first.suggestions) ?? undefined, focus: first.focus ?? undefined };
    void play(k, run.emit, { turn, chosen: null, pace, think: ['Reading what you want to build', 'Deciding what to ask first'], lag: 3000, over: run.over })
      .catch((e: unknown) => { if (!(e instanceof Abandoned)) console.warn('the mock’s opening stopped:', e); })
      .then(run.end);
  };
  if (isSite(slug)) go(site(slug), [{ path: 'site.oneLiner', value: sentence(latestSite(slug)!.data.site.oneLiner) }]);
  else go(app(slug), [{ path: 'app.oneLiner', value: sentence(latestBrief(slug)!.data.app.oneLiner) }]);
}
