'use client';

/**
 * An app's interview in plan mode, as the conversation hosts it (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C4). Studio asks
 * first, then plans, as Claude Code does: it reads the person's description, writes what it understood (the app, its parts, its people) and asks a round of at
 * most four questions, each with its own pick already chosen (none when the description says it all: then it writes the whole plan at once). The answers are
 * read as the whole plan is written; then it finishes, or asks one short follow-up round (`MAX_ROUNDS`: two at most), whose answers always finish it.
 *
 * A website from the interview is asked the same way since 2026-11-26 (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md): the same
 * events, forms, rounds and routes, over its own Brief (its patches applied with `applySitePatch`). What it understood first is the site, who it is for and
 * the one thing a visitor should do, and the pages the description names; its round may hold Studio's own typed questions too (the facts a site needs: the
 * forms' email, prefilled with the account's, an address, opening hours). A website read from its address has no interview: it keeps the per-turn host
 * (interview.tsx `useTurnsHost`, its request and its approval card). `planMode` says which a project is, and `useInterviewHost` there picks by it.
 *
 * Studio's reads run in the background (a new project's, the answers', Try again): the project says `thinking`, and the page follows the run's events
 * (`followInterview`, from its start, then live), so the read-back types in, each thing Studio notes is a line, the brief and the canvas change as it writes
 * (`live`), and the questions arrive one by one. A run settles when its round (`questions`) or its end (`interview.done`) is saved: the page reads the
 * conversation again and the card or the approval takes the run's place. Patches are saved once, at that moment, so a page that joins a run part way applies
 * what it is told on the brief as it was read before it, and a run whose delivery the conversation already holds is not shown again.
 *
 * The person's words, by where the interview stands (`say`): while the round waits they go into it (the open tab's Other box, or the note on Review); once
 * the interview is done (or is an older one whose brief can be approved) they are a change to the brief, kept in the conversation with Studio's reply (a run of
 * this page's own, `POST :slug/messages`); while it is stalled (or is an older one to wrap up) they are more of the description, and Studio reads again. While
 * Studio reads they wait, and are routed when it is done. Words written into the brief itself (BriefDoc's sentences, words pointed at a piece while nothing is a
 * change yet) are a silent edit (`edit`), queued behind a read so they are never refused for it.
 *
 * What the page shows comes from the conversation's forms (`readBatch`): the description, an older interview's questions and answers, each round and its
 * answers (the latest round is the one that may wait), the end, and the changes asked for after it. The card's draft is kept in this browser (`studio-batch-<questions message id>`) until it is sent.
 *
 * The host also has everything the Brief view and the canvas read of the per-turn host (`live`, `reading`, a `turn` whose `choosing` starts with the first
 * patch and whose `asked` is set once the run delivers, `edit`, and `open`, `ghost`, `preview` and `asking` always null: a round has no previews), so they work
 * unchanged. This file imports interview.tsx's types only: the two never load each other.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BRIEF_UNSAVED, FORM_LIMITS, INTERVIEW_READ_FAILED, MAX_QUESTIONS, NOTE_MAX, answersText, applyPatch, applySitePatch, formOf, interviewStateOf, patchOfEvent, roundsOf,
  type AnswersBody, type BatchAnswer, type BatchQuestion, type Brief, type InterviewEvent, type InterviewState, type SiteBrief, type Target,
} from 'studio-shared';
import { toast } from '@/components/kiln/toast';
import type { Message, Project } from '@/lib/mock/studio/schemas';
import { StreamDropped, StudioError, followInterview, keys, sendAnswer, sendAnswers, useMessages, useRetryInterview } from '@/lib/studio/api';
import { STUDIO_BUSY, actionFailed, isBusy } from '@/lib/studio/failure';
import { readOf, type Read } from '@/lib/studio/reads';
import { composerMode } from '@/lib/studio/views';
import type { InterviewHost, Made, Turn } from './interview';
import { readThread, taskOf, writingTask, type Line } from './line';
import { readEdit, type EditOutcome } from './read-edit';

/**
 * Whether a project's interview is in plan mode, this host's: an app's, and a website's from the interview (since 2026-11-26). A website read from its address
 * (`source`) has no interview: its thread is its request and its approval card (the per-turn host, interview.tsx), and its Brief view keeps the brief beside
 * the flow map. Not yet known (the project not read): no.
 */
export const planMode = (p: Pick<Project, 'kind' | 'source'> | null | undefined): boolean => !!p && (p.kind === 'APP' || (p.kind === 'SITE' && !p.source));

/* ---------------------------------------------------------------- the round and its answers */

/**
 * A round: its questions message (`id`), which round it is (`batch`: 1, or 2 for the follow-up a first round's answers can open), Studio's read-back before it
 * (`recap`) and its questions, each with Studio's pick.
 */
export type Round = { id: string; batch: number; recap: string; questions: BatchQuestion[] };
/** A question's answer as the card keeps it: the answers picked (by label), the number set, the person's own words. A question with none keeps Studio's pick. */
export type DraftAnswer = { selected: string[]; value?: number; other: string };
/** The card as the person left it: the open tab (the questions' count is Review), each question's answer, the note. */
export type BatchDraft = { tab: number; answers: Record<string, DraftAnswer>; note: string };
export const EMPTY_DRAFT: BatchDraft = { tab: 0, answers: {}, note: '' };

const labelsOf = (q: BatchQuestion) => q.suggestions.map((s) => s.label);
/** A question answered with one of its answers (a choice, a yes or no, a stop on a scale): the person's own words take its place. */
const single = (q: BatchQuestion) => q.control.kind !== 'multi';
const sorted = (xs: number[]) => [...xs].sort((x, y) => x - y);
const sameList = (a: number[], b: number[]) => { const x = sorted(a), y = sorted(b); return x.length === y.length && x.every((v, i) => v === y[i]); };

