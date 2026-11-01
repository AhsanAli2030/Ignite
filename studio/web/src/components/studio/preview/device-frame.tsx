'use client';

import { useEffect, useState } from 'react';
import { Dots } from '@/components/studio/primitives';
import { cn } from '@/lib/utils';

type Health = 'checking' | 'up' | 'down';
export type Device = 'desktop' | 'tablet' | 'phone';

/** The width each device lays the app out at; the frame shrinks it to fit, so Desktop shows the desktop layout. */
const WIDTH: Record<Device, number> = { desktop: 1280, tablet: 834, phone: 390 };

/** How much a `width`-wide page shrinks to fit `box` (never more than 1). */
function useFit(box: HTMLDivElement | null, width: number) {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  return room ? Math.min(1, room / width) : 1;
}

/**
 * Probes the preview before framing it: a refused connection never fires a useful iframe error,
 * so a no-cors fetch with a timeout decides whether the app is answering.
 */
function usePreviewHealth(url: string, awake: boolean, attempt: number): Health {
  // The answer is stored with the probe it belongs to; until that probe answers, it's 'checking'.
  const probe = `${url}|${attempt}`;
  const [result, setResult] = useState<{ probe: string; health: Health } | null>(null);
  useEffect(() => {
    if (!awake) return;
    let live = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    fetch(url, { mode: 'no-cors', signal: ctrl.signal, cache: 'no-store' })
      .then(() => { if (live) setResult({ probe, health: 'up' }); })
      .catch(() => { if (live) setResult({ probe, health: 'down' }); })
      .finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); ctrl.abort(); };
  }, [url, awake, probe]);
  if (!awake) return 'down';
  return result?.probe === probe ? result.health : 'checking';
}

function Unanswered({ onRetry, waking }: { onRetry: () => void; waking: boolean }) {
  return (
    <div className="grid h-full place-items-center bg-background px-6 text-center">
      <div className="max-w-sm space-y-3">
        <p className="studio-display text-[1.375rem] leading-snug">The preview isn’t answering.</p>
        <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">Wake it, or open it in a new tab. Previews sleep after 30 idle minutes.</p>
        <button type="button" onClick={onRetry} disabled={waking} className="text-sm text-foreground underline underline-offset-4 disabled:opacity-50">{waking ? 'Waking…' : 'Wake it'}</button>
      </div>
    </div>
  );
}

/** While a change is being applied: a light running across the top, and what Studio is doing, low and centred. */
function Updating({ text }: { text: string }) {
  return (
    <>
      <div className="studio-sweep absolute inset-x-0 top-0 z-10 h-0.5" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
        <div role="status" className="studio-rise inline-flex max-w-full items-center gap-2 rounded-full border border-border-strong bg-card/95 px-3.5 py-1.5 text-[0.8125rem] shadow-[var(--shadow-lift)] backdrop-blur">
          <Dots className="text-primary" /><span className="truncate">{text}</span>
        </div>
      </div>
    </>
  );
}

/**
 * The running app, framed as the device it is seen on and laid out at that device's width. `base` is the
 * app's address; `path` the page; a new `reloadKey` reloads it (after a change lands). The frame fills
 * the screen under the project header.
 */
export function DeviceFrame({
  base, path = '/', device, awake, title, waking, onWake, reloadKey = 0, updating,
}: {
  base: string; path?: string; device: Device; awake: boolean; title: string; waking: boolean; onWake: () => void; reloadKey?: number; updating?: string | null;
}) {
  const [attempt, setAttempt] = useState(0);
  const health = usePreviewHealth(base, awake, attempt);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const scale = useFit(box, WIDTH[device]);
  const retry = () => { if (!awake) onWake(); setAttempt((n) => n + 1); };
  const url = `${base}${path}`;
  const shrink = scale < 1 ? { width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: '0 0' } : undefined;

  const body =
    health === 'up' ? (
      <iframe key={`${url}-${attempt}-${reloadKey}`} src={url} title={`${title} preview`} style={shrink} className="block h-full w-full border-0 bg-white" />
    ) : health === 'checking' ? (
      <div className="grid h-full place-items-center bg-background"><span className="text-meta text-muted-foreground motion-safe:animate-pulse">Reaching the preview…</span></div>
    ) : (
      <Unanswered onRetry={retry} waking={waking} />
    );

  if (device !== 'desktop') {
    const phone = device === 'phone';
    return (
      <div className="flex justify-center py-1">
        <div className={cn('relative w-full border border-border-strong bg-card p-2.5 shadow-[var(--shadow-lift)]', phone ? 'max-w-[400px] rounded-[2.5rem]' : 'max-w-[840px] rounded-[1.75rem]')}>
          {phone && <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-border-strong" aria-hidden />}
          <div ref={setBox} className={cn('relative overflow-hidden border border-border', phone ? 'h-[max(24rem,min(844px,calc(100dvh-28.75rem)))] rounded-[2rem]' : 'h-[max(24rem,min(1112px,calc(100dvh-27.75rem)))] rounded-[1.25rem]')}>
            {updating && <Updating text={updating} />}
            {body}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-md)]">
      <div className="flex h-10 items-center gap-3 border-b border-border px-3.5">
        <div className="flex gap-1.5" aria-hidden>{['#ec6a5e', '#f4bf4f', '#61c554'].map((c) => <span key={c} className="size-2.5 rounded-full" style={{ background: c }} />)}</div>
        <div className="studio-num mx-auto flex max-w-[70%] min-w-0 items-center gap-2 truncate rounded-md bg-muted px-3 py-1 text-[0.75rem] text-muted-foreground">
          <span className={cn('size-1.5 shrink-0 rounded-full', health === 'up' ? 'bg-success' : health === 'checking' ? 'bg-border-strong' : 'bg-danger')} aria-label={health === 'up' ? 'Answering' : 'Not answering'} />
          <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
        </div>
        <span className="studio-num w-12 text-right text-[0.6875rem] text-faint" title={scale < 1 ? `Shown at ${Math.round(scale * 100)}% of a ${WIDTH.desktop} px wide screen` : undefined}>{scale < 1 ? `${Math.round(scale * 100)}%` : ''}</span>
      </div>
      <div ref={setBox} className="relative h-[max(26rem,calc(100dvh-28.5rem))] overflow-hidden">
        {updating && <Updating text={updating} />}
        {body}
      </div>
    </div>
  );
}
