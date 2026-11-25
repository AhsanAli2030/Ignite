'use client';

/**
 * An app's brief, read beside its canvas (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md, C6): the canvas takes the whole Brief
 * panel and the brief is a drawer over its outer edge (the right, or the left while the conversation is on the right), as wide as the conversation at
 * most and the whole panel on a phone. It is not a dialog: nothing behind it is shut off and a press elsewhere does not close it. It is open while the address
 * says so (`?sheet=brief`, the workspace's `sheet`): the head's toggle (`BriefToggle`), its own close button, Esc, ⌘K and every "show me the brief" in the
 * thread (`openBrief`) open or close it.
 *
 * It stays in the page while it is closed, only `hidden` (not drawn) once it has left: the page reads the brief's sentences wherever they are (`.s-brief-doc`:
 * what a piece is told by, where a spark lands, the sentence a row of the thread opens), Kiln.write keeps what is being written in them, and an answer's
 * preview keeps its dashed sentences. Not drawn, nothing in it is in view: the view does not follow work into it, and no spark or character goes there.
 *
 * Motion is Kiln's sheet: it comes in over 200 ms and leaves faster, sliding from its edge as it fades in; under reduced motion it only fades. It is
 * drawn closed for a moment first, then opened, so it moves from where it was (UsageSheet's way, ../frame/usage-sheet.tsx), and it is hidden once it has
 * left. It does not move on the page's first paint, nor for a key (Kiln: what a key does does not animate).
 *
 * Esc closes it while the focus is on the stage (the brief, or the canvas under it), on the toggle, or nowhere; anything with an Esc of its own has it
 * first (a sentence being written, the canvas's facts and roles, a menu), so a second Esc closes the drawer. A close made by code (Esc, the close button,
 * ⌘K) while the focus is in the drawer gives it to the toggle, so it is not lost with what is hidden.
 *
 * `underDrawer(el)`: what the open drawer covers, so sparks and the character keep to what can be seen.
 */
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import './brief-drawer.css';

export const DRAWER_ID = 's-brief-drawer';
/** How long a drawer that is closing stays drawn at most, when its move never ends (a pane that is not shown runs no transition). Its move takes 120 ms. */
const LEAVE_MS = 320;
/**
 * How long the drawer keeps still before its new width is told, while the panel is resized under it (the conversation's edge dragged, the window): it is
 * 42% of the panel, so a drag changes it on every frame, and each new width would draw the view again and send the camera on a new flight.
 */
const STILL_MS = 150;

/** The head's Brief button: it opens and closes the drawer, and while Studio writes into a closed brief it carries the live dot (decoration: the brief says what changed). */
export const BriefToggle = forwardRef<HTMLButtonElement, { open: boolean; live: boolean; onToggle: () => void }>(function BriefToggle({ open, live, onToggle }, ref) {
  return (
    <button ref={ref} type="button" className="k-btn k-btn--secondary k-btn--sm s-brief-toggle" aria-expanded={open} aria-controls={DRAWER_ID} onClick={onToggle}>
      <span className="k-btn__label">{live && <span className="k-live" aria-hidden="true" />}<Icon name="file-text" size="sm" />Brief</span>
    </button>
  );
});

/**
 * What Studio decided that the person may want to check (the interview's end, at most six lines), at the top of the brief in its drawer: the conversation
 * keeps to one line that the plan is ready. None when Studio decided nothing worth a line.
 */
export function BriefDecided({ lines }: { lines: string[] }) {
  const shown = lines.map((d) => d.trim()).filter(Boolean).slice(0, 6);
  if (!shown.length) return null;
  return (
    <section className="s-brief-decided" aria-labelledby="s-brief-decided-h">
      <h3 className="s-brief-decided__h" id="s-brief-decided-h"><Icon name="seal-check" size="sm" />Studio decided</h3>
      <ul className="s-brief-decided__list">{shown.map((d, i) => <li key={i}>{d}</li>)}</ul>
    </section>
  );
}

/** Where the drawer is in its coming and going: `drawn` (not hidden) while it is open and while it leaves; `entered` (`data-open`) once it has been drawn closed. */
type Motion = { open: boolean; drawn: boolean; entered: boolean; instant: boolean };
/** A drawer that has left is hidden (one that opened again meanwhile stays). */
const left = (x: Motion): Motion => (x.open || !x.drawn ? x : { ...x, drawn: false });