/** Studio's own pick on the question, as the card's control shows it: the answer it picked (by its place), the ones it ticked, or its number. */
function studioOn(q: BatchQuestion): { option?: number; options?: number[]; value?: number } {
  const c = q.control;
  if (c.kind === 'multi') return { options: c.on };
  if (c.kind === 'scale') return { option: c.at };
  if (c.kind === 'number') return { value: c.value };
  return q.pick !== null ? { option: q.pick } : {};
}

/** Whether an answer says exactly what Studio picked, with no words of the person's own: then the question keeps Studio's pick, and the card says so. */
function isStudios(q: BatchQuestion, a: DraftAnswer): boolean {
  if (a.other.trim()) return false;
  const labels = labelsOf(q), on = a.selected.map((s) => labels.indexOf(s)), s = studioOn(q);
  if (q.control.kind === 'number') return !on.length && (a.value === undefined || a.value === s.value);
  if (q.control.kind === 'multi') return on.every((i) => i >= 0) && sameList(on, s.options ?? []);
  return a.value === undefined && (!on.length || (on.length === 1 && on[0] === s.option));   // nothing picked and no words: nothing of their own, so Studio's
}

/** The draft with `q`'s answer set: one that says only what Studio picked is no answer (the question keeps Studio's pick, and its tab says so). */
export function withAnswer(d: BatchDraft, q: BatchQuestion, a: DraftAnswer): BatchDraft {
  const answers = { ...d.answers };
  if (isStudios(q, a)) delete answers[q.id]; else answers[q.id] = a;
  return { ...d, answers };
}

/** `q`'s answer with the person's own words in its Other box: on a question with one answer they replace the pick; on a pick-several they go beside the ticks (Studio's, until the person changes them). */
export function withOther(q: BatchQuestion, a: DraftAnswer | undefined, other: string): DraftAnswer {
  if (single(q)) return other.trim() ? { selected: [], other } : { selected: a?.selected ?? [], ...(a?.value !== undefined ? { value: a.value } : {}), other };
  const labels = labelsOf(q);
  return { selected: a?.selected ?? (studioOn(q).options ?? []).map((i) => labels[i]).filter(Boolean), other };
}

/** What the card's control shows chosen, by the question's own answers (places in its suggestions): the person's answer, else Studio's pick. Null when the person's own words are the answer. */
export function shownOn(q: BatchQuestion, a: DraftAnswer | undefined): { option?: number; options?: number[]; value?: number } | null {
  if (!a) return studioOn(q);
  const labels = labelsOf(q), on = a.selected.map((s) => labels.indexOf(s)).filter((i) => i >= 0);
  if (q.control.kind === 'multi') return { options: on };
  if (q.control.kind === 'number') return a.value !== undefined ? { value: a.value } : a.other.trim() ? null : studioOn(q);
  return on.length ? { option: on[0] } : a.other.trim() ? null : studioOn(q);
}

/**
 * The answers as they are sent: only the questions the person answered (a question left out keeps Studio's pick), each as they left it, and the note. "Let
 * Studio decide" sends none of them (`decide`): Studio keeps its pick on every question; the note, which answers none, still goes.
 */
export function bodyOf(round: Round, d: BatchDraft, decide = false): AnswersBody {
  const answers = decide ? [] : round.questions.flatMap((q) => {
    const a = d.answers[q.id];
    return a ? [{ id: q.id, selected: a.selected, ...(a.value !== undefined ? { value: a.value } : {}), other: a.other.trim().slice(0, FORM_LIMITS.otherChars) }] : [];
  });
  return { questionsId: round.id, answers: answers.slice(0, MAX_QUESTIONS), note: d.note.trim().slice(0, FORM_LIMITS.noteChars) };
}

const draftKey = (id: string) => `studio-batch-${id}`;
/** A draft as this browser kept it, read with care: storage can hold anything (an older shape, another tab's write half done). */
function loadDraft(id: string): BatchDraft {
  try {
    const raw = JSON.parse(localStorage.getItem(draftKey(id)) ?? 'null') as Partial<BatchDraft> | null;
    if (!raw || typeof raw !== 'object') return EMPTY_DRAFT;
    const answers: Record<string, DraftAnswer> = {};
    for (const [k, v] of Object.entries(raw.answers && typeof raw.answers === 'object' ? raw.answers : {})) {
      const a = v as Partial<DraftAnswer> | null;
      if (!a || !Array.isArray(a.selected) || typeof a.other !== 'string') continue;
      answers[k] = { selected: a.selected.filter((s): s is string => typeof s === 'string'), ...(typeof a.value === 'number' && Number.isFinite(a.value) ? { value: a.value } : {}), other: a.other };
    }
    return { tab: typeof raw.tab === 'number' && raw.tab >= 0 ? Math.floor(raw.tab) : 0, answers, note: typeof raw.note === 'string' ? raw.note : '' };
  } catch { return EMPTY_DRAFT; }
}
const keepDraft = (id: string, d: BatchDraft) => { try { localStorage.setItem(draftKey(id), JSON.stringify(d)); } catch { /* storage is off: the draft lives as long as the page */ } };
const forgetDraft = (id: string) => { try { localStorage.removeItem(draftKey(id)); } catch { /* nothing kept */ } };

/* ---------------------------------------------------------------- the conversation, read */

