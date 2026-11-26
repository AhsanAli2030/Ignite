'use client';

/**
 * The interview in the conversation (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4 and §5), bottom-anchored over the composer: the idea and a chip for each answer
 * so far (`Trail`), then the open question with the control that fits it (`Ask` with `AnswerControl`; the composer takes the person's own words), or, while Studio reads
 * an answer, the wait (`AskThink` and a row for each piece it writes, `Made`); and "Approve the brief" when the brief is ready. Once the brief is approved the answers are
 * listed or folded as they always were.
 *
 * `useTurnsHost` (through `useInterviewHost`: the frame, once) runs the turns: every answer the person sends Studio while drafting (the composer, a
 * picked answer) is one turn, one at a time. Words they write into the brief (a sentence of their own, "Take out: …") are an
 * `edit`, on the same chain, so the two never interleave: no thread line, and the open question stays open. While either streams,
 * `live` is the Brief with its patches applied, so the brief and the map change as Studio writes; the server's copy takes over
 * when it ends.
 *
 * A turn ends when Studio's question is done, not when its run is: the options unlock at once, and the stream is read on, detached, for what
 * each answer would do to the brief (`question.effects`), which the brief and the map preview (`preview`, `ghost`) while the person points
 * at an answer. A stream that drops after the question is no failure: the question is saved, and the previews come with the next read. One that drops before it is none
 * either while the project still says Studio is reading: the answer is saved and the run goes on, so the page follows it (a page loaded in the tail of a turn opens the run's
 * stream once for the previews it has not got).
 *
 * A run this page did not start (a new project's opening question, a turn another tab sent, a page loaded in the middle of one) is followed: the project says
 * `thinking`, the page opens the run's events (`followInterview`: from its start, then live) and reads them as it reads a turn of its own (`read`), so the thought line,
 * the brief, the map and Cinder come alive with no code of their own. Until then the open question is not answerable (held, locked, while the page finds out whether
 * that run has asked it already; when it has, only its previews are taken from the stream), and an answer sent meanwhile is refused (409).
 * A stream that cannot be opened leaves the poll: the thread says Studio is reading until the project stops saying so.
 *
 * That is a website's interview (`useTurnsHost`, `TurnsInterview`). An app's reads its description at once, asks first and then plans, in two rounds at most (plan mode:
 * docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md): its host is batch-host.ts and its thread batch-interview.tsx. `useInterviewHost` and
 * `Interview` keep their names for the frame and pick one or the other by the project's kind; both hosts give the Brief view the same fields.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BRIEF_UNSAVED, INTERVIEW_READ_FAILED, NOTE_MAX, answerText, applyPatch, applySitePatch, isQuestion, patchOfEvent, type Brief, type BriefPatch, type InterviewEvent, type PickOf, type SiteBrief, type Target } from 'studio-shared';
import { Answered, AnsweredFold } from '@/components/kiln/answered';
import { ApprovalCard } from '@/components/kiln/approval';
import { Ask, AskThink, Made as MadeRows, Trail } from '@/components/kiln/ask';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { toast } from '@/components/kiln/toast';
import type { Message, Project } from '@/lib/mock/studio/schemas';
import { StreamDropped, followInterview, keys, sendAnswer, useApproveBrief, useBrief, useJobs, useMessages, useProject, useSiteBrief } from '@/lib/studio/api';
import { Notice } from '@/components/kiln/notice';
import { Waiting } from '@/components/studio/states/states';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { STUDIO_BUSY, actionFailed, approveFailed, loadFailed } from '@/lib/studio/failure';
import { lookStateOf } from '@/lib/studio/brief-prep';
import { useLookAgain } from '@/lib/studio/use-look-again';
import { readOf } from '@/lib/studio/reads';
import { composerMode, type View } from '@/lib/studio/views';
import { AnswerControl, type Sent } from './controls';
import { effectsOf, isDecide, lineOf, messagePick, optionPick, optionsOf, piecesOf, readThread, samePatch, shortOf, taskOf, unreadOf, writingTask, type Line } from './line';
import { countOf } from './plan';
import { readEdit, type EditOutcome } from './read-edit';
import { useSettle } from './settle';
import { planMode, useBatchHost, type BatchState } from './batch-host';
import { BatchInterview } from './batch-interview';

export type { Line };

export type Turn = {
  you: string;
  /** What the answer picked (by the question's own suggestions, `PickOf`), or none for the person's own words, "Decide for me", and an answer that is not what its control says it is. */
  picked?: PickOf;
  /** The question has stepped back into the fold. */
  folded: boolean;
  /** The patches of this turn so far (a pick's own effects come first): what a previewed pick has yet to land. */
  patches: number;
  /** A patch came that is not the next of the picked answer's effects (the server read the pick as typed): what was previewed is not happening. */
  off: boolean;
  /** Studio's line so far. */
  said: string;
  /** What Studio said once the line is complete. */
  asked: Line | null;
  /** What was being answered. */
  from: Line | null;
  /** What Studio is doing right now, in a few words: reading, a thought of its own, the piece of the brief it is writing. */
  task: string;
  /** Its last thought, in its own words ('' when it had none): what "Thought for Ns" opens to. */
  thought: string;
  /** How long it thought before it spoke, in seconds; null until it speaks. */
  secs: number | null;
  /** What Studio says it wrote down, in a few words, when it says so ('' when it does not): Cinder's to say, in place of the page's own plain fact. */
  note: string;
  /** Each piece a patch of this turn named, in the order they were written: the rows of the wait, and what the character throws a spark at. */
  made: Made[];
  /** Where the answer was sent from (the middle of the control that was pressed, viewport px); null for a key, typed words, or a run this page did not start. */
  sent: { x: number; y: number } | null;
  /** Studio has started the next question (`interview.writing` with path `ask`): the writing is over. */
  choosing: boolean;
  /** How many thoughts have arrived this turn. */
  thoughts: number;
};
/** A piece Studio wrote this turn: `key` is unique in the turn, `kind` and `name` are what a person calls it ("Screen", "My day"), `path` the brief path of its patch, `about` the mention ref of what it lands on (`page:today`, `role:physio`, `rec:invoice`) when it has one. */
export type Made = { key: string; kind: string; name: string; path: string; about: string | null };