export function BriefDrawer({ open, side, toggle, onClose, onWidth, children }: {
  open: boolean;
  /** The panel's outer edge, away from the conversation: the right, or the left while the sides are swapped. */
  side: 'left' | 'right';
  /** The head's toggle: the focus goes back to it when the drawer closes with the focus inside. */
  toggle: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  /**
   * Its width while it is drawn (0 once hidden): the canvas frames beside it. Told at once as it is drawn or hidden, and a moment after a resize of the panel
   * has stopped (never on every frame of it). A function that stays the same (a state setter).
   */
  onWidth?: (px: number) => void;
  /** The brief (BriefDoc). */
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  // the first paint is still (`instant`); from then on each opening and closing moves, unless a key made it
  const [m, setM] = useState<Motion>(() => ({ open, drawn: open, entered: open, instant: true }));
  if (m.open !== open) {
    const key = !!window.Kiln?.byKey?.();   // (the Kiln runtime not there yet: a press)
    setM(open ? { open, drawn: true, entered: key, instant: key } : { open, drawn: true, entered: false, instant: key });
  }
  // drawn closed, it is opened in the next commit: its closed place is computed here, in this frame, so the move starts from it
  useLayoutEffect(() => {
    if (!m.open || m.entered) return;
    void ref.current?.offsetWidth;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the second commit is the point: the drawer is drawn closed once, then opened (UsageSheet's way)
    setM((x) => (x.open && !x.entered ? { ...x, entered: true } : x));
  }, [m]);
  // closed (by any means: the close button, Esc, ⌘K giving the focus back to a sentence, the address): the focus that was in it goes to the toggle first, never
  // to the page with what is hidden; then it leaves, at once for a key, else once its move has ended (below) or a moment later when no move runs
  useLayoutEffect(() => {
    if (m.open || !m.drawn) return;
    const a = document.activeElement;
    if (a && ref.current?.contains(a)) toggle.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the focus is out of it first: only then is it hidden
    if (m.instant) setM(left);
  }, [m, toggle]);
  useEffect(() => {
    if (m.open || !m.drawn) return;
    const t = window.setTimeout(() => setM(left), LEAVE_MS);
    return () => clearTimeout(t);
  }, [m]);

  // its width, for the camera (0 while it is hidden): at once as it is drawn or hidden, so the camera makes room as it comes in; while the panel is resized
  // under it, only once it has kept still a moment (`STILL_MS`). Until then the frame beside it stays as it was: the camera keeps to it frame by frame as the
  // pane moves, and flies once, at the end
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !onWidth) return;
    let told = 0, wait = 0;
    const tell = () => { wait = 0; const w = el.offsetWidth; if (w !== told) { told = w; onWidth(w); } };
    const ro = new ResizeObserver(() => {
      clearTimeout(wait);
      if (!told || !el.offsetWidth) tell(); else wait = window.setTimeout(tell, STILL_MS);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(wait); };
  }, [onWidth]);

  // Esc, in the bubble phase while it is open: what has an Esc of its own took it first (it prevents the default, or keeps it to itself)
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
      const a = document.activeElement, stage = ref.current?.closest('.s-brief-stage');
      if (a && a !== document.body && a !== toggle.current && !stage?.contains(a)) return;   // the focus is somewhere else (the composer, the thread, the top bar): not the drawer's Esc
      e.preventDefault();
      toggle.current?.focus({ preventScroll: true });
      close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, toggle]);

  return (
    <aside
      ref={ref} id={DRAWER_ID} className="s-brief-drawer" aria-label="Brief" data-side={side}
      data-open={m.entered ? '' : undefined} data-instant={m.instant ? '' : undefined} hidden={!m.drawn}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && !m.open) setM(left); }}
    >
      <div className="s-brief-drawer__bar">
        <button type="button" className="k-iconbtn s-brief-drawer__close" aria-label="Close the brief" {...tip('Close the brief', 'Esc')} onClick={onClose}><Icon name="x" /></button>
      </div>
      {/* the brief's own scroller: a sentence asked for is brought into view by scrolling it, never the panel. Simple to Technical changes what is in it (the crossfade) */}
      <div className="k-briefpanel__body s-brief-body" data-k-fade="">{children}</div>
    </aside>
  );
}

/** Whether the open drawer covers `el` (the middle of it): a piece of the canvas under the brief is not one to throw a spark at, or to stand on. */
export function underDrawer(el: Element | null | undefined): boolean {
  const d = typeof document === 'undefined' ? null : document.getElementById(DRAWER_ID);
  if (!el || !d || !d.hasAttribute('data-open') || !d.getClientRects().length || d.contains(el)) return false;
  const r = el.getBoundingClientRect(), q = d.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom;
}
