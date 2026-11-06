/**
 * A page drawn small in its node on the Build map (studio/design/screens/assets/build-pages.js): the page's sketch, as
 * page-sketch.tsx draws it, in the app's own palette, typefaces and corners, at its 1280px design width. Each top-level part
 * is written (in), being written (hot: the ember edge), or not written (raw: dashed, nothing of it drawn). Sign in is the
 * gate: one strip, the app's name, two fields and its button.
 *
 * The engine's content() hook takes markup, so this is a string; the slot scales it with --mini-s (`fitMini`, which the
 * Build view calls when a slot appears or resizes). Classes: s-build-* (views/build-view.css).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import type { CSSProperties } from 'react';
import type { DesignTokens, Sketch } from 'studio-shared';
import { Part, sketchVars, W } from './page-sketch';

export type PartState = 'in' | 'hot' | 'raw';

/** The gate's design height: its strip is scaled by its height, a page by its width. */
const GATE_H = 72;

const pageStyle = (design: DesignTokens | null): CSSProperties => ({ ...sketchVars(design), background: 'var(--sk-bg)', color: 'var(--sk-fg)', fontFamily: 'var(--sk-body)' });

/** The markup of a page in its slot; `gate`: the app's name, for the Sign in strip (null for a page). */
export function miniHTML(sketch: Sketch[], parts: PartState[], design: DesignTokens | null, gate: string | null): string {
  if (gate != null) {
    return renderToStaticMarkup(
      <span className="s-build-page s-build-page--gate" style={pageStyle(design)}>
        <span className="s-build-part" data-b={parts[0] ?? 'in'}>
          <b className="s-build-brand">{gate}</b>
          <i className="s-build-field" /><i className="s-build-field" />
          <i className="s-build-go">Sign in</i>
        </span>
      </span>,
    );
  }
  return renderToStaticMarkup(
    <span className="s-build-page" style={pageStyle(design)}>
      {sketch.map((s, i) => <span key={i} className="s-build-part" data-b={parts[i] ?? 'in'}><Part s={s} /></span>)}
    </span>,
  );
}

/** Scales the page in a slot to fill it: a page by its width, the gate's strip by its height. */
export function fitMini(slot: HTMLElement) {
  const gate = !!slot.closest('.s-fm-node--gate');
  const s = gate ? slot.clientHeight / GATE_H : slot.clientWidth / W;
  if (s > 0) slot.style.setProperty('--mini-s', s.toFixed(4));
}
