'use client';

/**
 * An app's interview in the conversation, plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C4, C5). Studio asks first,
 * then plans, as Claude Code does, and the plan's steps are pinned at the top while it does (./plan-steps.tsx: Reading your idea · Questions · Writing the plan ·
 * Follow-up · Ready to approve). The conversation as its forms tell it (batch-host.ts `readBatch`): the description (Kiln's Trail, its first line), an older
 * interview's questions and answers folded, words added to the description, each round's read-back and its answers once they are sent, and the changes asked
 * for after the end, each with Studio's reply. Then, by where it stands:
 *  - reading: Studio's read-back coming in word by word under the thought line (on a phone also what it notes, the wait's rows: the character perches there; on a desk the
 *    canvas plays what Studio understood as it is written: the app, its parts, its people, and the conversation says no more); the round's questions sliding
 *    into the question box one by one as they are written;
 *  - asking: the read-back, and the round in the question box (thread/batch.tsx `BatchCard`), docked over the composer (the frame's `dock`) so it is in view
 *    however the thread is scrolled; a follow-up round says so, and its summary lists the first round's answers too. On Send each answer flies from its step
 *    to the piece of the canvas it is about (the app's own card when it is about none). A round once answered is one line (Kiln's `BatchAnswered`), which
 *    opens to every question and answer in full;
 *  - working: Writing the plan, the same line streaming while Studio reads the answers and the canvas plays the plan's film (the workflows state by state); a
 *    follow-up round's questions arriving when the answers opened something new;
 *  - done: one short line, that the plan is ready to check on the canvas and approve there (the canvas head's Approve and build, views/approve-button.tsx); what
 *    Studio decided is at the top of the brief, in its drawer;
 *  - stalled: why (the server's words, or ours when it no longer knows) and Try again;
 *  - legacy (an interview from before plan mode): that Studio now reads everything at once, and Finish the brief.
 * Once the brief is approved it is one line, which opens the brief. Every "show me the brief" here opens it to read (`openBrief`: an app's drawer).
 *
 * How it moves (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3): the question box is one element from the round being written to the
 * round, and sinks out once its answers are sent (thread/batch.tsx); the read-back stays as the round's recap while its thought line fades over it; and the thread
 * glides to its new place whenever any of that changes its height (thread/settle.ts `Settle`), the box's coming and going in the dock under it too.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { answerWords, type BatchQuestion, type Brief, type InterviewState, type SiteBrief } from 'studio-shared';
import { AnsweredFold } from '@/components/kiln/answered';
import { ApprovalCard } from '@/components/kiln/approval';
import { BatchAnswered, type ReviewRow } from '@/components/kiln/ask-batch';
import { Made as MadeRows, Trail } from '@/components/kiln/ask';
import { StudioLine, YouMsg, type Pace, type Think } from '@/components/kiln/msg';
import { Notice } from '@/components/kiln/notice';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { Waiting } from '@/components/studio/states/states';
import type { Project } from '@/lib/mock/studio/schemas';
import { useBrief } from '@/lib/studio/api';
import { siteAnswerTargets } from '@/lib/studio/brief/site-stage';
import { piecesOfRef } from '@/lib/studio/brief/stage';
import { readCharacter } from '@/lib/studio/character';
import { loadFailed } from '@/lib/studio/failure';
import type { View } from '@/lib/studio/views';
import { BatchCard, reviewRows, writtenRound } from './batch';
import { EMPTY_DRAFT, changeUnderWay, type BatchDraft, type BatchItem, type BatchState, type NotedLine, type Round } from './batch-host';
import { fling } from './fling';
import { PlanSteps } from './plan-steps';
import type { Pt } from './play-style';
import { Settle } from './settle';
import './fling.css';
import { reducedMotion } from '@/lib/reduced-motion';

/** Below this the conversation and the panel are tabs (frame.css): the thread's play has the character there, and the wait's rows are its perch. */
const PHONE = '(max-width: 760px)';
const onPhoneChange = (f: () => void) => { const m = matchMedia(PHONE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); };
const usePhone = () => useSyncExternalStore(onPhoneChange, () => matchMedia(PHONE).matches, () => false);

/** How many of what Studio noted are in sight on a phone while it reads (the newest), and how long a row stays hot. */
const ROWS = 4, COOL_MS = 1900;

