'use client';

/**
 * Kiln's parts of an app's round of questions (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C4): the question box (`AskBatch`),
 * docked over the composer while the round waits, that asks one question at a time: a head that says where the person is ("Question 1 of 3 · Sign-in") with
 * Let Studio decide for the whole round, a thin bar of one step per question (filled once passed; the person's own answers in heat, Studio's picks kept quiet),
 * the open question (`BatchAsk`: the question in 16px, why it matters under it), its answers as full-width rows (`BatchOptions`: a radio or a box at the
 * start, the label, a muted one-line detail, a small "Recommended" tag on Studio's pick; the chosen row ticked on a soft fill, its number key at the end),
 * "Other…" as a quiet last row that turns into a field when pressed (`BatchOther`), and a foot for Back · Skip · Next (the page's). After the last question
 * the same box shows a compact summary (`BatchReview`: each answer a row with an Edit link, an earlier round's above it, a note), then Send. While the round
 * is being written the box shows its questions sliding in one by one (`BatchQueue`), the newest with a live dot, and nothing can be pressed. Outside the box,
 * a round once answered is one line that opens to every question and answer in full (`BatchAnswered`).
 * They hold no state but a fold's open or shut (and whether Other is being written): Studio's thread/batch.tsx decides which question is open, what each holds
 * and what the buttons do. Every word is shown whole: nothing here ends in an ellipsis. `.k-batch*` and `.k-answeredround*` in parts/ask.css; the README is
 * Ask's.
 *
 * How it moves (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3), by transform and opacity only: the box rises 12px in (`enter`) and sinks
 * 8px out (`leaving`); it is one element from the round being written to the round itself (the questions written so far fade as the first question comes in);
 * the open question slides 24px in from the side it is moved to (`data-move`), Review and Other alike; the bar's steps fill by `scaleX`; and when what it holds
 * is taller or shorter, its height settles with a glide (`useSettleBox`: its plate scales from its old height while what is drawn on it moves with its top edge,
 * the conversation above it gliding the same way, thread/settle.ts). Under reduced motion it changes at once, with fades.
 */
