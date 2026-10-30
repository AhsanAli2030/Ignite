'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

type Health = 'checking' | 'up' | 'down';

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
        <button type="button" onClick={onRetry} disabled={waking} className="text-sm text-foreground underline underline-offset-4 disabled:opacity-50">{waking ? 'Trying…' : 'Try again'}</button>
      </div>
    </div>
  );
}

export function DeviceFrame({ url, device, awake, title, waking, onWake }: { url: string; device: 'desktop' | 'phone'; awake: boolean; title: string; waking: boolean; onWake: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const health = usePreviewHealth(url, awake, attempt);
  const retry = () => { if (!awake) onWake(); setAttempt((n) => n + 1); };

  const body =
    health === 'up' ? (
      <iframe key={`${url}-${attempt}`} src={url} title={`${title} preview`} className="block h-full w-full border-0 bg-white" />
    ) : health === 'checking' ? (
      <div className="grid h-full place-items-center bg-background"><span className="text-meta text-muted-foreground motion-safe:animate-pulse">Reaching the preview…</span></div>
    ) : (
      <Unanswered onRetry={retry} waking={waking} />
    );

  if (device === 'phone') {
    return (
      <div className="flex justify-center py-2">
        <div className="w-full max-w-[390px] rounded-[2.25rem] border border-border-strong bg-card p-2.5 shadow-[var(--shadow-lift)]">
          <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-border-strong" aria-hidden />
          <div className="h-[min(780px,72vh)] overflow-hidden rounded-[1.75rem] border border-border">{body}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-lg border border-border-strong bg-card shadow-[var(--shadow-sm)]">
      <div className="flex h-9 items-center gap-3 border-b border-border px-3">
        <div className="flex gap-1.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-2.5 rounded-full border border-border-strong bg-muted" />)}</div>
        <div className="studio-num mx-auto max-w-[60%] truncate rounded-[4px] bg-muted px-3 py-0.5 text-[0.75rem] text-muted-foreground">{url.replace(/^https?:\/\//, '')}</div>
        <span className={cn('size-1.5 rounded-full', health === 'up' ? 'bg-success' : health === 'checking' ? 'bg-border-strong' : 'bg-danger')} aria-label={health === 'up' ? 'Answering' : 'Not answering'} />
      </div>
      <div className="h-[78vh] min-h-[28rem]">{body}</div>
    </div>
  );
}