/** How long a piece is hot in the rail's rows before it cools. */
const COOL_MS = 1900;
/** The next `Made.key`: unique across the page, so a row's key never repeats from one turn to the next. */
let madeSeq = 0;
/** The middle of an element, viewport px: where an answer was sent from. */
const middleOf = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

/** A piece's name stays this long, so a batch of patches does not flicker through the line. */
const NAME_MS = 600;
/** What Studio thought before a question, kept beside it while it is the open one (it is not stored: a reload has none). */
export type Thought = { id: string; secs: number; sum: string };

/** `brief` with a streamed patch applied; a patch that does not apply leaves it as it is (the server's copy comes when the stream ends). */
export function applied(brief: Brief | SiteBrief, e: Parameters<typeof patchOfEvent>[0], site: boolean): Brief | SiteBrief {
  const patch = patchOfEvent(e);
  if (!patch) return brief;
  try { return site ? applySitePatch(brief as SiteBrief, patch) : applyPatch(brief as Brief, patch); } catch { return brief; }
}


/**
 * A website's interview, one question a turn (an app's is `useBatchHost`; `useInterviewHost` picks). Inert with no project (`p` undefined: an app's, or one not read yet).
 * `giveBack`: words the page could not keep (a sentence that did not save) go back to the composer, with the piece they pointed at.
 */
