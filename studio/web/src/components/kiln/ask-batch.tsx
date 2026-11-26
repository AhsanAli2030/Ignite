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
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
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
export function AskBatch({ label, where, steps, at, onDecideAll, decideTip, panelRef, locked, enter, arriving, foot, children }: {
  label: string; where: ReactNode; steps: BatchStep[]; at: number; onDecideAll?: () => void; decideTip?: { 'data-tip'?: string }; panelRef?: Ref<HTMLDivElement>;
  locked?: boolean; enter?: boolean; arriving?: boolean; foot?: ReactNode; children: ReactNode;
}) {
  return (
    <section className="k-batch" aria-label={label} data-locked={locked ? '' : undefined} data-arriving={arriving ? '' : undefined} {...rise(enter, 0)}>
      <div className="k-batch__head">
        <p className="k-batch__where">{arriving && <span className="k-live" aria-hidden="true" />}<span className="k-batch__now" aria-live="polite">{where}</span></p>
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
      <div ref={panelRef} className="k-batch__panel" tabIndex={-1}>{children}</div>
      {foot && <div className="k-batch__foot">{foot}</div>}
    </section>
  );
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
  if (!open) {
    return (
      <button type="button" className="k-batch__opt k-batch__opt--other" disabled={locked} onClick={() => setWriting(true)}>
        <span className="k-batch__tick" aria-hidden="true"><Icon name="pencil-simple" size="sm" /></span>
        <span className="k-batch__optmain"><span className="k-batch__optlabel">Other…</span></span>
      </button>
    );
  }
  return (
    <label className="k-batch__opt k-batch__opt--writing" data-on={on ? '' : undefined} data-multi={multi ? '' : undefined}>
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
  return (
    <ol className="k-batch__queue" aria-label="The questions so far">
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
 * A round once it is answered: one line ("You answered 3 questions", how many were left to Studio's pick, a note), a press opens it to every question and its answer in full, the
 * note last. `label`: what the group is called for assistive technology. `lineRef`: the line's button, which the page may give focus to as the round is listed.
 */
export function BatchAnswered({ label, rows, note, lineRef }: { label: string; rows: AnsweredRow[]; note?: string; lineRef?: Ref<HTMLButtonElement> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const kept = rows.filter((r) => r.studio).length, n = rows.length, q = n === 1 ? '1 question' : `${n} questions`;
  const said = kept === n ? `${q}, left to Studio` : `You answered ${q}`;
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
