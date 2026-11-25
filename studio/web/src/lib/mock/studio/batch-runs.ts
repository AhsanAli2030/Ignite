/**
 * An app's interview in plan mode, played by the mock (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C3): the runs the API's
 * InterviewService makes, with the scripted interviewer (interviewer.ts `planOpening`, `planAnswers`) in place of Claude, each a run (runs.ts) whose events go to
 * whoever follows it (`GET :slug/interview/events`) and, for a run the person's own request started, to that request's stream too (`emit`).
 *
 * - `openRun`: a read of the description (a new project's, Try again, words added while the interview is stalled, an older interview being wrapped up). Studio asks
 *   first, then plans: it thinks, its read-back types in (`say`), then it writes only what it understood (the app, its parts, its people: interviewer.ts
 *   `understandingOf`), one `update_brief` at a time (`filmChunks`): before each piece is written it says what it is writing (`interview.writing`) and what it noted
 *   (`noted`), then the pieces land (`brief.patch`) with the coverage. Then it writes its first round, a question at a time as each is whole (`interview.writing`
 *   `ask_batch`, `question`). A description that settles everything is written whole instead, and the read finishes (`interview.writing` `finish`). Then what it
 *   wrote is saved, in one write, the look is asked for (the API's `onSaved`: nothing until the brief is open for review), the round or the end is kept as
 *   Studio's message with its form (a round's `batch` is its number), and its event (`questions`, `interview.done`) settles the run. An end on a brief that can't
 *   be approved is no end: the read stalls with the reason.
 * - `answersRun`: the same for a round's answers (the person's message with the answers form is kept by the route first). The first round's write the whole plan
 *   in the film's order, then end, or, with `_scenario { followUp: true }`, ask a follow-up round of two (`batch` 2); the follow-up's always end the interview.
 * - `changeRun`: a change asked for once the interview is done (the person's words, read as an edit, then Studio's reply), which ends with `edit.done`.
 * - `batchScenario`: what `_scenario` sets besides the store (store.ts `setScenario`): a read under way, or a stalled read's reason.
 *
 * Patches are saved once, at delivery (or when a read fails), so a page that joins a run part way and applies what it is told never applies anything twice. Why a read
 * stopped is kept as the API keeps it (in memory: store.ts `setStalled`, a `__studio` global, so `_scenario { reset }` clears it) and the project says it beside Try again.
 */
import { APPROVE_AT, BRIEF_UNSAVED, MAX_ROUNDS, applyPatch, briefReady, coverage, describePatch, formOf, roundsOf, type BatchQuestion, type Brief, type BriefPatch, type InterviewEvent, type MessageForm, type Target } from 'studio-shared';
import { editPatches, filmChunks, planAnswers, planOpening, replyOf, type Ended } from './interviewer';
import type { Pace } from './real-shape';
import { begin, type RunKind } from './runs';
import type { Message } from './schemas';
import { addMessage, db, followsUp, latestBrief, lookAfter, patchBrief, setFollowUp, setStalled } from './store';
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

/** What Studio is about to write, said on the thought line between two of its writes: the part whose records it holds, or the screens and the rest. */
function partOf(chunk: BriefPatch[], b: Brief): string | null {
  const rec = chunk.map((p) => /^records\.(?:-|\d+)$/.test(p.path) && 'value' in p ? (p.value as { key?: string }).key : undefined).find(Boolean);
  const part = rec ? b.modules.find((m) => m.records.includes(rec)) : undefined;
  if (part) return `Writing ${part.label}: what it keeps and how it moves`;
  if (rec) return 'Writing what it keeps and how it moves';
  return chunk.some((p) => p.path.startsWith('screens')) ? 'Writing the screens and the rest' : null;
}

/**
 * Plays what a read writes: what Studio thinks, its read-back word by word, then each `update_brief` (what it writes, said and noted as the pieces become whole,
 * then the pieces landing, then the coverage). Returns the pieces that apply to the brief as it was before the read (what is saved at the end), in order.
 */