export function useTurnsHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void) {
  const qc = useQueryClient();
  const messagesRead = useMessages(slug);
  const { data: messages } = messagesRead;
  const [turn, setTurn] = useState<Turn | null>(null);
  const [live, setLive] = useState<Brief | SiteBrief | null>(null);
  /** The answers being pointed at, or on, or picked: the question's id and their places in its list (`line.options`), ascending. A multi pick has several. */
  const [preview, setPreview] = useState<{ id: string; on: number[] } | null>(null);
  /** How many pieces each answer became (by the id of the question it answered): this page's own count of the turns it has read, never stored. */
  const [pieces, setPieces] = useState<Record<string, number>>({});
  // answers sent and not yet being read: each waits behind what Studio is doing (the tail of the turn that asked the question, an edit being read)
  const [queued, setQueued] = useState(0);
  // a row of what an answer became was pressed: the Brief shows where that piece is told, once (`shown`)
  const [spot, setSpot] = useState<Made | null>(null);
  const [thought, setThought] = useState<Thought | null>(null);
  /** This page's own turn has ended, and the project has not yet said it is quiet: what it says of Studio reading is the tail of that turn (the previews), not a run to follow. */
  const [spent, setSpent] = useState(false);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const asRead = readThread(messages ?? []);
  // what the thread says while Studio reads a run this page is not part of: the idea when the conversation has no question yet, else an answer
  const waitTask = messages?.some((m) => m.role === 'STUDIO') ? 'Reading your answer' : 'Reading your idea';
  const thinking = !!p?.thinking;
  // The conversation ends on an answer and Studio is not reading: the run that was to read it failed or was cut off (the model could not be reached, the turn ran out
  // of time), and no question came. Left as it reads, the rail has nothing to answer and nothing that says why. The answer was never read, so its question is open
  // again (`unreadOf`). Only once the project was read no earlier than the conversation: a tab that sees another tab's answer a moment before it hears that Studio is
  // reading it must not offer the question again. Until then the project is asked for.
  const projectAt = useProject(slug).dataUpdatedAt;
  const ends = !turn && !thinking && !!asRead.unread, settled = projectAt >= messagesRead.dataUpdatedAt;
  // known once for that answer: a later read of the conversation alone (its previews, the window coming back) does not take the question away while the project is read again
  const endsOn = asRead.unread ? `${asRead.unread.question.id}\n${asRead.unread.text}` : null;
  const [lostOn, setLostOn] = useState<string | null>(null);
  if (ends && settled && lostOn !== endsOn) setLostOn(endsOn);
  const lost = ends && (settled || lostOn === endsOn);
  useEffect(() => { if (ends && !settled) void qc.invalidateQueries({ queryKey: keys.project(slug) }); }, [ends, settled, qc, slug]);
  const thread = lost ? unreadOf(asRead) : asRead;
  /** Studio is reading a run this page did not start (and has not joined, or could not): nothing is answerable meanwhile. */
  const away = thinking && !spent && !turn;
  const answering = !!p && composerMode(p) === 'answer';
  const open = !turn && !away && answering && thread.last?.control ? thread.last : null;
  /**
   * The conversation as it stands now, read from the cache: what a job goes by when it starts. A job that waited behind a turn starts the moment that turn's read
   * returns, and the page has not drawn again by then (the cache tells React a tick later), so `thread` and `latest` still hold the question that was just answered:
   * an answer sent against them would be read as an answer to that one.
   */
  const now = () => { const t = readThread(qc.getQueryData<Message[]>(keys.messages(slug)) ?? []); return qc.getQueryData<Project>(keys.project(slug))?.thinking ? t : unreadOf(t); };   // an answer never read: its question is the open one (as the rail shows it)
  const latest = useRef({ last: thread.last, kind: p?.kind, waitTask, answered: thread.answered.at(-1)?.id });
  useEffect(() => { latest.current = { last: thread.last, kind: p?.kind, waitTask, answered: thread.answered.at(-1)?.id }; });
  const following = useRef(false);   // a run this page joined is being read, and has not asked its question yet
  const tried = useRef(false);   // this run has been followed, or could not be: not again until the project says it is quiet
  const inRead = useRef(false);   // a run is being read (this page's own, or one it joined)
  const looked = useRef(false);   // on load, the open question has been checked for previews still to come
  const aborter = useRef<AbortController | null>(null);
  useEffect(() => () => { aborter.current?.abort(); tried.current = false; looked.current = false; }, []);   // leaving ends what is followed; a page mounted again (React's strict mode runs the effects twice in development) follows again

  // Studio writes the opening question after the project is made: fetch it, and what it filled in, once it is there
  const was = useRef(thinking);
  useEffect(() => {
    if (was.current && !thinking) for (const k of [keys.messages(slug), keys.brief(slug)]) void qc.invalidateQueries({ queryKey: k });
    was.current = thinking;
  }, [thinking, qc, slug]);
  useEffect(() => { if (!thinking) tried.current = false; }, [thinking]);
  if (spent && !turn && p && !thinking) setSpent(false);   // the project has read quiet since the turn: the next run it says is not that one's

  /** What each answer of a question would do to the brief arrived: it is in the messages from now on (the server stored it before it sent it, so a read in flight cannot take it back out). */
  const keepEffects = (e: Extract<InterviewEvent, { type: 'question.effects' }>) => {
    qc.setQueryData<Message[]>(keys.messages(slug), (ms) => ms?.map((m) => (m.id === e.id ? { ...m, effects: e.effects } : m)));
    void qc.invalidateQueries({ queryKey: keys.messages(slug) });
  };

  /** The rest of a turn's stream, once its question is done: the previews. Whatever goes wrong here is not the turn's failure. */
  const drain = async (stream: AsyncGenerator<InterviewEvent>) => {
    try {
      for (let r = await stream.next(); !r.done; r = await stream.next()) if (r.value.type === 'question.effects') keepEffects(r.value);
    } catch { /* a drop after the question: it is saved, and the previews come with the next read of the messages */ }
  };

  /**
   * Reads one run of Studio's as a turn: what it thinks, the brief it writes, what it says before the question, the question. The one reader for the page's own
   * answer (`run`) and for a run it joined (`follow`). `you`: the person's words, which join the thread as the question steps back; none for a run this page did not
   * start (the words are in the conversation already, and a failure of it is not this page's to toast). `from`: the question being answered. `pick`: what the answer was a pick of,
   * when the server was told so (`run`). `sent`: where it was sent from. `task`: the thread's first words. Resolves whether the run went well.
   */
  const read = async (stream: AsyncGenerator<InterviewEvent>, start: { you: string; pick?: PickOf; from: Line | null; sent?: Turn['sent']; task: string }) => {
    const { you, pick, from } = start, own = !!you;
    // what a pick would write: its answers' patches, in the options' order; with an answer of it that has none the server applies nothing (all or nothing), so there is nothing to check against
    const on = optionsOf(pick, from ?? { at: [] }), wanted = from && on.length && on.every((i) => from.effects[i]) ? effectsOf(from, on) : [];
    const forId = from?.id ?? now().answered.at(-1)?.id;   // the answer this turn reads, for the count of pieces it becomes (a run this page joined: the last one answered, as the conversation stands now)
    const t0 = Date.now();
    inRead.current = true;
    if (!own) following.current = true;
    setTurn({ you, picked: pick, folded: !own, patches: 0, off: false, said: '', asked: null, from, task: start.task, thought: '', secs: null, note: '', made: [], sent: start.sent ?? null, choosing: false, thoughts: 0 });
    // what the thread says Studio is doing: the latest event's words, a piece's name held long enough to be read, and after a long wait that it is long
    let namedAt = 0, pending = 0, lastThought = '', choosing = false, made = 0;
    const say = (task: string, hold = false) => {
      clearTimeout(pending);
      const wait = hold ? Math.max(0, namedAt + NAME_MS - Date.now()) : 0;
      const set = () => { if (hold) namedAt = Date.now(); setTurn((t) => t && { ...t, task }); };
      if (wait) pending = window.setTimeout(set, wait); else set();
    };
    const spoke = () => { clearTimeout(pending); return Math.max(1, Math.round((Date.now() - t0) / 1000)); };
    // a run joined in the middle may be past its question: the brief the server has then has the run's patches already, and applying them again would write them twice
    const saved = () => { const m = qc.getQueryData<Message[]>(keys.messages(slug))?.at(-1); return !own && m?.role === 'STUDIO' && isQuestion(m); };
    setPreview(from && wanted.length ? { id: from.id, on } : null);   // a pick keeps its preview until its patches land; typed words never have one
    const fold = own ? window.setTimeout(() => setTurn((t) => t && { ...t, folded: true }), 160) : 0;   // the pick shows, then steps back
    const site = latest.current.kind === 'SITE';
    let brief: Brief | SiteBrief | null = qc.getQueryData<{ data: Brief | SiteBrief }>(keys.brief(slug))?.data ?? null;
    let ok = true, unsaved = false, seen = 0, why: unknown, said = '', askedId: string | null = null;
    try {
      for (let r = await stream.next(); !r.done; r = await stream.next()) {
        const e = r.value;
        if (e.type === 'brief.patch') {
          const want = wanted[seen++], patch = patchOfEvent(e);
          const off = !want || !patch || !samePatch(patch, want);   // the previewed answers' patches come first, as written, in the options' order
          const rows = patch ? piecesOf(patch, brief).map((piece) => ({ key: String(++madeSeq), ...piece, path: patch.path })) : [];   // read against the brief as it was: this patch is applied to it below
          made += rows.length;
          setTurn((t) => t && { ...t, patches: t.patches + 1, off: t.off || off, made: rows.length ? [...t.made, ...rows] : t.made });
          if (patch && !choosing) say(taskOf(patch), true);   // the patches of a reply land in a burst after its `ask` was written: they do not take "Choosing the next question" back
          const note = typeof e.note === 'string' ? e.note.trim() : '';
          if (note && note.length <= NOTE_MAX) setTurn((t) => t && { ...t, note });   // one that runs long is not Cinder's kind of line: the page's own fact is said
          if (brief && !(!own && e.saved) && !saved()) { const next = applied(brief, e, site); if (next !== brief) setLive((brief = next)); }
        } else if (e.type === 'interview.thinking') { if (e.text.trim()) { lastThought = e.text.trim(); say(lastThought); setTurn((t) => t && { ...t, thought: lastThought, thoughts: t.thoughts + 1 }); } }
        else if (e.type === 'interview.writing') { if (e.path === 'ask') { choosing = true; setTurn((t) => t && { ...t, choosing: true }); } say(writingTask(e), true); }   // the piece Studio is writing, before it lands: only the thought line's words change
        else if (e.type === 'question.delta') { const secs = spoke(); setTurn((t) => t && { ...t, folded: true, said: t.said + e.text, secs: t.secs ?? secs }); }
        else if (e.type === 'question.done') {
          const secs = spoke();
          askedId = e.id;
          // with its pieces the question is `text` and what streamed was said before it; without, what streamed is the question
          setTurn((t) => t && { ...t, folded: true, secs: t.secs ?? secs, asked: lineOf({ id: e.id, text: e.text ?? t.said, lead: e.lead, details: e.details, suggestions: e.suggestions, label: e.label, about: e.about, control: e.control, focus: e.focus }) });
          const n = made;
          if (forId && n) setPieces((c) => ({ ...c, [forId]: n }));   // the answer was read: it cools in the trail, and keeps how many pieces it became
          setThought((was) => (lastThought && own ? { id: e.id, secs: was?.id === e.id ? was.secs : secs, sum: lastThought } : null));   // a followed run's seconds are not known: no row says a number it does not have
          following.current = false;   // the question is here: an answer to it is this page's own
          setSpent(true);   // and what the project says of Studio reading from now is the tail of this run (the previews), not another to follow
          void drain(stream);   // the turn is over here: the run goes on writing the previews, and the next pick never waits for them
          break;
        } else if (e.type === 'error') { ok = false; unsaved = e.code === 'unsaved'; said = e.message.trim(); }
      }
    } catch (e) {
      ok = false;
      why = e;
    }
    // This page's own answer, and its stream ended with no question and no word of why: Studio did not read it. It is a turn that failed (the words go back to the
    // composer, the control opens again), not one that went well and left nothing to answer.
    if (ok && own && !askedId) ok = false;
    following.current = false;
    inRead.current = false;
    clearTimeout(fold);
    clearTimeout(pending);
    // a stream cut under the page is no failure while the server's run goes on: its toast waits for the project to be read again
    const dropped = !ok && own && why instanceof StreamDropped;
    if (!ok && own && !dropped) toast.error(unsaved ? BRIEF_UNSAVED : said || actionFailed(why, INTERVIEW_READ_FAILED));   // unsaved: what was shown live is taken back when the brief is read again below
    await Promise.all([keys.messages(slug), keys.brief(slug), keys.project(slug)].map((k) => qc.invalidateQueries({ queryKey: k })));
    // The previews' own read of the conversation (`keepEffects`) can take the place of that one while it is in flight, and then the wait above is over before anything has
    // landed. The turn does not end until the conversation holds the question it asked: else the question leaves the rail for a moment, and an answer sent in that
    // moment does not know its question and goes without its pick. A read already in flight is waited for, not started again.
    for (let i = 0; askedId && i < 3 && !qc.getQueryData<Message[]>(keys.messages(slug))?.some((m) => m.id === askedId); i++) await qc.refetchQueries({ queryKey: keys.messages(slug) }, { cancelRefetch: false });
    if (dropped) {
      // the answer is saved, so the words are not put back when Studio read it (its question, a new one, is the conversation's last message) or is still reading it (the page follows
      // the run); only when the run is gone with no question was the answer lost with it
      const last = qc.getQueryData<Message[]>(keys.messages(slug))?.at(-1);
      const asked = last?.role === 'STUDIO' && last.id !== from?.id;   // the run reached its question: the answer was read
      if (asked || qc.getQueryData<Project>(keys.project(slug))?.thinking) ok = true;
      else toast.error(actionFailed(why, INTERVIEW_READ_FAILED));
    }
    setTurn(null);
    setLive(null);
    setPreview((p) => (p && from && p.id === from.id ? null : p));   // the answered question's preview ends with it; one the pointer has since made on the next question stays
    return ok;
  };

  /**
   * This page's own turn, read to its end even when its stream is cut under the page (a proxy, a laptop that slept): the server's run goes on, and its own stream says
   * everything from the start (to its request and to its followers alike, in one order), so it is read from where this one stopped. The rows that landed stay, the wait and
   * the play go on, nothing is shown twice. When that stream has nothing more to say (the run is gone), cannot be had, or does not begin with what this page read (it is
   * another run), the cut is the turn's, and `read` decides what it meant.
   */
  const resumed = async function* (own: AsyncGenerator<InterviewEvent>): AsyncGenerator<InterviewEvent> {
    const had: string[] = [];   // what this page has read of the run, as it was said
    try {
      for await (const e of own) { had.push(JSON.stringify(e)); yield e; }
      return;
    } catch (e) {
      if (!(e instanceof StreamDropped)) throw e;
    }
    // the network may be away for a moment yet: the run's stream is tried three times over a few seconds, and each time it says everything from the start again
    for (let tries = 0; ; tries++) {
      const before = had.length;
      let at = 0, over = false, other = false;
      try {
        for await (const e of followInterview(slug)) {
          const said = JSON.stringify(e);
          if (at < had.length) { if (said !== had[at]) { other = true; break; } }   // not the run this page was reading: it is not picked up half-way
          else { had.push(said); yield e; }
          at++;
        }
        over = true;
      } catch { /* it could not be opened, or was cut too: tried again below */ }
      if (other || (over && had.length === before)) throw new StreamDropped();   // another run, or nothing more of this one: the cut is the turn's
      if (over) return;
      if (tries >= 2) throw new StreamDropped();
      await new Promise((r) => setTimeout(r, 700 * (tries + 1)));
    }
  };

  /** The page's own answer: sent to Studio, and read as it comes. A pick goes with it only when the words are what that pick says (`answerText`): else they are read as typed. */
  const run = async (text: string, pick: PickOf | undefined, sent: Turn['sent'], of?: string) => {
    // made on a control, for the question it was drawn for: once that question is no longer the open one (words sent before it were read as its answer) it answers nothing,
    // and is not sent on as words to a question it was never about
    if (of && now().last?.id !== of) return false;
    if (following.current) {   // Studio is reading another run here, which the server would refuse this for (409): say so without disturbing what is shown
      toast.error(STUDIO_BUSY);
      return false;
    }
    const from = now().last, said = from?.control && pick ? pick : undefined;   // the question open now: this may have waited behind the turn that asked it
    const sure = from && said && answerText(from.control!, from.suggestions, said) === text ? said : undefined;
    return read(resumed(sendAnswer(slug, text, sure && from ? { pick: { message: from.id, ...sure } } : {})), { you: text, pick: sure, from, sent, task: 'Reading your answer' });
  };

  /**
   * A run this page did not start. What the server has saved is read first (the brief, then the conversation: a brief read after the conversation could already hold what
   * the run saved while the conversation says it has not, and the run's patches would be written twice). When the conversation already ends on Studio's question the run has
   * been asked its question: nothing of it is shown again, and only its previews are taken from the stream. Else it is read from its first event. Not seen to the end is
   * not a failure: the poll goes on.
   */
  const follow = async () => {
    tried.current = true;
    const ctl = (aborter.current = new AbortController());
    await qc.invalidateQueries({ queryKey: keys.brief(slug) });
    await qc.invalidateQueries({ queryKey: keys.messages(slug) });
    if (ctl.signal.aborted || inRead.current) {   // not over an answer of this page's own, sent in the meantime
      tried.current = false;   // that answer may be refused (409): the run is then still to be followed
      return;
    }
    const last = qc.getQueryData<Message[]>(keys.messages(slug))?.at(-1);
    if (last?.role === 'STUDIO' && isQuestion(last)) {
      setSpent(true);   // the question is on the page and answerable: what the project says of Studio reading is the tail of that run
      await drain(followInterview(slug, ctl.signal));
      return;
    }
    const said = (qc.getQueryData<Message[]>(keys.messages(slug)) ?? []).some((m) => m.role === 'STUDIO');   // as the conversation stands now, just read above
    await read(followInterview(slug, ctl.signal), { you: '', from: null, task: said ? 'Reading your answer' : 'Reading your idea' });
  };
  useEffect(() => {
    if (away && messages && !tried.current) void follow();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow reads refs
  }, [away, !!messages]);

  // a page loaded in the tail of a turn (the question is saved, its previews are still being written) has a question with no previews and a project that is quiet, so nothing
  // above joins the run: once, on load, the run's stream is opened and only its previews are taken. With no run it ends at once.
  useEffect(() => {
    if (looked.current || !messages || !p) return;
    looked.current = true;
    if (open && !open.effects.some(Boolean)) void drain(followInterview(slug, (aborter.current = new AbortController()).signal));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drain reads refs and the query client
  }, [!!messages, !!p]);

  /**
   * Words the person wrote into the brief, read by Studio as a change to it: the brief and the map change as it records them (`live`),
   * and nothing joins the thread. Resolves how it ended (one toast, `readEdit`): when nothing was recorded the page is built again from the server,
   * and words that failed or were refused come back to the composer; words that never reached Studio (`unsent`) stay in the document, which sends them
   * again when the browser is online.
   */
  const runEdit = async (text: string, target?: Target) => {
    const site = latest.current.kind === 'SITE';
    let brief: Brief | SiteBrief | null = qc.getQueryData<{ data: Brief | SiteBrief }>(keys.brief(slug))?.data ?? null;
    const outcome = await readEdit(qc, slug, text, (e) => {
      if (e.type === 'brief.patch' && brief) { const next = applied(brief, e, site); if (next !== brief) setLive((brief = next)); }
    }, target);
    setLive(null);
    if ((outcome === 'failed' || outcome === 'unsaved') && !text.startsWith('Take out: ')) giveBack(text, target);   // the person's sentence is in no brief: it is in the composer
    return outcome;
  };

  /** One job at a time, in the order they were asked; a job that broke on the way says so once and clears, so the next still goes. */
  const queue = (job: () => Promise<boolean>) => (chain.current = chain.current.then(job).catch(() => {
    toast.error(INTERVIEW_READ_FAILED);
    setTurn(null);
    setLive(null);
    return false;
  }));

  const waiting = turn ? (turn.asked ?? turn.from) : open;
  // what the answers being pointed at (or on) would do: their patches in the options' order, less the ones a pick's turn has already brought (they are in `live`); none once another question is waiting
  const ghost: BriefPatch[] | null = preview && waiting?.id === preview.id && !turn?.off ? effectsOf(waiting, preview.on).slice(turn?.patches ?? 0) : null;
  return {
    slug,
    thread,
    turn,
    /** The Brief as Studio is writing it, while a turn streams. */
    live,
    /** Studio is reading: a turn this page is part of (its own, or a run it joined), or a run it has not joined (yet), the opening included. The one place that says a run is under way: Cinder's mood reads it. */
    reading: !!turn || away,
    /** Studio is reading a run this page did not start and is not part of: nothing is answerable, and the thread says what it is reading. */
    away,
    waitTask,
    /** The question waiting for an answer to pick. */
    open,
    /** What Studio thought before the question `id`, while that question is on the page. */
    thought,
    /** The answers being pointed at, on, or picked (their question's id, and their places in `options`), and how it is set. */
    preview,
    setPreview,
    /** What those answers would do to the brief, to show before one is picked: nothing for typed words, for answers with no effects written yet, or once their patches are in. */
    ghost: ghost?.length ? ghost : null,
    /** How many pieces each answer became, by the id of the question it answered: what the trail keeps of a turn this page has read. */
    pieces,
    /** The piece whose row was pressed in the rail, until the Brief has shown where it is told (`shown`). */
    spot,
    show: setSpot,
    shown: () => setSpot(null),
    /** The question being answered or waiting: words for "after this one" wait until it changes. */
    asking: waiting?.control ? waiting.id : null,
    answering,
    /**
     * The person's answer to Studio, after any turn under way. Resolves true when Studio read it. `pick`: what it is a pick of, by the question's own suggestions (sent only when `text` is
     * `answerText` of it); none for typed words and "Decide for me". `from`: the control that was pressed (null for a key): where the answer was sent from, measured now.
     * `of`: the question whose control made it (its id): it is dropped, resolving false, when that question is no longer the open one by the time it is read.
     */
    ask: (text: string, pick?: PickOf, from?: HTMLElement | null, of?: string) => {
      const sent = from ? middleOf(from) : null;
      setQueued((n) => n + 1);
      return queue(() => { setQueued((n) => n - 1); return run(text, pick, sent, of); });
    },
    /** An answer has been sent and Studio has not started to read it: the open question is spoken for, and takes no other. */
    spoken: queued > 0,
    /** Words the person wrote into the brief (`target`: the piece they pointed at), after any turn under way: not an answer, so the open question stays open. Resolves how it ended (read-edit.ts `EditOutcome`: `unsent` is for words that never reached Studio). */
    edit: (text: string, target?: Target): Promise<EditOutcome> => {
      let out: EditOutcome = 'failed';
      return queue(async () => { out = await runEdit(text, target); return out === 'recorded'; }).then(() => out);
    },
    /** Words that did not save go back to the composer. */
    keep: giveBack,
    /** The conversation while it is not there (loading, or why not); null once it has been read. */
    read: messages ? null : readOf(messagesRead),
    /** The conversation was read and a later read failed: it may be old. */
    stale: messages ? readOf(messagesRead) : null,
    /** An app's interview in plan mode (batch-host.ts): its round, its card and its runs. A website has none. */
    batch: null as BatchState | null,
  };
}

