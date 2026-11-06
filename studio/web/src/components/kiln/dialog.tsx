'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * What every Kiln Dialog does while it is open (components/Dialog/README.md, Accessibility): `first` takes focus, the page behind
 * (`.s-app`) is inert, Tab and ⇧Tab cycle inside `panel`, Esc closes, and focus goes back to what had it. Put the returned
 * handler on the dialog's root `onKeyDown`.
 */
export function useDialogFocus(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>, first: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null, behind = document.querySelector('.s-app');
    behind?.setAttribute('inert', '');
    first.current?.focus();
    return () => {
      behind?.removeAttribute('inert');
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, [open, first]);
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
