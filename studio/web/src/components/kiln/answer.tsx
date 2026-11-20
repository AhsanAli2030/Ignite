'use client';

/**
 * Kiln's answers to an open question (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): large tiles (pick one, yes or no, pick several), starters
 * for your own words, the one button that sends an answer, and the quiet "Decide for me" row. They hold no state: the control in thread/controls decides what
 * is on, picked and sent. `locked`: an answer is being read, nothing can be pressed. `quick`: the last thing was a key, so nothing animates. `enter`: rises in.
 */
import type { CSSProperties, MouseEvent } from 'react';
import { Icon } from './icon';

/** The attributes that make a piece of the turn rise in, `i` pieces after the first (35ms each). */
export const rise = (enter: boolean | undefined, i: number): { 'data-enter'?: string; style?: CSSProperties } => (enter ? { 'data-enter': '', style: { '--i': i } as CSSProperties } : {});

/** What a press was made with: a pointer press has a detail (the element it came from flies a spark), a key does not. */
export type Press = (e: MouseEvent<HTMLButtonElement>) => void;
export const pressed = (e: MouseEvent<HTMLElement>) => (e.detail ? e.currentTarget : null);

export type TileItem = { label: string; detail?: string | null };

/**
 * Tiles: a number key and a label, with an optional second line. `multi`: each is a checkbox (`on` lists the ones that are on). `cols`: two side by side (yes or no).
 * `picked`: the answer that was sent. `onPeek`: the tile under the pointer or focused (null: none).
 */
export function Tiles({ items, label, multi, cols, on = [], picked = [], locked, quick, enter, onPress, onPeek }: {   // five or more are set closer (`data-dense`)
  items: TileItem[]; label: string; multi?: boolean; cols?: 2; on?: number[]; picked?: number[]; locked?: boolean; quick?: boolean; enter?: boolean;
  onPress: (i: number, e: MouseEvent<HTMLButtonElement>) => void; onPeek?: (i: number | null) => void;
}) {
  return (
    <div
      className="k-tiles" role="group" aria-label={label} data-cols={cols} data-multi={multi ? '' : undefined} data-dense={items.length >= 5 ? '' : undefined} data-locked={locked ? '' : undefined} data-quick={quick ? '' : undefined} {...rise(enter, 2)}
      onPointerLeave={() => onPeek?.(null)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onPeek?.(null); }}
    >
      {items.map((t, i) => (
        <button
          key={i} type="button" className="k-tile" disabled={locked} role={multi ? 'checkbox' : undefined} aria-checked={multi ? on.includes(i) : undefined}
          data-on={multi && on.includes(i) ? '' : undefined} data-picked={picked.includes(i) ? '' : undefined}
          onClick={(e) => onPress(i, e)} onFocus={() => onPeek?.(i)} onPointerEnter={(e) => { if (e.pointerType !== 'touch') onPeek?.(i); }}
        >
          <span className="k-tile__k" aria-hidden="true">{multi ? <Icon name="check" /> : i + 1}</span>
          <span><span className="k-tile__t">{t.label}</span>{t.detail && <span className="k-tile__d">{t.detail}</span>}</span>
        </button>
      ))}
    </div>
  );
}

/** Starters for your own words: a press sends that one as the answer. */
export function Starters({ items, picked = null, locked, enter, onPress }: { items: string[]; picked?: number | null; locked?: boolean; enter?: boolean; onPress: (i: number, e: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <div className="k-starters" data-locked={locked ? '' : undefined} {...rise(enter, 2)}>
      {items.map((s, i) => <button key={i} type="button" className="k-starter" disabled={locked} data-picked={picked === i ? '' : undefined} onClick={(e) => onPress(i, e)}>{s}</button>)}
    </div>
  );
}

/**
 * The button that sends the answer: it says the answer in words (`text`), and ↵ sends it too. `blocked`: there is no answer to send yet (`text` says what is missing); it cannot be
 * pressed, and ↵ is not offered.
 */
export function AnswerSend({ text, name, locked, blocked, enter, onPress }: { text: string; /** The whole answer, when `text` is a shorter way to say it: what assistive technology reads. */ name?: string; locked?: boolean; blocked?: boolean; enter?: boolean; onPress: Press }) {
  return (
    <button type="button" className="k-answer-send" disabled={locked || blocked} data-blocked={blocked ? '' : undefined} aria-label={name && name !== text ? `Send: ${name}` : undefined} aria-keyshortcuts={blocked ? undefined : 'Enter'} onClick={onPress} {...rise(enter, 3)}>
      <span>{text}</span><span className="k-kbd" aria-hidden="true">↵</span>
    </button>
  );
}

/** "Decide for me": a quiet row, not an answer tile. `hint`: its number key, when it has one. `picked`: it is the answer that was sent (it goes solid, as a picked tile does). */
export function AskDecide({ label, hint, picked, locked, enter, onPress }: { label: string; hint?: number; picked?: boolean; locked?: boolean; enter?: boolean; onPress: Press }) {
  return (
    <button type="button" className="k-ask__decide" disabled={locked} data-picked={picked ? '' : undefined} data-locked={locked ? '' : undefined} onClick={onPress} {...rise(enter, 4)}>
      {hint !== undefined && <span className="k-kbd k-kbd--hint" aria-hidden="true">{hint}</span>}{label}
    </button>
  );
}
