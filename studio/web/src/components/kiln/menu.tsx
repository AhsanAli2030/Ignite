'use client';

import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Kbds } from './kbd';
import { tip } from './tooltip-attrs';

/**
 * Kiln Menu (components/Menu/preview.html): a `.k-menu` panel under its trigger in a `.k-menu-anchor`. Opened with the pointer
 * it grows from the trigger; from the keyboard it opens instantly on its first row. ↓ ↑ wrap, Home, End, a letter jumps to the
 * next row starting with it, Esc closes and returns focus, Tab closes, a click outside closes. Rows close the menu on pick
 * unless `keep` (a checkbox row).
 */
type TriggerProps = {
  ref: RefObject<HTMLButtonElement | null>;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
};

const Ctx = createContext<{ close: (kbd: boolean) => void }>({ close: () => {} });

export function Menu({ label, end, className, menuClassName, trigger, children }: { label: string; end?: boolean; className?: string; /** On the panel (layout only). */ menuClassName?: string; trigger: (p: TriggerProps) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trig = useRef<HTMLButtonElement>(null);
  const focusOn = useRef<'first' | 'last' | null>(null);
  const typed = useRef({ buf: '', at: 0 });

  const rows = () => [...(panel.current?.querySelectorAll<HTMLElement>('.k-menu__item') ?? [])];
  const show = (kbd: boolean, which: 'first' | 'last' | null) => {
    const p = panel.current, t = trig.current;
    if (p && t) p.style.setProperty('--k-origin', `${Math.max(12, Math.min(p.offsetWidth - 12, t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft))}px 0`);
    focusOn.current = which;
    setInstant(kbd);
    setOpen(true);
  };
  const close = (kbd: boolean, back = kbd) => {
    setInstant(kbd);
    setOpen(false);
    if (back) trig.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const which = focusOn.current;
    focusOn.current = null;
    if (which) { const l = rows(); (which === 'last' ? l[l.length - 1] : l[0])?.focus({ preventScroll: true }); }
    const away = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) { setInstant(false); setOpen(false); } };
    // a click inside an iframe (the running app under the bar) never reaches this document: the window loses focus to the frame instead. A Tab into it is a key: nothing animates
    const intoFrame = () => setTimeout(() => { if (document.activeElement instanceof HTMLIFrameElement) { setInstant(window.Kiln.byKey()); setOpen(false); } });
    document.addEventListener('pointerdown', away);
    window.addEventListener('blur', intoFrame);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('blur', intoFrame); };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t === trig.current) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const which = e.key === 'ArrowUp' ? 'last' : 'first';
        if (open) { const l = rows(); (which === 'last' ? l[l.length - 1] : l[0])?.focus({ preventScroll: true }); } else show(true, which);
      } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(true, false); }
      return;
    }
    if (!open || !panel.current?.contains(t)) return;
    const l = rows(), i = l.indexOf(t.closest('.k-menu__item') as HTMLElement), go = (n: number) => l[(n + l.length) % l.length]?.focus({ preventScroll: true });
    if (e.key === 'ArrowDown') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); go(i <= 0 ? -1 : i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(-1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(true, false);
    else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // typeahead: letters within 600ms build a prefix; the same letter again cycles through the rows starting with it
      const now = e.timeStamp, k = typed.current;
      k.buf = now - k.at < 600 ? k.buf + e.key.toLowerCase() : e.key.toLowerCase();
      k.at = now;
      if (k.buf.length > 1 && [...k.buf].every((c) => c === k.buf[0])) k.buf = k.buf[0];
      const start = Math.max(0, i) + (k.buf.length === 1 && i >= 0 ? 1 : 0);
      for (let n = 0; n < l.length; n++) {
        const row = l[(start + n) % l.length];
        if (row.querySelector('.k-menu__label')?.textContent?.trim().toLowerCase().startsWith(k.buf)) { row.focus({ preventScroll: true }); break; }
      }
    }
  };

  return (
    <div className={cn('k-menu-anchor', className)} ref={anchor} onKeyDown={onKeyDown}>
      {trigger({ ref: trig, 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: (e) => (open ? close(e.detail === 0) : show(e.detail === 0, e.detail === 0 ? 'first' : null)) })}
      <div
        ref={panel}
        className={cn('k-menu', end && 'k-menu--end', menuClassName)}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        data-open={open ? '' : undefined}
        data-instant={instant ? '' : undefined}
        // the pointer and the keys share one highlight: hovering a row focuses it; leaving the panel clears it
        onMouseOver={(e) => { const r = (e.target as HTMLElement).closest<HTMLElement>('.k-menu__item'); if (open && r && document.activeElement !== r) r.focus({ preventScroll: true }); }}
        onMouseLeave={() => { if (open && panel.current?.contains(document.activeElement)) panel.current.focus({ preventScroll: true }); }}
      >
        <Ctx.Provider value={{ close }}>{children}</Ctx.Provider>
      </div>
    </div>
  );
}

type ItemProps = {
  label: string;
  icon?: string;
  keys?: string[];
  onSelect?: () => void;
  /** menuitemcheckbox / menuitemradio: the check sits in the leading slot. */
  checked?: boolean;
  radio?: boolean;
  /** A checkbox row keeps the menu open. */
  keep?: boolean;
  /** Why it is off; the row stays focusable and says so in its tooltip. */
  disabled?: string | null;
  /** The end slot's text when there are no keys (a page's path). */
  end?: ReactNode;
  /** The end slot's text is code (a path, an address): mono. */
  mono?: boolean;
};

export function MenuItem({ label, icon, keys, onSelect, checked, radio, keep, disabled, end, mono }: ItemProps) {
  const { close } = useContext(Ctx);
  const check = checked !== undefined;
  return (
    <button
      type="button"
      className="k-menu__item"
      role={check ? (radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem'}
      aria-checked={check ? checked : undefined}
      aria-disabled={disabled ? true : undefined}
      {...tip(disabled)}
      onClick={(e) => {
        if (disabled) return;
        onSelect?.();
        if (!keep) close(e.detail === 0);
      }}
    >
      {check ? <span className="k-menu__lead"><Icon name="check" className="k-menu__check" /></span> : icon && <Icon name={icon} />}
      <span className="k-menu__label" data-trunc>{label}</span>
      {keys ? <span className="k-menu__end"><Kbds keys={keys} hint /></span> : end != null && <span className={`k-menu__end${mono ? ' k-menu__end--mono' : ''}`}>{end}</span>}
    </button>
  );
}

export const MenuSep = () => <div className="k-menu__sep" role="separator" />;
export const MenuSection = ({ children }: { children: ReactNode }) => <div className="k-menu__section" role="presentation">{children}</div>;
