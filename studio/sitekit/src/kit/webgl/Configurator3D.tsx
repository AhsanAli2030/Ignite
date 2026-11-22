'use client';

import { Check, Link2, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinkButton } from '../Button';
import { cn } from '../cn';
import { aspectRatio } from '../internal/aspect';
import { Photo } from '../Photo';
import type { SiteModelLook } from '../types';
import { GlMount } from './GlMount';
import { siteModel } from './internal';
import { createControl } from './product/control';
import { FINISHES, type FinishId } from './product/finishes';
import { useOrbitGestures } from './product/gestures';
import type { Floor, Rig } from './product/stage';
import { Hint, Toolbar, ViewChips, useStateAttrs } from './product/ui';

const loadProductCanvas = () => import('./product/canvas');

export type ConfigColor = { name: string; hex: string };

export interface ConfigPart {
  /** The model's material for this part (from its parts). */
  material: string;
  /** What the visitor calls it: "Upper", "Sole". Defaults to the part's name from the model. */
  label?: string;
  colors?: ConfigColor[];
  finishes?: FinishId[];
}

export interface Configurator3DProps {
  model: string;
  /** The parts the visitor can change; by default every named part of the model. */
  parts?: ConfigPart[];
  /** Colours offered where a part names none. */
  colors?: ConfigColor[];
  /** The price, as words ("£145"). */
  price?: string;
  /** The action once it's built: its label and where it goes. */
  cta?: { label: string; href: string };
  aspect?: string;
  rig?: Rig;
  floor?: Floor;
  className?: string;
}

const DEFAULT_COLORS: ConfigColor[] = [
  { name: 'Bone', hex: '#ece6da' }, { name: 'Sand', hex: '#cdb892' }, { name: 'Clay', hex: '#b5653f' },
  { name: 'Forest', hex: '#2f4a3a' }, { name: 'Navy', hex: '#22305e' }, { name: 'Ink', hex: '#1b1b1d' },
];

type Build = { start: number; parts: Record<string, { color?: string; finish?: FinishId }> };