/**
 * The interview's host, for the frame (once): plan mode's (`useBatchHost`) for an app and, since 2026-11-26, for a website from the interview; the per-turn
 * host (`useTurnsHost`) only for a website read from its address, whose thread is its request and its approval card (`planMode`). Both are always called, each
 * inert for the other, so the hooks keep their order while the project loads and when its kind is first known.
 */
export function useInterviewHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void): InterviewHost {
  const plan = planMode(p);
  const turns = useTurnsHost(slug, plan ? undefined : p, giveBack);
  const batch = useBatchHost(slug, plan ? p : undefined, giveBack);
  return plan ? batch : turns;
}

export type InterviewHost = ReturnType<typeof useTurnsHost>;
export const InterviewContext = createContext<InterviewHost | null>(null);
export function useInterview(): InterviewHost {
  const iv = useContext(InterviewContext);
  if (!iv) throw new Error('useInterview is for components inside <WorkspaceFrame>');
  return iv;
}

/** How many answers are listed rather than folded while the plan is made, and the stages that is. */
const LISTED = 3;
const PLANNING: string[] = ['SPECCING', 'SPEC_READY', 'SPEC_FAILED'];

/** The keys of the pieces whose rows have cooled: a row is hot as its piece lands, and cool `COOL_MS` after. */
function useCool(made: Made[] | undefined): ReadonlySet<string> {
  const [cool, setCool] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    for (const m of made ?? []) if (!timers.current.has(m.key)) timers.current.set(m.key, window.setTimeout(() => setCool((c) => new Set(c).add(m.key)), COOL_MS));
  }, [made]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current.clear(); }, []);
  return cool;
}

