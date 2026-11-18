/**
 * The line over a pane: what is being made out of view, an arrow toward it, and Show. One component for both places that draw it: the view that follows the
 * work (follow-work.ts: "Planning Invoices ↓ · Show") and the part of the running app that is out of view (use-pointing.ts: "Search is above ↑ · Show"). Its words say
 * why pointing is off, too (`off`: only words, nothing to press). It is a fixed button the owner places with `transform` (the owner knows its pane); it fades and
 * slides in from the edge it is on (`translate` and opacity only), and the character stands on its top edge.
 */
import './work-line.css';

export type Edge = 'above' | 'below' | 'left' | 'right';
const ARROW: Record<Edge, string> = { above: 'arrow-up', below: 'arrow-down', left: 'arrow-left', right: 'arrow-right' };

/** A line, off and out of the tab order until it says something. */
export function makeLine(): HTMLButtonElement {
  const p = document.createElement('button');
  p.type = 'button'; p.className = 's-line'; p.inert = true;
  return p;
}

/**
 * What the line says: `away`, `text` and an arrow toward `edge` and Show (a button); `off`, only `text` (no button: a line); null, nothing (it fades out).
 * The same words and edge again change nothing.
 */
export function setLine(p: HTMLButtonElement, kind: 'off' | 'away' | null, text = '', edge?: Edge) {
  if (!kind) { p.removeAttribute('data-on'); p.inert = true; return; }
  const key = `${kind}|${text}|${edge ?? ''}`;
  if (p.dataset.said !== key) {   // (not `data-key`: that names a piece of Studio's screen that can be pointed at)
    p.dataset.said = key;
    const words = document.createElement('span');
    words.className = 's-line__text'; words.textContent = text;
    if (kind === 'away' && edge) {
      const arrow = document.createElement('span'), act = document.createElement('span');
      arrow.className = 's-line__arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.innerHTML = window.Kiln.icon(ARROW[edge], 'k-i--sm');
      act.className = 's-line__act'; act.textContent = 'Show';
      p.replaceChildren(words, arrow, act);
      p.setAttribute('aria-label', `${text}. Show it`);
    } else {
      p.replaceChildren(words);
      p.removeAttribute('aria-label');
    }
  }
  p.dataset.kind = kind;
  if (edge) p.dataset.edge = edge; else p.removeAttribute('data-edge');
  p.inert = kind === 'off';
  p.setAttribute('data-on', '');
}
