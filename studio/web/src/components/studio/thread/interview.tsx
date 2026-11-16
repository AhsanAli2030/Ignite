'use client';

/**
 * The interview in the conversation (interview-v2.html): the questions answered so far fold into "N answers", Studio's line
 * streams in, the open question offers its answers (1–N, "Decide for me"; the composer takes the person's own words), and
 * "Approve the brief" waits when the brief is ready.
 *
 * `useInterviewHost` (the frame, once) runs the turns: every answer the person sends Studio while drafting (the composer, a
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
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { BRIEF_UNSAVED, INTERVIEW_READ_FAILED, NOTE_MAX, applyPatch, applySitePatch, patchOfEvent, type Brief, type BriefPatch, type InterviewEvent, type SiteBrief, type Target } from 'studio-shared';
import { Answered, AnsweredFold } from '@/components/kiln/answered';
import { ApprovalCard } from '@/components/kiln/approval';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { Question, useAnswerKeys } from '@/components/kiln/question';
import { toast } from '@/components/kiln/toast';
import type { Message, Project } from '@/lib/mock/studio/schemas';
import { StreamDropped, followInterview, keys, sendAnswer, useApproveBrief, useBrief, useMessages, useSiteBrief } from '@/lib/studio/api';
import { Notice } from '@/components/kiln/notice';
import { Waiting } from '@/components/studio/states/states';
import { STUDIO_BUSY, actionFailed, approveFailed, loadFailed } from '@/lib/studio/failure';
import { readOf } from '@/lib/studio/reads';
import { composerMode, type View } from '@/lib/studio/views';
import { isDecide, lineOf, readThread, samePatch, shortOf, taskOf, writingTask, type Line } from './line';
import { readEdit, type EditOutcome } from './read-edit';

export type { Line };

type Turn = {
  you: string;
  /** The answer picked, or none for the person's own words. */
  picked?: number;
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
};

/** A piece's name stays this long, so a batch of patches does not flicker through the line. */
const NAME_MS = 600;
/** What Studio thought before a question, kept beside it while it is the open one (it is not stored: a reload has none). */
type Thought = { id: string; secs: number; sum: string };

/** `brief` with a streamed patch applied; a patch that does not apply leaves it as it is (the server's copy comes when the stream ends). */
function applied(brief: Brief | SiteBrief, e: Parameters<typeof patchOfEvent>[0], site: boolean): Brief | SiteBrief {
  const patch = patchOfEvent(e);
  if (!patch) return brief;
  try { return site ? applySitePatch(brief as SiteBrief, patch) : applyPatch(brief as Brief, patch); } catch { return brief; }
}


/** Which of `from`'s suggestions `text` is, when it is a pick of one: how the server names a pick. -1: the words were typed, or are the page's own "Decide for me". */
const pickOf = (text: string, picked: number | undefined, from: Line | null) => (picked !== undefined && from && from.options[picked] === text ? from.at[picked] : -1);

