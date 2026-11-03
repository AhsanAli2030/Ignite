'use client';

/**
 * Before and after, over the preview: the pictures a change took of each page it touched, one laid on the other,
 * with a handle to drag between them (or the arrow keys).
 */
import { useState } from 'react';
import { X } from 'lucide-react';
import type { Shot } from '@/components/studio/preview/change-state';
import { apiUrl } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

export function Compare({ shots, onClose }: { shots: Shot[]; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [split, setSplit] = useState(50);
  const shot = shots[Math.min(at, shots.length - 1)];
  if (!shot?.before || !shot.after) return null;
  const move = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-background/95 backdrop-blur-sm" role="dialog" aria-label="Before and after">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <span className="text-[0.8125rem] font-medium">Before and after</span>
        <div className="flex min-w-0 gap-1 overflow-x-auto">
          {shots.map((s, i) => (
            <button key={s.page} type="button" onClick={() => setAt(i)} className={cn('h-7 shrink-0 rounded-md px-2 text-[0.75rem]', i === at ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {s.title}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <div
          className="relative mx-auto w-full max-w-[1280px] cursor-ew-resize touch-none overflow-hidden rounded-lg border border-border-strong bg-white shadow-[var(--shadow-md)] select-none"
          onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); move(e.clientX, e.currentTarget); }}
          onPointerMove={(e) => { if (e.buttons) move(e.clientX, e.currentTarget); }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={apiUrl(shot.after)} alt={`${shot.title}, after the change`} className="block w-full" draggable={false} />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={apiUrl(shot.before)} alt={`${shot.title}, before the change`} className="block w-full" draggable={false} />
          </div>
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${split}%` }}>
            <div className="absolute inset-y-0 -left-px w-0.5 bg-primary" />
            <div
              role="slider"
              tabIndex={0}
              aria-label="Before and after"
              aria-valuenow={Math.round(split)}
              aria-valuemin={0}
              aria-valuemax={100}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft') setSplit((v) => Math.max(0, v - 5)); if (e.key === 'ArrowRight') setSplit((v) => Math.min(100, v + 5)); }}
              className="pointer-events-auto absolute top-1/2 -left-4 grid size-8 -translate-y-1/2 place-items-center rounded-full border border-border-strong bg-card text-[0.625rem] font-medium text-muted-foreground shadow-[var(--shadow-lift)]"
            >
              ⇆
            </div>
          </div>
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-foreground/80 px-2 py-0.5 text-[0.6875rem] text-background">Before</span>
          <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] text-primary-foreground">After</span>
        </div>
      </div>
    </div>
  );
}