export type DoneForm = { id: string; summary: string; decided: string[]; ready: boolean };
/** What the thread lists, in the conversation's order. The round waiting for its answers and the interview's end are not in it: the thread draws them by its state. */
export type BatchItem =
  | { kind: 'idea'; id: string; text: string }
  | { kind: 'legacy'; id: string; items: { q: string; a: string }[] }
  | { kind: 'you'; id: string; text: string }
  | { kind: 'studio'; id: string; text: string }
  | { kind: 'answered'; id: string; round: Round; answers: BatchAnswer[]; note: string };

/**
 * The conversation of an app's interview, by its forms. The first words of the person's are the description. An older interview (one question a turn, from
 * before plan mode) is its Studio messages with no form before any form: its questions and answers are one fold where they were. Words of the person's with no
 * form are more of the description (sent while the interview was stalled), or, after the end, the changes they asked for, each with Studio's reply after it. A
 * round with its answers is listed where the answers were sent; the round still waiting for them is `round` (the latest, while it has none); every round asked is `rounds`, in order; the end is `done` (the first: there is one).
 */
export function readBatch(ms: Message[]): { items: BatchItem[]; description: string | null; round: Round | null; rounds: Round[]; done: DoneForm | null } {
  const forms = ms.map((m) => formOf(m));
  // each round's number is its place among the rounds (studio-shared `roundsOf`), whatever an older form says
  const numbers = new Map(roundsOf(ms).map((r) => [ms[r.at].id, r.batch] as const));
  const first = forms.findIndex(Boolean);
  const pre = first < 0 ? ms : ms.slice(0, first);
  const old = pre.some((m) => m.role === 'STUDIO');   // Studio asked without forms: an older interview
  const items: BatchItem[] = [];
  const rounds = new Map<string, Round>();
  let description: string | null = null, round: Round | null = null, done: DoneForm | null = null, folded = false;
  ms.forEach((m, i) => {
    const f = forms[i];
    if (old && i < pre.length && !(description === null && m.role === 'PERSON')) {   // the older interview's turns: one fold, where its first question was
      if (!folded) { folded = true; items.push({ kind: 'legacy', id: m.id, items: readThread(pre).answered.map(({ q, a }) => ({ q, a })) }); }
      return;
    }
    if (!f) {
      if (m.role === 'PERSON' && description === null) { description = m.text; items.push({ kind: 'idea', id: m.id, text: m.text }); }
      else if (m.role === 'PERSON') items.push({ kind: 'you', id: m.id, text: m.text });
      else if (m.role === 'STUDIO') items.push({ kind: 'studio', id: m.id, text: m.text });
      return;
    }
    if (f.kind === 'questions') {
      round = { id: m.id, batch: numbers.get(m.id) ?? f.batch, recap: f.recap, questions: f.questions };
      rounds.set(m.id, round);
    } else if (f.kind === 'answers') {
      const r = rounds.get(f.questionsId);
      if (r) items.push({ kind: 'answered', id: m.id, round: r, answers: f.answers, note: f.note });
      if (round && round.id === f.questionsId) round = null;   // answered: no longer waiting
    } else if (f.kind === 'done' && !done) done = { id: m.id, summary: f.summary, decided: f.decided, ready: f.ready };
  });
  return { items, description, round: done ? null : round, rounds: [...rounds.values()], done };
}

/* ---------------------------------------------------------------- a run of Studio's, read here */

export type NotedLine = { key: string; kind: string; name: string };
export type ArrivingQuestion = { index: number; header: string; text: string };

/** A run of Studio's that this page reads: one it follows (a read in the background), or one of its own (a change, words sent while stalled). */
export type ReadRun = {
  /** `read`: the description (a new project's, Try again, words added while stalled); `answers`: the round's answers; `change`: a change asked for once the interview is done. */
  kind: 'read' | 'answers' | 'change';
  /** The person's words that started it; '' for a run this page follows (its words are in the conversation already). */
  you: string;
  /** What they pointed at: the change is made to that piece. */
  target: Target | null;
  /** Studio's read-back, as it is written. */
  said: string;
  /** What Studio is doing right now, in a few words (the thought line). */
  task: string;
  /** Its last thought, in its own words. */
  thought: string;
  thoughts: number;
  /** What it noted, a plain line each, in order ("People: Front desk, Physio"). */
  noted: NotedLine[];
  /** The questions of the round as they are written; a round that is sent back takes them away. */
  arriving: ArrivingQuestion[];
  patches: number;
  /** What Studio says it wrote down last, in a few words (Cinder's to say), '' for none. */
  note: string;
  /** It has started writing the brief (or the round, or the end): what it thinks about is over, and the canvas plays what it writes. */
  choosing: boolean;
  /** How long it read before it said anything, in seconds; null until it does. */
  secs: number | null;
  /** What it came for is saved: the round's or the end's message id ('' for a change, which ends with Studio's reply); null until then. */
  delivered: string | null;
  /** How many messages the conversation had when it began: the person's words (`you`) and Studio's reply to them are among the ones after (`ownWordsOf`). */
  base: number;
};

/**
 * Where the conversation is with the words of a run of the page's own, by the messages since it began: not in it yet (`sent`), in it (`kept`), or answered by
 * a reply of Studio's (`replied`: a change asked for once the interview is done is made then, though the page reads the brief and the project again before
 * its run ends here). Null for a run with no words of the person's (one this page follows).
 */
export function ownWordsOf(ms: Message[] | undefined, run: Pick<ReadRun, 'you' | 'base'> | null): 'sent' | 'kept' | 'replied' | null {
  if (!run?.you) return null;
  const after = (ms ?? []).slice(run.base), words = run.you.trim();
  const at = after.map((m) => m.role === 'PERSON' && !formOf(m) && m.text.trim() === words).lastIndexOf(true);
  if (at < 0) return 'sent';
  return after.slice(at + 1).some((m) => m.role === 'STUDIO' && !formOf(m)) ? 'replied' : 'kept';
}

