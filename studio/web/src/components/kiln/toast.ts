/**
 * Kiln Toast (components/Toast): a floating confirmation of something that already happened. Imperative, like Kiln's own
 * runtime: `toast({ text })` from any handler. Neutral and success stay 4s, undo and the first build 6s, an error 8s; hovering
 * or focusing a toast pauses its timer. At most three at once (a fourth removes the oldest), newest at the bottom. The first
 * build's toast carries Cinder's mark unless the page has the live Cinder (one Cinder per page).
 */

import { liveCinderShown } from '@/hooks/use-cinder';

export type ToastKind = 'neutral' | 'success' | 'error' | 'undo' | 'build';
export type ToastOptions = {
  text: string;
  kind?: ToastKind;
  /** `undo`: Undo. `build`: Open (the first build of a project passes; Cinder flashes). */
  onAct?: () => void;
};

const MS: Record<ToastKind, number> = { neutral: 4000, success: 4000, error: 8000, undo: 6000, build: 6000 };
const GLYPH: Partial<Record<ToastKind, string>> = { success: 'check-circle', error: 'warning-circle' };
const ACTION: Partial<Record<ToastKind, string>> = { undo: 'Undo', build: 'Open' };
const MAX = 3;
const EXIT_MS = 180;   // --dur-exit

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function stack(): HTMLElement {
  let s = document.querySelector<HTMLElement>('.k-toast-stack');
  if (!s) {
    s = document.createElement('div');
    s.className = 'k-toast-stack';
    s.setAttribute('aria-live', 'polite');
    document.body.appendChild(s);
  }
  return s;
}

/** The others move to their new place (FLIP) when one comes or goes. */
function flip(s: HTMLElement, change: () => void) {
  const before = new Map<Element, number>();
  for (const t of s.children) before.set(t, t.getBoundingClientRect().top);
  change();
  if (reduced()) return;
  for (const t of s.children) {
    const was = before.get(t);
    if (was === undefined) continue;
    const d = was - t.getBoundingClientRect().top;
    if (d) t.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  }
}

function leave(s: HTMLElement, t: HTMLElement) {
  if (t.hasAttribute('data-exit')) return;
  t.setAttribute('data-exit', '');
  setTimeout(() => flip(s, () => t.remove()), reduced() ? 0 : EXIT_MS);
}

export function toast({ text, kind = 'neutral', onAct }: ToastOptions): void {
  const s = stack();
  const ms = MS[kind];
  const t = document.createElement('div');
  t.className = 'k-toast';
  t.dataset.kind = kind === 'undo' ? 'neutral' : kind;
  t.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  t.setAttribute('data-enter', '');
  t.style.setProperty('--k-ms', `${ms}ms`);

  const glyph = GLYPH[kind];
  if (glyph) t.insertAdjacentHTML('beforeend', window.Kiln.icon(glyph, 'k-toast__glyph'));
  if (kind === 'build' && !liveCinderShown()) t.insertAdjacentHTML('beforeend', '<span class="k-cinder k-toast__glyph" data-cinder="mark" data-scale="2" data-mood="done"></span>');
  const label = document.createElement('span');
  label.className = 'k-toast__text';
  label.textContent = text;
  t.appendChild(label);
  const act = ACTION[kind];
  if (act) {
    t.insertAdjacentHTML('beforeend', `<button type="button" class="k-btn k-btn--ghost k-btn--sm" data-act><span class="k-btn__label">${act}</span></button>`);
  }
  if (kind === 'error') {
    t.insertAdjacentHTML('beforeend', `<button type="button" class="k-iconbtn k-iconbtn--xs" aria-label="Dismiss" data-tip="Dismiss" data-x>${window.Kiln.icon('x', 'k-i--sm')}</button>`);
  }
  if (kind === 'undo') t.insertAdjacentHTML('beforeend', '<span class="k-toast__bar"></span>');

  const live = [...s.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !x.hasAttribute('data-exit'));
  if (live.length >= MAX) leave(s, live[0]);
  flip(s, () => s.appendChild(t));
  const cinder = t.querySelector('.k-cinder');
  if (cinder) window.Kiln.cinder.mount(cinder);
  void t.offsetWidth;   // commit data-enter first, so removing it runs the slide in
  t.removeAttribute('data-enter');

  // the timer pauses while the pointer or focus is on the toast (each counts once)
  let left = ms;
  let started = Date.now();
  let holds = 0;
  let timer = setTimeout(() => leave(s, t), left);
  const pause = () => { if (holds++ === 0) { clearTimeout(timer); left -= Date.now() - started; } };
  const resume = () => {
    if (holds === 0 || --holds > 0) return;
    started = Date.now();
    timer = setTimeout(() => leave(s, t), Math.max(left, 800));
  };
  t.addEventListener('pointerenter', pause);
  t.addEventListener('pointerleave', resume);
  t.addEventListener('focusin', pause);
  t.addEventListener('focusout', resume);
  t.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (target.closest('[data-x]')) leave(s, t);
    if (target.closest('[data-act]')) { leave(s, t); onAct?.(); }
  });
}

toast.success = (text: string) => toast({ text, kind: 'success' });
toast.error = (text: string) => toast({ text, kind: 'error' });
