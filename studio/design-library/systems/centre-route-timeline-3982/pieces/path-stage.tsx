import type { ReactNode } from 'react';
import { cn } from '@/kit';

type Props = {
  /** Position on the route: even hangs left of the path, odd right. */
  index: number;
  /** A figure, distance or time: "1,155 m", "14 km". */
  meta?: string;
  title: string;
  text?: ReactNode;
  /** The key stage: a triangle instead of a circle. */
  marked?: boolean;
  className?: string;
};

export function PathStage({ index, meta, title, text, marked = false, className }: Props) {
  const left = index % 2 === 0;
  return (
    <div
      className={cn(
        'relative text-center',
        left ? 'md:w-1/2 md:pr-12 md:text-right' : 'md:ml-auto md:w-1/2 md:pl-12 md:text-left',
        className,
      )}
    >
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 16 16"
        className={cn(
          'mx-auto mb-4 block text-mark md:absolute md:top-1.5 md:mb-0',
          left ? 'md:right-0 md:translate-x-1/2' : 'md:left-0 md:-translate-x-1/2',
        )}
      >
        {marked ? (
          <path d="M8 1.5 L15 14.5 L1 14.5 Z" fill="currentColor" />
        ) : (
          <circle cx="8" cy="8" r="5" fill="currentColor" />
        )}
      </svg>
      {meta && <p className="text-sm tabular-nums text-muted">{meta}</p>}
      <h3 className="mt-1 font-heading text-lede font-normal text-ink">{title}</h3>
      {text && <div className={cn('mt-3 max-w-[44ch] text-muted', left ? 'mx-auto md:mr-0' : 'mx-auto md:ml-0')}>{text}</div>}
    </div>
  );
}