/** A line Studio noted, as a row: "People: Front desk, Physio" is its kind and its name; a line with neither ("Named it Harbour") is a name. */
let notedSeq = 0;
function notedOf(text: string): NotedLine {
  const m = text.match(/^([^:—]{1,24}?)(?::| —)\s+(.+)$/);
  return { key: `n${++notedSeq}`, kind: m ? m[1].trim() : '', name: (m ? m[2] : text).trim() };
}

/**
 * A streamed patch applied to the brief, an app's or (`site`) a website's; one that does not apply leaves it as it is (the server's copy comes when the run
 * ends). interview.tsx `applied`, kept here: this file loads none of that one's code.
 */
function appliedTo(brief: Brief | SiteBrief, e: Parameters<typeof patchOfEvent>[0], site: boolean): Brief | SiteBrief {
  const patch = patchOfEvent(e);
  if (!patch) return brief;
  try { return site ? applySitePatch(brief as SiteBrief, patch) : applyPatch(brief as Brief, patch); } catch { return brief; }
}

/** A piece's name stays this long on the thought line, so a burst of patches does not flicker through it. */
const NAME_MS = 600;

/**
 * A run read to its end even when its stream is cut under the page (a proxy, a laptop that slept): the page's own, or one it follows. The server's run goes on,
 * and its own stream (`followInterview`) says everything from the start, so it is read on from where this one stopped (as interview.tsx's own `resumed` does):
 * nothing already read comes again, so the round's questions arriving in the box are not taken away and written in again. When that stream has nothing more,
 * cannot be had, or is another run, the cut is the run's. `signal`: the page left, and nothing is followed again.
 */
async function* resumed(slug: string, own: AsyncGenerator<InterviewEvent>, signal?: AbortSignal): AsyncGenerator<InterviewEvent> {
  const had: string[] = [];
  try {
    for await (const e of own) { had.push(JSON.stringify(e)); yield e; }
    return;
  } catch (e) {
    if (!(e instanceof StreamDropped)) throw e;
  }
  for (let tries = 0; ; tries++) {
    if (signal?.aborted) throw new StreamDropped();
    const before = had.length;
    let at = 0, over = false, other = false;
    try {
      for await (const e of followInterview(slug, signal)) {
        const said = JSON.stringify(e);
        if (at < had.length) { if (said !== had[at]) { other = true; break; } }
        else { had.push(said); yield e; }
        at++;
      }
      over = true;
    } catch { /* it could not be opened, or was cut too: tried again below */ }
    if (other || (over && had.length === before)) throw new StreamDropped();
    if (over) return;
    if (tries >= 2) throw new StreamDropped();
    await new Promise((r) => setTimeout(r, 700 * (tries + 1)));
  }
}

/** What a run's tail says once what it came for is saved (its usage, its exit): nothing for the page. A drop there is no failure. */
async function drain(stream: AsyncGenerator<InterviewEvent>) {
  try { for (let r = await stream.next(); !r.done; r = await stream.next()) { /* the tail */ } } catch { /* saved already */ }
}

/* ---------------------------------------------------------------- the host */

/** What the composer says while the round waits, by where its words go. */
const OTHER_HERE = (header: string) => `Type your own answer to “${header}”`;
const NOTE_HERE = 'Anything else Studio should know?';
const READS_NEXT = 'Add more. Studio reads it next';
const TRIES_AGAIN = 'Add more, then Studio tries again';
/** Why an interview stalled, when the server no longer knows (it keeps the reason in memory: a restart forgets it). */
export const STALLED = 'Studio stopped before the plan was finished. Nothing you wrote is lost: press Try again to carry on.';
const CHANGE_FAILED = 'Studio couldn’t make that change.';
const ANSWERS_FAILED = 'Studio couldn’t take those answers.';
const RETRY_FAILED = 'Studio couldn’t start again.';

const NO_MADE: Made[] = [];
const NO_PIECES: Record<string, number> = {};
const noop = () => {};

/** Everything the thread draws of an app's interview, and what the composer and the card do with it. */
export type BatchState = {
  slug: string;
  /** Where it stands: reading (the description, or words added), asking (the round waits), working (the answers are read), done, stalled, or an older one (legacy). */
  state: InterviewState;
  /** Words sent now are a change to the brief: the interview is done, or is an older one whose brief can be approved. */
  takesChanges: boolean;
  /** The conversation, listed (`readBatch`), and its parts. */
  items: BatchItem[];
  description: string | null;
  /** The round waiting for its answers. */
  round: Round | null;
  /** Every round asked, in order (the first, and the follow-up when there is one), and those answered, with their answers (the thread lists them, and Review lists the first's beside the follow-up's). */
  rounds: Round[];
  answered: Extract<BatchItem, { kind: 'answered' }>[];
  done: DoneForm | null;
  /** A run read here: followed, or the page's own. */
  run: ReadRun | null;
  /**
   * Where the conversation is with the words of the page's own run (`ownWordsOf`): the thread draws them with the run (with what they pointed at) and leaves
   * the conversation's copy out until the run ends; once Studio has replied to a change, the change is over for the thread.
   */
  ownWords: 'sent' | 'kept' | 'replied' | null;
  /** Studio reads a run this page has not joined (yet): the thread says it reads. */
  away: boolean;
  waitTask: string;
  /** Words sent while Studio reads: they wait, in sight, and are routed when it is done. */
  waiting: string[];
  /** The card as the person left it, kept in this browser. */
  draft: BatchDraft;
  setDraft: (f: (d: BatchDraft) => BatchDraft) => void;
  /** The composer's words while the interview waits on them; null: the frame's own ("Tell me what to change"). */
  placeholder: string | null;
  /** The person's words, sent where the interview takes them (see the header). Resolves whether they went. */
  say: (text: string, target?: Target) => Promise<boolean>;
  /** The round's answers. Resolves whether Studio took them. */
  send: (body: AnswersBody) => Promise<boolean>;
  sending: boolean;
  /** Try again (a stalled read), or Finish the brief (an older interview). */
  retry: () => Promise<boolean>;
  retrying: boolean;
  /** Why the interview stalled, in the server's words or ours; an older one's last failure. Null otherwise. */
  error: string | null;
  /** The person may answer now (the project is drafting). */
  answering: boolean;
  /** The conversation while it is not there (loading, or why not). */
  read: Read | null;
  // what the Brief view and the canvas read of the per-turn host (`live`: an app's Brief, or a website's)
  live: Brief | SiteBrief | null;
  reading: boolean;
  turn: Turn | null;
  edit: (text: string, target?: Target) => Promise<EditOutcome>;
  open: null;
  ghost: null;
  preview: null;
  asking: null;
};