const encode = (b: Build) => btoa(JSON.stringify(b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(s: string): Build | null {
  try {
    const b = JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/'))) as Build;
    return typeof b.start === 'number' && b.parts && typeof b.parts === 'object' ? b : null;
  } catch {
    return null;
  }
}

/**
 * Make it your own: start from one of the product's colourways, then choose each part's colour and finish (leather,
 * suede, knit …) and watch it change in 3D, turning it as you go. The build has a name, can be shared as a link, and
 * reset. Without WebGL the choices are still there, over the product's render.
 */
export function Configurator3D({ model, parts, colors = DEFAULT_COLORS, price, cta, aspect = '4/3', rig = 'studio', floor = 'shadow', className }: Configurator3DProps) {
  const m = siteModel(model);
  const looks = m?.looks?.length ? m.looks : [{ name: 'Original', swatch: '#888888' } as SiteModelLook];
  const offered: ConfigPart[] = useMemo(() => (parts ?? (m?.parts ?? []).map((p) => ({ material: p.material, label: p.area })))
    .filter((p) => m?.parts?.some((x) => x.material === p.material) ?? false), [parts, m]);
  const [build, setBuild] = useState<Build>({ start: 0, parts: {} });
  const [copied, setCopied] = useState(false);
  const ctl = useMemo(() => createControl(), []);
  const stage = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [touched, setTouched] = useState(false);
  const onTouch = useCallback(() => setTouched(true), []);
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  useOrbitGestures(stage, ctl, { onTouch });
  useStateAttrs(stage, ctl);

  // a shared build arrives in the address
  useEffect(() => {
    const h = /#build=([\w-]+)/.exec(location.hash);
    const b = h && decode(h[1]);
    if (b && b.start < looks.length) setBuild(b);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const base = looks[build.start] ?? looks[0];
  const look = useMemo<SiteModelLook>(() => {
    const paint = { ...(base.paint ?? {}) };
    for (const [mat, v] of Object.entries(build.parts)) paint[mat] = { ...(paint[mat] ?? {}), ...v };
    return { name: base.name, swatch: base.swatch, variant: base.variant, paint: Object.keys(paint).length ? paint : undefined };
  }, [base, build.parts]);
  useEffect(() => { ctl.set({ look }); }, [ctl, look]);

  const label = (p: ConfigPart) => p.label || m?.parts?.find((x) => x.material === p.material)?.area || p.material;
  const named = [base.name, ...offered.flatMap((p) => {
    const v = build.parts[p.material];
    if (!v) return [];
    const c = (p.colors ?? colors).find((x) => x.hex === v.color)?.name;
    const f = v.finish ? FINISHES[v.finish].label.toLowerCase() : '';
    return [`${[c, f].filter(Boolean).join(' ')} ${label(p).toLowerCase()}`.trim()];
  })].join(' · ');

  if (!m) return <div className={cn('rounded-site bg-surface', className)} style={{ aspectRatio: aspectRatio(aspect) }} />;
  const set = (mat: string, v: { color?: string; finish?: FinishId }) => setBuild((b) => ({ ...b, parts: { ...b.parts, [mat]: { ...(b.parts[mat] ?? {}), ...v } } }));
  const share = async () => {
    const url = `${location.origin}${location.pathname}#build=${encode(build)}`;
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch { /* the address bar has it */ }
  };
  const pill = (on: boolean) => cn('inline-flex min-h-9 items-center gap-1.5 rounded-button border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', on ? 'border-ink bg-ink text-canvas' : 'border-[color-mix(in_oklab,currentColor_25%,transparent)] hover:border-[color-mix(in_oklab,currentColor_60%,transparent)]');

  return (
    <div className={cn('grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,1fr)] lg:items-start', className)}>
      <div
        ref={stage} tabIndex={0} role="group" aria-roledescription="3D viewer" aria-label={`${m.alt}, as built: ${named}. Drag or use the arrow keys to turn it.`}
        className="relative isolate cursor-grab touch-pan-y select-none overflow-hidden rounded-site bg-[color-mix(in_oklab,var(--surface)_70%,var(--canvas))] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent lg:sticky lg:top-24"
        style={{ aspectRatio: aspectRatio(aspect) }}
      >
        <GlMount interactive load={loadProductCanvas} onState={onState} props={{ url: m.glb, ctl, mode: 'viewer' as const, rig, floor }} fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 1024px) 55vw, 100vw" imgClassName="object-contain p-[6%]" />} />
        {ready && (
          <>
            <Toolbar ctl={ctl} stage={stage} model={m} className="absolute right-3 top-3" />
            <ViewChips ctl={ctl} className="absolute bottom-3 left-3 max-sm:hidden" />
            <Hint shown={!touched} />
          </>
        )}
      </div>
      <div className="grid gap-7">
        <div>
          <p className="text-sm text-muted">Your build</p>
          <p className="mt-1 font-heading text-lg leading-snug" aria-live="polite">{named}</p>
          {price && <p className="mt-1 tabular-nums">{price}</p>}
        </div>
        {looks.length > 1 && (
          <fieldset>
            <legend className="text-sm font-medium">Start from</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {looks.map((l, i) => (
                <button key={l.name} type="button" aria-pressed={build.start === i} onClick={() => setBuild({ start: i, parts: {} })} className={pill(build.start === i)}>
                  <span aria-hidden="true" data-fit-allow="" className="size-3.5 rounded-full border border-[color-mix(in_oklab,currentColor_25%,transparent)]" style={{ background: l.swatch }} /> {l.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {offered.map((p) => {
          const v = build.parts[p.material] ?? {};
          const pc = p.colors ?? colors;
          const pf = p.finishes ?? [];
          return (
            <fieldset key={p.material}>
              <legend className="text-sm font-medium capitalize">{label(p)}</legend>
              <div role="radiogroup" aria-label={`${label(p)} colour`} data-fit-allow="" className="mt-3 flex flex-wrap gap-2">
                {pc.map((c) => (
                  <button
                    key={c.hex} type="button" role="radio" aria-checked={v.color === c.hex} aria-label={c.name} title={c.name} onClick={() => set(p.material, { color: c.hex })}
                    className={cn('grid size-9 place-items-center rounded-full border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', v.color === c.hex ? 'scale-110 border-ink' : 'border-[color-mix(in_oklab,currentColor_20%,transparent)] hover:scale-105')}
                    style={{ background: c.hex }}
                  >
                    {v.color === c.hex && <Check className="size-4 mix-blend-difference" color="#fff" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {pf.length > 0 && (
                <div role="radiogroup" aria-label={`${label(p)} finish`} className="mt-3 flex flex-wrap gap-2">
                  {pf.map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={v.finish === f} onClick={() => set(p.material, { finish: f })} className={pill(v.finish === f)}>{FINISHES[f].label}</button>
                  ))}
                </div>
              )}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-6">
          {cta && <LinkButton href={cta.href} arrow>{cta.label}</LinkButton>}
          <button type="button" onClick={share} className={pill(false)}>{copied ? <Check className="size-4" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />} {copied ? 'Link copied' : 'Share this build'}</button>
          <button type="button" onClick={() => setBuild({ start: build.start, parts: {} })} className={pill(false)}><RotateCcw className="size-4" aria-hidden="true" /> Reset</button>
        </div>
      </div>
    </div>
  );
}