/** `giveBack`: words the page could not keep (a sentence that did not save) go back to the composer, with the piece they pointed at. */
export function useInterviewHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void) {
  const qc = useQueryClient();
  const messagesRead = useMessages(slug);
  const { data: messages } = messagesRead;
  const [turn, setTurn] = useState<Turn | null>(null);
  const [live, setLive] = useState<Brief | SiteBrief | null>(null);
  /** The answer being pointed at (or picked): the question's id and the option's place in its list. */
  const [preview, setPreview] = useState<{ id: string; i: number } | null>(null);
  const [thought, setThought] = useState<Thought | null>(null);
  /** This page's own turn has ended, and the project has not yet said it is quiet: what it says of Studio reading is the tail of that turn (the previews), not a run to follow. */
  const [spent, setSpent] = useState(false);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const thread = readThread(messages ?? []);
  // what the thread says while Studio reads a run this page is not part of: the idea when the conversation has no question yet, else an answer
  const waitTask = messages?.some((m) => m.role === 'STUDIO') ? 'Reading your answer' : 'Reading your idea';
  const thinking = !!p?.thinking;
  /** Studio is reading a run this page did not start (and has not joined, or could not): nothing is answerable meanwhile. */
  const away = thinking && !spent && !turn;
  const answering = !!p && composerMode(p) === 'answer';
  const open = !turn && !away && answering && thread.last?.options.length ? thread.last : null;
  const latest = useRef({ last: thread.last, kind: p?.kind, waitTask });
  useEffect(() => { latest.current = { last: thread.last, kind: p?.kind, waitTask }; });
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
   * start (the words are in the conversation already, and a failure of it is not this page's to toast). `from`: the question being answered. `task`: the thread's first words.
   * Resolves whether the run went well.
   */
  const read = async (stream: AsyncGenerator<InterviewEvent>, start: { you: string; picked?: number; from: Line | null; task: string }) => {
    const { you, picked, from } = start, own = !!you;
    // a picked option is named to the server by its place among the suggestions; only when it is the answer it says it is
    const at = pickOf(you, picked, from);
    const t0 = Date.now();
    inRead.current = true;
    if (!own) following.current = true;
    setTurn({ you, picked, folded: !own, patches: 0, off: false, said: '', asked: null, from, task: start.task, thought: '', secs: null, note: '' });
    // what the thread says Studio is doing: the latest event's words, a piece's name held long enough to be read, and after a long wait that it is long
    let namedAt = 0, pending = 0, lastThought = '', choosing = false;
    const say = (task: string, hold = false) => {
      clearTimeout(pending);
      const wait = hold ? Math.max(0, namedAt + NAME_MS - Date.now()) : 0;
      const set = () => { if (hold) namedAt = Date.now(); setTurn((t) => t && { ...t, task }); };
      if (wait) pending = window.setTimeout(set, wait); else set();
    };
    const spoke = () => { clearTimeout(pending); return Math.max(1, Math.round((Date.now() - t0) / 1000)); };
    // a run joined in the middle may be past its question: the brief the server has then has the run's patches already, and applying them again would write them twice
    const saved = () => { const m = qc.getQueryData<Message[]>(keys.messages(slug))?.at(-1); return !own && m?.role === 'STUDIO' && m.suggestions.length > 0; };
    setPreview(at >= 0 && from ? { id: from.id, i: picked! } : null);   // a pick keeps its preview until its patches land; typed words never have one
    const fold = own ? window.setTimeout(() => setTurn((t) => t && { ...t, folded: true }), 160) : 0;   // the pick shows, then steps back
    const site = latest.current.kind === 'SITE';
    let brief: Brief | SiteBrief | null = qc.getQueryData<{ data: Brief | SiteBrief }>(keys.brief(slug))?.data ?? null;
    let ok = true, unsaved = false, seen = 0, why: unknown, said = '';
    try {
      for (let r = await stream.next(); !r.done; r = await stream.next()) {
        const e = r.value;
        if (e.type === 'brief.patch') {
          const want = at >= 0 ? from?.effects[picked!]?.[seen++] : undefined, patch = patchOfEvent(e);
          const off = !want || !patch || !samePatch(patch, want);   // the previewed answer's patches come first, as written
          setTurn((t) => t && { ...t, patches: t.patches + 1, off: t.off || off });
          if (patch && !choosing) say(taskOf(patch), true);   // the patches of a reply land in a burst after its `ask` was written: they do not take "Choosing the next question" back
          const note = typeof e.note === 'string' ? e.note.trim() : '';
          if (note && note.length <= NOTE_MAX) setTurn((t) => t && { ...t, note });   // one that runs long is not Cinder's kind of line: the page's own fact is said
          if (brief && !(!own && e.saved) && !saved()) { const next = applied(brief, e, site); if (next !== brief) setLive((brief = next)); }
        } else if (e.type === 'interview.thinking') { if (e.text.trim()) { lastThought = e.text.trim(); say(lastThought); setTurn((t) => t && { ...t, thought: lastThought }); } }
        else if (e.type === 'interview.writing') { if (e.path === 'ask') choosing = true; say(writingTask(e), true); }   // the piece Studio is writing, before it lands: only the thought line's words change
        else if (e.type === 'question.delta') { const secs = spoke(); setTurn((t) => t && { ...t, folded: true, said: t.said + e.text, secs: t.secs ?? secs }); }
        else if (e.type === 'question.done') {
          const secs = spoke();
          // with its pieces the question is `text` and what streamed was said before it; without, what streamed is the question
          setTurn((t) => t && { ...t, folded: true, secs: t.secs ?? secs, asked: lineOf({ id: e.id, text: e.text ?? t.said, lead: e.lead, details: e.details, suggestions: e.suggestions, label: e.label, about: e.about }) });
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
    following.current = false;
    inRead.current = false;
    clearTimeout(fold);
    clearTimeout(pending);
    // a stream cut under the page is no failure while the server's run goes on: its toast waits for the project to be read again
    const dropped = !ok && own && why instanceof StreamDropped;
    if (!ok && own && !dropped) toast.error(unsaved ? BRIEF_UNSAVED : said || actionFailed(why, INTERVIEW_READ_FAILED));   // unsaved: what was shown live is taken back when the brief is read again below
    await Promise.all([keys.messages(slug), keys.brief(slug), keys.project(slug)].map((k) => qc.invalidateQueries({ queryKey: k })));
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

  /** The page's own answer: sent to Studio, and read as it comes. */
  const run = async (text: string, picked?: number) => {
    if (following.current) {   // Studio is reading another run here, which the server would refuse this for (409): say so without disturbing what is shown
      toast.error(STUDIO_BUSY);
      return false;
    }
    const from = latest.current.last, at = pickOf(text, picked, from);
    return read(sendAnswer(slug, text, at >= 0 && from ? { pick: { message: from.id, option: at } } : {}), { you: text, picked, from, task: 'Reading your answer' });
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
    if (last?.role === 'STUDIO' && last.suggestions.length > 0) {
      setSpent(true);   // the question is on the page and answerable: what the project says of Studio reading is the tail of that run
      await drain(followInterview(slug, ctl.signal));
      return;
    }
    await read(followInterview(slug, ctl.signal), { you: '', from: null, task: latest.current.waitTask });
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
  // what the answer being pointed at would do: its patches, less the ones a pick's turn has already brought (they are in `live`); none once another question is waiting
  const ghost: BriefPatch[] | null = preview && waiting?.id === preview.id && !turn?.off ? (waiting.effects[preview.i]?.slice(turn?.patches ?? 0) ?? null) : null;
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
    /** The answer being pointed at or picked (its question's id, and its place in `options`), and how it is set. */
    preview,
    setPreview,
    /** What that answer would do to the brief, to show before it is picked: nothing for typed words, for an answer with no effects written yet, or once its patches are in. */
    ghost: ghost?.length ? ghost : null,
    /** The question being answered or waiting: words for "after this one" wait until it changes. */
    asking: waiting?.options.length ? waiting.id : null,
    answering,
    /** The person's answer to Studio, after any turn under way. Resolves true when Studio read it. */
    ask: (text: string, picked?: number) => queue(() => run(text, picked)),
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
  };
}

export type InterviewHost = ReturnType<typeof useInterviewHost>;
export const InterviewContext = createContext<InterviewHost | null>(null);
export function useInterview(): InterviewHost {
  const iv = useContext(InterviewContext);
  if (!iv) throw new Error('useInterview is for components inside <WorkspaceFrame>');
  return iv;
}

/** How many answers are listed rather than folded while the plan is made, and the stages that is. */
const LISTED = 3;
const PLANNING: string[] = ['SPECCING', 'SPEC_READY', 'SPEC_FAILED'];

/** The interview's part of the thread. */
export function Interview({ project: p, setView }: { project: Project | undefined; setView: (v: View) => void }) {
  const { slug, thread, turn: t, open, answering, ask, setPreview, read, thought, away, waitTask } = useInterview();
  const approve = useApproveBrief(slug);
  // what the interview left undecided goes to the plan with the approval: the card says how much (the Brief's own read: no request of its own)
  const card = p?.status === 'DRAFTING' && p.briefReady, site = p?.kind === 'SITE';
  const appBrief = useBrief(slug, undefined, !!card && !site), siteBrief = useSiteBrief(slug, undefined, !!card && site);
  const left = (site ? siteBrief : appBrief).data?.data.openQuestions.length;   // undefined until it is read: the card claims neither
  const [readyAtFirst, setReadyAtFirst] = useState<boolean | null>(null);   // the card rises in only when it arrives while you are here
  if (p && readyAtFirst === null) setReadyAtFirst(p.briefReady);
  useAnswerKeys(open?.options.length ?? 0, (i) => { if (open) void ask(open.options[i], i); }, !!open);

  // the answer joins the fold as soon as the question steps back (unless the transcript has it already)
  const answered = t?.folded && t.you && t.from && thread.last?.id === t.from.id ? [...thread.answered, { q: shortOf(t.from), a: t.you }] : thread.answered;
  const line = t ? (t.folded ? t.asked : t.from) : thread.last;
  const streaming = !!t?.folded && !t.asked;
  // a run goes on that this page has not joined, and it shows a question: the question is held (locked) while the page finds out whether that run has asked it yet, and is not replaced by the thought line to come back
  const probing = away && !t && !!thread.last?.options.length;

  if (read) {   // the conversation is not there yet, or could not be read: the thread says so (the person's own words are in the composer, untouched)
    return read.error
      ? <Notice kind="danger" action={{ label: 'Try again', onClick: read.retry, busy: read.fetching }}>{loadFailed(read.error, 'The conversation')}</Notice>
      : <Waiting label="Loading the conversation" />;
  }
  return (
    <>
      {answered.length > 0
        ? !p?.briefApproved || (PLANNING.includes(p.status) && answered.length <= LISTED)
          // while the plan is made and waits for its approval, a few answers are listed as site-plan.html lists them (each opens the Brief); more, and every later stage, fold into one line
          // and while the interview goes on every answer stays in sight, with what was asked: what a person said is never put away while they are still saying it
          ? <>{thread.first && <YouMsg text={thread.first} />}<div className="flex flex-col">{answered.map((x, i) => <Answered key={i} full q={x.q} a={x.a} onClick={p?.briefApproved ? () => setView('brief') : undefined} />)}</div></>
          : <AnsweredFold full items={answered}>{thread.first && <YouMsg text={thread.first} />}</AnsweredFold>
        : thread.first && <YouMsg text={thread.first} />}
      {t?.folded && !t.from && t.you && <YouMsg text={t.you} />}
      {streaming || (away && !t && !probing)
        // Studio is reading: what it is doing, in words that change only when it does something; then what it says before the question, as it is said
        ? (
          <div className="k-turn">
            {(!t?.said || (t.thought && t.you)) && <StudioLine tight think={{ state: t?.said ? 'done' : 'live', task: t ? t.task : waitTask, secs: t?.secs ?? 1, sum: t?.thought || undefined }} />}
            {t?.said && <div className="k-lead">{t.said.split('\n').map((l, i, all) => <StudioLine key={i} text={l} streaming={i === all.length - 1} />)}</div>}
          </div>
        )
        : line && !p?.briefApproved && (answering && line.options.length
          ? (
            <div className="k-turn" key={line.id}>
              {thought?.id === line.id && <StudioLine tight think={{ state: 'done', task: '', secs: thought.secs, sum: thought.sum }} />}
              {(line.preface || line.lead.length > 0) && <div className="k-lead">{[line.preface, ...line.lead].filter(Boolean).map((l, i) => <StudioLine key={i} text={l} />)}</div>}
              <Question className="s-ask" title={line.text} options={line.options.map((o, i) => ({ t: o, d: line.details[i] ?? undefined, quiet: isDecide(o) }))} onPick={(i) => void ask(line.options[i], i)} onPreview={(i) => setPreview(i === null ? null : { id: line.id, i })} locked={(!!t && !t.asked) || probing} picked={t && !t.asked ? (t.picked ?? null) : null} enter={line === t?.asked} />
            </div>
          )
          : <StudioLine key={line.id} text={line.text} />)}
      {p?.briefApproved ? (
        <ApprovalCard kind="brief" state="done" title="The brief is ready to plan" facts={null} done={{ rest: <>version <span className="k-num">{p.briefVersion}</span></> }} onApprove={() => {}} onOpen={() => setView('brief')} />
      ) : p?.status === 'DRAFTING' && p.briefReady && (
        <ApprovalCard
          kind="brief" state={approve.isPending || approve.isSuccess ? 'busy' : 'open'} enter={readyAtFirst === false}
          title="The brief is ready to plan"
          facts={<><span className="k-num">{p.coverage}%</span> covered · {left === undefined ? null : left > 0 ? <><span className="k-num">{left}</span> {left === 1 ? 'question' : 'questions'} still open · </> : 'nothing blocking · '}version <span className="k-num">{p.briefVersion}</span></>}
          onApprove={() => approve.mutate(undefined, { onSuccess: () => setView('plan'), onError: (e) => toast.error(approveFailed(e)) })}
          onSecondary={() => document.querySelector<HTMLTextAreaElement>('.k-composer__input')?.focus()}
        />
      )}
    </>
  );
}