/**
 * A change asked for once the interview is done is being made: the page's own change run, which Studio has not replied to yet (`ownWords`). Approve waits for it
 * wherever it is offered, by this one rule: the canvas head's Approve is held (`approveHold`), the composer says no "⌘↵ to approve", and ⌘K
 * lists no Approve (the server would refuse it while Studio reads the change). In a done interview (the only place the card is drawn) a change is the only run.
 */
export const changeUnderWay = (b: Pick<BatchState, 'run' | 'ownWords'> | null | undefined): boolean => b?.run?.kind === 'change' && b.ownWords !== 'replied';

/**
 * Why Approve and build waits on a brief that is ready (the canvas head's button, its ⌘↵, the composer's hint), in the words its tooltip says; null: it can be
 * pressed. The server refuses an approval while Studio reads or asks (409), so the page never offers one then: a round waits for its answers, Studio is writing
 * (the description, the answers, a stalled read not tried again), a change asked for is being made, or a new look is being made (`lookAgain`).
 */
export function approveHold(b: Pick<BatchState, 'state' | 'run' | 'ownWords' | 'away'> | null | undefined, lookAgain: boolean): string | null {
  if (b?.state === 'asking') return 'Answer the questions first';
  if (b && (b.state === 'reading' || b.state === 'working' || (b.run && b.run.kind !== 'change') || b.away)) return 'Studio is still writing';
  if (b?.state === 'stalled') return 'Press Try again in the chat first';
  if (changeUnderWay(b)) return 'Studio is still making your change';
  if (lookAgain) return 'Approve when the new look is ready';
  return null;
}

/**
 * The host of an interview in plan mode, an app's or a website's from the interview (the frame, once, through `useInterviewHost`). Inert for a website read
 * from its address or a project not read yet (`p` undefined: `planMode`): its effects wait for one. `giveBack`: words the page could not keep go back to the
 * composer, with what they pointed at.
 */
