'use client';

import { motion, useTransform } from 'motion/react';
import { useRef } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo } from './clip';
import { Film } from './Film';
import { useCinemaScroll } from './section';

export interface Credit {
  /** What they did: "Head chef", "Wine", "Photographs". */
  role: string;
  /** Who: one name or several, "Ana Ruiz, Tom Fell". */
  name: string;
}

export interface CreditsRollProps {
  /** `video:<key>`: a slow clip, dimmed, behind the credits. */
  src: string;
  /** A title above the credits: "With thanks". */
  heading?: string;
  /** Four to twelve credits. */
  credits: Credit[];
  /** The last line, after the credits: an address, an invitation. */
  end?: string;
  className?: string;
}

/**
 * A closing section set as a film's end credits: roles and names in two columns, in small capitals, rolling up over a
 * slow dimmed clip as the page scrolls. The words are real text. Without JavaScript and under reduced motion, they
 * stand still over the poster.
 */
export function CreditsRoll({ src, heading, credits, end, className }: CreditsRollProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLElement>(null);
  const { progress, allowed } = useCinemaScroll(ref);
  const y = useTransform(progress, [0, 1], ['32%', '-38%']);
  const list = credits.slice(0, 12);
  const roll = (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-10 px-[var(--gutter)] text-center">
      {heading && <h2 className="font-heading text-[clamp(1.6rem,1rem+2vw,2.8rem)] tracking-[0.06em]">{heading}</h2>}
      <dl className="grid w-full grid-cols-2 gap-x-8 gap-y-4 text-left">
        {list.map((c, i) => (
          <div key={i} className="contents">
            <dt className="text-right text-xs uppercase tracking-[0.28em] text-ink">{c.role}</dt>
            <dd className="font-heading text-lg leading-snug">{c.name}</dd>
          </div>
        ))}
      </dl>
      {end && <p className="text-sm tracking-[0.18em] text-ink">{end}</p>}
    </div>
  );
  return (
    <section ref={ref} data-tone="cinema" data-cinema="" className={cn('relative', className)} style={allowed ? { height: '180svh' } : undefined}>
      <div className={cn('relative isolate overflow-hidden', allowed ? 'sticky top-0 flex h-svh items-center' : 'py-[clamp(5rem,14vh,9rem)]')}>
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          {clip && <ClipPoster clip={clip} />}
          {clip && allowed && <ClipVideo clip={clip} />}
          <span className="kit-video-scrim" data-strength="strong" />
        </div>
        <Film className="-z-10" letterbox={false} />
        {allowed ? <motion.div className="w-full" style={{ y }}>{roll}</motion.div> : roll}
      </div>
    </section>
  );
}
