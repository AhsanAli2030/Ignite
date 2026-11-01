'use client';

/**
 * An app's look, as the Brief and the Spec page show it: the colours (light and dark), the heading and body
 * fonts set in their own Google faces on the app's own colours, and the shape.
 */
import { useState, type ReactNode } from 'react';
import type { DesignTokens } from 'studio-shared';
import { cn } from '@/lib/utils';
import { useGoogleFonts } from '../build/page-sketch';
import { Eyebrow } from '../primitives';

export function Swatch({ name, hex }: { name: string; hex: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className={cn('h-20 rounded-md border', hex ? 'border-border' : 'border-dashed border-border-strong')} style={{ background: hex || 'transparent' }} aria-hidden />
      <div className="mt-2 text-sm">{name}</div>
      <div className="studio-num text-[0.6875rem] uppercase text-muted-foreground">{hex || 'Studio picks'}</div>
    </div>
  );
}

export function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="flex items-baseline gap-2"><dt className="studio-eyebrow">{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

/** The look's colours as Studio names them (the design's keys, in reading order). */
export const LOOK: [string, string][] = [['background', 'Canvas'], ['card', 'Surface'], ['foreground', 'Ink'], ['primary', 'Accent'], ['accent', 'Highlight'], ['border', 'Lines']];
const face = (family?: string) => (family ? `"${family}"` : undefined);

/**
 * `caption` heads it; `note` closes it. `fallback`: the brief's density and corners, where the look has none.
 */
export function LookView({ look, appName, caption, note, fallback }: {
  look: DesignTokens; appName: string; caption: ReactNode; note?: ReactNode; fallback?: { density?: string; corners?: string };
}) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  useGoogleFonts([look.fonts.headingFamily, look.fonts.bodyFamily]);
  const c = mode === 'dark' && look.dark ? { ...look.colors, ...look.dark } : look.colors;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow>{caption}</Eyebrow>
        {look.dark && (
          <div role="group" aria-label="Colour mode" className="inline-flex rounded-md border border-border-strong p-0.5 text-sm">
            {(['light', 'dark'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn('h-7 rounded-[4px] px-2.5 capitalize transition-colors', mode === m ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{m}</button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {LOOK.filter(([k]) => c[k]).map(([k, name]) => <Swatch key={k} name={name} hex={c[k]} />)}
      </div>
      <div className="grid gap-6 rounded-lg border border-border p-6 sm:grid-cols-2" style={{ background: c.background, color: c.foreground }}>
        <div>
          <div className="studio-eyebrow" style={{ color: c.mutedForeground }}>Headings · {look.fonts.headingFamily ?? look.fonts.heading ?? 'Studio’s choice'}</div>
          <p className="mt-2 text-[2.5rem] leading-none" style={{ fontFamily: face(look.fonts.headingFamily) }}>Aa Bb Qq</p>
          <p className="mt-2 text-[1.125rem] leading-snug" style={{ fontFamily: face(look.fonts.headingFamily) }}>{appName || 'The app'}, set in the heading face</p>
        </div>
        <div>
          <div className="studio-eyebrow" style={{ color: c.mutedForeground }}>Body · {look.fonts.bodyFamily ?? look.fonts.body ?? 'Studio’s choice'}</div>
          <p className="mt-2 text-[2.5rem] leading-none" style={{ fontFamily: face(look.fonts.bodyFamily) }}>Aa Bb Qq</p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed" style={{ fontFamily: face(look.fonts.bodyFamily), color: c.mutedForeground }}>Tables, forms and long reading text use the body face.</p>
        </div>
      </div>
      <Facts items={[['Density', look.density ?? fallback?.density ?? '—'], ['Corners', look.corners ?? fallback?.corners ?? '—'], ['Dark mode', look.dark ? 'yes' : 'no']]} />
      {note && <p className="text-meta text-faint">{note}</p>}
    </div>
  );
}
