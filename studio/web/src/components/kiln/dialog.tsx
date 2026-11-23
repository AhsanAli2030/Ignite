'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

/** Where the pointer was last pressed, and when: a dialog opened by a press grows from there. */
const press = { x: 0, y: 0, at: -1e9 };
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => { press.x = e.clientX; press.y = e.clientY; press.at = performance.now(); }, true);

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * What every Kiln Dialog does while it is open (components/Dialog/README.md, Accessibility): `first` takes focus, the page behind
 * (`.s-app`) is inert, Tab and ⇧Tab cycle inside `panel`, Esc closes, and focus goes back to what had it. Put the returned
 * handler on the dialog's root `onKeyDown`.
 *
 * Motion (Kiln's Dialog CSS does it): opened with the pointer it grows from the point that was pressed (`--k-px`, `--k-py`), and leaves
 * the way it came; opened or closed from the keyboard it shows no motion (`data-instant` on the root).
 */
export function useDialogFocus(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>, first: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const p = panel.current, root = p?.closest<HTMLElement>('.k-dialog');
    if (!p || !root) return;
    root.toggleAttribute('data-instant', window.Kiln.byKey());
    // grows from what was pressed (a press in the last second and a half; a dialog opened by anything else comes from its middle). Kiln's CSS turns the point
    // into the panel's own origin, so nothing here reads the layout.
    if (open) {
      if (performance.now() - press.at < 1500) { p.style.setProperty('--k-px', `${press.x}px`); p.style.setProperty('--k-py', `${press.y}px`); }
      else { p.style.removeProperty('--k-px'); p.style.removeProperty('--k-py'); }
    }   // closing keeps it: it leaves by the way it came
  }, [open, panel]);
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null, behind = document.querySelector('.s-app');
    behind?.setAttribute('inert', '');
    first.current?.focus();
    // The page can be hidden under an open dialog: React hides it whole (`display: none`) while a view's code loads, and the browser lets the focus go to the body,
    // where Esc and Tab reach nothing of the dialog. When the panel is drawn again with the focus on the body, `first` takes it back.
    const drawn = new ResizeObserver(() => { if (document.activeElement === document.body) first.current?.focus(); });
    if (panel.current) drawn.observe(panel.current);
    return () => {
      drawn.disconnect();
      behind?.removeAttribute('inert');
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, [open, first, panel]);
  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const all = [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
  };
}

/**
 * Kiln Dialog, the confirm variant (components/Dialog/preview.html): the title asks the question, one or two sentences say what
 * changes and what stays, then Cancel and the primary. The primary has focus (↵ confirms); the rest is `useDialogFocus`. It stays
 * mounted so it fades out; its words stay until it has.
 */
export function ConfirmDialog({ open, title, body, confirm, onConfirm, onClose }: {
  open: boolean;
  title: string;
  body: string;
  /** The primary's verb ("Restore"). */
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const ok = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState({ title, body });
  if (open && (words.title !== title || words.body !== body)) setWords({ title, body });
  const onKeyDown = useDialogFocus(open, onClose, panel, ok);

  return (
    <div className="k-dialog" data-open={open ? '' : undefined} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div ref={panel} className="k-dialog__panel" role="alertdialog" aria-modal="true" aria-labelledby={`${id}t`} aria-describedby={`${id}b`} inert={!open}>
        <h2 className="k-dialog__title" id={`${id}t`}>{words.title}</h2>
        <p className="k-dialog__body" id={`${id}b`}>{words.body}</p>
        <div className="k-dialog__actions">
          <button type="button" className="k-btn k-btn--secondary" onClick={onClose}><span className="k-btn__label">Cancel</span></button>
          <button ref={ok} type="button" className="k-btn k-btn--primary" onClick={() => { onClose(); onConfirm(); }}><span className="k-btn__label">{confirm}</span></button>
        </div>
      </div>
    </div>
  );
}
