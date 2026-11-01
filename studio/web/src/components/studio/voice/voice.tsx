'use client';

/**
 * Voice input for Studio's composers: a microphone button, and while it listens, a bar with a live
 * level meter, the time, and Done / Discard. The words appear in the text box as they are recognised.
 */
import { Check, Mic, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCanDictate, type Dictation } from './use-dictation';

/** The microphone; nothing at all where the browser can't take dictation. */
export function VoiceButton({ d, disabled, className }: { d: Dictation; disabled?: boolean; className?: string }) {
  const can = useCanDictate();
  if (!can) return null;
  return (
    <button
      type="button"
      onClick={d.listening ? d.stop : d.start}
      disabled={disabled}
      aria-pressed={d.listening}
      aria-label={d.listening ? 'Stop dictating' : 'Dictate with your voice'}
      title={d.listening ? 'Stop dictating' : 'Dictate with your voice'}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-40',
        d.listening ? 'bg-danger/12 text-danger' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        className,
      )}
    >
      <Mic className="size-4" />
    </button>
  );
}

// the meter's resting shape: taller in the middle, so speech reads as a wave
const SHAPE = Array.from({ length: 22 }, (_, i) => 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / 22));

/** While listening: what the microphone hears, for how long, and how to finish. */
export function Listening({ d }: { d: Dictation }) {
  const mmss = `${Math.floor(d.seconds / 60)}:${String(d.seconds % 60).padStart(2, '0')}`;
  return (
    <div className="flex items-center gap-3 border-b border-border px-3 py-2" role="status" aria-live="polite">
      <span className="relative flex size-2.5 shrink-0" aria-hidden>
        <span className="absolute inline-flex size-full rounded-full bg-danger/60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2.5 rounded-full bg-danger" />
      </span>
      <span className="text-[0.8125rem] text-foreground">Listening…</span>
      <span className="flex h-5 items-center gap-[2px]" aria-hidden>
        {SHAPE.map((s, i) => (
          <span key={i} className="w-[2px] rounded-full bg-foreground/55 transition-[height] duration-75" style={{ height: `${Math.max(3, Math.round(20 * s * Math.min(1, 0.12 + d.level * (0.7 + 0.3 * ((i * 7) % 5) / 4))))}px` }} />
        ))}
      </span>
      <span className="studio-num text-[0.75rem] text-muted-foreground">{mmss}</span>
      <span className="ml-auto flex items-center gap-1">
        <button type="button" onClick={d.cancel} aria-label="Discard what you said" title="Discard" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-3.5" />
        </button>
        <button type="button" onClick={d.stop} aria-label="Done dictating" title="Done" className="grid size-7 place-items-center rounded-md bg-foreground text-background hover:opacity-90">
          <Check className="size-3.5" />
        </button>
      </span>
    </div>
  );
}

/** Joins dictated words onto what was already typed. */
export const withSpoken = (typed: string, spoken: string) => (!spoken ? typed : !typed.trim() ? spoken : `${typed.replace(/\s+$/, '')} ${spoken}`);
