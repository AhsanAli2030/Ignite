'use client';

/**
 * What the person can do with the canvas's pieces (canvas.tsx), on both views. The pointer on a piece lights it, and, softer, what it is joined to
 * (lib/studio/theater/links.ts `linksOf`: a state its moves, a move its two states, a table its links and its workflow, a page its area and its people).
 * A press opens what there is to know about it (`factsOf`) in a popover beside it, never over it, that keeps to it as the camera moves; Esc, a press on
 * the piece again, on the canvas elsewhere or outside it closes it. A page's has Open where the view gives one (the Build view's page zoom). The camera
 * never moves for any of it. A role pressed on a workflow's card lights that role's moves (nodes.tsx `RoleToggle`).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useViewport } from '@xyflow/react';
import { Icon } from '@/components/kiln/icon';
import type { SpecState } from '@/lib/studio/spec-state';
import { factsOf, linksOf } from '@/lib/studio/theater/links';
import type { World } from '@/lib/studio/theater/world';
import { RoleTag } from './nodes';
import { useStage } from './store';

const sel = (k: string) => `[data-key="${CSS.escape(k)}"]`;
/**
 * A piece's mark: a step of the neutral surface under it (its name's ground too: `--station-bg`), and a line a little wider; `soft` for what it is
 * joined to. Never a coloured edge: Kiln's focus ring is the only ring on the canvas. None for the film's backdrops, the app's scene and a part's lane
 * (theater/film-nodes.tsx): the pointer anywhere on them would step their whole ground, as it would a region's.
 */
const mark = (k: string, soft: boolean) => {
  if (k === 'intro' || k.startsWith('lane:')) return '';
  const ground = soft ? 'color-mix(in oklab, var(--surface-hover) 60%, var(--card))' : 'var(--surface-hover)';
  // (a workflow's card keeps its ground, the ground its stations' names are set on: its hairline steps and it lifts a little)
  if (k.startsWith('flow:')) return `.theater ${sel(k)}{border-color:var(--line-strong);box-shadow:${soft ? 'none' : 'var(--shadow-md)'}}`;
  return `.theater ${sel(k)}:not(g){background-color:${ground};--station-bg:${ground}}.theater g${sel(k)}>path[data-line]{stroke-width:${soft ? 3.5 : 4.5}px}`;
};

/** The piece an element is part of on the canvas `box` (its key and element); none for a region, the look's whole board, or what is not a piece. */
export function pieceOf(t: EventTarget | null, box: HTMLElement | null): { key: string; el: HTMLElement } | null {
  const el = (t as Element | null)?.closest?.<HTMLElement>('[data-key]');
  const key = el?.getAttribute('data-key');
  return el && key && box?.contains(el) && !key.startsWith('region:') && key !== 'look' ? { key, el } : null;
}

/** The marks of what the pointer is on and of the piece whose facts are open. */
export function Lights({ world, spec }: { world: World; spec: SpecState }) {
  const hover = useStage((s) => s.hover);
  const open = useStage((s) => s.open);
  const css = useMemo(() => {
    const strong = [...new Set([hover, open])].filter((k): k is string => !!k);
    const soft = hover ? linksOf(world, spec, hover).filter((k) => !strong.includes(k)) : [];
    return [...strong.map((k) => mark(k, false)), ...soft.map((k) => mark(k, true))].filter(Boolean).join('\n');
  }, [hover, open, world, spec]);
  return <style>{css}</style>;
}

/**
 * The facts of the piece pressed, beside it. `kbd`: it was pressed from the keyboard (focus goes to the popover's first button). `room`: what the view keeps
 * over the canvas's edges (its insets: the foot's controls, the agents' fold, the close-up), which it keeps clear of too.
 */
