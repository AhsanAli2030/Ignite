'use client';

import { Maximize, Pause, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import type { SiteVideo } from '../types';
import { sourcesOf } from './clip';
import { timecode } from './scrub';

export interface ReelPlayerProps {
  clip: SiteVideo;
  title: string;
  open: boolean;
  onClose: () => void;
}

/**
 * A clip opened to watch: a dialog with its own controls (play and pause, a scrubber, full screen, close), all real
 * buttons, and keys: space plays and pauses, the arrows step five seconds, F goes full screen, Escape closes. Muted, as
 * every clip here is (stock footage's sound isn't the site's to use).
 */
export function ReelPlayer({ clip, title, open, onClose }: ReelPlayerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [d, setD] = useState(clip.duration);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) { el.showModal(); video.current?.play().catch(() => undefined); }
    if (!open && el.open) el.close();
  }, [open]);

  const toggle = () => { const v = video.current; if (!v) return; if (v.paused) v.play().catch(() => undefined); else v.pause(); };
  const step = (s: number) => { const v = video.current; if (v) v.currentTime = Math.max(0, Math.min(v.duration - 0.1, v.currentTime + s)); };
  const full = () => { const el = dialog.current?.querySelector('[data-stage]') as HTMLElement | null; if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined); else el?.requestFullscreen?.().catch(() => undefined); };

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
        if (e.key === 'ArrowRight') { e.preventDefault(); step(5); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); step(-5); }
        if (e.key === 'f') full();
      }}
      data-tone="cinema"
      data-lenis-prevent=""
      className="kit-reel-dialog m-auto w-[min(92vw,80rem)] max-w-none overflow-hidden rounded-site bg-canvas p-0 text-ink backdrop:bg-black/80"
    >
      <div data-stage="" className="relative aspect-video w-full bg-black">
        <video
          ref={video}
          muted
          playsInline
          loop
          preload="metadata"
          poster={clip.poster}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setD(e.currentTarget.duration)}
          onClick={toggle}
          className="absolute inset-0 h-full w-full object-contain"
        >
          {sourcesOf(clip, false).map((s) => <source key={s.src} src={s.src} type={s.type} />)}
        </video>
      </div>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid size-9 place-items-center rounded-full border border-rule">
          {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0.1, d)}
          step={0.04}
          value={t}
          aria-label="Position in the film"
          aria-valuetext={timecode(t)}
          onChange={(e) => { if (video.current) video.current.currentTime = Number(e.currentTarget.value); }}
          className="kit-reel-range h-1 flex-1 cursor-pointer"
        />
        <span className="font-mono text-xs tabular-nums text-muted" aria-hidden="true">{timecode(t)}</span>
        <button type="button" onClick={full} aria-label="Full screen" className="grid size-9 place-items-center rounded-full border border-rule"><Maximize className="size-4" aria-hidden="true" /></button>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className={cn('grid size-9 place-items-center rounded-full border border-rule')}><X className="size-4" aria-hidden="true" /></button>
      </div>
      <p className="px-4 pb-3 text-sm text-muted">{title}</p>
    </dialog>
  );
}