async function write(slug: string, p: Player, s: { thoughts: string[]; say: string; chunks: BriefPatch[][]; target?: Brief }): Promise<BriefPatch[]> {
  const { out, beats, nap } = p;
  await nap(beats.lag);
  for (const text of s.thoughts) { out({ type: 'interview.thinking', text }); await nap(beats.thought); }
  const words = s.say.split(/(\s+)/);
  for (let i = 0; i < words.length && words[0]; i += 4) { out({ type: 'say', text: words.slice(i, i + 4).join('') }); await nap(beats.word); }
  let brief = latestBrief(slug)!.data;
  const wrote: BriefPatch[] = [];
  for (const [i, chunk] of s.chunks.entries()) {
    const next = i ? partOf(chunk, s.target ?? brief) : null;
    if (next) { out({ type: 'interview.thinking', text: next }); await nap(beats.thought / 2); }
    for (const piece of chunk) {
      out(writing(piece));
      const line = 'value' in piece ? describePatch(piece.path, piece.value) : null;
      if (line) out({ type: 'noted', text: line });
      await nap(beats.write);
    }
    for (const piece of chunk) {
      try { brief = applyPatch(brief, piece); } catch { continue; }   // one that does not apply is not said to land (nor saved)
      wrote.push(piece);
      out({ type: 'brief.patch', ...piece });
      await nap(beats.patch);
    }
    out({ type: 'coverage', ...coverage(brief) });
    await nap(beats.part);
  }
  return wrote;
}

/** How many rounds the project's interview has asked: its questions forms that read (studio-shared `roundsOf`, as the API counts them). */
const rounds = (slug: string) => roundsOf(db().messages[slug] ?? []).length;

/**
 * Delivers what a read came for: the round written a question at a time (or the end), then what the read wrote saved in one write (a brief that will not take it is
 * `Unsaved`), the look asked for (`lookAfter`, as the API's `onSaved`), the form kept as Studio's message and its event sent with the message's id. A round is
 * numbered by the rounds asked before it (`batch`), and `MAX_ROUNDS` at most: one more is never shown, the read ends on the brief as it is. An end on a brief that
 * can't be approved is no end: it throws, with why, and the read stalls.
 */
async function deliver(slug: string, p: Player, wrote: BriefPatch[], ended: Ended): Promise<void> {
  const { out, beats, nap } = p;
  const batch = rounds(slug) + 1, asks = ended.kind === 'questions' && batch <= MAX_ROUNDS;
  if (asks) {
    out({ type: 'interview.writing', path: 'ask_batch' });
    for (const [index, q] of ended.questions.entries()) { await nap(beats.question); out({ type: 'question', index, header: q.header, text: q.question }); }
  } else out({ type: 'interview.writing', path: 'finish' });
  await nap(beats.deliver);
  try { if (wrote.length) patchBrief(slug, wrote); } catch { throw new Unsaved(); }
  lookAfter(slug);
  const saved = latestBrief(slug)!.data;
  if (asks) {
    const msg = addMessage(slug, said('STUDIO', roundText(ended.recap, ended.questions), { kind: 'questions', batch, recap: ended.recap, questions: ended.questions }));
    out({ type: 'questions', id: msg.id, batch, recap: ended.recap, questions: ended.questions });
    return;
  }
  const { summary, decided } = ended.kind === 'done' ? ended : { summary: saved.app.oneLiner, decided: [] };
  if (!briefReady(saved)) throw new NotReady(saved);
  const msg = addMessage(slug, said('STUDIO', doneText(summary, decided), { kind: 'done', summary, decided, ready: true }));
  out({ type: 'interview.done', id: msg.id, summary, decided, ready: true });
}

/** A read that ended on a brief that can't be approved as it stands: it stalls, saying why (the API's `notReady`). */
class NotReady extends Error {
  constructor(b: Brief) {
    const covered = coverage(b).total;
    super(`Studio couldn’t finish the brief: ${covered < APPROVE_AT ? `it covers ${covered}% and needs ${APPROVE_AT}%` : 'something in it still blocks the build'}. Try again.`);
  }
}

