// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { observeViewport } from './internal/motion';
import { Photo } from './Photo';

export interface StickyStep {
  title: string;
  text: string;
  /** `unsplash:<id>`, `asset:<key>` or `/path`. */
  media?: string;
}

export interface StickyStepsProps {
  steps: StickyStep[];
  /** Which side the pinned picture or number sits on. */
  mediaSide?: 'left' | 'right';
  className?: string;
}

/**
 * Scroll storytelling: a picture stays pinned while the steps pass beside it, changing as each step reaches the middle
 * of the viewport. With no media, a large step number takes the picture's place. A plain stack on phones.
 */
export function StickySteps({ steps, mediaSide = 'right', className }: StickyStepsProps) {
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  // The step on the centre line right now (null when the section is off screen), and the last one that was.
  const [centred, setCentred] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const hasMedia = steps.some((s) => s.media);

  useEffect(() => {
    let current: number | null = null;
    const observer = observeViewport(
      (entries) => {
        for (const entry of entries) {
          const index = refs.current.indexOf(entry.target as HTMLLIElement);
          if (entry.isIntersecting) current = index;
          else if (current === index) current = null;
        }
        setCentred(current);
        if (current !== null) setActive(current);
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    refs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [steps.length]);

  // A step with no picture of its own keeps the last one showing.
  const shown = steps.slice(0, active + 1).reduce((last, s, i) => (s.media ? i : last), steps.findIndex((s) => s.media));

  return (
    <div className={cn('grid gap-x-16 md:grid-cols-2 lg:gap-x-24', className)}>
      <ol className={cn('flex flex-col gap-14 md:gap-0', mediaSide === 'left' && 'md:order-2')}>
        {steps.map((step, i) => (
          <li
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="md:flex md:min-h-[75svh] md:flex-col md:justify-center"
          >
            {/* Each sizes names a next-to-nothing width where its picture isn't shown, so nothing large is fetched for it. */}
            {step.media && <Photo src={step.media} alt={step.title} aspect="4/3" sizes="(min-width: 768px) 1px, 100vw" className="mb-6 rounded-[var(--radius-site-value)] md:hidden" />}
            {!hasMedia && (
              <span aria-hidden="true" className="mb-3 block font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] text-primary tabular-nums md:hidden">
                {i + 1}
              </span>
            )}
            {/* Dimmed only while a neighbour is being read: off screen, every step is at full strength. */}
            <div className={cn('transition-opacity duration-500 ease-out', centred !== null && i !== centred && 'md:opacity-30')}>
              <h3 className="font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em]">{step.title}</h3>
              <p className="mt-4 max-w-[34rem] text-[length:var(--type-lede)] leading-[1.45] text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <div aria-hidden="true" className={cn('hidden md:block', mediaSide === 'left' && 'md:order-1')}>
        {/* Short enough to stay pinned until the last step has passed the middle of the viewport. */}
        <div className="sticky top-[calc(var(--header-height,0px)+4svh)] h-[calc(83svh-var(--header-height,0px))] overflow-hidden rounded-[var(--radius-site-value)]">
          {hasMedia
            ? steps.map((step, i) =>
                step.media ? (
                  <span
                    key={i}
                    className={cn(
                      'absolute inset-0 block transition-[opacity,scale] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)]',
                      i === shown ? 'scale-100 opacity-100' : 'scale-[1.04] opacity-0',
                    )}
                  >
                    <Photo src={step.media} alt="" fill sizes="(min-width: 768px) 50vw, 1px" />
                  </span>
                ) : null,
              )
            : steps.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'absolute inset-0 flex items-center justify-center font-[family-name:var(--font-heading,var(--font-primary))] text-[clamp(9rem,24vw,22rem)] leading-none text-primary tabular-nums transition-[opacity,translate] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)]',
                    i === active ? 'translate-y-0 opacity-100' : i < active ? '-translate-y-6 opacity-0' : 'translate-y-6 opacity-0',
                  )}
                >
                  {i + 1}
                </span>
              ))}
        </div>
      </div>
    </div>
  );
}
