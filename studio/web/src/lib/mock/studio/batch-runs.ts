/**
 * The interview in plan mode, played by the mock: an app's (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C3) and, since 2026-11-26,
 * a website's from the interview (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md §3): the runs the API's InterviewService makes, with a
 * scripted interviewer in place of Claude (an app's: interviewer.ts `planOpening`, `planAnswers`; a website's: site/plan-mode.ts `siteOpening`, `siteAnswers`), each a
 * run (runs.ts) whose events go to whoever follows it (`GET :slug/interview/events`) and, for a run the person's own request started, to that request's stream too
 * (`emit`). What differs by kind (the brief and its patches, the conversation, the describer of a patch, when the brief can be approved, the look) is the
 * project's kind (`kindOf`), as the API's `kindOf` keeps it.
 *
 * - `openRun`: a read of the description (a new project's, Try again, words added while the interview is stalled, an older interview being wrapped up). Studio asks
 *   first, then plans: it thinks, its read-back types in (`say`), then it writes only what it understood (an app: itself, its parts, its people, interviewer.ts
 *   `understandingOf`; a website: itself, who visits and the one thing they do, then the pages it proposes), one `update_brief` at a time (`filmChunks`,
 *   `siteChunks`): before each piece is written it says what it is writing (`interview.writing`) and what it noted (`noted`), then the pieces land (`brief.patch`)
 *   with the coverage. Then it writes its first round, a question at a time as each is whole (`interview.writing` `ask_batch`, `question`); a website's round holds
 *   Studio's typed facts too (the email, prefilled with the account's, an address). A description that settles everything is written whole instead, and the read
 *   finishes (`interview.writing` `finish`). Then what it wrote is saved, in one write, the look is asked for (the API's `onSaved`: an app's once the brief is open
 *   for review; a website's at round 1 when its questions touch nothing the design is made from), the round or the end is kept as Studio's message with its form (a
 *   round's `batch` is its number), and its event (`questions`, `interview.done`) settles the run. An end on a brief that can't be approved is no end: the read
 *   stalls with the reason.
 * - `answersRun`: the same for a round's answers (the person's message with the answers form is kept by the route first). The first round's write the whole plan
 *   in the film's order, then end, or ask a follow-up round (`batch` 2): with `_scenario { followUp: true }`, two more questions; a website's always, for the
 *   facts its first round had no room for. The follow-up's always end the interview.
 * - `changeRun`: a change asked for once the interview is done (the person's words, read as an edit, then Studio's reply), which ends with `edit.done`.
 * - `batchScenario`: what `_scenario` sets besides the store (store.ts `setScenario`, site/store.ts `setSiteScenario`): a read under way, or a stalled read's reason.
 *
 * Patches are saved once, at delivery (or when a read fails), so a page that joins a run part way and applies what it is told never applies anything twice. Why a read
 * stopped is kept as the API keeps it (in memory: runs.ts `setStalled`, a `__studio` global, so `_scenario { reset }` clears it) and the project says it beside Try again.
 */
import {
  APPROVE_AT, BRIEF_UNSAVED, MAX_ROUNDS, SITE_APPROVE_AT, applyPatch, applySitePatch, briefReady, coverage, describePatch, describeSitePatch, formOf, roundsOf, siteBriefReady,
  siteCoverage, siteLint, type BatchQuestion, type Brief, type BriefPatch, type InterviewEvent, type MessageForm, type SiteBrief, type Target,
} from 'studio-shared';
import { editPatches, filmChunks, planAnswers, planOpening, replyOf, type Ended } from './interviewer';
import type { Pace } from './real-shape';
import { begin, followsUp, setFollowUp, setStalled, type RunKind } from './runs';
import type { Message } from './schemas';
import { addMessage, db, latestBrief, lookAfter, patchBrief } from './store';
import { siteEditPatches } from './site/interviewer';
import { ACCOUNT_EMAIL, siteAnswers, siteOpening, sitePartOf, siteReplyOf } from './site/plan-mode';
import { addSiteMessage, latest as latestSite, patchSiteBrief, siteLookAfter, siteMessages, isSite } from './site/store';
import { Abandoned, writing } from './turns';

type Emit = (e: InterviewEvent) => void;

/** What a read says when it took too long (the API's): `_scenario` stalls a read with it. */
export const SLOW_READ = 'Studio took too long writing the brief. Try again.';
/** What a read says when something the mock did not expect stopped it. */
const UNEXPECTED = 'Studio stopped unexpectedly while writing the brief. Try again.';
/** What a change says when it could not be made. */
const CHANGE_FAILED = 'Studio couldn’t make that change. Try the change again.';

