'use client';

/**
 * An app's round of questions (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C4): Studio's wiring over Kiln's AskBatch
 * (components/kiln/ask-batch.tsx), the question box docked over the composer, one question at a time the way Claude Code asks in plan mode. Each question's
 * answers are full-width rows (Kiln's `BatchOptions`: a pick-one, a yes or no and a scale pick one row, a pick-several ticks any), Studio's pick tagged
 * "Recommended" and shown chosen until the person chooses, then "Other…" for their own words; a number keeps the per-turn interview's dial (thread/controls
 * `AnswerControl`). After the last question the box shows a compact summary (each answer with Edit) and takes a note. Let Studio decide (the head) sends at once
 * with no answers (Studio keeps its pick on every question); Skip leaves one question to Studio's pick and moves on; Back goes to the one before; Next moves on;
 * Send answers (on the summary, or ⌘↵ from anywhere in the box) sends what the person chose, and a question they left as it was keeps Studio's pick. The
 * number keys pick a row, ↵ moves on.
 *
 * Choosing an answer is recording it: a row pressed on a pick-one is kept and the box moves to the next question after a beat; a pick-several's ticks are kept
 * as they change; the dial keeps what it shows when ↵ sends it, and also when the box moves on any other way (Next, Back, Send answers): what it shows is what
 * was chosen. There the control is embedded (thread/controls `take`): it draws no send button of its own beside Next, and the box takes what it shows as it
 * moves on. The draft is the host's (batch-host.ts), kept in this browser until it is sent.
 *
 * A follow-up round (the second, which a first round's answers can open) says so in its head ("Follow-up 1 of 2"), and its summary lists the first round's
 * answers above its own (`earlier`), to read: they were sent. While a round is written (`arriving`, `BatchArriving`) its questions slide into the box one by one as
 * each is whole; the box is one element from then to the round itself (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3): the questions
 * as they were written fade over the round's first question as it comes in, and once the answers are sent the box sinks out as it was (`leaving`).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { FORM_LIMITS, answerWords, studioPick, type AnswersBody, type AskControl, type BatchAnswer, type BatchQuestion } from 'studio-shared';
import { AskBatch, BatchAsk, BatchOptions, BatchOther, BatchQueue, BatchReview, BatchTyped, type ReviewRow } from '@/components/kiln/ask-batch';
import { Icon } from '@/components/kiln/icon';
import { Kbds } from '@/components/kiln/kbd';
import { tip } from '@/components/kiln/tooltip-attrs';
import { EMPTY_DRAFT, bodyOf, shownOn, withAnswer, withOther, type ArrivingQuestion, type BatchDraft, type DraftAnswer, type Round } from './batch-host';
import { AnswerControl, type Sent, type Take } from './controls';
import { leaveAs, leftAs } from './controls/shared';
import type { Line } from './line';

/** How long a pick stays in sight before the card moves to the next tab (the pick-one controls' own beat). */
const ADVANCE_MS = 320;
/**
 * Send answers sits where Next was: pressed this soon after Next, it is the second press of one double click on Next, and the answers would go before Review was
 * read. It does nothing then. (⌘↵ still sends: it is never a slip of Next. A second ↵ lands on the panel, which took the focus Next had: it sends nothing.)
 */
const SETTLE_MS = 500;
/** What the person types in: the keys are theirs (as thread/controls/shared.ts). */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const NOOP = () => {};
/** How long the questions as they were written fade over the round's first question (Kiln's `--dur-base`). */
const FADE_MS = 200;
/** A round being written has no round yet: the box stands for it with none of its own (`batch`: the first round, or the follow-up). */
export const writtenRound = (batch: number): Round => ({ id: `written:${batch}`, batch, recap: '', questions: [] });

const labelsOf = (q: BatchQuestion) => q.suggestions.map((s) => s.label);

/**
 * A question as the per-turn controls read it (`Line`): its answers in the order given, with no "Decide for me" (the card has Let Studio decide), and its control
 * proposing what the card shows now (the person's ticks, stop or number, else Studio's), so a tab opened again shows what was chosen there.
 */
