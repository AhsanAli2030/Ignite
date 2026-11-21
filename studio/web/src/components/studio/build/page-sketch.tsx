'use client';

/**
 * A page drawn from its sketch (studio-shared page-sketch) in the app's own palette, typefaces and
 * corners: the real headings, button labels and photos, everything else as quiet placeholders. Drawn
 * at 1280 × 800 like a real screen and scaled to fit, so a thumbnail and the big "Now building" frame
 * are the same picture.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ImageIcon, MapPin, Search } from 'lucide-react';
import type { DesignTokens, Sketch } from 'studio-shared';
import { cn } from '@/lib/utils';

const W = 1280;
const H = 800;

/** Loads a Google font family once per page (only the app's two typefaces are ever asked for). */
const loaded = new Set<string>();
export function useGoogleFonts(families: (string | undefined)[]) {
  const key = families.filter(Boolean).join('|');
  useEffect(() => {
    for (const f of key.split('|').filter(Boolean)) {
      if (loaded.has(f)) continue;
      loaded.add(f);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, '+')}&display=swap`;
      document.head.appendChild(link);
    }
  }, [key]);
}

/** The CSS variables a sketch draws with; a neutral palette until the design arrives. */
export function sketchVars(d: DesignTokens | null): CSSProperties {
  const c = d?.colors ?? {};
  const radius = d?.corners === 'square' ? '3px' : '10px';
  return {
    ['--sk-bg' as string]: c.background ?? '#fafaf9',
    ['--sk-fg' as string]: c.foreground ?? '#1c1917',
    ['--sk-pr' as string]: c.primary ?? '#57534e',
    ['--sk-prf' as string]: c.primaryForeground ?? '#fafaf9',
    ['--sk-card' as string]: c.card ?? c.background ?? '#ffffff',
    ['--sk-muted' as string]: c.muted ?? '#f0eeeb',
    ['--sk-mfg' as string]: c.mutedForeground ?? '#78716c',
    ['--sk-border' as string]: c.border ?? '#e7e5e4',
    ['--sk-radius' as string]: radius,
    ['--sk-head' as string]: d?.fonts.headingFamily ? `"${d.fonts.headingFamily}", ui-sans-serif, system-ui` : 'ui-sans-serif, system-ui',
    ['--sk-body' as string]: d?.fonts.bodyFamily ? `"${d.fonts.bodyFamily}", ui-sans-serif, system-ui` : 'ui-sans-serif, system-ui',
  };
}

/* ---------- the parts ---------- */

const card = 'rounded-[var(--sk-radius)] border border-[var(--sk-border)] bg-[var(--sk-card)]';
const Bar = ({ w = '70%', h = 10, tone = 'muted', className }: { w?: string | number; h?: number; tone?: 'muted' | 'fg' | 'pr' | 'prf'; className?: string }) => (
  <span
    className={cn('block shrink-0 rounded-full', className)}
    style={{ width: w, height: h, background: tone === 'fg' ? 'var(--sk-fg)' : tone === 'pr' ? 'var(--sk-pr)' : tone === 'prf' ? 'color-mix(in oklab, var(--sk-prf) 70%, transparent)' : 'color-mix(in oklab, var(--sk-mfg) 32%, transparent)' }}
  />
);
const Lines = ({ n = 2 }: { n?: number }) => <div className="space-y-2.5">{Array.from({ length: Math.min(4, n) }, (_, i) => <Bar key={i} w={['94%', '86%', '72%', '58%'][i]} />)}</div>;
const Head = ({ t, size, color }: { t?: string; size: number; color?: string }) =>
  t ? <div className="line-clamp-2 font-semibold leading-[1.05] tracking-tight" style={{ fontFamily: 'var(--sk-head)', fontSize: size, color: color ?? 'var(--sk-fg)' }}>{t}</div>
    : <Bar w="46%" h={Math.round(size * 0.6)} tone="fg" />;
const Btn = ({ t, tone }: { t?: string; tone?: Sketch['tone'] }) => {
  const style: CSSProperties = tone === 'dark'
    ? { background: 'var(--sk-fg)', color: 'var(--sk-bg)' }
    : tone === 'muted' ? { background: 'var(--sk-card)', color: 'var(--sk-fg)', border: '1px solid var(--sk-border)' }
    : { background: 'var(--sk-pr)', color: 'var(--sk-prf)' };
  return <span className="inline-flex h-11 max-w-60 shrink-0 items-center truncate rounded-[var(--sk-radius)] px-5 text-[15px] font-medium" style={style}>{t ?? <Bar w={70} h={9} tone="prf" />}</span>;
};
const Img = ({ src, h = 220, className }: { src?: string; h?: number; className?: string }) =>
  src
    ? <div className={cn('w-full rounded-[var(--sk-radius)] bg-cover bg-center', className)} style={{ height: h, backgroundImage: `url("${src}")` }} />
    : <div className={cn('grid w-full place-items-center rounded-[var(--sk-radius)] bg-[var(--sk-muted)] text-[var(--sk-mfg)]', className)} style={{ height: h }}><ImageIcon className="size-8 opacity-50" /></div>;

const cols = (n: number | undefined, max = 4) => Math.max(1, Math.min(max, n ?? 3));

function PartBody({ s }: { s: Sketch }): ReactNode {
  switch (s.k) {
    case 'nav':
      return (
        <div className="-mx-10 -mt-10 mb-2 flex h-16 items-center gap-8 border-b border-[var(--sk-border)] px-10">
          <Bar w={120} h={16} tone="fg" />
          <div className="flex gap-6">{[60, 72, 56, 64].map((w, i) => <Bar key={i} w={w} h={9} />)}</div>
          <span className="ml-auto size-8 rounded-full bg-[var(--sk-muted)]" />
        </div>
      );
    case 'footer':
      return <div className="-mx-10 mt-4 grid grid-cols-4 gap-6 border-t border-[var(--sk-border)] px-10 pt-6">{[0, 1, 2, 3].map((i) => <Lines key={i} n={3} />)}</div>;
    case 'header':
      return (
        <div className="flex items-end justify-between gap-6">
          <div className="space-y-3"><Bar w={90} h={9} tone="pr" /><Head t={s.t} size={36} /><Bar w={420} h={10} /></div>
          {(s.n ?? 0) > 0 && <div className="flex gap-2.5">{Array.from({ length: Math.min(2, s.n ?? 0) }, (_, i) => <Btn key={i} tone={i ? 'muted' : undefined} />)}</div>}
        </div>
      );
    case 'hero':
      return s.src ? (
        <div className="grid grid-cols-2 items-center gap-10">
          <div className="space-y-6"><Head t={s.t} size={54} /><Lines n={2} /><div className="flex gap-3"><Btn /><Btn tone="muted" /></div></div>
          <Img src={s.src} h={400} />
        </div>
      ) : (
        <div className="space-y-6 rounded-[var(--sk-radius)] px-12 py-16" style={{ background: 'var(--sk-pr)' }}>
          <Head t={s.t} size={54} color="var(--sk-prf)" />
          <div className="space-y-2.5"><Bar w="60%" tone="prf" /><Bar w="44%" tone="prf" /></div>
          <Btn tone="dark" />
        </div>
      );
    case 'heading':
      return <Head t={s.t} size={s.level === 1 ? 46 : s.level === 2 ? 30 : 22} />;
    case 'text':
      return <Lines n={s.n} />;
    case 'image':
      return <Img src={s.src} />;
    case 'button':
      return <div><Btn t={s.t} tone={s.tone} /></div>;
    case 'kpis':
    case 'stats':
      return (
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols(s.n)}, minmax(0,1fr))` }}>
          {Array.from({ length: cols(s.n) }, (_, i) => (
            <div key={i} className={cn(card, 'space-y-4 p-5')}>
              {i === 0 && s.t ? <div className="truncate text-[14px] text-[var(--sk-mfg)]">{s.t}</div> : <Bar w="50%" h={9} />}
              <Bar w={s.k === 'kpis' ? '40%' : '30%'} h={s.k === 'kpis' ? 26 : 18} tone={i === 0 ? 'pr' : 'fg'} />
            </div>
          ))}
        </div>
      );
    case 'table':
      return (
        <div className={cn(card, 'overflow-hidden')}>
          <div className="flex gap-6 bg-[var(--sk-muted)] px-5 py-3.5">{Array.from({ length: cols(s.n, 6) }, (_, i) => <Bar key={i} w={`${80 / cols(s.n, 6)}%`} h={8} />)}</div>
          {Array.from({ length: 5 }, (_, r) => (
            <div key={r} className="flex gap-6 border-t border-[var(--sk-border)] px-5 py-4">
              {Array.from({ length: cols(s.n, 6) }, (_, i) => <Bar key={i} w={`${(80 / cols(s.n, 6)) * (i ? 0.8 : 1)}%`} h={9} tone={i === 0 ? 'fg' : 'muted'} />)}
            </div>
          ))}
        </div>
      );
    case 'chart':
      return (
        <div className={cn(card, 'space-y-5 p-6')}>
          <Bar w="30%" h={10} tone="fg" />
          {s.t === 'donut' ? (
            <div className="mx-auto size-44 rounded-full" style={{ background: 'conic-gradient(var(--sk-pr) 0 38%, color-mix(in oklab, var(--sk-pr) 45%, transparent) 0 64%, var(--sk-muted) 0)', mask: 'radial-gradient(circle, transparent 52%, black 53%)' }} />
          ) : (
            <div className="flex h-40 items-end gap-3">{[46, 70, 38, 88, 62, 94, 54, 76].map((h, i) => <div key={i} className="flex-1 rounded-t-[4px]" style={{ height: `${h}%`, background: i === 5 ? 'var(--sk-pr)' : 'color-mix(in oklab, var(--sk-pr) 35%, transparent)' }} />)}</div>
          )}
        </div>
      );
    case 'cards':
    case 'gallery':
      return (
        <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${cols(s.n)}, minmax(0,1fr))` }}>
          {Array.from({ length: Math.min(8, s.n ?? 4) }, (_, i) => (
            <div key={i} className={cn(card, 'overflow-hidden')}>
              <Img src={i === 0 ? s.src : undefined} h={150} className="rounded-none" />
              <div className="space-y-2.5 p-4"><Bar w="70%" h={11} tone="fg" /><Bar w="40%" h={9} /></div>
            </div>
          ))}
        </div>
      );
    case 'form':
    case 'auth':
      return (
        <div className={cn(card, 'max-w-[560px] space-y-5 p-7', s.k === 'auth' && 'mx-auto')}>
          {s.k === 'auth' && <Head size={28} t="Sign in" />}
          {Array.from({ length: s.k === 'auth' ? 2 : Math.min(5, s.n ?? 3) }, (_, i) => (
            <div key={i} className="space-y-2"><Bar w={110} h={8} /><div className="h-11 rounded-[var(--sk-radius)] border border-[var(--sk-border)] bg-[var(--sk-bg)]" /></div>
          ))}
          <Btn />
        </div>
      );
    case 'list':
    case 'thread':
      return (
        <div className={cn(card, 'divide-y divide-[var(--sk-border)]')}>
          {Array.from({ length: Math.min(5, s.n ?? 4) }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4">
              <span className="size-9 shrink-0 rounded-full" style={{ background: 'color-mix(in oklab, var(--sk-pr) 22%, transparent)' }} />
              <div className="flex-1 space-y-2"><Bar w="45%" h={10} tone="fg" /><Bar w="70%" h={8} /></div>
              <span className="h-6 w-16 rounded-full bg-[var(--sk-muted)]" />
            </div>
          ))}
        </div>
      );
    case 'calendar':
      return (
        <div className={cn(card, 'grid grid-cols-7 gap-1.5 p-4')}>
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="h-16 rounded-[6px] bg-[var(--sk-muted)] p-1.5">{i % 5 === 2 && <span className="block h-2 w-3/4 rounded-full bg-[var(--sk-pr)]" />}</div>
          ))}
        </div>
      );
    case 'board':
      return (
        <div className="grid grid-cols-4 gap-4">
          {[3, 2, 2, 1].map((n, c) => (
            <div key={c} className="space-y-3 rounded-[var(--sk-radius)] bg-[var(--sk-muted)] p-3">
              <Bar w="50%" h={10} tone="fg" />
              {Array.from({ length: n }, (_, i) => <div key={i} className={cn(card, 'space-y-2 p-3')}><Bar w="80%" h={9} tone="fg" /><Bar w="50%" h={8} /></div>)}
            </div>
          ))}
        </div>
      );
    case 'tabs':
      return (
        <div className="flex gap-7 border-b border-[var(--sk-border)]">
          {Array.from({ length: Math.min(6, s.n ?? 3) }, (_, i) => <span key={i} className="pb-3" style={{ borderBottom: i === 0 ? '2px solid var(--sk-pr)' : '2px solid transparent' }}><Bar w={70} h={9} tone={i === 0 ? 'fg' : 'muted'} /></span>)}
        </div>
      );
    case 'facts':
    case 'cart':
      return (
        <div className={cn(card, 'grid grid-cols-2 gap-x-10 gap-y-5 p-6')}>
          {Array.from({ length: Math.min(8, s.n ?? 6) }, (_, i) => <div key={i} className="space-y-2"><Bar w={90} h={8} /><Bar w="60%" h={11} tone="fg" /></div>)}
        </div>
      );
    case 'timeline':
    case 'progress':
      return (
        <div className="flex items-center gap-2">
          {Array.from({ length: Math.min(6, s.n ?? 4) }, (_, i) => (
            <div key={i} className="flex flex-1 items-center gap-2">
              <span className="size-4 shrink-0 rounded-full" style={{ background: i < 2 ? 'var(--sk-pr)' : 'var(--sk-muted)' }} />
              {i < Math.min(6, s.n ?? 4) - 1 && <span className="h-[3px] flex-1 rounded-full" style={{ background: i < 1 ? 'var(--sk-pr)' : 'var(--sk-muted)' }} />}
            </div>
          ))}
        </div>
      );
    case 'map':
      return <div className="grid h-64 place-items-center rounded-[var(--sk-radius)] bg-[var(--sk-muted)] text-[var(--sk-pr)]"><MapPin className="size-10" /></div>;
    case 'search':
      return <div className="flex h-12 items-center gap-3 rounded-[var(--sk-radius)] border border-[var(--sk-border)] bg-[var(--sk-card)] px-4 text-[var(--sk-mfg)]"><Search className="size-4" /><Bar w="30%" h={9} /></div>;
    case 'banner':
      return <div className="-mx-10 flex h-9 items-center justify-center" style={{ background: 'var(--sk-pr)' }}><Bar w={340} h={8} tone="prf" /></div>;
    case 'features':
    case 'logos':
      return (
        <div className="grid gap-6" style={{ gridTemplateColumns: `repeat(${cols(s.n, 5)}, minmax(0,1fr))` }}>
          {Array.from({ length: cols(s.n, 5) }, (_, i) => (
            s.k === 'logos' ? <Bar key={i} w="70%" h={18} /> : (
              <div key={i} className="space-y-3"><span className="block size-11 rounded-[var(--sk-radius)]" style={{ background: 'color-mix(in oklab, var(--sk-pr) 18%, transparent)' }} /><Bar w="60%" h={11} tone="fg" /><Lines n={2} /></div>
            )
          ))}
        </div>
      );
    case 'cta':
      return (
        <div className="flex items-center justify-between gap-8 rounded-[var(--sk-radius)] px-10 py-12" style={{ background: s.tone === 'dark' ? 'var(--sk-fg)' : 'var(--sk-pr)' }}>
          <Head t={s.t} size={32} color={s.tone === 'dark' ? 'var(--sk-bg)' : 'var(--sk-prf)'} />
          <Btn tone="muted" />
        </div>
      );
    case 'product':
      return (
        <div className="grid grid-cols-2 gap-10">
          <Img h={420} />
          <div className="space-y-5"><Bar w="80%" h={30} tone="fg" /><Bar w="24%" h={20} tone="pr" /><Lines n={3} /><div className="flex gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="size-11 rounded-[var(--sk-radius)] border border-[var(--sk-border)]" />)}</div><div className="flex gap-3"><Btn /><Btn tone="muted" /></div></div>
        </div>
      );
    case 'empty':
      return <div className="grid h-40 place-items-center rounded-[var(--sk-radius)] border-2 border-dashed border-[var(--sk-border)] text-[15px] text-[var(--sk-mfg)]">{s.t ?? <Bar w={200} />}</div>;
    case 'diagram':
      return <div className={cn(card, 'flex h-56 items-center justify-center gap-10')}>{[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-10"><span className="h-11 w-32 rounded-full border-2 border-[var(--sk-pr)]" />{i < 2 && <span className="h-0.5 w-12 bg-[var(--sk-mfg)]" />}</div>)}</div>;
    case 'grid':
      return <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${cols(s.n)}, minmax(0,1fr))` }}>{(s.c ?? []).map((c, i) => <div key={i} className="min-w-0 space-y-4"><Part s={c} /></div>)}</div>;
    case 'row':
      return <div className="flex items-start gap-6">{(s.c ?? []).map((c, i) => <div key={i} className="min-w-0 space-y-4" style={{ flex: c.span ? `${c.span} 1 0` : '1 1 0' }}><Part s={c} /></div>)}</div>;
    case 'section':
    default: {
      const kids = (s.c ?? []).map((c, i) => <Part key={i} s={c} />);
      if (!s.tone) return kids.length ? <div className="space-y-5">{kids}</div> : <Lines n={2} />;
      const bg = s.tone === 'primary' ? 'var(--sk-pr)' : s.tone === 'dark' ? 'var(--sk-fg)' : 'var(--sk-muted)';
      return <div className="space-y-5 rounded-[var(--sk-radius)] p-7" style={{ background: bg, color: s.tone === 'muted' ? 'var(--sk-fg)' : 'var(--sk-bg)' }}>{kids.length ? kids : <Lines n={2} />}</div>;
    }
  }
}

/** A page's sketch, scaled to the width it is given (16:10). `building` adds a shimmer over it. */
/** One part of a sketch; memoised, so a page whose sketch didn't change isn't drawn again. */
const Part = memo(PartBody);

/** `width`: the drawn width when the caller knows it (a node on the Build theater's canvas): no measuring then. */
export function PageSketch({ sketch, design, building = false, className, width }: { sketch: Sketch[]; design: DesignTokens | null; building?: boolean; className?: string; width?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setScale] = useState(0.25);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || width) return;
    const fit = () => setScale(el.clientWidth / W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  const scale = width ? width / W : measured;
  return (
    <div ref={box} className={cn('relative aspect-[16/10] w-full overflow-hidden', className)}>
      <div
        className="absolute top-0 left-0 flex origin-top-left flex-col gap-7 overflow-hidden p-10"
        style={{ ...sketchVars(design), width: W, height: H, transform: `scale(${scale})`, background: 'var(--sk-bg)', color: 'var(--sk-fg)', fontFamily: 'var(--sk-body)' }}
      >
        {sketch.map((s, i) => <Part key={i} s={s} />)}
      </div>
      {building && <div className="build-shimmer pointer-events-none absolute inset-0" aria-hidden />}
    </div>
  );
}