/**
 * How long each beat takes, in ms: the script's own (short: every other mock run keeps it), the real interviewer's shape (`real`: about twenty seconds for a read, what the
 * film and the character are tried at), and a wait long enough for the page to say it is taking longer than usual (`slow`).
 */
type Beats = { lag: number; thought: number; word: number; write: number; patch: number; part: number; question: number; deliver: number };
const BEATS: Record<'script' | Pace, Beats> = {
  script: { lag: 300, thought: 150, word: 25, write: 40, patch: 25, part: 120, question: 90, deliver: 80 },
  real: { lag: 1400, thought: 1800, word: 45, write: 300, patch: 60, part: 600, question: 700, deliver: 400 },
  slow: { lag: 5600, thought: 9600, word: 70, write: 700, patch: 90, part: 1400, question: 1000, deliver: 600 },
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A run of the mock's: its events, its pace, and whether it was put away (`_scenario` put the project back: it stops where it is, and writes nothing more). */
type Player = { out: Emit; beats: Beats; nap: (ms: number) => Promise<void> };
function player(run: ReturnType<typeof begin>, o: { pace?: Pace; emit?: Emit }): Player {
  return {
    out: (e) => { run.emit(e); o.emit?.(e); },
    beats: BEATS[o.pace ?? 'script'],
    nap: async (ms) => { await sleep(ms); if (run.over()) throw new Abandoned(); },
  };
}

/** The brief would not take what was written: the read is not delivered (the API's `unsaved`). */
class Unsaved extends Error {}

/** The words of a round's message, for any reader without its form: Studio's read-back, then each question under its tab (the API's). */
const roundText = (recap: string, questions: BatchQuestion[]) => [recap, ...questions.map((q) => `${q.header}: ${q.question}`)].filter(Boolean).join('\n');
/** The words of the end's message: what Studio will build, then what it decided for the person (the API's). */
const doneText = (summary: string, decided: string[]) => [summary || 'The brief is written.', ...(decided.length ? ['Studio decided:', ...decided.map((x) => `- ${x}`)] : [])].join('\n');
const said = (m: Omit<Message, 'id' | 'createdAt' | 'effects'>['role'], text: string, form?: MessageForm) => ({ role: m, text, dimension: null, suggestions: [], label: null, about: null, ...(form ? { form } : {}) });

/* ---------------------------------------------------------------- the project's kind */

type AnyBrief = Brief | SiteBrief;
/** What a read of the conversation gives the interviewer (`readFor`): the description, whether a round was asked, an older interview's, and the latest round's answers. */
type ReadOf = ReturnType<typeof readFor>;
/** What the scripted interviewer of a kind writes for a read: what it thinks first, its read-back, its writes in the film's order (`target`: the brief they make) and how it ends. */
type Written = { thoughts: string[]; say: string; chunks: BriefPatch[][]; end: Ended; target?: AnyBrief };

/**
 * What a read and a change need of the project's kind (the API's `kindOf`): its brief (the latest version's data) and how a patch applies to it, its conversation, the
 * plain line a patch says, its coverage, how what a run wrote is saved (it throws when the brief refuses it), how a message is kept, when the brief can be approved
 * (and why not, as a stalled read says it), the line an end falls back on, the look asked for after a save (`ended`: what the read delivered) and once a run is over,
 * the thought between two writes, and its scripted interviewer: a read of the description (`open`), of a round's answers (`answers`), a change (`edit`) and its reply.
 */
type Kind = {
  site: boolean;
  brief: () => AnyBrief;
  apply: (b: AnyBrief, p: BriefPatch) => AnyBrief;
  messages: () => Message[];
  describe: (path: string, value: unknown) => string | null;
  coverage: (b: AnyBrief) => object;
  save: (patches: BriefPatch[]) => void;
  add: (m: ReturnType<typeof said>) => Message;
  ready: (b: AnyBrief) => boolean;
  notReady: (b: AnyBrief) => string;
  summary: (b: AnyBrief) => string;
  look: (ended?: Ended) => void;
  part: (chunk: BriefPatch[], b: AnyBrief) => string | null;
  open: (r: ReadOf) => Written;
  answers: (r: ReadOf & { answers: NonNullable<ReadOf['answers']>; round: NonNullable<ReadOf['round']> }) => Written;
  edit: (b: AnyBrief, text: string) => BriefPatch[];
  reply: (applied: BriefPatch[]) => string;
};

/** What Studio is about to write, said on the thought line between two of an app's writes: the part whose records it holds, or the screens and the rest. */
function partOf(chunk: BriefPatch[], b: Brief): string | null {
  const rec = chunk.map((p) => /^records\.(?:-|\d+)$/.test(p.path) && 'value' in p ? (p.value as { key?: string }).key : undefined).find(Boolean);
  const part = rec ? b.modules.find((m) => m.records.includes(rec)) : undefined;
  if (part) return `Writing ${part.label}: what it keeps and how it moves`;
  if (rec) return 'Writing what it keeps and how it moves';
  return chunk.some((p) => p.path.startsWith('screens')) ? 'Writing the screens and the rest' : null;
}

/** An app's: its Brief, its scripted interviewer (interviewer.ts), and its look made once the brief is open for review (store.ts `lookAfter`). */
const appKind = (slug: string): Kind => ({
  site: false,
  brief: () => latestBrief(slug)!.data,
  apply: (b, p) => applyPatch(b as Brief, p),
  messages: () => db().messages[slug] ?? [],
  describe: describePatch,
  coverage: (b) => coverage(b as Brief),
  save: (patches) => void patchBrief(slug, patches),
  add: (m) => addMessage(slug, m),
  ready: (b) => briefReady(b as Brief),
  notReady: (b) => {
    const covered = coverage(b as Brief).total;
    return `Studio couldn’t finish the brief: ${covered < APPROVE_AT ? `it covers ${covered}% and needs ${APPROVE_AT}%` : 'something in it still blocks the build'}. Try again.`;
  },
  summary: (b) => (b as Brief).app.oneLiner,
  look: () => lookAfter(slug),
  part: (chunk, b) => partOf(chunk, b as Brief),
  open: (r) => {
    const brief = latestBrief(slug)!.data, read = planOpening({ slug, brief, description: r.description, asked: r.asked, legacy: r.legacy });
    return { thoughts: read.thoughts, say: read.say, chunks: filmChunks(brief, read.target, brief, { keep: true }), end: read.end, target: read.target };
  },
  answers: (r) => planAnswers({ slug, brief: latestBrief(slug)!.data, description: r.description, batch: r.round.batch, followUp: followsUp(slug), questions: r.round.questions, answers: r.answers.answers, note: r.answers.note }),
  edit: (b, text) => editPatches(b as Brief, text),
  reply: replyOf,
});

/** The dimensions a website's design is made from: a round that asks about none of them lets the design start while the person answers (the API's `DESIGN_DIMENSIONS`). */
const DESIGN_DIMENSIONS: ReadonlySet<string> = new Set(['look', 'motion', 'voice']);

/**
 * A website's from the interview: its site Brief (its patches applied with `applySitePatch`), its scripted interviewer (site/plan-mode.ts), the facts Studio asks
 * prefilled with the account's email, and its design made in the background (site/store.ts `siteLookAfter`): at round 1 when no question touches what it is made
 * from, else once the brief is open for review.
 */
const siteKind = (slug: string): Kind => ({
  site: true,
  brief: () => latestSite(slug)!.data,
  apply: (b, p) => applySitePatch(b as SiteBrief, p),
  messages: () => siteMessages(slug) ?? [],
  describe: describeSitePatch,
  coverage: (b) => siteCoverage(b as SiteBrief),
  save: (patches) => void patchSiteBrief(slug, patches),
  add: (m) => addSiteMessage(slug, m),
  ready: (b) => siteBriefReady(b as SiteBrief),
  notReady: (b) => {
    const covered = siteCoverage(b as SiteBrief).total;
    const gaps = [...(covered < SITE_APPROVE_AT ? [`it covers ${covered}% and needs ${SITE_APPROVE_AT}%`] : []), ...siteLint(b as SiteBrief).filter((i) => i.level === 'blocking').map((i) => `${i.section}: ${i.message}`)];
    return `Studio couldn’t finish the brief: ${gaps.slice(0, 3).join('; ') || 'it can’t be approved as it stands'}. Try again.`;
  },
  summary: (b) => (b as SiteBrief).site.oneLiner,
  look: (ended) => siteLookAfter(slug, ended?.kind === 'questions' && !ended.questions.some((q) => DESIGN_DIMENSIONS.has(q.dimension))),
  part: (chunk) => sitePartOf(chunk),
  open: (r) => siteOpening({
    slug, brief: latestSite(slug)!.data, description: r.description, asked: r.asked, legacy: r.legacy, accountEmail: ACCOUNT_EMAIL,
    askedIds: roundsOf(siteMessages(slug) ?? []).flatMap((x) => x.questions.map((q) => q.id)),
  }),
  answers: (r) => siteAnswers({
    slug, brief: latestSite(slug)!.data, description: r.description, batch: r.round.batch, followUp: followsUp(slug), questions: r.round.questions, answers: r.answers.answers,
    note: r.answers.note, asked: roundsOf(siteMessages(slug) ?? []).flatMap((x) => x.questions), accountEmail: ACCOUNT_EMAIL,
  }),
  edit: (b, text) => siteEditPatches(b as SiteBrief, text),
  reply: (applied) => siteReplyOf([...new Set(applied.map((p) => ('value' in p ? describeSitePatch(p.path, p.value) : null)).filter((l): l is string => !!l))], applied.length),
});

/** The project's kind: a website's from the interview, or an app's. */
const kindOf = (slug: string): Kind => (isSite(slug) ? siteKind(slug) : appKind(slug));

/* ---------------------------------------------------------------- a run */

/**
 * Plays what a read writes: what Studio thinks, its read-back word by word, then each `update_brief` (what it writes, said and noted as the pieces become whole,
 * then the pieces landing, then the coverage). Returns the pieces that apply to the brief as it was before the read (what is saved at the end), in order.
 */
async function write(k: Kind, p: Player, s: { thoughts: string[]; say: string; chunks: BriefPatch[][]; target?: AnyBrief }): Promise<BriefPatch[]> {
  const { out, beats, nap } = p;
  await nap(beats.lag);
  for (const text of s.thoughts) { out({ type: 'interview.thinking', text }); await nap(beats.thought); }
  const words = s.say.split(/(\s+)/);
  for (let i = 0; i < words.length && words[0]; i += 4) { out({ type: 'say', text: words.slice(i, i + 4).join('') }); await nap(beats.word); }
  let brief = k.brief();
  const wrote: BriefPatch[] = [];
  for (const [i, chunk] of s.chunks.entries()) {
    const next = i || k.site ? k.part(chunk, s.target ?? brief) : null;   // (an app's first write follows its read-back; a website's answers begin with the pages' sections)
    if (next) { out({ type: 'interview.thinking', text: next }); await nap(beats.thought / 2); }
    for (const piece of chunk) {
      out(writing(piece));
      const line = 'value' in piece ? k.describe(piece.path, piece.value) : null;
      if (line) out({ type: 'noted', text: line });
      await nap(beats.write);
    }
    for (const piece of chunk) {
      try { brief = k.apply(brief, piece); } catch { continue; }   // one that does not apply is not said to land (nor saved)
      wrote.push(piece);
      out({ type: 'brief.patch', ...piece });
      await nap(beats.patch);
    }
    out({ type: 'coverage', ...k.coverage(brief) } as InterviewEvent);
    await nap(beats.part);
  }
  return wrote;
}

/**
 * Delivers what a read came for: the round written a question at a time (or the end), then what the read wrote saved in one write (a brief that will not take it is
 * `Unsaved`), the look asked for (`look`, as the API's `onSaved`), the form kept as Studio's message and its event sent with the message's id. A round is numbered
 * by the rounds asked before it (`batch`), and `MAX_ROUNDS` at most: one more is never shown, the read ends on the brief as it is. An end on a brief that can't be
 * approved is no end: it throws, with why, and the read stalls.
 */
async function deliver(k: Kind, p: Player, wrote: BriefPatch[], ended: Ended): Promise<void> {
  const { out, beats, nap } = p;
  const batch = roundsOf(k.messages()).length + 1, asks = ended.kind === 'questions' && batch <= MAX_ROUNDS;
  if (asks) {
    out({ type: 'interview.writing', path: 'ask_batch' });
    for (const [index, q] of ended.questions.entries()) { await nap(beats.question); out({ type: 'question', index, header: q.header, text: q.question }); }
  } else out({ type: 'interview.writing', path: 'finish' });
  await nap(beats.deliver);
  try { if (wrote.length) k.save(wrote); } catch { throw new Unsaved(); }
  k.look(asks ? ended : undefined);
  const saved = k.brief();
  if (asks) {
    const msg = k.add(said('STUDIO', roundText(ended.recap, ended.questions), { kind: 'questions', batch, recap: ended.recap, questions: ended.questions }));
    out({ type: 'questions', id: msg.id, batch, recap: ended.recap, questions: ended.questions });
    return;
  }
  const { summary, decided } = ended.kind === 'done' ? ended : { summary: k.summary(saved), decided: [] };
  if (!k.ready(saved)) throw new NotReady(k.notReady(saved));
  const msg = k.add(said('STUDIO', doneText(summary, decided), { kind: 'done', summary, decided, ready: true }));
  out({ type: 'interview.done', id: msg.id, summary, decided, ready: true });
}

/** A read that ended on a brief that can't be approved as it stands: it stalls, saying why (the API's `notReady`, `siteNotReady`). */
class NotReady extends Error {}

/**
 * What a read is given, from the conversation so far (the API's `readOf`): `answers` once the latest round has its answers (the last form), with that round
 * (its `batch` says which), and always the description: what the person wrote before the first round (all of it, words added while stalled too), or, for an
 * older interview (one question a turn), only its first message.
 */
function readFor(k: Pick<Kind, 'messages' | 'brief' | 'summary'>) {
  const ms = k.messages(), forms = ms.map((m) => formOf(m));
  const qAt = forms.map((f) => f?.kind === 'questions').lastIndexOf(true);
  const aAt = qAt < 0 ? -1 : forms.map((f, i) => i > qAt && f?.kind === 'answers').lastIndexOf(true);
  const firstQ = forms.findIndex((f) => f?.kind === 'questions');
  const head = firstQ < 0 ? ms : ms.slice(0, firstQ);
  const legacy = head.some((m, i) => m.role === 'STUDIO' && !forms[i]);
  const own = head.filter((m, i) => m.role === 'PERSON' && !forms[i]).map((m) => m.text.trim()).filter(Boolean);
  const description = (legacy ? own.slice(0, 1) : own).join('\n\n') || k.summary(k.brief());
  const round = qAt >= 0 ? (forms[qAt] as Extract<MessageForm, { kind: 'questions' }>) : null;
  const answers = aAt >= 0 ? (forms[aAt] as Extract<MessageForm, { kind: 'answers' }>) : null;
  // words sent after the answers (while the answers' read was stalled) join their note, as the API's do
  const after = aAt < 0 ? [] : ms.slice(aAt + 1).filter((m, i) => m.role === 'PERSON' && !forms[aAt + 1 + i]).map((m) => `Also said: ${m.text.trim()}`);
  return { description, legacy, asked: qAt >= 0, round, answers: answers && round ? { ...answers, note: [answers.note.trim(), ...after].filter(Boolean).join('\n') } : null };
}

/** A read run (`opening`, or `answers`): begins now (it throws while another run is under way: the routes ask `live` first), plays in the background, and ends the run. */
function readRun(slug: string, kind: RunKind, o: { pace?: Pace; emit?: Emit; fail?: string }): Promise<void> {
  const run = begin(slug, kind);
  const p = player(run, o), k = kindOf(slug);
  return (async () => {
    try {
      setStalled(slug, null);   // a read that starts clears the last one's reason
      const r = readFor(k);
      if (r.answers && r.round) {
        const a = k.answers({ ...r, answers: r.answers, round: r.round });
        await deliver(k, p, await write(k, p, a), a.end);
        return;
      }
      const read = k.open(r);
      // for tests (`_scenario` with `fail`): the read stops after its first write, which is saved as it was written, as the API saves what a failed read wrote
      const wrote = await write(k, p, { ...read, chunks: o.fail ? read.chunks.slice(0, 1) : read.chunks });
      if (o.fail) {
        await p.nap(p.beats.part);
        try { if (wrote.length) k.save(wrote); } catch { /* nothing saved */ }
        setStalled(slug, o.fail);
        p.out({ type: 'error', message: o.fail });
        return;
      }
      await deliver(k, p, wrote, read.end);
    } catch (e) {
      if (e instanceof Abandoned) return;
      const why = e instanceof Unsaved ? BRIEF_UNSAVED : e instanceof NotReady ? e.message : UNEXPECTED;
      if (!(e instanceof Unsaved) && !(e instanceof NotReady)) console.warn(`the mock’s read of ${slug} stopped:`, e);
      setStalled(slug, why);
      p.out({ type: 'error', message: why, ...(e instanceof Unsaved ? { code: 'unsaved' as const } : {}) });
    } finally {
      run.end();
      // (the API's `look.after`: asked once more when the read is over; nothing happens when the look it made still fits. A website's not once `_scenario` put it back)
      if (!k.site || !run.over()) k.look();
    }
  })();
}

/**
 * A read of the description (`opening`): a new project's, Try again, words the person added while the interview stalled (the route keeps them first), an older
 * interview wrapped up. It begins at once, as the route asks for it, and plays in the background; `emit`: the request's own stream, besides whoever follows.
 * `fail`: for tests, the read stops after its first write with this reason. An app's, or a website's from the interview (`kindOf`).
 */
export const openRun = (slug: string, o: { pace?: Pace; emit?: Emit; fail?: string } = {}) => readRun(slug, 'opening', o);

/**
 * A read of a round's answers (`answers`: the route keeps the person's answers message first): the plan, then the end or a follow-up round (`followUp`, after the first
 * round; a website's also for the facts its first round had no room for).
 */
export const answersRun = (slug: string, o: { pace?: Pace; emit?: Emit } = {}) => readRun(slug, 'answers', o);

/**
 * A change asked for once the interview is done (an `edit` run, as the API's `InterviewService.edit` with its reply): the person's words kept as their message, read
 * as an edit is (an app's `editPatches`: a sentence of theirs is a rule; a website's `siteEditPatches`: a motion idea; for both a question is an open question and
 * "Take out: …" a removal), what it writes said, noted and landing, saved, then Studio's reply kept and `edit.done`. The look is asked for once it is over (a change
 * to the design makes a new one). `target`: what the words point at (the scripted interviewer has no use for it).
 */
export function changeRun(slug: string, text: string, o: { pace?: Pace; emit?: Emit; target?: Target } = {}): Promise<void> {
  const run = begin(slug, 'edit'), k = kindOf(slug);
  k.add(said('PERSON', text));
  const p = player(run, o), { out, beats, nap } = p;
  return (async () => {
    try {
      await nap(beats.lag);
      out({ type: 'interview.thinking', text: 'Reading your change' });
      await nap(beats.thought);
      let brief = k.brief();
      const patches = k.edit(brief, text), applied: BriefPatch[] = [];
      for (const piece of patches) {
        out(writing(piece));
        const line = 'value' in piece ? k.describe(piece.path, piece.value) : null;
        if (line) out({ type: 'noted', text: line });
        await nap(beats.write);
      }
      for (const piece of patches) {
        try { brief = k.apply(brief, piece); } catch { continue; }
        applied.push(piece);
        out({ type: 'brief.patch', ...piece });
        await nap(beats.patch);
      }
      if (applied.length) {
        try { k.save(applied); } catch { return void out({ type: 'error', message: BRIEF_UNSAVED, code: 'unsaved' }); }
        out({ type: 'coverage', ...k.coverage(k.brief()) } as InterviewEvent);
      }
      k.add(said('STUDIO', k.reply(applied)));
      out({ type: 'edit.done', applied: applied.length });
    } catch (e) {
      if (e instanceof Abandoned) return;
      console.warn(`the mock’s change to ${slug} stopped:`, e);
      out({ type: 'error', message: CHANGE_FAILED });
    } finally {
      run.end();
      if (!k.site || !run.over()) k.look();
    }
  })();
}

/** Where `_scenario` puts an interview (store.ts `setScenario`, site/store.ts `setSiteScenario` write its brief and messages): Studio reading, its round waiting, done, or stalled. */
export type InterviewScenario = 'reading' | 'asking' | 'done' | 'stalled';

/**
 * For tests (`_scenario`), after the store has put the project back (an app, or a website from the interview): `stalled` says why the read stopped (the API's sentence
 * for a read that took too long); `reading` starts the read at `pace` (one that stops after its first write with `fail`); any other clears the reason. `followUp`:
 * the first round's answers ask a follow-up round of two before the interview ends (any other scenario call puts it back: none).
 */
export function batchScenario(slug: string, state: InterviewScenario | null, o: { pace?: Pace; fail?: boolean; followUp?: boolean } = {}) {
  setStalled(slug, state === 'stalled' ? SLOW_READ : null);
  setFollowUp(slug, !!o.followUp);
  if (state === 'reading') void openRun(slug, { pace: o.pace, fail: o.fail ? SLOW_READ : undefined });
}
