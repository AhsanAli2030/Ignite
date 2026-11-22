'use client';

/**
 * The page side of the showroom pieces: real buttons and lists, in the server's HTML, that work with a keyboard and a
 * screen reader. The canvas only draws what they ask for.
 */
import { Box, Maximize2, Minimize2, Rotate3d, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { SiteModel, SiteModelHotspot, SiteModelLook } from '../../types';
import { cn } from '../../cn';
import { POSTER_ANGLE, clampOrbit, type ProductControl } from './control';
import { viewAngles, type ViewId } from './core';
import { goTo } from './stage';

/** Subscribes a component to a control: re-renders when it says something changed. */
export function useControl<T>(ctl: ProductControl, read: (c: ProductControl) => T): T {
  const [v, setV] = useState(() => read(ctl));
  useEffect(() => ctl.subscribe(() => setV(read(ctl))), [ctl, read]);
  return v;
}

/** The state as attributes on the stage (data-yaw, data-zoom, data-look): what tests and the page's own CSS can read. */
export function useStateAttrs(ref: React.RefObject<HTMLElement | null>, ctl: ProductControl) {
  useEffect(() => {
    let t = 0;
    const write = () => {
      const el = ref.current;
      if (!el) return;
      el.dataset.yaw = ctl.goal.yaw.toFixed(2);
      el.dataset.zoom = ctl.goal.zoom.toFixed(2);
      el.dataset.look = ctl.look?.name ?? '';
      el.dataset.explode = ctl.explode.toFixed(2);
    };
    write();
    return ctl.subscribe(() => { cancelAnimationFrame(t); t = requestAnimationFrame(write); });
  }, [ref, ctl]);
}

const chip = 'inline-flex min-h-9 items-center gap-1.5 rounded-button border border-[color-mix(in_oklab,currentColor_22%,transparent)] bg-[color-mix(in_oklab,var(--canvas)_78%,transparent)] px-3 text-sm backdrop-blur-sm transition-colors hover:border-[color-mix(in_oklab,currentColor_55%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const tool = 'grid size-10 place-items-center rounded-full border border-[color-mix(in_oklab,currentColor_22%,transparent)] bg-[color-mix(in_oklab,var(--canvas)_78%,transparent)] backdrop-blur-sm transition-colors hover:border-[color-mix(in_oklab,currentColor_55%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** The colourways, as swatches: one on at a time. */
export function Swatches({ looks, active, onPick, label = 'Colourway', className }: { looks: SiteModelLook[]; active: number; onPick: (i: number) => void; label?: string; className?: string }) {
  if (!looks.length) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      {/* the swatches are the product's own colours, not the site's */}
      <div role="radiogroup" aria-label={label} data-fit-allow="" className="flex flex-wrap gap-2">
        {looks.map((l, i) => (
          <button
            key={l.name} type="button" role="radio" aria-checked={i === active} aria-label={l.name} title={l.name} onClick={() => onPick(i)}
            className={cn('size-9 rounded-full border-2 transition-[transform,border-color] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', i === active ? 'scale-110 border-ink' : 'border-[color-mix(in_oklab,currentColor_25%,transparent)] hover:scale-105')}
            style={{ background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${l.swatch} 70%, white), ${l.swatch} 60%)` }}
          />
        ))}
      </div>
      <p className="text-sm text-muted" aria-live="polite">{looks[active]?.name}</p>
    </div>
  );
}

const VIEW_LABEL: Record<ViewId, string> = { front: 'Front', side: 'Side', back: 'Back', top: 'Top', 'three-quarter': 'Angle' };

/** Buttons that turn the product to a fixed view. */
export function ViewChips({ ctl, views = ['three-quarter', 'front', 'side', 'top'], className }: { ctl: ProductControl; views?: ViewId[]; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {views.map((v) => (
        <button
          key={v} type="button" className={chip}
          onClick={() => {
            const a = viewAngles(v);
            const turn = Math.round((ctl.goal.yaw - a.yaw) / (Math.PI * 2)) * Math.PI * 2;
            ctl.velocity = 0;
            ctl.touchedAt = performance.now();
            ctl.set({ focus: null, goal: clampOrbit({ yaw: a.yaw + turn, pitch: a.pitch, zoom: 1 }) });
          }}
        >
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  );
}

/** Zoom, put back, full screen, and AR where the phone can. */
export function Toolbar({ ctl, stage, model, className }: { ctl: ProductControl; stage: React.RefObject<HTMLElement | null>; model?: SiteModel | null; className?: string }) {
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const on = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, [stage]);
  const zoom = (k: number) => { ctl.touchedAt = performance.now(); ctl.set({ goal: clampOrbit({ ...ctl.goal, zoom: ctl.goal.zoom * k }) }); };
  return (
    <div className={cn('flex gap-1.5', className)}>
      <button type="button" className={tool} aria-label="Zoom in" onClick={() => zoom(1.25)}><ZoomIn className="size-4" aria-hidden="true" /></button>
      <button type="button" className={tool} aria-label="Zoom out" onClick={() => zoom(0.8)}><ZoomOut className="size-4" aria-hidden="true" /></button>
      <button type="button" className={tool} aria-label="Put it back" onClick={() => { ctl.velocity = 0; ctl.set({ focus: null, goal: { ...POSTER_ANGLE, zoom: 1 } }); }}><RotateCcw className="size-4" aria-hidden="true" /></button>
      {canFull && (
        <button type="button" className={tool} aria-label={full ? 'Leave full screen' : 'Full screen'} onClick={() => (full ? document.exitFullscreen() : stage.current?.requestFullscreen())}>
          {full ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
        </button>
      )}
      {model && <ARButton model={model} className={tool} />}
    </div>
  );
}

/** "View in your room": Quick Look on an iPhone or iPad (a USDZ made on the spot), Scene Viewer on Android. */
export function ARButton({ model, className }: { model: SiteModel; className?: string }) {
  const [kind, setKind] = useState<'ios' | 'android' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const a = document.createElement('a');
    if (a.relList?.supports?.('ar')) setKind('ios');
    else if (/android/i.test(navigator.userAgent) && !/firefox/i.test(navigator.userAgent)) setKind('android');
  }, []);
  if (!kind) return null;
  const open = async () => {
    const glb = new URL(model.glb, location.href).href;
    if (kind === 'android') {
      const back = location.href;
      location.href = `intent://arvr.google.com/scene-viewer/1.2?file=${encodeURIComponent(glb)}&mode=ar_preferred&title=${encodeURIComponent(model.name)}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(back)};end;`;
      return;
    }
    setBusy(true);
    try {
      const { usdzFor } = await import('./ar');
      const href = await usdzFor(glb);
      const link = document.createElement('a');
      link.rel = 'ar';
      link.href = href;
      link.appendChild(document.createElement('img'));
      link.click();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={className} aria-label="View it in your room" title="View in your room" onClick={open} disabled={busy}>
      <Box className={cn('size-4', busy && 'animate-pulse')} aria-hidden="true" />
    </button>
  );
}

/** The dots over the stage, one per hotspot; the canvas keeps each over its point. */
export function HotspotDots({ ctl, hotspots, active, onPick }: { ctl: ProductControl; hotspots: SiteModelHotspot[]; active: string | null; onPick: (h: SiteModelHotspot) => void }) {
  return (
    // the dots only show where their point faces the camera: the features list is the way in for keys and screen readers
    <div aria-hidden="true" data-fit-skip="" className="pointer-events-none absolute inset-0 overflow-hidden">
      {hotspots.map((h, i) => (
        <button
          key={h.id} type="button" tabIndex={-1} data-hidden="true" title={h.title}
          ref={(el) => { if (el) ctl.dots.set(h.id, el); else ctl.dots.delete(h.id); }}
          onClick={() => onPick(h)}
          className={cn(
            'kit-hotspot pointer-events-auto absolute left-0 top-0 grid size-8 place-items-center rounded-full text-xs font-semibold transition-[opacity,background-color] duration-300 data-[hidden=true]:pointer-events-none data-[hidden=true]:opacity-0',
            active === h.id ? 'bg-accent text-accent-ink' : 'bg-[color-mix(in_oklab,var(--canvas)_88%,transparent)] text-ink',
          )}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}

/** The features as a list (also what shows without JavaScript): choosing one turns the product to it. */
export function FeatureList({ hotspots, active, onPick, className }: { hotspots: SiteModelHotspot[]; active: string | null; onPick: (h: SiteModelHotspot) => void; className?: string }) {
  if (!hotspots.length) return null;
  return (
    <ol className={cn('grid gap-2', className)}>
      {hotspots.map((h, i) => (
        <li key={h.id}>
          <button type="button" onClick={() => onPick(h)} aria-pressed={active === h.id} className={cn('group flex w-full gap-3 rounded-site p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent', active === h.id ? 'bg-[color-mix(in_oklab,var(--accent)_14%,transparent)]' : 'hover:bg-[color-mix(in_oklab,var(--ink)_6%,transparent)]')}>
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold', active === h.id ? 'bg-accent text-accent-ink' : 'bg-surface text-ink')}>{i + 1}</span>
            <span className="min-w-0">
              <span className="block font-medium">{h.title}</span>
              {h.text && <span className="mt-0.5 block text-sm text-muted">{h.text}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** "Drag to turn", until the visitor has. */
export function Hint({ shown, children = 'Drag to turn' }: { shown: boolean; children?: ReactNode }) {
  return (
    <span aria-hidden="true" data-fit-skip="" className={cn('pointer-events-none absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-button bg-[color-mix(in_oklab,var(--canvas)_80%,transparent)] px-3 py-1.5 text-xs backdrop-blur-sm transition-opacity duration-500', shown ? 'opacity-100' : 'opacity-0')}>
      <Rotate3d className="size-3.5" aria-hidden="true" /> {children}
    </span>
  );
}

/** Turns to a hotspot (or back from it), and remembers which is open. */
export function pickHotspot(ctl: ProductControl, setActive: (id: string | null) => void, active: string | null) {
  return (h: SiteModelHotspot) => {
    const next = active === h.id ? null : h.id;
    setActive(next);
    goTo(ctl, next ? h : null);
  };
}