function lineFor(round: Round, q: BatchQuestion, a: DraftAnswer | undefined): Line {
  const labels = labelsOf(q), on = shownOn(q, a), c = q.control;
  const control: AskControl = c.kind === 'multi' ? { ...c, on: on?.options ?? [] }
    : c.kind === 'scale' ? { ...c, at: on?.option ?? c.at }
    : c.kind === 'number' ? { ...c, value: on?.value ?? c.value }
    : c;
  const id = `${round.id}:${q.id}`;
  // a number the person typed between the dial's stops (or past its ends) is shown as typed: the dial keeps what was typed beside its stop (controls/shared.ts)
  if (c.kind === 'number' && a?.value !== undefined && leftAs(id) === undefined) {
    const stops = Math.round((c.max - c.min) / c.step) + 1, stop = Math.max(0, Math.min(stops - 1, Math.round((a.value - c.min) / c.step)));
    if (Math.abs(c.min + stop * c.step - a.value) > 1e-6) leaveAs(id, { stop, typed: String(a.value) });
  }
  return {
    id, suggestions: labels, text: q.question, said: q.question, options: labels, label: q.header, about: q.about, effects: labels.map(() => null), at: labels.map((_, i) => i),
    preface: '', lead: q.lead ? [q.lead] : [], details: q.suggestions.map((s) => s.detail || null), control, focus: null,
  };
}

/** What a control sent, as the question's answer: the answer picked (its own words go), the ones ticked (with any words of their own), the number set, or, for a number past the dial's range, the words as typed. */
function answerOfSent(q: BatchQuestion, s: Sent, a: DraftAnswer | undefined): DraftAnswer {
  const labels = labelsOf(q), p = s.pick;
  if (p && 'options' in p) return { selected: p.options.map((i) => labels[i]).filter(Boolean), other: a?.other ?? '' };
  if (p && 'option' in p) return { selected: labels[p.option] ? [labels[p.option]] : [], other: '' };
  if (p && 'value' in p) return { selected: [], value: p.value, other: '' };
  return { selected: [], other: s.text };
}

/** What a first round is titled, over its tabs. */
export const FIRST = 'A few questions for you';
/** What a follow-up round is titled, over its tabs. */
export const FOLLOW_UP = 'A few follow-up questions';

/** A round's answers as Review rows: each question's header and its answer in words, Studio's pick where it kept it. */
export function reviewRows(round: Round, answers: (id: string) => BatchAnswer | null): ReviewRow[] {
  return round.questions.map((x) => { const w = answerWords(x, answers(x.id)); return { label: x.header, answer: w.words, studio: w.studio }; });
}

/** The kinds answered with the box's own rows (a number keeps the dial; a website's typed fact is a field of its own, `BatchTyped`). */
const rowsOf = (q: BatchQuestion) => q.control.kind !== 'number' && !q.input;
/** What a typed fact left as it is keeps, in words under its field. */
const typedHint = (q: BatchQuestion) => (q.input?.value ? 'Prefilled with your account’s email: change it if messages should go elsewhere' : 'Leave it blank to add it later');
/** The row Studio would pick (the "Recommended" tag): its pick on a pick-one or a yes or no, its stop on a scale, the ones it ticks on a pick-several. */
function recommended(q: BatchQuestion): number[] {
  const c = q.control;
  if (c.kind === 'multi') return c.on;
  if (c.kind === 'scale') return [c.at];
  return q.pick !== null ? [q.pick] : [];
}

/**
 * The round. `locked`: nothing can be chosen (the answers are on their way, or the project is not drafting); Back still moves, to read. `sending`: the
 * answers are on their way (Send answers says so). `enter`: it rises in (it arrived while the person watched). `onSend`: the answers, as they go (`bodyOf`).
 * `earlier`: the rounds answered before this one, which the summary lists above its own (a follow-up round's: the first's). `arriving`: the round is being
 * written, these its questions so far (`round` stands for it: `writtenRound`; nothing can be pressed). `leaving`: its answers were sent, and it sinks out as it was.
 */
