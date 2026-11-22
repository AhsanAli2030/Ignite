// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import type { KitTag } from './internal/motion';

const PAD = {
  none: '',
  sm: 'py-[clamp(2.5rem,5vw,4rem)]',
  md: 'py-[clamp(4rem,8vw,7rem)]',
  lg: 'py-[clamp(5.5rem,12vw,11rem)]',
} as const;

export interface SectionProps extends HTMLAttributes<HTMLElement> {
  as?: KitTag;
  /**
   * Its colours. Everything inside follows: `text-muted-foreground`, `border-border`, `bg-card`, buttons and focus rings all stay
   * readable on `ink` and `accent` with no further classes.
   */
  tone?: 'canvas' | 'surface' | 'ink' | 'accent';
  /** Space above and below. */
  pad?: keyof typeof PAD;
  children?: ReactNode;
}

/** A band of the page with its own colours. Positioned, and its own stacking context, so Grain and GradientField can sit inside. */
export function Section({ as: Tag = 'section', tone = 'canvas', pad = 'md', className, children, ...props }: SectionProps) {
  return (
    <Tag data-tone={tone} className={cn('relative isolate', PAD[pad], className)} {...props}>
      {children}
    </Tag>
  );
}

const WIDTH = {
  narrow: 'max-w-[46rem]',
  default: 'max-w-[80rem]',
  wide: 'max-w-[104rem]',
  full: 'max-w-none',
} as const;

export interface ContainerProps extends HTMLAttributes<HTMLDivElement> {
  /** narrow for reading, default for most sections, wide for large layouts, full for the whole viewport. All keep the page gutter. */
  width?: keyof typeof WIDTH;
  children?: ReactNode;
}

/** Centres content and keeps the page gutter. */
export function Container({ width = 'default', className, children, ...props }: ContainerProps) {
  return (
    <div className={cn('mx-auto w-full px-[var(--gutter)]', WIDTH[width], className)} {...props}>
      {children}
    </div>
  );
}
