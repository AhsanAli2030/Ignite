import type { ReactNode } from 'react';
import { cn, Reveal } from '@/kit';

const WIDTHS = {
  full: '',
  '92': 'md:w-[92%]',
  '3/4': 'md:w-3/4',
  '3/5': 'md:w-3/5',
  '1/2': 'md:w-1/2',
} as const;

const TONES = {
  surface: 'bg-surface text-ink',
  accent: 'bg-canvas text-ink',
  ink: 'bg-canvas text-ink',
} as const;

export type SnapWidth = keyof typeof WIDTHS;
export type SnapTone = keyof typeof TONES;

/**
 * One piece of the stack. Put these in a `flex flex-col items-start` stack with
 * no gap and descending `z`; the last in a stack takes `tab={false}`.
 * `place` carries grid placement in a collage; `className` styles the block itself.
 */
export function SnapBlock({
  tone = 'surface',
  width = 'full',
  tab = true,
  z = 1,
  reveal = false,
  delay,
  place,
  className,
  children,
}: {
  tone?: SnapTone;
  width?: SnapWidth;
  tab?: boolean;
  z?: number;
  reveal?: boolean;
  delay?: number;
  place?: string;
  className?: string;
  children: ReactNode;
}) {
  const block = cn(
    'relative w-full rounded-site p-5 md:p-8 text-left',
    TONES[tone],
    tab &&
      'after:absolute after:left-8 after:top-full after:z-10 after:h-3 after:w-16 after:rounded-b-md after:bg-inherit',
  );
  const dataTone = tone === 'surface' ? undefined : tone;

  if (reveal) {
    return (
      <Reveal
        delay={delay}
        y={18}
        className={cn('relative w-full', WIDTHS[width], place)}
        style={{ zIndex: z }}
      >
        <div data-tone={dataTone} className={cn(block, className)}>
          {children}
        </div>
      </Reveal>
    );
  }

  return (
    <div
      data-tone={dataTone}
      style={{ zIndex: z }}
      className={cn(block, WIDTHS[width], place, className)}
    >
      {children}
    </div>
  );
}

/** A small fact inside a block: a figure, a day. Sentence case. Reads on any block tone. */
export function BlockPill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full border border-current/25 bg-canvas px-3 py-1 text-sm text-ink',
        className,
      )}
    >
      {children}
    </span>
  );
}
