'use client';

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NOTES_MAX, NOTE_TEXT_CAP } from 'studio-shared';
import { Kbds } from '@/components/kiln/kbd';
import { Menu, MenuItem } from '@/components/kiln/menu';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { NoteView, Pointing } from './use-pointing';
import { reducedMotion } from '@/lib/reduced-motion';

/** The count of the words shows from here to the cap: nearer the start it is only noise. */
const NEAR = Math.floor(NOTE_TEXT_CAP * .8);
/** Which way the card comes from as it grows: toward what it is about (the side it sits on says where that is). */
const FROM: Record<string, [number, number]> = { right: [-1, 0], left: [1, 0], below: [0, -1], above: [0, 1], dock: [.5, .5] };

/**
 * The card grows out of the selection on a spring (Kiln.motion) and goes back the same way; reversed halfway it carries its speed. It starts a little smaller and a little
 * closer to what it is about, and scales about the tip of its tail. Only opacity and transform move. Opened or closed by a key, or with reduced motion, it just is.
 */
function useGrow(open: boolean) {
  const card = useRef<HTMLDivElement>(null), spring = useRef<KilnSpring | null>(null), stop = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {   // before paint: the card is never seen at its end state for a frame
    const el = card.current, M = window.Kiln?.motion;
    if (!el) return;
    const root = el.parentElement!, sp = (spring.current ??= M ? M.spring({ value: open ? 1 : 0, response: .3 }) : null);
    const draw = (p: number) => {
      const sheet = matchMedia('(max-width: 760px)').matches, [dx, dy] = sheet ? [0, 1] : FROM[root.dataset.side ?? 'right'] ?? [0, 0], k = 1 - p;
      el.style.opacity = String(Math.min(1, Math.max(0, p * 1.6)));
      el.style.transform = `translate3d(${(dx * 16 * k).toFixed(2)}px,${(dy * (sheet ? 22 : 16) * k).toFixed(2)}px,0) scale(${(1 - (sheet ? .03 : .12) * k).toFixed(4)})`;
    };
    const done = () => { el.style.opacity = el.style.transform = ''; };
    stop.current?.();
    if (!sp || reducedMotion() || window.Kiln.byKey?.()) { sp?.set(open ? 1 : 0); done(); return; }
    sp.to(open ? 1 : 0, open ? { response: .34, damping: .78 } : { response: .2, damping: 1 });
    draw(sp.value);
    stop.current = M.run((dt) => {
      sp.step(dt); draw(sp.value);
      if (sp.settled(.003)) { sp.set(open ? 1 : 0); done(); return false; }   // (to a hair: it ends on its end state, not a few px short of it)
    });
  }, [open]);
  useEffect(() => () => stop.current?.(), []);
  return card;
}

/**
 * The note being written (docs/superpowers/specs/2026-11-15-pointing-design.md): a Kiln popover beside what was picked in the app, drawn in Studio's own document (the app
 * draws only outlines). Its head is the number the note will have and the name of what it is about, with the way to a wider or narrower container (the crumbs) under it, and a
 * seat for the character beside them, where it listens while the note is written; the words are the card's hero; one action is the main one. ↵ adds the note (⌘↵ adds it and
 * sends everything now), Esc closes it. Where it sits is use-pointing.ts's (`note.place`, after each draw); it stays in the page while it fades, with the words it had.
 */
