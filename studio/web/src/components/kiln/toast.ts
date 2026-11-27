/**
 * Kiln Toast (components/Toast): a floating confirmation of something that already happened. Imperative, like Kiln's own
 * runtime: `toast({ text })` from any handler. Neutral and success stay 4s, undo and the first build 6s, an error 8s; hovering
 * or focusing a toast pauses its timer. At most three at once (a fourth removes the oldest), newest at the bottom. The first
 * build's toast carries Cinder's mark unless the page has the live Cinder (one Cinder per page).
 *
 * Motion: it comes in from 24px below and leaves the way it came (both are CSS transitions, so an interruption turns it round from where
 * it is). A toast can be swiped to the right: it follows the pointer 1:1 with the grab offset after 10px, rubber-bands to the left, and on
 * release it flies off with the pointer's speed if its projected endpoint is past 40% of its width, otherwise springs back (Kiln.motion).
 * The others slide into the room it leaves on the `translate` property, also a transition.
 *
 * A neutral toast may follow what it says with one action, Open (`onAct`: the same small ghost button as Undo's), and a toast with an
 * action stays 6s.
 */

import { liveCinderShown } from '@/hooks/use-cinder';
import { reducedMotion } from '@/lib/reduced-motion';

export type ToastKind = 'neutral' | 'success' | 'error' | 'undo' | 'build';
export type ToastOptions = {
  text: string;
  kind?: ToastKind;
  /** `undo`: Undo. `build`: Open (the first build of a project passes; Cinder flashes). `neutral`: Open, for what the person can go to ('Started Harbour Clinics'). */
  onAct?: () => void;
};

const MS: Record<ToastKind, number> = { neutral: 4000, success: 4000, error: 8000, undo: 6000, build: 6000 };
const GLYPH: Partial<Record<ToastKind, string>> = { success: 'check-circle', error: 'warning-circle' };
const ACTION: Partial<Record<ToastKind, string>> = { undo: 'Undo', build: 'Open' };
const MAX = 3;
const EXIT_MS = 180;   // --dur-exit
const HYSTERESIS = 10;   // px of travel before a swipe has a direction
const AWAY = 0.4;   // the share of its width a toast's projected endpoint must pass to go

const reduced = () => reducedMotion();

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

/** The vertical slide a toast's `translate` is at now, as drawn. */
const slide = (t: Element) => { const v = getComputedStyle(t).translate; return v === 'none' ? 0 : parseFloat(v.split(' ')[1] ?? '0') || 0; };

/**
 * The others slide to their new place when one comes or goes (FLIP on the `translate` property, which has its own CSS transition, so the
 * enter, the exit and a swipe keep the `transform`). A toast that is already sliding goes on from where it is drawn.
 */
function flip(s: HTMLElement, change: () => void) {
  const room = () => s.getBoundingClientRect().top;
  const was = new Map<HTMLElement, number>(), top = room();
  for (const t of s.children) if (t instanceof HTMLElement) was.set(t, slide(t) + top + t.offsetTop);   // where each is laid out, plus the slide it is in
  change();
  if (reduced()) return;
  const now = room(), moved: [HTMLElement, number][] = [];
  for (const [t, y] of was) {
    const d = y - (now + t.offsetTop);
    if (t.isConnected && Math.abs(d) > 0.5) moved.push([t, d]);
  }
  for (const [t, d] of moved) { t.style.transitionProperty = 'opacity, transform'; t.style.translate = `0 ${d}px`; }   // there at once...
  void s.offsetWidth;
  for (const [t] of moved) { t.style.transitionProperty = ''; t.style.translate = ''; }   // ...then the CSS transition takes them home
}

/** Leaves the way it came in (a toast that is leaving already is left alone). */
function leave(s: HTMLElement, t: HTMLElement) {
  if (t.hasAttribute('data-exit')) return;
  t.setAttribute('data-exit', '');
  (t as Leaving).__gone = window.setTimeout(() => flip(s, () => t.remove()), EXIT_MS);
}
type Leaving = HTMLElement & { __gone?: number };
/** A toast that was leaving by itself is taken back (a hand on it): the exit turns round from where it is. */
function revive(t: Leaving) {
  if (!t.hasAttribute('data-exit')) return false;
  clearTimeout(t.__gone);
  t.removeAttribute('data-exit');
  return true;
}