import { Component, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from 'react';
import { reducedMotion } from '@/lib/reduced-motion';
import { rise } from './answer';
import { Icon } from './icon';
import { Mark } from './steps';

export type BatchStep = {
  /** The question's header (16 characters at most): what its step is called. */
  label: string;
  /** Whose answer it holds: Studio's pick, still kept, or the person's own. */
  mark: 'studio' | 'yours';
  /** Its question is being written (the round is not ready yet). */
  live?: boolean;
};

const WHOSE: Record<BatchStep['mark'], string> = { studio: 'Studio’s pick', yours: 'your answer' };

/**
 * The box. `steps`: one per question, the bar's steps (each is where its answer flies from on Send). `at`: the open question (`steps.length`: the summary).
 * `where`: the head's words ("Question 1 of 3", "Review your answers"). `onDecideAll`: Let Studio decide, for the whole round (none while it is written).
 * `panelRef`: the panel, which the page may give focus to when the question changes (it can take it, with no outline). `locked`: the answers are on their way.
 * `enter`: the box rises in. `arriving`: the round is being written.
 */
export function AskBatch({ label, where, steps, at, onDecideAll, decideTip, panelRef, locked, enter, leaving, arriving, foot, fading, children }: {
  label: string; where: ReactNode; steps: BatchStep[]; at: number; onDecideAll?: () => void; decideTip?: { 'data-tip'?: string }; panelRef?: Ref<HTMLDivElement>;
  locked?: boolean; enter?: boolean; arriving?: boolean; foot?: ReactNode; children: ReactNode;
  /** The box is going (its round was sent): it sinks out, and nothing in it can be pressed. */
  leaving?: boolean;
  /** What the panel held before, fading out over what comes in (the questions as they were written, as the round's first question comes in). */
  fading?: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  // where the box moved to (`data-move`): on to a later question or the summary, back to an earlier one, or from the round being written to the round
  const [was, setWas] = useState({ at, arriving: !!arriving });
  const [move, setMove] = useState<'on' | 'back' | 'swap' | null>(null);
  if (was.at !== at || was.arriving !== !!arriving) {
    setWas({ at, arriving: !!arriving });
    setMove(was.arriving && !arriving ? 'swap' : arriving ? null : at > was.at ? 'on' : 'back');
  }
  useSettleBox(box, arriving ? `a:${steps.length}` : `q:${at}`, !!arriving, !!leaving);
  return (
    <>
    <Outgoing box={box} at={at} arriving={!!arriving} />
    <section
      ref={box} className="k-batch" aria-label={label} data-locked={locked ? '' : undefined} data-arriving={arriving ? '' : undefined} data-leaving={leaving ? '' : undefined}
      inert={leaving || undefined} {...rise(enter, 0)}
    >
      <div className="k-batch__head">
        <p className="k-batch__where">
          {arriving && <span className="k-live" aria-hidden="true" />}
          {/* (the live region stays one element: what it says changes, with a fade, and is read out) */}
          <span className="k-batch__now" aria-live="polite"><span key={arriving ? 'arriving' : at} className="k-batch__nowin" data-move={move ? '' : undefined}>{where}</span></span>
        </p>
        {onDecideAll && <button type="button" className="k-batch__decide" disabled={locked} {...decideTip} onClick={onDecideAll}>Let Studio decide</button>}
      </div>
      <ol className="k-batch__steps" aria-hidden="true">
        {steps.map((t, i) => (
          <li
            key={i} className="k-batch__step" style={{ '--i': i } as CSSProperties} title={t.label}
            data-s={arriving ? (t.live ? 'live' : 'done') : i < at ? 'done' : i === at ? 'now' : 'todo'} data-mark={t.mark}
          />
        ))}
      </ol>
      <span className="k-sr">{steps.map((t, i) => `${i + 1}. ${t.label}, ${t.live ? 'being written' : WHOSE[t.mark]}`).join('; ')}</span>
      <div ref={panelRef} className="k-batch__panel" tabIndex={-1}>
        {fading && <div className="k-batch__fading" aria-hidden="true" inert>{fading}</div>}
        {/* the open question (or the summary), a view of its own each time it changes: it slides in from the side it was moved to */}
        <div key={arriving ? 'arriving' : at} className="k-batch__view" data-move={move ?? undefined}>{children}</div>
      </div>
      {foot && <div className="k-batch__foot">{foot}</div>}
    </section>
    </>
  );
}

/** How long the outgoing question takes to leave (Kiln's `--dur-base`), as the next comes in over the same time. */
const OUT_MS = 200;
type Picture = { el: HTMLElement; at: DOMRect; panel: DOMRect; dx: number };

/**
 * The question the box moves away from, crossfading with the one it moves to: just before the box changes (a class's `getSnapshotBeforeUpdate`), a copy of
 * what its panel shows is taken, and once it has changed the copy is laid where it was, over the box, and leaves the way the box moves (24px and a fade) while the
 * next question comes in. The copy is a picture only: it is outside the box (nothing in it is the box's own, to press, to read out or to find), inert and hidden from
 * assistive technology, and it is gone after `OUT_MS`. None while the round is being written (its questions slide in by themselves), nor under reduced motion.
 */
class Outgoing extends Component<{ box: RefObject<HTMLElement | null>; at: number; arriving: boolean }> {
  getSnapshotBeforeUpdate(prev: { at: number; arriving: boolean }): Picture | null {
    if (prev.at === this.props.at || prev.arriving || this.props.arriving || reducedMotion()) return null;
    const panel = this.props.box.current?.querySelector<HTMLElement>(':scope > .k-batch__panel'), view = panel?.querySelector<HTMLElement>(':scope > .k-batch__view');
    if (!panel || !view) return null;
    const el = view.cloneNode(true) as HTMLElement;
    // a field keeps what was typed in it, and nothing in the copy is named twice in the page
    const from = view.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'), to = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
    from.forEach((f, i) => { if (to[i]) to[i].value = f.value; });
    for (const n of [el, ...el.querySelectorAll('[id]')]) n.removeAttribute('id');
    el.removeAttribute('data-move');
    return { el, at: view.getBoundingClientRect(), panel: panel.getBoundingClientRect(), dx: this.props.at > prev.at ? -24 : 24 };
  }

  componentDidUpdate(_p: unknown, _s: unknown, pic: Picture | null) {
    if (!pic) return;
    const frame = document.createElement('div');
    frame.className = 'k-batch-ghost';
    frame.setAttribute('aria-hidden', 'true');
    frame.inert = true;
    Object.assign(frame.style, { left: `${pic.panel.left}px`, top: `${pic.panel.top}px`, width: `${pic.panel.width}px`, height: `${pic.panel.height}px` });
    Object.assign(pic.el.style, { position: 'absolute', left: `${pic.at.left - pic.panel.left}px`, top: `${pic.at.top - pic.panel.top}px`, width: `${pic.at.width}px` });
    frame.append(pic.el);
    document.body.append(frame);
    // it leaves sideways and fades; and it goes down or up with the box's top edge as the box's height settles (useSettleBox), so it stays under the head
    const now = this.props.box.current?.querySelector(':scope > .k-batch__panel')?.getBoundingClientRect(), dy = now ? now.top - pic.panel.top : 0;
    if (Math.abs(dy) >= 1) frame.animate([{ translate: '0 0' }, { translate: `0 ${dy}px` }], { duration: SETTLE_MS, easing: EASE_OUT, fill: 'forwards' });
    const a = pic.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${pic.dx}px)` }], { duration: OUT_MS, easing: EASE_OUT, fill: 'forwards' });
    const done = () => frame.remove();
    a.onfinish = a.oncancel = done;
    window.setTimeout(done, OUT_MS * 2);   // (a page left meanwhile leaves no copy behind)
  }

  render() { return null; }
}

/** How long the box's height settles: the conversation above it glides as long (thread/settle.ts), on the same curve (Kiln's `--ease-out`). */
const SETTLE_MS = 280, EASE_OUT = 'cubic-bezier(.23, 1, .32, 1)';

/** An element's top in the box, as laid out (no transform of its own or of what holds it; a scrolled panel's scroll taken off). */
function topIn(el: HTMLElement, box: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  for (let p = el.parentElement; p && p !== box; p = p.parentElement) y -= p.scrollTop;
  return y;
}
/** The glide each part is in (on `translate`: their own entrances are `transform`s), and the plate's (`::before`, on `transform`). */
const glides = new WeakMap<Element, Animation>();
const plates = new WeakMap<Element, Animation>();
/** How far a part's glide still has it drawn from its place. */
const glideOf = (el: Element) => { if (!glides.get(el)) return 0; const t = getComputedStyle(el).translate; return t === 'none' ? 0 : parseFloat(t.split(' ')[1] ?? '0') || 0; };
/** How tall the plate is drawn, of the box's height, while it glides. */
const plateOf = (el: Element) => { if (!plates.get(el)) return 1; const t = getComputedStyle(el, '::before').transform; return t === 'none' ? 1 : new DOMMatrixReadOnly(t).d || 1; };

/**
 * The box's height settles instead of jumping when what it holds changes (`key`: the question open, or how many are written so far): the box stands on the
 * composer, so it grows and shrinks at its top. Its plate (`::before`) scales from its old height to its new one, held at its foot, and what is drawn on it moves
 * with its top edge: the head and the bar, the open question (or each question being written, `arriving`) glide from where they were drawn to their places, on
 * `translate`. The panel does not scroll meanwhile. Nothing moves while it leaves, the first time it is drawn, or under reduced motion; anything else that
 * changes its height (a note written over two lines) is not a move.
 */
function useSettleBox(box: RefObject<HTMLElement | null>, key: string, arriving: boolean, leaving: boolean) {
  const last = useRef<{ key: string; h: number; at: Map<Element, number> } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const parts = [...el.querySelectorAll<HTMLElement>(`:scope > .k-batch__head, :scope > .k-batch__steps${arriving ? ', .k-batch__queued' : ''}`)];
    const h = el.offsetHeight, was = last.current;
    // where each part sits above the box's foot (the box moves as the composer under it grows: what is kept is where things are in the box)
    const at = new Map<Element, number>(parts.map((p) => [p, topIn(p, el) - h]));
    last.current = { key, h, at };
    if (!was || was.key === key || leaving || reducedMotion() || Math.abs(h - was.h) < 2) return;
    const moved: [HTMLElement, number][] = [];
    for (const p of parts) {
      const before = was.at.get(p);
      if (before !== undefined) moved.push([p, before + glideOf(p) - at.get(p)!]);
    }
    // what came in with this change (the open question, what fades out under it) moves as the bar does: they are drawn under it
    const bar = moved.find(([p]) => p.classList.contains('k-batch__steps'))?.[1] ?? 0;
    if (!arriving) for (const p of el.querySelectorAll<HTMLElement>(':scope > .k-batch__panel > *')) moved.push([p, bar]);
    const from = Math.max(0.05, (plateOf(el) * was.h) / h);
    for (const [p] of moved) glides.get(p)?.cancel();
    plates.get(el)?.cancel();
    for (const [p, y] of moved) if (Math.abs(y) >= 1) glides.set(p, p.animate([{ translate: `0 ${y}px` }, { translate: '0 0' }], { duration: SETTLE_MS, easing: EASE_OUT }));
    plates.set(el, el.animate([{ transform: `scaleY(${from})` }, { transform: 'none' }], { duration: SETTLE_MS, easing: EASE_OUT, pseudoElement: '::before' }));
    el.setAttribute('data-settling', '');   // (the panel does not scroll while what it holds glides: no scrollbar comes and goes)
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => el.removeAttribute('data-settling'), SETTLE_MS);
  });
}

/** The open question: its words in 16px (`id`: what names its answers), why it matters under it, then its answers (`children`). */
export function BatchAsk({ id, question, lead, children }: { id: string; question: string; lead?: string; children: ReactNode }) {
  return (
    <div className="k-batch__ask">
      <div className="k-batch__qhead">
        <p className="k-batch__q" id={id}>{question}</p>
        {lead?.trim() && <p className="k-batch__lead">{lead.trim()}</p>}
      </div>
      {children}
    </div>
  );
}

export type BatchOption = { label: string; detail?: string | null; recommended?: boolean };

/**
 * A question's answers, one full-width row each: a radio (`multi`: a box) at the start, ticked when the row is chosen (`on`), the label with "Recommended" on
 * Studio's pick, a muted one-line detail, and the number key that picks it at the end. `labelledBy`: the question. `other`: the Other row, last in the list.
 */
export function BatchOptions({ labelledBy, options, on, multi, locked, onPick, other }: {
  labelledBy: string; options: BatchOption[]; on: number[]; multi?: boolean; locked?: boolean; onPick: (i: number) => void; other?: ReactNode;
}) {
  return (
    <div className="k-batch__opts" role={multi ? 'group' : 'radiogroup'} aria-labelledby={labelledBy} data-multi={multi ? '' : undefined}>
      {options.map((o, i) => {
        const chosen = on.includes(i);
        return (
          <button
            key={i} type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={chosen} className="k-batch__opt" data-on={chosen ? '' : undefined}
            disabled={locked} onClick={() => onPick(i)} style={{ '--i': i } as CSSProperties}
          >
            <span className="k-batch__tick" aria-hidden="true"><Icon name="check" size="sm" /></span>
            <span className="k-batch__optmain">
              <span className="k-batch__optlabel">{o.label}{o.recommended && <span className="k-batch__rec">Recommended</span>}</span>
              {o.detail?.trim() && <span className="k-batch__optdetail">{o.detail.trim()}</span>}
            </span>
            {i < 9 && <kbd className="k-batch__key" aria-hidden="true">{i + 1}</kbd>}
          </button>
        );
      })}
      {other}
    </div>
  );
}

/**
 * A question's Other row: quiet ("Other…") until pressed, then a field for the person's own words, one line, which stays open while it has any. Chosen
 * (`on`: the words are the answer) it is ticked as a row is. `header`: the question's, which names the field for assistive technology. Enter is `onEnter`
 * (the page moves on); ⌘↵ is left to the box. `max`: the most it takes. `multi`: its tick is a box.
 */
export function BatchOther({ header, value, on, multi, locked, max, onChange, onEnter }: {
  header: string; value: string; on?: boolean; multi?: boolean; locked?: boolean; max?: number; onChange: (v: string) => void; onEnter?: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const open = writing || !!value.trim();
  useEffect(() => { if (writing) field.current?.focus({ preventScroll: true }); }, [writing]);
  // the row turns into a field and back as the box moves between questions: what is in it slides in from the side it is going to (`data-move`)
  const [was, setWas] = useState(open);
  const [move, setMove] = useState<'on' | 'back' | null>(null);
  if (was !== open) { setWas(open); setMove(open ? 'on' : 'back'); }
  if (!open) {
    return (
      <button type="button" className="k-batch__opt k-batch__opt--other" data-move={move ?? undefined} disabled={locked} onClick={() => setWriting(true)}>
        <span className="k-batch__tick" aria-hidden="true"><Icon name="pencil-simple" size="sm" /></span>
        <span className="k-batch__optmain"><span className="k-batch__optlabel">Other…</span></span>
      </button>
    );
  }
  return (
    <label className="k-batch__opt k-batch__opt--writing" data-move={move ?? undefined} data-on={on ? '' : undefined} data-multi={multi ? '' : undefined}>
      <span className="k-batch__tick" aria-hidden="true"><Icon name="check" size="sm" /></span>
      <input
        ref={field} className="k-batch__field" type="text" value={value} disabled={locked} maxLength={max} placeholder="Say it in your own words" aria-label={`Other: your own answer to “${header}”`}
        autoComplete="off" spellCheck onChange={(e) => onChange(e.target.value)} onBlur={() => { if (!value.trim()) setWriting(false); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !value.trim()) { e.preventDefault(); setWriting(false); return; }
          if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter?.(); }
        }}
      />
    </label>
  );
}

/**
 * A typed answer (a website's facts, asked by Studio itself: the email its forms send to, an address, opening hours): one field of its kind (an email, a phone
 * number, words) with its icon, prefilled with Studio's pick (`value`, the account's email) and an example as its placeholder; ↵ moves on, as the Other box's
 * does. `hint` says what a blank answer keeps.
 */
export function BatchTyped({ header, kind, value, placeholder, hint, locked, max, onChange, onEnter }: {
  header: string; kind: 'email' | 'phone' | 'text'; value: string; placeholder?: string; hint?: string; locked?: boolean; max?: number; onChange: (v: string) => void; onEnter?: () => void;
}) {
  const icon = kind === 'email' ? 'envelope-simple' : kind === 'phone' ? 'phone' : /hour|open/i.test(header) ? 'clock' : /address|visit|where/i.test(header) ? 'map-pin' : 'pencil-simple';
  return (
    <div className="k-batch__opts">
      <label className="k-batch__opt k-batch__opt--writing" data-on={value.trim() ? '' : undefined}>
        <span className="k-batch__tick" aria-hidden="true"><Icon name={icon} size="sm" /></span>
        <input
          className="k-batch__field" type={kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : 'text'} value={value} disabled={locked} maxLength={max} placeholder={placeholder}
          aria-label={header} autoComplete={kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : 'off'} spellCheck={kind === 'text'}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter?.(); } }}
        />
      </label>
      {hint && <p className="k-batch__pick">{hint}</p>}
    </div>
  );
}

export type ReviewRow = { label: string; answer: string; studio: boolean };

/**
 * The summary after the last question: a row per question (its header, its answer in words, "Studio’s pick" on one that keeps it, and Edit, which is
 * `onOpen`), then the note. `earlier`: a round answered before this one (a follow-up's lists the first round's answers too), above under its own small
 * heading, to read only: they were sent with that round.
 */
export function BatchReview({ rows, earlier, note, locked, max, onOpen, onNote }: {
  rows: ReviewRow[]; earlier?: { label: string; rows: ReviewRow[] }; note: string; locked?: boolean; max?: number; onOpen: (i: number) => void; onNote: (v: string) => void;
}) {
  const line = (r: ReviewRow) => <span className="k-batch__rowa">{r.answer}{r.studio && <span className="k-batch__tag">Studio’s pick</span>}</span>;
  return (
    <>
      {!!earlier?.rows.length && (
        <div className="k-batch__earlier" role="group" aria-label={earlier.label}>
          <p className="k-batch__h" aria-hidden="true">{earlier.label}</p>
          <ul className="k-batch__review" data-earlier="">
            {earlier.rows.map((r, i) => <li key={i} className="k-batch__row" data-studio={r.studio ? '' : undefined}><span className="k-batch__rowq">{r.label}</span>{line(r)}</li>)}
          </ul>
          {rows.length > 0 && <p className="k-batch__h" aria-hidden="true">Now</p>}
        </div>
      )}
      <ol className="k-batch__review">
        {rows.map((r, i) => (
          <li key={i} className="k-batch__row" data-studio={r.studio ? '' : undefined}>
            <span className="k-batch__rowq">{r.label}</span>
            {line(r)}
            <button type="button" className="k-batch__edit" disabled={locked} aria-label={`Edit ${r.label}: ${r.answer}${r.studio ? ', Studio’s pick' : ''}`} onClick={() => onOpen(i)}>Edit</button>
          </li>
        ))}
      </ol>
      <label className="k-batch__note">
        <span className="k-batch__notelabel">Anything else Studio should know? <span className="k-batch__optional">Optional</span></span>
        <textarea className="k-batch__field" rows={2} value={note} disabled={locked} maxLength={max} onChange={(e) => onNote(e.target.value)} />
      </label>
    </>
  );
}

export type QueuedQuestion = { key: string | number; header: string; text: string };

/**
 * The questions of a round as they are written, inside the box while it arrives: each slides in as it lands, its header small over it, the newest with a
 * live dot (it is the one being written). Nothing in it can be pressed.
 */
export function BatchQueue({ items }: { items: QueuedQuestion[] }) {
  // the question that was being written steps back to the size of the others as the next one comes in: a scale from its old size, not a font size that grows
  // and shrinks (Kiln's `.k-batch__arriving`: 16px while live, 14px after)
  const list = useRef<HTMLOListElement>(null);
  const n = useRef(items.length);
  useLayoutEffect(() => {
    const was = n.current;
    n.current = items.length;
    if (items.length <= was || was < 1 || reducedMotion()) return;
    const p = list.current?.children[was - 1]?.querySelector('.k-batch__arriving');
    p?.animate([{ scale: `${16 / 14}` }, { scale: '1' }], { duration: 280, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  }, [items.length]);
  return (
    <ol ref={list} className="k-batch__queue" aria-label="The questions so far">
      {items.map((x, i) => (
        <li key={x.key} className="k-batch__queued" data-live={i === items.length - 1 ? '' : undefined}>
          <span className="k-batch__qtab">{x.header}</span>
          <p className="k-batch__arriving">{x.text}</p>
        </li>
      ))}
    </ol>
  );
}

export type AnsweredRow = { header: string; question: string; answer: string; studio: boolean };

/**
 * A round once it is answered: one line ("You answered 3 questions"; with some left to Studio's pick, the person's own count and theirs: "You answered 1 question ·
 * 3 left to Studio"; all of them left: "4 questions, left to Studio"; a note), a press opens it to every question and its answer in full, the note last. `label`:
 * what the group is called for assistive technology. `lineRef`: the line's button, which the page may give focus to as the round is listed.
 */
export function BatchAnswered({ label, rows, note, lineRef }: { label: string; rows: AnsweredRow[]; note?: string; lineRef?: Ref<HTMLButtonElement> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const questions = (k: number) => (k === 1 ? '1 question' : `${k} questions`);
  const n = rows.length, kept = rows.filter((r) => r.studio).length;
  const said = kept === n ? `${questions(n)}, left to Studio` : `You answered ${questions(n - kept)}`;   // (the person's own answers: those left to Studio are counted after)
  const more = [kept && kept < n ? `${kept} left to Studio` : '', note?.trim() ? 'with a note' : ''].filter(Boolean).join(' · ');
  return (
    <div className="k-answeredround" role="group" aria-label={label} data-open={open ? '' : undefined}>
      <button ref={lineRef} type="button" className="k-answeredround__line" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span className="k-answeredround__mark"><Mark s="done" /></span>
        <span className="k-answeredround__said">{said}{more && <span className="k-answeredround__more"> · {more}</span>}</span>
        <span className="k-answeredround__show">{open ? 'Hide' : 'Show'}<Icon name="caret-right" size="sm" /></span>
      </button>
      <div className="k-answeredround__sum" id={id} data-open={open ? '' : undefined} inert={!open}>
        <div className="k-answeredround__clip">
          <ol className="k-answeredround__rows">
            {rows.map((r, i) => (
              <li key={i} className="k-answeredround__row" data-studio={r.studio ? '' : undefined}>
                <span className="k-answeredround__header">{r.header}</span>
                <span className="k-answeredround__q">{r.question}</span>
                <span className="k-answeredround__a">{r.answer}{r.studio && <span className="k-batch__tag">Studio’s pick</span>}</span>
              </li>
            ))}
            {note?.trim() && (
              <li className="k-answeredround__row">
                <span className="k-answeredround__header">Your note</span>
                <span className="k-answeredround__a">{note.trim()}</span>
              </li>
            )}
          </ol>
        </div>
      </div>
    </div>
  );
}
