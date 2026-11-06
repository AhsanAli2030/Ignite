/**
 * The Build map's page miniatures as markup (page-sketch.tsx `PageMini`, rendered to a string), for the engine's content()
 * hook: the engine owns the slot and draws it again on every redraw, so it takes markup, not React. Only the Build view
 * imports this file, so react-dom/server stays in the Build view's chunk. `fitMini` scales a slot's page to the slot and,
 * where the slot is short or narrow, drops what doesn't fit (build-pages.js fit()).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import type { MapNode } from '@/components/studio/map/types';
import { PageMini, type MiniCtx, type MiniPart } from './page-sketch';

/** A page's design width, and the gate's design height (its strip is scaled by its height). */
const DW = 288, GATE_H = 36;

export const miniHTML = (node: MapNode, parts: MiniPart[], ctx: MiniCtx) => renderToStaticMarkup(<PageMini node={node} parts={parts} ctx={ctx} />);

/** Scales the page in a slot to fill it; a page that doesn't fit drops its title row, then its bar; a part shows its plan's words only where they fit. */
export function fitMini(slot: HTMLElement) {
  const pg = slot.querySelector<HTMLElement>(':scope > .s-build-page');
  if (!pg || !slot.clientWidth || !slot.clientHeight) return;   // not laid out yet: the next resize fits it
  const gate = pg.classList.contains('s-build-page--gate'), s = gate ? slot.clientHeight / GATE_H : slot.clientWidth / DW;
  slot.style.setProperty('--mini-s', s.toFixed(4));
  const h = slot.clientHeight / s;
  const over = () => {   // it overflows, or a part spills onto the next one
    if (pg.scrollHeight > pg.clientHeight + 1) return true;
    const ps = [...pg.querySelectorAll<HTMLElement>('.s-build-grid > .s-build-part')].map((p) => [p.offsetLeft, p.offsetTop, p.offsetLeft + p.offsetWidth, p.offsetTop + p.offsetHeight]);
    return ps.some((a, i) => ps.some((b, j) => j > i && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1));
  };
  pg.removeAttribute('data-short');
  pg.removeAttribute('data-tiny');
  if (!gate && (h < 140 || over())) pg.setAttribute('data-short', '');
  if (!gate && (h < 96 || over())) pg.setAttribute('data-tiny', '');
  pg.toggleAttribute('data-narrow', gate && slot.clientWidth / s < 420);
  pg.querySelectorAll<HTMLElement>('.s-build-part').forEach((p) => {
    const ph = p.getBoundingClientRect().height, f = ph >= 32 ? '' : ph >= 13.5 ? 'mid' : 'low';
    if ((p.getAttribute('data-fit') ?? '') !== f) { if (f) p.setAttribute('data-fit', f); else p.removeAttribute('data-fit'); }
  });
}