/**
 * What a read is given, from the conversation so far (the API's `readOf`): `answers` once the latest round has its answers (the last form), with that round
 * (its `batch` says which), and always the description: what the person wrote before the first round (all of it, words added while stalled too), or, for an
 * older interview (one question a turn), only its first message.
 */
function readFor(slug: string) {
  const ms = db().messages[slug] ?? [], forms = ms.map((m) => formOf(m));
  const qAt = forms.map((f) => f?.kind === 'questions').lastIndexOf(true);
  const aAt = qAt < 0 ? -1 : forms.map((f, i) => i > qAt && f?.kind === 'answers').lastIndexOf(true);
  const firstQ = forms.findIndex((f) => f?.kind === 'questions');
  const head = firstQ < 0 ? ms : ms.slice(0, firstQ);
  const legacy = head.some((m, i) => m.role === 'STUDIO' && !forms[i]);
  const own = head.filter((m, i) => m.role === 'PERSON' && !forms[i]).map((m) => m.text.trim()).filter(Boolean);
  const description = (legacy ? own.slice(0, 1) : own).join('\n\n') || latestBrief(slug)!.data.app.oneLiner;
  const round = qAt >= 0 ? (forms[qAt] as Extract<MessageForm, { kind: 'questions' }>) : null;
  const answers = aAt >= 0 ? (forms[aAt] as Extract<MessageForm, { kind: 'answers' }>) : null;
  // words sent after the answers (while the answers' read was stalled) join their note, as the API's do
  const after = aAt < 0 ? [] : ms.slice(aAt + 1).filter((m, i) => m.role === 'PERSON' && !forms[aAt + 1 + i]).map((m) => `Also said: ${m.text.trim()}`);
  return { description, legacy, asked: qAt >= 0, round, answers: answers && round ? { ...answers, note: [answers.note.trim(), ...after].filter(Boolean).join('\n') } : null };
}

/** A read run (`opening`, or `answers`): begins now (it throws while another run is under way: the routes ask `live` first), plays in the background, and ends the run. */
function readRun(slug: string, kind: RunKind, o: { pace?: Pace; emit?: Emit; fail?: string }): Promise<void> {
  const run = begin(slug, kind);
  const p = player(run, o);
  return (async () => {
    try {
      setStalled(slug, null);   // a read that starts clears the last one's reason
      const r = readFor(slug), brief = latestBrief(slug)!.data;
      if (r.answers && r.round) {
        const a = planAnswers({ slug, brief, description: r.description, batch: r.round.batch, followUp: followsUp(slug), questions: r.round.questions, answers: r.answers.answers, note: r.answers.note });
        await deliver(slug, p, await write(slug, p, { thoughts: a.thoughts, say: a.say, chunks: a.chunks }), a.end);
        return;
      }
      const read = planOpening({ slug, brief, description: r.description, asked: r.asked, legacy: r.legacy });
      const chunks = filmChunks(brief, read.target, brief, { keep: true });
      // for tests (`_scenario` with `fail`): the read stops after its first write, which is saved as it was written, as the API saves what a failed read wrote
      const wrote = await write(slug, p, { thoughts: read.thoughts, say: read.say, chunks: o.fail ? chunks.slice(0, 1) : chunks, target: read.target });
      if (o.fail) {
        await p.nap(p.beats.part);
        try { if (wrote.length) patchBrief(slug, wrote); } catch { /* nothing saved */ }
        setStalled(slug, o.fail);
        p.out({ type: 'error', message: o.fail });
        return;
      }
      await deliver(slug, p, wrote, read.end);
    } catch (e) {
      if (e instanceof Abandoned) return;
      const why = e instanceof Unsaved ? BRIEF_UNSAVED : e instanceof NotReady ? e.message : UNEXPECTED;
      if (!(e instanceof Unsaved) && !(e instanceof NotReady)) console.warn(`the mock’s read of ${slug} stopped:`, e);
      setStalled(slug, why);
      p.out({ type: 'error', message: why, ...(e instanceof Unsaved ? { code: 'unsaved' as const } : {}) });
    } finally {
      run.end();
      lookAfter(slug);   // (the API's `look.after`: asked once more when the read is over; nothing happens when the look it made still fits)
    }
  })();
}