/** How many rows the wait lists before it says how many more there are. */
const ROWS = 4;

/** What the control shows as picked while the answer is read, in the control's own places (`line.options`): the pick, else the "Decide for me" the page added. */
const shownPick = (t: Turn, line: Line): PickOf | null => {
  if (t.picked) return optionPick(t.picked, line);
  const d = isDecide(t.you) ? line.options.findIndex(isDecide) : -1;
  return d >= 0 ? { option: d } : null;
};

/** A yes-or-no answer's chip says what was agreed to: the label, then the option's own second line when it has one ("Yes · Today's patients, in order"). What is sent is the label alone. */
const agreed = (line: Line | null | undefined, a: string) => {
  const d = line?.control?.kind === 'confirm' ? line.details[line.options.indexOf(a)] : null;
  return d ? `${a} · ${d}` : a;
};

/** What sits above the turn: the idea and the trail. It glides to its new place when the turn below it changes height (`useSettle`). */
const findAbove = () => Array.from(document.querySelectorAll<HTMLElement>('.s-thread .k-trail__first, .s-thread .k-trail'));

/** The colours of a look the approval card shows, as Kiln's BriefSection names a look's swatches. */
const SWATCHES = [['background', 'Canvas'], ['foreground', 'Ink'], ['primary', 'Accent']] as const;