export function toast({ text, kind = 'neutral', onAct }: ToastOptions): void {
  const s = stack();
  const act = ACTION[kind] ?? (kind === 'neutral' && onAct ? 'Open' : undefined);
  const ms = act ? Math.max(MS[kind], MS.undo) : MS[kind];   // a toast with an action stays as long as Undo's and the first build's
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

  // the timer pauses while the pointer, focus or a swipe is on the toast (each counts once); the hairline of an Undo stops with it
  let left = ms;
  let started = Date.now();
  let holds = 0;
  let timer = setTimeout(() => leave(s, t), left);
  let swiped = false;   // it was swiped away: it does not come back by itself
  const pause = () => { if (holds++ === 0) { clearTimeout(timer); left -= Date.now() - started; t.setAttribute('data-held', ''); } };
  const resume = () => {
    if (holds === 0 || --holds > 0) return;
    started = Date.now();
    t.removeAttribute('data-held');
    if (!swiped) timer = setTimeout(() => leave(s, t), Math.max(left, 800));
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
  swipe(s, t, pause, resume, (gone) => { swiped = gone; });
}

/**
 * The swipe (Apple's fluid rules, with Kiln.motion): feedback on the press, the toast follows the pointer 1:1 keeping the grab offset once it
 * has moved 10px, rubber-bands when pulled against the screen (left), and on release the projected endpoint (`project(v)`) decides: past 40% of
 * its width it flies off carrying the speed, otherwise it springs back with it. Grabbing it while it springs, or while it is leaving by itself,
 * goes on from where it is drawn. With reduced motion it still follows the hand; it then fades where it was let go, or is put back by a dip (it never slides home).
 */
function swipe(s: HTMLElement, t: HTMLElement, pause: () => void, resume: () => void, gone: (flies: boolean) => void) {
  const M = window.Kiln.motion;
  const x = M.spring({ response: 0.35 });
  let stop: (() => void) | null = null;
  const draw = (v: number) => { t.style.transform = v ? `translateX(${v}px)` : ''; };
  const drawn = () => { const m = getComputedStyle(t).transform; return m && m !== 'none' ? new DOMMatrix(m).m41 : 0; };
  const rest = () => { stop = null; draw(0); t.removeAttribute('data-swiping'); };
  // reduced motion: a toast let go and not sent away is put back by fades alone (Kiln's .k-toast[data-putback]): it dips where it was let go, is put in its
  // place while it is faint, and comes back. `backing` cancels a put-back that a hand interrupts.
  let backing: (() => void) | null = null;
  const afterFade = (next: () => void) => {
    const end = (e?: TransitionEvent) => { if (e && (e.target !== t || e.propertyName !== 'opacity')) return; backing?.(); next(); };
    const timer = window.setTimeout(end, 400);   // (should the fade never run)
    t.addEventListener('transitionend', end);
    backing = () => { clearTimeout(timer); t.removeEventListener('transitionend', end); backing = null; };
  };
  const putBack = () => {
    t.removeAttribute('data-swiping');
    t.setAttribute('data-putback', '');
    afterFade(() => { draw(0); t.setAttribute('data-putback', 'in'); afterFade(() => t.removeAttribute('data-putback')); });
  };

  t.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target as Element).closest('button, a, input')) return;
    const revived = revive(t);
    stop?.(); stop = null;
    backing?.(); t.removeAttribute('data-putback');   // a put-back that this press interrupts
    pause();   // pressed: the timer is held until it is let go
    const from = revived ? 0 : drawn();   // an interrupted spring goes on from where the toast is drawn
    const x0 = e.clientX, id = e.pointerId, W = t.offsetWidth;
    x.set(from);
    if (from) { t.setAttribute('data-swiping', ''); draw(from); }
    try { t.setPointerCapture(id); } catch { /* a pointer that is already gone */ }
    const track = M.tracker();
    let on = false, shown = from;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (!on) {
        if (Math.abs(dx) < HYSTERESIS) return;
        on = true;
        t.setAttribute('data-swiping', '');
      }
      shown = M.band(from + dx, 0, Infinity, W);   // free to the right; resists to the left
      draw(shown);
      track.push(ev.timeStamp, shown, 0);
    };
    const up = () => {
      t.removeEventListener('pointermove', move); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up);
      if (!on && !from) { resume(); return; }   // a press that never became a swipe: nothing to undo (a toast that was still springing goes on from where it is)
      const v = track.velocity(performance.now())[0];
      const goes = shown + M.project(v) > AWAY * W;
      gone(goes);
      resume();
      if (reduced()) {   // fades only: it fades out where it was let go, or is put back
        if (goes) { t.removeAttribute('data-swiping'); leave(s, t); } else putBack();
        return;
      }
      x.set(shown); x.velocity = v;
      x.to(goes ? W + 56 : 0, { damping: 1, response: 0.35 });
      stop = M.run((dt) => {
        const more = x.step(dt);
        draw(x.value);
        if (goes && x.value > W + 24) { stop = null; flip(s, () => t.remove()); return false; }   // off the screen
        if (!more) { rest(); return false; }
      });
    };
    t.addEventListener('pointermove', move); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  });
}

toast.success = (text: string) => toast({ text, kind: 'success' });
toast.error = (text: string) => toast({ text, kind: 'error' });