export function useBatchHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void): InterviewHost {
  const qc = useQueryClient();
  const messagesRead = useMessages(slug);
  const { data: messages } = messagesRead;
  const on = planMode(p);
  const thinking = on && !!p?.thinking;
  const [run, setRun] = useState<ReadRun | null>(null);
  const [live, setLive] = useState<Brief | SiteBrief | null>(null);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [spot, setSpot] = useState<Made | null>(null);
  const retryRun = useRetryInterview(slug);

  const read = useMemo(() => readBatch(on ? messages ?? [] : []), [on, messages]);
  const thread = useMemo(() => readThread(on ? messages ?? [] : []), [on, messages]);
  const said = on && messages ? interviewStateOf(messages, thinking) : null;
  // What the conversation holds is the newest word on a round that waits and on an end (the project is read on its own clock), unless Studio is reading: the
  // answers just sent are the project's to say first. A run read here says it is reading. Else the project's word, else the conversation's.
  const state: InterviewState = run && run.kind !== 'change' ? (run.kind === 'answers' ? 'working' : 'reading')
    : said === 'done' || (said === 'asking' && !thinking) ? said
    : p?.interview ?? said ?? 'reading';
  const takesChanges = state === 'done' || (state === 'legacy' && !!p?.briefReady);
  const round = state === 'asking' ? read.round : null;
  const away = thinking && !run;
  const answering = !!p && on && composerMode(p) === 'answer';

  // the card's draft: this browser's, for this round (a new round starts clean); kept as it changes
  const [kept, setKept] = useState<{ id: string | null; draft: BatchDraft }>({ id: null, draft: EMPTY_DRAFT });
  const roundId = read.round?.id ?? null;
  if (roundId !== kept.id) setKept({ id: roundId, draft: roundId ? loadDraft(roundId) : EMPTY_DRAFT });
  useEffect(() => { if (kept.id) keepDraft(kept.id, kept.draft); }, [kept]);
  const setDraft = (f: (d: BatchDraft) => BatchDraft) => setKept((k) => (k.id ? { id: k.id, draft: f(k.draft) } : k));

  /** As of now, for what runs after an await (the render that holds it may be gone). */
  const now = useRef({ state, takesChanges, round, thinking, run, p });
  useEffect(() => { now.current = { state, takesChanges, round, thinking, run, p }; });

  // One own job at a time (a change, words added while stalled, an edit), in the order asked; each starts once Studio is not reading (`calm`): a run under way
  // would make the server refuse it (409). What waits for calm is let go when the page sees it.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = <T,>(job: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(job);
    chain.current = next.catch(() => undefined);
    return next;
  };
  const calmNow = !thinking && !run && !sending;
  const calmRef = useRef(calmNow);
  const waiters = useRef<(() => void)[]>([]);
  const calm = () => new Promise<void>((done) => { if (calmRef.current) done(); else waiters.current.push(done); });
  useEffect(() => {
    calmRef.current = calmNow;
    if (!calmNow || !waiters.current.length) return;
    const go = waiters.current;
    waiters.current = [];
    go.forEach((f) => f());
  });

  const inRun = useRef(false);
  const tried = useRef(false);   // the run under way has been followed (or could not be): not again until Studio stops reading
  const aborter = useRef<AbortController | null>(null);
  useEffect(() => () => { aborter.current?.abort(); tried.current = false; }, []);

  /**
   * Reads one run of Studio's: what it thinks, its read-back, each thing it notes, the brief it writes, the questions as they are written, then what it came for.
   * Resolves whether it went well, or, for a run of words the person sent (`you`), whether the server kept them: words it never kept go back to the composer (the
   * frame) and a toast says why; words it kept stay in the conversation, where sending them again would put them twice (a change that failed says why in a toast).
   */
  const readRun = async (stream: AsyncGenerator<InterviewEvent>, start: { kind: ReadRun['kind']; you: string; target?: Target }): Promise<boolean> => {
    const own = !!start.you, t0 = Date.now(), base = qc.getQueryData<Message[]>(keys.messages(slug))?.length ?? 0;
    inRun.current = true;
    setRun({
      kind: start.kind, you: start.you, target: start.target ?? null, said: '', thought: '', thoughts: 0, noted: [], arriving: [], patches: 0, note: '', choosing: false, secs: null, delivered: null, base,
      task: start.kind === 'answers' ? 'Reading your answers' : start.kind === 'change' ? 'Reading your change' : 'Reading your idea',
    });
    const update = (f: (r: ReadRun) => ReadRun) => setRun((r) => (r ? f(r) : r));
    let namedAt = 0, pending = 0;
    const task = (words: string, hold = false) => {   // a piece's name is held long enough to be read
      clearTimeout(pending);
      const wait = hold ? Math.max(0, namedAt + NAME_MS - Date.now()) : 0;
      const set = () => { if (hold) namedAt = Date.now(); update((r) => ({ ...r, task: words })); };
      if (wait) pending = window.setTimeout(set, wait); else set();
    };
    const spoke = () => Math.max(1, Math.round((Date.now() - t0) / 1000));
    // (one query for both kinds: the server answers with the brief the project has, a website's Brief for a website)
    const site = now.current.p?.kind === 'SITE';
    let brief: Brief | SiteBrief | null = qc.getQueryData<{ data: Brief | SiteBrief }>(keys.brief(slug))?.data ?? null;
    let ok = true, began = false, unsaved = false, why: unknown = null, failure = '', delivered: string | null = null;
    try {
      for (let r = await stream.next(); !r.done; r = await stream.next()) {
        const e = r.value;
        began = true;
        if (e.type === 'brief.patch') {
          const patch = patchOfEvent(e), note = typeof e.note === 'string' ? e.note.trim() : '';
          update((x) => ({ ...x, patches: x.patches + 1, choosing: true, ...(note && note.length <= NOTE_MAX ? { note } : {}) }));
          if (patch) task(taskOf(patch), true);
          if (brief) { const next = appliedTo(brief, e, site); if (next !== brief) setLive((brief = next)); }
        } else if (e.type === 'interview.thinking') {
          const thought = e.text.trim();
          if (thought) { task(thought); update((x) => ({ ...x, thought, thoughts: x.thoughts + 1 })); }
        } else if (e.type === 'interview.writing') {
          // the round is being written (afresh: one sent back or cut off is gone, and the API's refusals say nothing of it) or the end: the writing of the brief is over
          if (e.path === 'ask_batch' || e.path === 'finish') update((x) => ({ ...x, choosing: true, ...(e.path === 'ask_batch' ? { arriving: [] } : {}) }));
          task(writingTask(e), true);
        } else if (e.type === 'say') {
          const secs = spoke();
          update((x) => ({ ...x, said: x.said + e.text, secs: x.secs ?? secs }));
        } else if (e.type === 'noted') {
          const row = notedOf(e.text);
          if (row.name) update((x) => ({ ...x, noted: [...x.noted, row] }));
        } else if (e.type === 'question') {
          update((x) => ({ ...x, arriving: [...x.arriving.filter((a) => a.index !== e.index), { index: e.index, header: e.header, text: e.text }].sort((a, b) => a.index - b.index) }));
        } else if (e.type === 'retract') {
          update((x) => ({ ...x, arriving: [] }));
        } else if (e.type === 'questions' || e.type === 'interview.done') {
          delivered = e.id;
          update((x) => ({ ...x, delivered: e.id }));
          void drain(stream);   // what it came for is saved: its tail (the process ending) is nothing for the page
          break;
        } else if (e.type === 'edit.done') {
          delivered = '';
          update((x) => ({ ...x, delivered: '' }));
        } else if (e.type === 'error') {
          ok = false;
          unsaved = e.code === 'unsaved';
          failure = e.message.trim();
        }
      }
    } catch (e) {
      ok = false;
      why = e;
    }
    clearTimeout(pending);
    if (ok && start.kind === 'change' && delivered === null) ok = false;   // the change's stream ended with neither its end nor a word of why
    inRun.current = false;
    const dropped = !ok && why instanceof StreamDropped;
    await Promise.all([keys.messages(slug), keys.brief(slug), keys.project(slug)].map((k) => qc.invalidateQueries({ queryKey: k })));
    // the run is over here when the conversation holds what it delivered (a read already in flight is waited for, not asked again)
    for (let i = 0; delivered && i < 3 && !qc.getQueryData<Message[]>(keys.messages(slug))?.some((m) => m.id === delivered); i++) await qc.refetchQueries({ queryKey: keys.messages(slug) }, { cancelRefetch: false });
    if (dropped && start.kind === 'change') {
      // cut off, and the run's own stream had nothing more: the change was made when the conversation ends on Studio's reply to these words
      const ms = qc.getQueryData<Message[]>(keys.messages(slug)) ?? [];
      const at = ms.map((m) => m.role === 'PERSON' && m.text === start.you).lastIndexOf(true);
      if (at >= 0 && ms.slice(at + 1).some((m) => m.role === 'STUDIO')) ok = true;
    }
    // The person's words went when the server kept them (it keeps them first, then runs): the conversation, read again above, holds them now. A change also went
    // when it was made (a conversation that could not be read again says nothing). More of the description went once a word of its read came back: a stream cut
    // under the page leaves the read going on the server, and the page follows it.
    const heard = own && ownWordsOf(qc.getQueryData<Message[]>(keys.messages(slug)), { you: start.you, base }) !== 'sent';
    const went = own && (start.kind === 'change' ? ok || heard : began || heard);
    if (own && !ok) {
      // a change that did not happen says why (the words stay in the conversation once the server kept them, with no reply under them; else they go back to the
      // composer); words added to a stalled interview say why only when they never went (once kept, Studio says why it stopped beside Try again)
      if (start.kind === 'change') toast.error(unsaved ? BRIEF_UNSAVED : failure || actionFailed(why, CHANGE_FAILED));
      else if (!went) toast.error(isBusy(why) ? STUDIO_BUSY : actionFailed(why, INTERVIEW_READ_FAILED));
    }
    setRun(null);
    setLive(null);
    return own ? went : ok;
  };

  /**
   * A run this page did not start (the new project's read, the answers', Try again, another tab's). What the server has saved is read first, the brief, then
   * the conversation: a brief read after it could already hold what the run saved at its delivery, and its patches would be applied twice. When the conversation
   * already holds the run's round or its end, the run is over for the page, and nothing of it is shown again. Not seen to the end is no failure: the poll goes on.
   */
  const follow = async () => {
    tried.current = true;
    const ctl = (aborter.current = new AbortController());
    await qc.invalidateQueries({ queryKey: keys.brief(slug) });
    await qc.invalidateQueries({ queryKey: keys.messages(slug) });
    if (ctl.signal.aborted || inRun.current) { tried.current = false; return; }
    const at = interviewStateOf(qc.getQueryData<Message[]>(keys.messages(slug)) ?? [], true);
    if (at === 'asking' || at === 'done') return;   // delivered: what is left of the run is its tail
    // (read on through a cut, as a run of the page's own is: the questions in the box stay, and the line of steps does not go back)
    await readRun(resumed(slug, followInterview(slug, ctl.signal), ctl.signal), { kind: at === 'working' ? 'answers' : 'read', you: '' });
  };
  useEffect(() => {
    if (away && messages && !tried.current) void follow();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow reads refs and the query client
  }, [away, !!messages]);
  useEffect(() => { if (!thinking) tried.current = false; }, [thinking]);
  // Studio stopped reading a run this page did not see to its end (or could not follow): what it saved is read again
  const was = useRef(thinking);
  useEffect(() => {
    if (was.current && !thinking) for (const k of [keys.messages(slug), keys.brief(slug)]) void qc.invalidateQueries({ queryKey: k });
    was.current = thinking;
  }, [thinking, qc, slug]);

  /** The words, where the interview takes them now (see the header). `note`: into the round's note rather than its open tab (words that were not written for a question). */
  const route = async (text: string, target: Target | undefined, note: boolean): Promise<boolean> => {
    const s = now.current;
    if (s.state === 'asking' && s.round) {
      const r = s.round;
      setDraft((d) => {
        const q = !note && d.tab < r.questions.length ? r.questions[d.tab] : null;
        const join = (was: string) => (was.trim() ? `${was.trimEnd()}\n${text}` : text);
        return q ? withAnswer(d, q, withOther(q, d.answers[q.id], join(d.answers[q.id]?.other ?? ''))) : { ...d, note: join(d.note) };
      });
      return true;
    }
    if (s.state === 'reading' || s.state === 'working' || !calmRef.current) {   // Studio reads: the words wait, in sight, and go where it leaves them
      setWaiting((w) => [...w, text]);
      try {
        await calm();
      } finally {
        setWaiting((w) => { const i = w.indexOf(text); return i < 0 ? w : [...w.slice(0, i), ...w.slice(i + 1)]; });
      }
      return route(text, target, true);
    }
    if (s.takesChanges) return queue(async () => { await calm(); return readRun(resumed(slug, sendAnswer(slug, text, { target })), { kind: 'change', you: text, target }); });
    if (s.state === 'stalled' || s.state === 'legacy') return queue(async () => { await calm(); return readRun(resumed(slug, sendAnswer(slug, text)), { kind: 'read', you: text }); });
    return false;
  };

  /** Words written into the brief, read as a change to it with no reply (BriefDoc, words pointed at a piece): the brief and the canvas change as Studio records them. */
  const runEdit = async (text: string, target?: Target): Promise<EditOutcome> => {
    const site = now.current.p?.kind === 'SITE';
    let brief: Brief | SiteBrief | null = qc.getQueryData<{ data: Brief | SiteBrief }>(keys.brief(slug))?.data ?? null;
    const outcome = await readEdit(qc, slug, text, (e) => {
      if (e.type === 'brief.patch' && brief) { const next = appliedTo(brief, e, site); if (next !== brief) setLive((brief = next)); }
    }, target);
    setLive(null);
    if ((outcome === 'failed' || outcome === 'unsaved') && !text.startsWith('Take out: ')) giveBack(text, target);   // the person's sentence is in no brief: it is in the composer
    return outcome;
  };

  const send = async (body: AnswersBody): Promise<boolean> => {
    if (sending) return false;
    setSending(true);
    try {
      const next = await sendAnswers(slug, body);
      forgetDraft(body.questionsId);
      // the card gives way to the answers at once: they are the conversation's now (the server's copy of the message takes this one's place when it is read),
      // and Studio is reading them (the project says so, and the page follows the read: above)
      const r = now.current.round;
      if (r) qc.setQueryData<Message[]>(keys.messages(slug), (ms) => ms && !ms.some((m) => { const f = formOf(m); return f?.kind === 'answers' && f.questionsId === r.id; }) ? [...ms, {
        id: `answers-${r.id}`, role: 'PERSON', text: answersText(r.questions, body.answers, body.note, r.batch), dimension: null, suggestions: [], label: null, about: null, effects: null,
        form: { kind: 'answers', batch: r.batch, questionsId: r.id, answers: body.answers, note: body.note }, createdAt: new Date().toISOString(),
      }] : ms);
      qc.setQueryData(keys.project(slug), next);
      void qc.invalidateQueries({ queryKey: keys.messages(slug) });
      return true;
    } catch (e) {
      // busy says so; answers to a round that was already answered (another tab) bring the page up to date
      toast.error(isBusy(e) ? STUDIO_BUSY : actionFailed(e, ANSWERS_FAILED));
      if (e instanceof StudioError && e.status === 409 && !isBusy(e)) for (const k of [keys.messages(slug), keys.project(slug)]) void qc.invalidateQueries({ queryKey: k });
      return false;
    } finally {
      setSending(false);
    }
  };

  const retry = async (): Promise<boolean> => {
    try {
      await retryRun.mutateAsync();   // the project says Studio reads (thinking): the page follows the read (above)
      return true;
    } catch (e) {
      toast.error(actionFailed(e, RETRY_FAILED));
      void qc.invalidateQueries({ queryKey: keys.project(slug) });
      return false;
    }
  };

  const edit = (text: string, target?: Target): Promise<EditOutcome> => queue(async () => { await calm(); return runEdit(text, target); }).catch((): EditOutcome => {
    toast.error(INTERVIEW_READ_FAILED);
    setLive(null);
    return 'failed';
  });

  // what the canvas and the character read of a run, as the per-turn host's turn: no question, so it is "asked" once the run delivers
  const turn = useMemo<Turn | null>(() => (run ? {
    you: run.you, folded: true, patches: run.patches, off: false, said: run.said, from: null, task: run.task, thought: run.thought, secs: run.secs, note: run.note,
    made: NO_MADE, sent: null, choosing: run.choosing, thoughts: run.thoughts, asked: run.delivered === null ? null : deliveredLine(run.delivered),
  } : null), [run]);

  const tab = kept.draft.tab, q = round && tab < round.questions.length ? round.questions[tab] : null;
  const placeholder = state === 'asking' ? (q ? OTHER_HERE(q.header) : NOTE_HERE)
    : state === 'reading' || state === 'working' ? READS_NEXT
    : takesChanges ? null
    : state === 'stalled' || state === 'legacy' ? TRIES_AGAIN
    : null;
  const error = state === 'stalled' ? p?.interviewError?.trim() || STALLED : state === 'legacy' ? p?.interviewError?.trim() || null : null;

  const ownWords = useMemo(() => ownWordsOf(messages, run), [messages, run]);
  const answered = useMemo(() => read.items.filter((x): x is Extract<BatchItem, { kind: 'answered' }> => x.kind === 'answered'), [read.items]);

  const batch: BatchState = {
    slug, state, takesChanges, items: read.items, description: read.description ?? p?.oneLiner ?? null, round, rounds: read.rounds, answered, done: read.done, run, ownWords, away,
    waitTask: state === 'working' ? 'Reading your answers' : 'Reading your idea', waiting, draft: kept.draft, setDraft, placeholder,
    say: (text, target) => route(text, target, false), send, sending, retry, retrying: retryRun.isPending, error, answering,
    read: messages ? null : readOf(messagesRead),
    live, reading: !!run || thinking, turn, edit, open: null, ghost: null, preview: null, asking: null,
  };
  return {
    slug,
    thread,
    turn,
    live,
    reading: batch.reading,
    away,
    waitTask: batch.waitTask,
    open: null,
    thought: null,
    preview: null,
    setPreview: noop,
    ghost: null,
    pieces: NO_PIECES,
    spot,
    show: setSpot,
    shown: () => setSpot(null),
    asking: null,
    answering,
    /** "Ask me about it" (BriefDoc's lint): into the round's note while it waits, else as any words are taken. */
    ask: (text: string) => route(text, undefined, true),
    spoken: false,
    edit,
    keep: giveBack,
    read: batch.read,
    stale: messages ? readOf(messagesRead) : null,
    batch: on ? batch : null,
  };
}

/** The line the per-turn host would have asked, for a run that has delivered: what the Brief view's play reads as the end of a turn. Nothing to answer. */
const deliveredLine = (id: string): Line => ({ id: id || 'change', suggestions: [], text: '', said: '', options: [], label: '', about: '', effects: [], at: [], preface: '', lead: [], details: [], control: null, focus: null });
