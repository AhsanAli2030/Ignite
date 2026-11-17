'use client';

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NOTES_MAX, NOTE_TEXT_CAP } from 'studio-shared';
import { Kbds } from '@/components/kiln/kbd';
import { Menu, MenuItem } from '@/components/kiln/menu';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { NoteView, Pointing } from './use-pointing';

/**
 * The note being written (docs/superpowers/specs/2026-11-15-pointing-design.md): a Kiln popover beside what was picked in the app, drawn in Studio's own document (the app
 * draws only outlines). Its breadcrumb is the way down from the page to the element, and each crumb is a container the pick can move to; the field has the cursor.
 * ↵ adds the note (⌘↵ adds it and sends everything now), Esc closes it. Where it sits is use-pointing.ts's (`note.place`, after each draw); it stays in the page while it fades,
 * with the words it had.
 */
export function NotePopover({ pointing }: { pointing: Pointing }) {
  const { draft } = pointing, { mount, place, text, add, cancel, crumb, delete: del } = pointing.note;
  const [kept, setKept] = useState<NoteView | null>(null);
  if (draft && draft !== kept) setKept(draft);   // what it showed stays while it fades
  const v = draft ?? kept, open = !!draft;
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { place(); });
  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });   // the cursor is in the field as it opens, and after another pick moves the note
    else input.current?.blur();
  }, [open, draft?.key]);

  const field = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(e.metaKey || e.ctrlKey); }
  };
  const root = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); cancel(); } };
  const ok = !!v && !!v.text.trim() && !v.capped;
  return (
    <div ref={mount} className="s-point-note" data-open={open ? '' : undefined} inert={!open} role="dialog" aria-label={v ? `Note on ${v.label}` : 'Note'} onKeyDown={root}>
      <div className="s-point-note__card">
        {v && (
          <>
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
            <textarea ref={input} className="s-point-note__input" rows={3} maxLength={NOTE_TEXT_CAP} value={v.text} placeholder="What should change here?" aria-label="What should change here?" onChange={(e) => text(e.target.value)} onKeyDown={field} />
            {v.capped && <p className="s-point-note__full" role="status">A request takes up to {NOTES_MAX} notes. Send these first, or remove one.</p>}
            <div className="s-point-note__bar">
              {v.editing && <button type="button" className="k-btn k-btn--ghost k-btn--sm s-point-note__del" onClick={del}><span className="k-btn__label">Delete</span></button>}
              <button type="button" className="k-btn k-btn--ghost k-btn--sm" {...tip('Cancel', 'Esc')} onClick={cancel}><span className="k-btn__label">Cancel</span></button>
              {v.send && !v.editing && <button type="button" className="k-btn k-btn--secondary k-btn--sm" disabled={!ok} {...tip('Add this note and send everything now', '⌘↵')} onClick={() => add(true)}><span className="k-btn__label">Add and send</span></button>}
              <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={!ok} onClick={() => add()}><span className="k-btn__label">{v.editing ? 'Save note' : 'Add note'}</span><Kbds keys={['↵']} /></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