/**
 * A read of the description (`opening`): a new project's, Try again, words the person added while the interview stalled (the route keeps them first), an older
 * interview wrapped up. It begins at once, as the route asks for it, and plays in the background; `emit`: the request's own stream, besides whoever follows.
 * `fail`: for tests, the read stops after its first write with this reason.
 */
export const openRun = (slug: string, o: { pace?: Pace; emit?: Emit; fail?: string } = {}) => readRun(slug, 'opening', o);

/** A read of a round's answers (`answers`: the route keeps the person's answers message first): the plan, then the end or (`followUp`, after the first round) a follow-up round. */
export const answersRun = (slug: string, o: { pace?: Pace; emit?: Emit } = {}) => readRun(slug, 'answers', o);

/**
 * A change asked for once the interview is done (an `edit` run, as the API's `InterviewService.edit` with its reply): the person's words kept as their message, read
 * as an edit is (`editPatches`: a sentence of theirs is a rule, a question an open question, "Take out: …" a removal), what it writes said, noted and landing, saved,
 * then Studio's reply kept (`replyOf`) and `edit.done`. The look is asked for once it is over (a change to the design makes a new one). `target`: what the words point
 * at (the scripted interviewer has no use for it).
 */
export function changeRun(slug: string, text: string, o: { pace?: Pace; emit?: Emit; target?: Target } = {}): Promise<void> {
  const run = begin(slug, 'edit');
  addMessage(slug, said('PERSON', text));
  const p = player(run, o), { out, beats, nap } = p;
  return (async () => {
    try {
      await nap(beats.lag);
      out({ type: 'interview.thinking', text: 'Reading your change' });
      await nap(beats.thought);
      let brief = latestBrief(slug)!.data;
      const patches = editPatches(brief, text), applied: BriefPatch[] = [];
      for (const piece of patches) {
        out(writing(piece));
        const line = 'value' in piece ? describePatch(piece.path, piece.value) : null;
        if (line) out({ type: 'noted', text: line });
        await nap(beats.write);
      }
      for (const piece of patches) {
        try { brief = applyPatch(brief, piece); } catch { continue; }
        applied.push(piece);
        out({ type: 'brief.patch', ...piece });
        await nap(beats.patch);
      }
      if (applied.length) {
        try { patchBrief(slug, applied); } catch { return void out({ type: 'error', message: BRIEF_UNSAVED, code: 'unsaved' }); }
        out({ type: 'coverage', ...coverage(latestBrief(slug)!.data) });
      }
      addMessage(slug, said('STUDIO', replyOf(applied)));
      out({ type: 'edit.done', applied: applied.length });
    } catch (e) {
      if (e instanceof Abandoned) return;
      console.warn(`the mock’s change to ${slug} stopped:`, e);
      out({ type: 'error', message: CHANGE_FAILED });
    } finally {
      run.end();
      lookAfter(slug);
    }
  })();
}

/** Where `_scenario` puts an app's interview (store.ts `setScenario` writes its brief and messages): Studio reading, its round waiting, done, or stalled. */
export type InterviewScenario = 'reading' | 'asking' | 'done' | 'stalled';

/**
 * For tests (`_scenario`), after the store has put the project back: `stalled` says why the read stopped (the API's sentence for a read that took too long); `reading`
 * starts the read at `pace` (one that stops after its first write with `fail`); any other clears the reason. `followUp`: the first round's answers ask a follow-up
 * round of two before the interview ends (any other scenario call puts it back: none).
 */
export function batchScenario(slug: string, state: InterviewScenario | null, o: { pace?: Pace; fail?: boolean; followUp?: boolean } = {}) {
  setStalled(slug, state === 'stalled' ? SLOW_READ : null);
  setFollowUp(slug, !!o.followUp);
  if (state === 'reading') void openRun(slug, { pace: o.pace, fail: o.fail ? SLOW_READ : undefined });
}