export function PiecePopover({ world, spec, box, kbd, room, onOpen }: { world: World; spec: SpecState; box: RefObject<HTMLDivElement | null>; kbd: RefObject<boolean>; room: { top: number; right: number; bottom: number; left: number }; onOpen?: (page: string, el: HTMLElement) => void }) {
  const open = useStage((s) => s.open);
  const book = useStage((s) => s.roles);
  useViewport();   // (placed again as the camera moves)
  const facts = useMemo(() => (open ? factsOf(world, spec, book, open) : null), [open, world, spec, book]);
  const pop = useRef<HTMLDivElement>(null);
  const anchor = () => (open ? box.current?.querySelector<HTMLElement>(`${sel(open)}:not(g)`) ?? box.current?.querySelector<HTMLElement>(sel(open)) ?? null : null);
  // beside the piece, on the side with room (its top at the piece's top), else under it, else over it; inside the canvas; hidden while the piece is out of view
  useLayoutEffect(() => {
    const b = box.current, p = pop.current;
    if (!b || !p || !open) return;
    const el = anchor();
    if (!el) { useStage.setState({ open: null }); return; }   // the piece left the world
    const r = el.getBoundingClientRect(), o = b.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight, G = 12;
    // the canvas less what the view keeps over its edges (its insets are the camera's, with a margin of their own)
    const x0 = Math.max(8, room.left - 16), y0 = Math.max(8, room.top - 16), x1 = o.width - Math.max(8, room.right - 24), y1 = o.height - Math.max(8, room.bottom - 16);
    const L = r.left - o.left, T = r.top - o.top, R = r.right - o.left, B = r.bottom - o.top;
    let x: number, y: number;
    if (R + G + w <= x1) { x = R + G; y = T; }
    else if (L - G - w >= x0) { x = L - G - w; y = T; }
    else { x = Math.min(Math.max(x0, L), x1 - w); y = B + G + h <= y1 ? B + G : T - G - h; }
    // (left and top: its rise is a transform)
    p.style.left = `${Math.round(Math.max(x0, x))}px`;
    p.style.top = `${Math.round(Math.max(y0, Math.min(y, y1 - h)))}px`;
    p.style.visibility = B < 0 || T > o.height || R < 0 || L > x1 ? 'hidden' : '';
  });
  // from the keyboard, focus goes into it: to what it offers (Open), else to its first button
  useEffect(() => { if (open && kbd.current) (pop.current?.querySelector<HTMLElement>('.k-btn--primary') ?? pop.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }); }, [open, kbd]);
  if (!open || !facts) return null;
  const close = () => { anchor()?.focus({ preventScroll: true }); useStage.setState({ open: null }); };
  const light = (k: string | undefined, on: boolean) => k && useStage.setState((s) => (on ? { hover: k } : s.hover === k ? { hover: null } : {}));
  return (
    <div
      ref={pop} key={open} role="dialog" aria-label={facts.title} data-own-hover data-canvas-pop
      className="studio-rise absolute z-20 w-[18rem] max-w-[calc(100%-16px)] rounded-xl border border-border-strong bg-card p-4 text-left shadow-[var(--shadow-lift)]"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }}
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-medium text-muted-foreground">{facts.kind}</div>
          <h3 className="m-0 mt-0.5 text-[17px] font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">{facts.title}</h3>
          {facts.sub && <div className="mt-0.5 truncate font-mono text-[12px] text-muted-foreground">{facts.sub}</div>}
        </div>
        <button type="button" className="k-iconbtn k-iconbtn--xs -mt-1 -mr-1" aria-label="Close" onClick={close}><Icon name="x" size="sm" /></button>
      </header>
      {facts.facts.length > 0 && (
        <dl className="m-0 mt-3 space-y-2.5 border-t border-border pt-3">
          {facts.facts.map((f) => (
            <div key={f.label}>
              <dt className="text-[12px] text-muted-foreground">{f.label}</dt>
              <dd className="m-0 mt-1 flex flex-wrap gap-x-2.5 gap-y-1">
                {f.items.map((it, i) => (it.role ? <RoleTag key={i} role={it.role} size="md" />
                  : it.key ? <span key={i} className="rounded-md border border-border bg-muted/60 px-1.5 text-[13px] leading-[22px] text-foreground transition-colors duration-[var(--dur-hover)] hover:bg-[var(--surface-hover)]" onPointerEnter={() => light(it.key, true)} onPointerLeave={() => light(it.key, false)}>{it.text}</span>
                  : <span key={i} className="text-[13px] leading-[22px] text-foreground">{it.text}{i < f.items.length - 1 && !f.join ? ',' : ''}</span>)).flatMap((x, i) => (f.join && i ? [<span key={`j${i}`} className="text-[13px] leading-[22px] text-muted-foreground">{f.join}</span>, x] : [x]))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {facts.page && onOpen && (
        <button type="button" className="k-btn k-btn--primary k-btn--sm mt-4 w-full" onClick={() => { const el = anchor(); useStage.setState({ open: null, hover: null }); if (el) onOpen(facts.page!, el); }}>
          <span className="k-btn__label"><Icon name="arrows-out-simple" size="sm" />Open</span>
        </button>
      )}
    </div>
  );
}