/** How long after the conversation is first drawn its lines are the page as it opened, not words that arrive: they show at once. */
const SETTLE_MS = 1000;
/** How long the question box takes to sink out once its answers are sent (Kiln's `--dur-exit`), and the thought line to fade over the recap (`--dur-base`). */
const BOX_EXIT_MS = 180, THINK_EXIT_MS = 200;
/** What glides in the thread when something in it, or the dock under it, changes height: everything but its pinned plan line and its live region. */
const findThread = () => Array.from(document.querySelectorAll<HTMLElement>('.s-thread > :not(.s-plan, .k-sr)'));
const NOOP = () => {};

/** The keys of the rows that have cooled: a row is hot as it lands, and cool `COOL_MS` after. */
function useCool(rows: NotedLine[]): ReadonlySet<string> {
  const [cool, setCool] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    for (const r of rows) if (!timers.current.has(r.key)) timers.current.set(r.key, window.setTimeout(() => setCool((c) => new Set(c).add(r.key)), COOL_MS));
  }, [rows]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current.clear(); }, []);
  return cool;
}

/**
 * What Studio noted while it reads, on a phone: the wait's rows (`k-made`, the character's perch), each opening the brief. On a desk nothing: the canvas beside
 * the conversation shows each piece as it is written, and the conversation stays simple.
 */
function Noted({ rows, phone, onOpen }: { rows: NotedLine[]; phone: boolean; onOpen: () => void }) {
  const cool = useCool(rows);
  if (!phone) return null;
  return <MadeRows label="What Studio noted" rows={rows.slice(-ROWS).map((r) => ({ key: r.key, name: r.name, kind: r.kind.toLowerCase(), cool: cool.has(r.key) }))} more={Math.max(0, rows.length - ROWS)} onOpen={onOpen} />;
}

/**
 * A round and its answers, as they were sent: the read-back, then one line for the round that opens to every question and its answer in full, the note last.
 * `takeRef`: the id of the round whose card had the person's focus as its answers went (the card is gone now, and focus on its button fell to the page): the
 * round's line takes the focus as it is listed, unless it went somewhere else meanwhile (as the per-turn rail's `carryRef` hands it on, Ask in kiln/ask.tsx).
 */
function AnsweredRound({ item, takeRef, pace }: { item: Extract<BatchItem, { kind: 'answered' }>; takeRef: RefObject<string | null>; pace: Pace }) {
  const line = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (takeRef.current !== item.round.id) return;
    takeRef.current = null;
    const at = document.activeElement;
    if (!at || at === document.body) line.current?.focus({ preventScroll: true });
  }, [takeRef, item.round.id]);
  const rows = item.round.questions.map((q) => {
    const w = answerWords(q, item.answers.find((a) => a.id === q.id));
    return { header: q.header, question: q.question, answer: w.words, studio: w.studio };
  });
  return (
    <>
      {item.round.recap && <StudioLine text={item.round.recap} pace={pace} />}
      <BatchAnswered
        lineRef={line} rows={rows} note={item.note}
        label={item.round.batch > 1 ? 'Your answers to the follow-up questions' : 'Your answers to Studio’s questions'}
      />
    </>
  );
}

/** The sentence an interview from before plan mode waits under, with "Finish the brief". */
const LEGACY = 'Studio now reads your whole idea at once, asks a few questions, then writes the plan. Press Finish the brief to carry on.';
/** The one line of a plan that is ready: the canvas shows it, and its head has Approve and build. */
export const READY_LINE = 'Your plan is ready. Check it on the canvas, then press Approve and build, or tell me what to change.';
/** An interview that is done, on a brief that can't be built as it stands (a change made something block it). */
const NOT_READY = 'One thing in the brief still needs deciding before Studio can build it. Read the brief to see what, or say what to change.';
/** The page's one polite region, by where the interview stands. */
const SAYS: Partial<Record<InterviewState, string>> = { reading: 'Studio is reading your idea', working: 'Studio is reading your answers and writing the plan' };
/** The same while a round waits: how many questions, and whether they are a follow-up. */
const asks = (r: Round) => (r.batch > 1 ? (r.questions.length === 1 ? 'Studio has one follow-up question' : `Studio has ${r.questions.length} follow-up questions`)
  : r.questions.length === 1 ? 'Studio has one question' : `Studio has ${r.questions.length} questions`);

/* ---------- the answers fly to the canvas ---------- */