export function NotePopover({ pointing }: { pointing: Pointing }) {
  const { draft } = pointing, { mount, place, text, add, cancel, crumb, delete: del, seat, sit } = pointing.note;
  const [kept, setKept] = useState<NoteView | null>(null);
  if (draft && draft !== kept) setKept(draft);   // what it showed stays while it fades
  const v = draft ?? kept, open = !!draft;
  const input = useRef<HTMLTextAreaElement>(null), card = useGrow(open);
  useLayoutEffect(() => { place(); });
  useEffect(() => {
    if (open) { input.current?.focus({ preventScroll: true }); sit(); }   // the cursor is in the field as it opens, and the character comes to its seat
    else input.current?.blur();
  }, [open, draft?.key, sit]);
  useEffect(() => {   // without CSS `field-sizing` (Firefox) the field grows by its own height
    const f = input.current;
    if (!f || CSS.supports('field-sizing', 'content')) return;
    f.style.height = 'auto'; f.style.height = `${Math.min(f.scrollHeight, 176)}px`;
  }, [v?.text]);

  const field = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(e.metaKey || e.ctrlKey); }
  };
  const root = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); cancel(); } };
  const ok = !!v && !!v.text.trim() && !v.capped, len = v?.text.length ?? 0, full = len >= NOTE_TEXT_CAP;
  return (
    <div ref={mount} className="s-point-note" data-open={open ? '' : undefined} data-seat={v?.seat ? '' : undefined} inert={!open} role="dialog" aria-label={v ? `Note ${v.n} on ${v.label}` : 'Note'} onKeyDown={root}>
      <div ref={card} className="s-point-note__card">
        <span className="s-point-note__tail" aria-hidden="true" />
        {v && (
          <>
            <div className="s-point-note__head">
              <div className="s-point-note__what">
                <div className="s-point-note__title">
                  <span className="s-point-n" {...tip(v.editing ? `Note ${v.n}` : `This will be note ${v.n}`)}>{v.n}</span>
                  <span className="s-point-note__name" {...tip(v.whole !== v.label ? v.whole : null)}>{v.label}</span>
                </div>
                {v.crumbs.length > 1 && (
                  <div className="s-point-note__crumbs" role="group" aria-label="Where this is">
                    {v.crumbs.map((c, i) => {
                      const go = (level: number) => { if (v.deep && level !== v.current) { crumb(level); input.current?.focus({ preventScroll: true }); } };
                      return (
                        <Fragment key={`${c.level}:${i}`}>
                          {i > 0 && <span className="s-point-note__sep" aria-hidden="true">›</span>}
                          {c.fold ? (
                            <Menu label="More of the way down" className="s-point-note__fold" trigger={(t) => <button type="button" className="s-point-note__crumb" {...t} aria-label="More of the way down" {...tip(c.tip)}>…</button>}>
                              {c.fold.map((h) => <MenuItem key={h.level} label={h.tip ?? h.text} radio checked={h.level === v.current} onSelect={() => go(h.level)} />)}
                            </Menu>
                          ) : (
                            <button type="button" className="s-point-note__crumb" aria-current={c.level === v.current ? 'true' : undefined} aria-disabled={!v.deep || c.level === v.current ? true : undefined} {...tip(c.tip)} onClick={() => go(c.level)}>{c.text}</button>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                )}
              </div>
              {v.seat && <span ref={seat} className="s-point-note__ledge" data-cinder-small aria-hidden="true" />}
            </div>
            <textarea ref={input} className="s-point-note__input" rows={3} maxLength={NOTE_TEXT_CAP} value={v.text} placeholder="What should change here?" aria-label="What should change here?" onChange={(e) => text(e.target.value)} onKeyDown={field} />
            {v.capped && <p className="s-point-note__full" role="status">A request takes up to {NOTES_MAX} notes. Send these first, or remove one.</p>}
            <div className="s-point-note__foot">
              {v.editing && <button type="button" className="k-btn k-btn--ghost k-btn--sm s-point-note__del" onClick={del}><span className="k-btn__label">Delete</span></button>}
              {len >= NEAR && <span className="s-point-note__count" data-full={full ? '' : undefined} aria-hidden="true">{len} / {NOTE_TEXT_CAP}</span>}
              <span className="k-sr" role="status">{full ? 'This note is at its limit' : ''}</span>
              <button type="button" className="k-btn k-btn--ghost k-btn--sm s-point-note__cancel" {...tip('Close without adding', 'Esc')} onClick={cancel}><span className="k-btn__label">Cancel</span><Kbds className="s-point-note__keys" keys={['Esc']} /></button>
              {v.send && !v.editing && <button type="button" className="k-btn k-btn--secondary k-btn--sm" disabled={!ok} {...tip('Add this note and send everything now', '⌘↵')} onClick={() => add(true)}><span className="k-btn__label">Send now</span><Kbds className="s-point-note__keys" keys={['⌘', '↵']} /></button>}
              <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={!ok} onClick={() => add()}><span className="k-btn__label">{v.editing ? 'Save note' : 'Add note'}</span><Kbds className="s-point-note__keys" keys={['↵']} /></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