/** What the approval card says will be built, in the person's words: an app's kinds of people, kinds of things and pages; a website's pages. */
const built = (b: Brief | SiteBrief, site: boolean) => (site ? countOf((b as SiteBrief).pages.length, 'page', 'pages')
  : <>{countOf((b as Brief).roles.length, 'kind of person', 'kinds of people')} · {countOf((b as Brief).records.length, 'kind of thing', 'kinds of things')} · {countOf((b as Brief).screens.length, 'page', 'pages')}</>);

/**
 * The look an app will wear, once it is made for the brief as it is (`lookStateOf` ready): its colours as Kiln's swatches (BriefSection's), the hex in Technical, and
 * "Try another look" beside them. While another look is being made the swatches' place says so (the old colours are not the new look's), and the action waits.
 */
function LookRow({ b, slug, again }: { b: Brief; slug: string; again: ReturnType<typeof useLookAgain> }) {
  const look = lookStateOf(b, useJobs(slug).data);
  if (look.kind !== 'ready' && !again.making) return null;
  return (
    <span className="k-approval__look" aria-live="polite">
      <span className="k-approval__swatches">
        {again.making
          ? <span className="k-approval__making"><span className="k-spinner k-spinner--heat" aria-hidden="true" />Choosing another look</span>
          : look.kind === 'ready' && SWATCHES.map(([k, name]) => look.tokens.colors[k] && (
            <span key={k} className="k-briefsection__swatch"><span className="k-briefsection__chip" style={{ '--k-swatch': look.tokens.colors[k] } as CSSProperties} />{name}<span className="k-briefsection__hex">{look.tokens.colors[k]}</span></span>
          ))}
      </span>
      <button type="button" className="k-btn k-btn--ghost k-btn--sm" aria-disabled={again.making || undefined} onClick={again.ask}><span className="k-btn__label">Try another look</span></button>
    </span>
  );
}