/** How far apart the answers leave, and how much of the piece must be on screen for one to go to it. */
const FLY_GAP = 110;
const midOf = (el: Element): Pt => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** On screen and drawn (a phone's canvas is behind its tab; a piece scrolled out of the pane is not shown). */
function inSight(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}
/**
 * The canvas piece a question is about, as it is drawn now: the first of what its mention names in sight (an app's: stage.ts `piecesOfRef`; a website's, `site`:
 * site-stage.ts `siteAnswerTargets`, by its page or form, else by what it settles: the pages, what visitors do, how it feels), else the project's own card.
 */
function pieceFor(q: BatchQuestion, brief: Brief | SiteBrief | undefined, site: boolean): Element | null {
  const canvas = document.querySelector('.s-brief-canvas');
  if (!canvas) return null;
  const named = !brief ? [] : site ? siteAnswerTargets(brief as SiteBrief, q) : q.about ? piecesOfRef(brief as Brief, q.about) : [];
  const keys = [...named, 'intro'];
  for (const k of keys) {
    const el = canvas.querySelector(`[data-key="${CSS.escape(k)}"]:not(g)`);
    if (el && inSight(el)) return el;
  }
  return null;
}
/**
 * Send: each answer leaves its step on the box's bar for the piece of the canvas its question is about (else the app's card), one after another, the character's way of
 * throwing (thread/fling.ts: it lights and hits what it lands on). Where each leaves from is read off the card as Send is pressed (it gives way to the answers
 * once they are taken); the flights go once Studio has them (`go`), each throw's wait kept in `timers` (the page clears them when it is left: no throw is made
 * from a page that has gone). Nothing flies under reduced motion, nor where the canvas is not in sight (a phone, the Brief closed).
 */
function aimAnswers(round: Round, brief: Brief | SiteBrief | undefined, site: boolean, timers: Set<number>): () => void {
  if (reducedMotion()) return () => {};
  const card = document.querySelector('.k-batch:not([data-arriving]):not([data-leaving])');
  const tabs = card ? [...card.querySelectorAll<HTMLElement>('.k-batch__step')] : [];
  const flights = round.questions.flatMap((q, i) => { const tab = tabs[i], target = tab ? pieceFor(q, brief, site) : null; return tab && target ? [{ from: midOf(tab), target }] : []; });
  return () => {
    const who = readCharacter();
    flights.forEach(({ from, target }, i) => {
      const t = window.setTimeout(() => { timers.delete(t); fling(who, { kind: 'spark', from, to: () => (target.isConnected ? midOf(target) : null), target, landed: () => {} }); }, i * FLY_GAP);
      timers.add(t);
    });
  };
}

/**
 * Cinder's home is the question box while one is docked over the composer (the frame's home selector lists the box first): as the box comes and goes, a
 * character at home (on the composer, or on a box that has gone) goes home again, so it sits on the box's top edge, never on its buttons. One the film or a
 * piece of work has is left where it is: it comes home by itself.
 */
function DockHome({ docked, cinder }: { docked: boolean; cinder: ReturnType<typeof useWorkspace>['cinder'] }) {
  useEffect(() => {
    if (!cinder) return;
    const t = window.setTimeout(() => {
      const at = cinder.state().perch as Element | null | undefined;
      if (at && (!at.isConnected || at.matches('.k-composer, .s-dock > .k-batch'))) void cinder.home();
    }, docked ? 60 : BOX_EXIT_MS + 60);   // (a box that is going is gone first: the character does not go home to it)
    return () => clearTimeout(t);
  }, [docked, cinder]);
  return null;
}

/** An app's or a website's part of the thread, in plan mode (see the header). `onShow`: the brief is being shown (on a phone its tab comes forward). Approve and build is the canvas head's (views/approve-button.tsx), so `setView` goes unused here. */
export function BatchInterview({ project: p, batch: b, onShow }: { project: Project | undefined; batch: BatchState; setView: (v: View) => void; onShow?: () => void }) {
  const { openBrief, dock, cinder } = useWorkspace();
  const phone = usePhone();
  // (one read for both kinds: the server answers with the project's own Brief, a website's for a website)
  const site = p?.kind === 'SITE';
  const brief = useBrief(b.slug).data?.data as Brief | SiteBrief | undefined;
  const open = () => { openBrief(); onShow?.(); };
  // the round rises in only when it arrives while the person is here
  const [roundAtFirst, setRoundAtFirst] = useState<string | null | undefined>(undefined);
  if (!b.read && roundAtFirst === undefined) setRoundAtFirst(b.round?.id ?? null);
  // The person's focus, kept through their answers: the card goes once they are sent (focus on its button falls to the page), and the round they answered takes
  // it as it is listed (`AnsweredRound`). Only when the focus was in the card, or nowhere, as they went: this is that round's id until then.
  const carry = useRef<string | null>(null);
  // Studio's words come in word by word (kiln/msg.tsx `Pace`): a line drawn with the conversation as the page opens (within `SETTLE_MS`, while its reads
  // land) shows what it has at once, as does a line this tab has shown before (a reload plays nothing again); only a line that comes after, or words added to one, come in
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (b.read) return;
    const t = window.setTimeout(() => setFresh(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [b.read]);
  const pace: Pace = fresh ? 'fresh' : 'seen';
  // the answers' throws waiting for their turn: a page that is left makes none of them
  const throws = useRef(new Set<number>());
  useEffect(() => () => { throws.current.forEach(clearTimeout); throws.current.clear(); }, []);

  const run = b.run;
  const reading = !b.read && ((!!run && run.kind !== 'change') || (b.away && b.state !== 'asking'));
  const asking = !b.read && b.state === 'asking' && b.round && !run ? b.round : null;
  // The line Studio reads under, and then the round's recap: one line (its key changes only when a new read begins), so the read-back stays as the recap as the
  // round comes, while its thought line fades over it (`THINK_EXIT_MS`) and then gives up its room, the thread gliding (`Settle`)
  const think: Think | undefined = reading ? { state: 'live', task: run?.task || b.waitTask, sum: run?.thought || undefined } : undefined;
  const [lastThink, setLastThink] = useState<Think | null>(null);
  if (think && (think.task !== lastThink?.task || think.sum !== lastThink?.sum)) setLastThink(think);
  const recap = !reading && asking ? asking.recap : '';
  const [read, setRead] = useState({ on: reading, n: 0 });
  const [handing, setHanding] = useState(false);
  if (read.on !== reading) {
    setRead({ on: reading, n: reading ? read.n + 1 : read.n });
    setHanding(!reading && !!recap && !!lastThink && !reducedMotion());
  }
  useEffect(() => {
    if (!handing) return;
    const t = window.setTimeout(() => setHanding(false), THINK_EXIT_MS);
    return () => clearTimeout(t);
  }, [handing]);
  // The question box, docked over the composer: the round being written, then the round (the same box), then, once its answers are sent, the round as it was
  // sent while it sinks out (`BOX_EXIT_MS`). A round that comes in another way (another tab's answers) takes its place.
  const arriving = reading && run && run.kind !== 'change' && run.arriving.length ? run : null;
  const [sent, setSent] = useState<{ round: Round; draft: BatchDraft; earlier?: ReviewRow[] } | null>(null);
  if (sent && (arriving || (asking && asking.id !== sent.round.id))) setSent(null);
  const leaving = !arriving && !asking && !!sent;
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setSent(null), BOX_EXIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (b.read) {   // the conversation is not there yet, or could not be read: the thread says so (the person's own words are in the composer, untouched)
    return (
      <>
        {b.read.error
          ? <Notice kind="danger" action={{ label: 'Try again', onClick: b.read.retry, busy: b.read.fetching }}>{loadFailed(b.read.error, 'The conversation')}</Notice>
          : <Waiting label="Loading the conversation" />}
        <div className="k-sr" role="status" />
      </>
    );
  }

  const drafting = p?.status === 'DRAFTING';
  // The person's words of a run of the page's own are drawn with it (with what they pointed at) until the run ends, and the conversation's copy is left out
  // meanwhile (it was read again while the run went on). Once Studio has replied to a change, the change is over for the thread: the conversation draws the words
  // and the reply, and the run nothing more, while the page reads the brief and the project again (`ownWords`).
  const over = run?.kind === 'change' && b.ownWords === 'replied';
  const last = b.items.at(-1);
  const items = b.ownWords === 'kept' && last?.kind === 'you' && last.text.trim() === run?.you.trim() ? b.items.slice(0, -1) : b.items;
  const said = b.state === 'asking' && b.round ? asks(b.round) : SAYS[b.state] ?? '';
  // a follow-up round's Review lists the answers to the rounds before it
  const earlier = asking && asking.batch > 1 ? b.answered.filter((x) => x.round.batch < asking.batch).flatMap((x) => reviewRows(x.round, (id) => x.answers.find((a) => a.id === id) ?? null)) : undefined;
  // the question box, docked over the composer (the frame's `dock`; in the thread where there is none): keyed by the round's number, so it is one box from the
  // round being written to the round itself
  const shown = asking ?? (leaving ? sent!.round : null);
  const batch = arriving ? (arriving.kind === 'answers' ? 2 : 1) : shown?.batch ?? 1;
  const box: ReactNode = arriving || shown ? (
    <BatchCard
      key={`round:${batch}`} round={shown ?? writtenRound(batch)} arriving={arriving?.arriving ?? null}
      draft={asking ? b.draft : leaving ? sent!.draft : EMPTY_DRAFT} setDraft={asking ? b.setDraft : NOOP}
      locked={!asking || b.sending || !b.answering} sending={!!asking && b.sending} enter={arriving ? true : !!asking && asking.id !== roundAtFirst} leaving={leaving}
      earlier={asking ? earlier : sent?.earlier}
      onSend={(body) => {
        if (!asking) return;
        const at = document.activeElement, go = aimAnswers(asking, b.live ?? brief, site, throws.current);
        carry.current = !at || at === document.body || at.closest('.k-batch') ? body.questionsId : null;
        setSent({ round: asking, draft: b.draft, earlier });
        void b.send(body).then((went) => { if (went) go(); else { carry.current = null; setSent(null); } });
      }}
    />
  ) : null;
  return (
    <>
      <Settle find={findThread} />
      <DockHome docked={!!box && !leaving && !!dock} cinder={cinder} />
      <PlanSteps batch={b} project={p} />
      {!items.some((x) => x.kind === 'idea') && b.description && <Trail first={b.description} items={[]} />}
      {items.map((x) => {
        switch (x.kind) {
          case 'idea': return <Trail key={x.id} first={x.text} items={[]} />;
          case 'legacy': return x.items.length ? <AnsweredFold key={x.id} full items={x.items} onOpen={open} /> : null;
          case 'you': return <YouMsg key={x.id} text={x.text} />;
          case 'studio': return <StudioLine key={x.id} text={x.text} pace={pace} />;
          // keyed by its round (answered once): the page's own copy of the answers and the server's are one item, so focus given to it stays
          case 'answered': return <AnsweredRound key={`answered:${x.round.id}`} item={x} takeRef={carry} pace={pace} />;
        }
      })}
      {run?.you && !over && <YouMsg text={run.you} target={run.target ? { label: run.target.label } : undefined} />}
      {/* Studio reading (the description, the answers): what it is doing on the thought line, its read-back coming in word by word; then the round's recap */}
      {(reading || !!recap) && (
        <StudioLine
          key={`read:${read.n}`} text={reading ? run?.said ?? '' : recap} streaming={reading && !run?.delivered} pace={pace}
          think={think ?? (handing && lastThink ? { ...lastThink, leaving: true } : undefined)}
        />
      )}
      {reading && !!run?.noted.length && <Noted rows={run.noted} phone={phone} onOpen={open} />}
      {run?.kind === 'change' && !over && <StudioLine text="" think={{ state: 'live', task: run.task, sum: run.thought || undefined }} />}
      {run?.kind === 'change' && !over && !!run.noted.length && <Noted rows={run.noted} phone={phone} onOpen={open} />}
      {box && (dock ? createPortal(box, dock) : box)}
      {b.waiting.map((w, i) => <YouMsg key={`w${i}`} text={w} />)}
      {!run && b.answering && b.state === 'stalled' && (
        <Notice kind="danger" action={{ label: 'Try again', onClick: () => void b.retry(), busy: b.retrying }}>{b.error}</Notice>
      )}
      {!run && b.answering && b.state === 'legacy' && (
        <Notice kind={b.error ? 'danger' : 'info'} action={{ label: 'Finish the brief', onClick: () => void b.retry(), busy: b.retrying }}>{b.error ?? LEGACY}</Notice>
      )}
      {p?.briefApproved ? (
        <ApprovalCard kind="brief" state="done" title="The brief is ready to build" facts={null} done={{ rest: <>version <span className="k-num">{p.briefVersion}</span></> }} onApprove={() => {}} onOpen={open} />
      ) : drafting && p.briefReady && (b.state === 'done' || b.state === 'legacy') ? (
        !changeUnderWay(b) && <StudioLine text={READY_LINE} pace={pace} />
      ) : drafting && b.state === 'done' && (!run || over) && (
        <Notice kind="warning" action={{ label: 'Read the brief', onClick: open }}>{NOT_READY}</Notice>
      )}
      <div className="k-sr" role="status">{said}</div>
    </>
  );
}