export function BatchCard({ round, arriving, draft, setDraft, locked, sending, enter, leaving, earlier, onSend }: {
  round: Round; arriving?: ArrivingQuestion[] | null; draft: BatchDraft; setDraft: (f: (d: BatchDraft) => BatchDraft) => void; locked: boolean; sending?: boolean; enter?: boolean;
  leaving?: boolean; earlier?: ReviewRow[]; onSend: (body: AnswersBody) => void;
}) {
  const n = round.questions.length;
  const tab = Math.max(0, Math.min(n, draft.tab));   // n: the summary
  const q = tab < n ? round.questions[tab] : null;
  const qid = useId();
  const panel = useRef<HTMLDivElement>(null);
  // the draft as of now, for what reads it in the same moment it is changed (Send answers right after a control was kept)
  const latest = useRef(draft);
  useLayoutEffect(() => { latest.current = draft; });
  const update = (f: (d: BatchDraft) => BatchDraft) => { latest.current = f(latest.current); setDraft(f); };
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const moved = useRef(false);
  const go = (i: number) => { clearTimeout(timer.current); moved.current = true; update((d) => ({ ...d, tab: Math.max(0, Math.min(n, i)) })); };
  // a question change that left focus on nothing (the row that was pressed went with its question) gives it to the panel, so the keys go on working there
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const at = document.activeElement;
    if (!at || at === document.body) panel.current?.focus({ preventScroll: true });
  }, [tab]);

  /**
   * What the dial shows, kept before the box moves on: a number set and not sent with ↵. The control is embedded (`take`): it gives what it shows as its answer,
   * as its own button would have sent it, and the box keeps it without moving on by itself (it is moving on already). The rows have nothing to give (a press is
   * kept as it is made). A number that is not one yet keeps the answer it had, and so does a question answered in the person's own words.
   */
  const take = useRef<Take | null>(null);
  const flush = () => {
    if (!q || rowsOf(q) || latest.current.answers[q.id]?.other.trim()) return;
    const s = take.current?.();
    if (s) update((d) => withAnswer(d, q, answerOfSent(q, s, d.answers[q.id])));
  };
  const next = () => { flush(); go(tab + 1); };
  const back = () => { flush(); go(tab - 1); };
  const nextAt = useRef(0);   // when Next was last pressed (SETTLE_MS)
  const open = (i: number) => { if (i === tab) return; flush(); go(i); };
  /** Skip: this question keeps Studio's pick (whatever was chosen on it goes), and the next one opens. */
  const skip = () => {
    if (!q) return;
    update((d) => { const answers = { ...d.answers }; delete answers[q.id]; return { ...d, answers }; });
    go(tab + 1);
  };
  const sendNow = (decide = false) => {
    if (locked) return;
    if (!decide) flush();
    onSend(bodyOf(round, latest.current, decide));
  };
  /** A row pressed: a pick-one's is its answer (the next question opens after a beat), a pick-several's tick goes on or off. Their own words stay beside ticks. */
  const pick = (qq: BatchQuestion, i: number) => {
    if (locked) return;
    const labels = labelsOf(qq), a = latest.current.answers[qq.id];
    if (qq.control.kind === 'multi') {
      const on = new Set(shownOn(qq, a)?.options ?? []);
      if (on.has(i)) on.delete(i); else on.add(i);
      update((d) => withAnswer(d, qq, { selected: [...on].sort((x, y) => x - y).map((k) => labels[k]).filter(Boolean), other: a?.other ?? '' }));
      return;
    }
    update((d) => withAnswer(d, qq, { selected: labels[i] ? [labels[i]] : [], other: '' }));
    clearTimeout(timer.current);
    const at = tab;
    timer.current = window.setTimeout(() => go(at + 1), ADVANCE_MS);
  };
  /** An answer from the dial (↵): kept, and the next question opens after a beat. The control is the person's again at once. */
  const answer = (at: number, qq: BatchQuestion, s: Sent) => {
    update((d) => withAnswer(d, qq, answerOfSent(qq, s, d.answers[qq.id])));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => go(at + 1), ADVANCE_MS);
    return Promise.resolve(true);
  };

  // ⌘↵ sends from anywhere in the box (or with nothing focused); ↵ moves on from a question answered with rows, and the number keys pick its rows (the dial has
  // its own keys). Never from a field or a button elsewhere (the composer, the top bar), and ↵ never in a field or on a button of the box's own
  const keys = useRef({ next, sendNow, pick, locked, q });
  useLayoutEffect(() => { keys.current = { next, sendNow, pick, locked, q }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey) return;
      const k = keys.current, card = panel.current?.closest('.k-batch');
      if (!card || k.locked) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t && t !== document.body && t !== document.documentElement && !card.contains(t)) return;
      const typing = !!t?.closest(TYPING);
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); k.sendNow(); return; }
      if (e.metaKey || e.ctrlKey || e.shiftKey || typing || !k.q || !rowsOf(k.q)) return;
      const d = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      if (d && d <= k.q.suggestions.length) { e.preventDefault(); k.pick(k.q, d - 1); return; }
      if (e.key === 'Enter' && !t?.closest('button, a[href]')) { e.preventDefault(); k.next(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // the questions as they were written: once the round comes in their place they fade over its first question (`FADE_MS`), in the same box
  const written = arriving?.length ? arriving : null;
  const [lastWritten, setLastWritten] = useState(written);
  const [fading, setFading] = useState<ArrivingQuestion[] | null>(null);
  if (written && written !== lastWritten) setLastWritten(written);
  if (!written && lastWritten) { setLastWritten(null); setFading(lastWritten); }
  useEffect(() => {
    if (!fading) return;
    const t = window.setTimeout(() => setFading(null), FADE_MS);
    return () => clearTimeout(t);
  }, [fading]);

  const a = q ? draft.answers[q.id] : undefined;
  const on = q ? shownOn(q, a) : null;
  const follow = round.batch > 1;
  if (written) {
    return (
      <AskBatch
        label={follow ? `${FOLLOW_UP}, being written` : 'Studio’s questions, being written'} arriving at={written.length - 1} enter={enter} leaving={leaving}
        where={<>{follow ? 'Writing a few follow-up questions' : 'Writing your questions'}{written.length > 1 && <span className="k-batch__header"> · <span className="k-num">{written.length}</span> so far</span>}</>}
        steps={written.map((x, i) => ({ label: x.header, mark: 'studio', live: i === written.length - 1 }))}
      >
        <BatchQueue items={written.map((x) => ({ key: x.index, header: x.header, text: x.text }))} />
      </AskBatch>
    );
  }
  const where = q
    ? <>{follow ? 'Follow-up' : 'Question'} <span className="k-num">{tab + 1}</span> of <span className="k-num">{n}</span><span className="k-batch__header"> · {q.header}</span></>
    : 'Review your answers';
  const foot = (
    <>
      <button type="button" className="k-btn k-btn--ghost k-btn--sm k-batch__back" disabled={tab === 0 || (locked && !!sending)} onClick={back}><span className="k-btn__label"><Icon name="caret-left" size="sm" />Back</span></button>
      {q && <button type="button" className="k-btn k-btn--ghost k-btn--sm" disabled={locked} {...tip('Studio keeps its pick for this one')} onClick={skip}><span className="k-btn__label">Skip</span></button>}
      {/* two buttons, not one that changes its words: Next on the last question goes with its focus (the panel takes it), and Send answers is new under the pointer */}
      {q
        ? <button key="next" type="button" className="k-btn k-btn--primary k-btn--sm" disabled={locked} onClick={() => { nextAt.current = performance.now(); next(); }}><span className="k-btn__label">Next <Kbds keys={['↵']} hint /></span></button>
        : (
          <button key="send" type="button" className="k-btn k-btn--primary k-btn--sm" disabled={locked && !sending} aria-busy={sending || undefined} onClick={() => { if (performance.now() - nextAt.current >= SETTLE_MS) sendNow(); }}>
            <span className="k-btn__label">Send answers <Kbds keys={['⌘', '↵']} hint /></span><span className="k-spinner" aria-hidden="true" />
          </button>
        )}
    </>
  );
  return (
    <AskBatch
      label={follow ? FOLLOW_UP : 'Studio’s questions'} where={where} at={tab}
      steps={round.questions.map((x) => ({ label: x.header, mark: draft.answers[x.id] ? 'yours' : 'studio' }))}
      onDecideAll={() => sendNow(true)} decideTip={tip('Send now: Studio keeps its own pick on every question')}
      panelRef={panel} locked={locked} enter={enter} leaving={leaving} foot={foot}
      fading={fading && <BatchQueue items={fading.map((x) => ({ key: x.index, header: x.header, text: x.text }))} />}
    >
      {q ? (
        <BatchAsk key={q.id} id={qid} question={q.question} lead={q.lead}>
          {q.input ? (
            <BatchTyped
              header={q.header} kind={q.input.kind} placeholder={q.input.placeholder} hint={typedHint(q)} locked={locked} max={FORM_LIMITS.otherChars}
              value={a ? a.other : q.input.value ?? ''} onChange={(v) => update((d) => withAnswer(d, q, { selected: [], other: v }))} onEnter={next}
            />
          ) : rowsOf(q) ? (
            <BatchOptions
              labelledBy={qid} multi={q.control.kind === 'multi'} locked={locked} onPick={(i) => pick(q, i)}
              on={on?.options ?? (on?.option !== undefined ? [on.option] : [])}
              options={q.suggestions.map((x, i) => ({ label: x.label, detail: x.detail, recommended: recommended(q).includes(i) }))}
              other={<BatchOther key={q.id} header={q.header} value={a?.other ?? ''} on={!!a?.other.trim()} multi={q.control.kind === 'multi'} locked={locked} max={FORM_LIMITS.otherChars} onChange={(v) => update((d) => withAnswer(d, q, withOther(q, d.answers[q.id], v)))} onEnter={next} />}
            />
          ) : (
            <>
              <AnswerControl
                line={lineFor(round, q, a)} locked={locked} sent={on?.option !== undefined ? { option: on.option } : null} enter={false} take={take}
                onAnswer={(s) => answer(tab, q, s)} onPreview={NOOP}
              />
              <p className="k-batch__pick">Recommended: {studioPick(q) || 'none'}</p>
              <div className="k-batch__opts"><BatchOther key={q.id} header={q.header} value={a?.other ?? ''} on={!!a?.other.trim()} locked={locked} max={FORM_LIMITS.otherChars} onChange={(v) => update((d) => withAnswer(d, q, withOther(q, d.answers[q.id], v)))} onEnter={next} /></div>
            </>
          )}
        </BatchAsk>
      ) : (
        <div className="k-batch__ask">
          <p className="k-batch__lead">Any question you didn’t change keeps Studio’s pick.</p>
          <BatchReview
            rows={reviewRows(round, (id) => { const y = draft.answers[id]; return y ? { id, ...y } : null; })}
            earlier={earlier?.length ? { label: 'Your first answers', rows: earlier } : undefined} note={draft.note} locked={locked} max={FORM_LIMITS.noteChars} onOpen={open} onNote={(v) => update((d) => ({ ...d, note: v }))}
          />
        </div>
      )}
    </AskBatch>
  );
}

/**
 * The round while it is written, on its own (the gallery's specimen; the page draws it as `BatchCard`'s `arriving`, so the box stays as the round comes): the box
 * with a step for each question as it arrives (the newest live), the questions so far sliding in one by one (`BatchQueue`), and nothing to press yet. `follow`:
 * it is a follow-up round.
 */
export function BatchArriving({ arriving, follow }: { arriving: ArrivingQuestion[]; follow?: boolean }) {
  if (!arriving.length) return null;
  return <BatchCard round={writtenRound(follow ? 2 : 1)} arriving={arriving} draft={EMPTY_DRAFT} setDraft={NOOP} locked onSend={NOOP} />;
}