type InterviewProps = { project: Project | undefined; setView: (v: View) => void; /** A piece is being shown in the Brief: where the Brief is behind a tab (a phone), it comes forward. */ onShow?: () => void };

/**
 * The interview's part of the thread: plan mode's (its round, the approval with what is ready) for an app and for a website from the interview; the per-turn
 * thread for a website read from its address (its request, its approval card).
 */
export function Interview(props: InterviewProps) {
  const { batch } = useInterview();
  return planMode(props.project) && batch ? <BatchInterview {...props} batch={batch} /> : <TurnsInterview {...props} />;
}

/** A website's interview in the thread, one question a turn. */
export function TurnsInterview({ project: p, setView, onShow }: InterviewProps) {
  const { slug, thread, turn: t, answering, ask, setPreview, read, away, waitTask, pieces, show, spoken } = useInterview();
  const { openBrief } = useWorkspace();   // every "show me the brief" here opens it to read (an app's drawer over its canvas, a website's Brief view)
  const approve = useApproveBrief(slug);
  // what will be built, and what the interview left undecided (it goes to the build with the approval): the card says both (the Brief's own read: no request of its own)
  const card = p?.status === 'DRAFTING' && p.briefReady, site = p?.kind === 'SITE';
  const appBrief = useBrief(slug, undefined, !!card && !site), siteBrief = useSiteBrief(slug, undefined, !!card && site);
  const cardBrief = (site ? siteBrief : appBrief).data?.data;
  const left = cardBrief?.openQuestions.length;   // undefined until it is read: the card claims neither
  const again = useLookAgain(slug, !!card && !site);   // "Try another look": being made, and Approve waits for it
  const [readyAtFirst, setReadyAtFirst] = useState<boolean | null>(null);   // the card rises in only when it arrives while you are here
  if (p && readyAtFirst === null) setReadyAtFirst(p.briefReady);
  const cool = useCool(t?.made);
  const messages = useMessages(slug).data;
  useSettle(findAbove);
  // The rail keeps the person's focus through an answer: the question's group holds it while the control locks, the wait's group holds it while Studio reads, and the next
  // question's first control takes it when it arrives (`Ask`, `carryRef`). Never when the focus is elsewhere (the composer, the brief, the top bar). The flag lives one commit.
  const carry = useRef(false);
  useLayoutEffect(() => { carry.current = false; });
  // the question that last arrived while this page watched: it keeps rising in for as long as it is mounted (the turn that brought it ends before the rise is over)
  const [rose, setRose] = useState<string | null>(null);
  if (t?.asked && rose !== t.asked.id) setRose(t.asked.id);

  // the answer joins the trail as soon as the question steps back (unless the transcript has it already)
  const answered = t?.folded && t.you && t.from && thread.last?.id === t.from.id ? [...thread.answered, { id: t.from.id, q: shortOf(t.from), a: t.you }] : thread.answered;
  const line = t ? (t.folded ? t.asked : t.from) : thread.last;
  const streaming = !!t?.folded && !t.asked;
  // a run goes on that this page has not joined, and it shows a question: the question is held (locked) while the page finds out whether that run has asked it yet, and is not replaced by the wait to come back
  const probing = away && !t && !!thread.last?.control;
  // Studio is reading the newest answer: its chip is hot; once the question is here it is cool, and keeps how many pieces it became
  const reading = (!!t && !t.asked) || (away && !t && !probing);
  // for the moment before the question steps back, the answer being read is not in the trail yet: no chip is hot then (the last one there is an older answer's)
  const joining = !!t && !!t.you && !!t.from && !t.folded;
  const rows = (t?.made ?? []).slice(0, ROWS).map((m) => ({ key: m.key, name: m.name, kind: m.kind, cool: cool.has(m.key) }));
  const waiting = streaming || (away && !t && !probing);   // the wait is what the rail shows
  const asking = !waiting && !!line && !p?.briefApproved && answering && !!line.control;
  const enter = !!line && line.id === rose;
  /** The question an answer in the trail answered: the one being folded, else its message. */
  const chipLine = (id: string): Line | null => {
    if (t?.from?.id === id) return t.from;
    const m = id ? messages?.find((x) => x.id === id) : undefined;
    return m ? lineOf(m) : null;
  };
  // the page's one polite live region: the wait once, then the question when it arrives (a region present at load says nothing)
  const said = waiting ? 'Studio is reading your answer' : asking ? line.text || line.lead.join(' ') : '';
  const live = <div className="k-sr" role="status">{said}</div>;
  /** An answer from the open question: focus that is in it is kept in the rail (the controls lock, and a disabled button loses focus), then it is sent. Resolves whether Studio read it. */
  const answer = (line: Line, a: Sent) => {
    const group = document.activeElement?.closest<HTMLElement>('.k-ask');
    if (group?.hasAttribute('tabindex')) group.focus({ preventScroll: true });
    return ask(a.text, a.pick ? messagePick(a.pick, line) : undefined, a.from, line.id);
  };
  /** A row of what the answer became was pressed: the Brief comes forward and shows where that piece is told. */
  const openMade = (key: string) => {
    const m = t?.made.find((x) => x.key === key);
    if (m) show(m);
    openBrief();
    onShow?.();
  };

  if (read) {   // the conversation is not there yet, or could not be read: the thread says so (the person's own words are in the composer, untouched)
    return (
      <>
        {read.error
          ? <Notice kind="danger" action={{ label: 'Try again', onClick: read.retry, busy: read.fetching }}>{loadFailed(read.error, 'The conversation')}</Notice>
          : <Waiting label="Loading the conversation" />}
        {live}
      </>
    );
  }
  return (
    <>
      {p?.briefApproved
        // the plan is made: a few answers are listed as site-plan.html lists them (each opens the Brief); more, and every later stage, fold into one line
        ? answered.length > 0
          ? PLANNING.includes(p.status) && answered.length <= LISTED
            ? <>{thread.first && <YouMsg text={thread.first} />}<div className="flex flex-col">{answered.map((x, i) => <Answered key={i} full q={x.q} a={x.a} onClick={openBrief} />)}</div></>
            : <AnsweredFold full items={answered}>{thread.first && <YouMsg text={thread.first} />}</AnsweredFold>
          : thread.first && <YouMsg text={thread.first} />
        // while the interview goes on every answer stays in sight, as a chip: what a person said is never put away while they are still saying it
        : (!!thread.first || answered.length > 0) && <Trail first={thread.first} items={answered.map((x, i) => ({ q: x.q, a: agreed(chipLine(x.id), x.a), hot: reading && !joining && i === answered.length - 1, n: pieces[x.id] }))} />}
      {t?.folded && !t.from && t.you && <YouMsg text={t.you} />}
      {waiting
        // Studio is reading: what it is doing, in words that change only when it does something, and a row for each piece it writes
        ? (
          <Ask lead={[]} question="" focus={null} label="Your answer" carryRef={carry}>
            <AskThink task={t ? t.task : waitTask} />
            <MadeRows rows={rows} more={Math.max(0, (t?.made.length ?? 0) - ROWS)} onOpen={openMade} />
          </Ask>
        )
        : line && !p?.briefApproved && (answering && line.control
          ? (
            <Ask key={line.id} lead={[line.preface, ...line.lead].filter(Boolean)} question={line.text} focus={line.focus} enter={enter} carryRef={carry} take={line.control.kind !== 'words'}>
              <AnswerControl
                line={line} locked={(!!t && !t.asked) || probing || spoken} sent={t && !t.asked ? shownPick(t, line) : null} enter={enter}
                onAnswer={(a: Sent) => answer(line, a)}
                onPreview={(on) => setPreview(on?.length ? { id: line.id, on } : null)}
              />
            </Ask>
          )
          : <StudioLine key={line.id} text={line.text} />)}
      {p?.briefApproved ? (
        <ApprovalCard kind="brief" state="done" title="The brief is ready to build" facts={null} done={{ rest: <>version <span className="k-num">{p.briefVersion}</span></> }} onApprove={() => {}} onOpen={openBrief} />
      ) : p?.status === 'DRAFTING' && p.briefReady && (
        <ApprovalCard
          kind="brief" state={approve.isPending || approve.isSuccess ? 'busy' : 'open'} held={again.making ? 'Approve when the new look is ready' : undefined} enter={readyAtFirst === false}
          title="The brief is ready to build"
          facts={<>
            {cardBrief && <span className="k-approval__fact">{built(cardBrief, site)}</span>}
            <span className="k-approval__fact"><span className="k-num">{p.coverage}%</span> covered · {left === undefined ? null : left > 0 ? <><span className="k-num">{left}</span> {left === 1 ? 'question' : 'questions'} still open · </> : 'nothing blocking · '}version <span className="k-num">{p.briefVersion}</span></span>
            {cardBrief && !site && <LookRow b={cardBrief as Brief} slug={slug} again={again} />}
          </>}
          onApprove={() => approve.mutate(undefined, { onSuccess: () => setView('build'), onError: (e) => toast.error(approveFailed(e)) })}
          onSecondary={() => document.querySelector<HTMLTextAreaElement>('.k-composer__input')?.focus()}
        />
      )}
      {live}
    </>
  );
}
