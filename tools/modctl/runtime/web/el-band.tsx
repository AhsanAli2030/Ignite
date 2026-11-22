'use client';

/**
 * Kit element `band`: a band of the page with its own colours. `tone` remaps the working colours inside it (kit.css), so words,
 * rules, buttons, cards and charts all stay readable with no further classes.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';

const PAD: Record<string, string> = {
  none: '',
  sm: 'py-[clamp(2rem,4vw,3rem)]',
  md: 'py-[clamp(3rem,6vw,5rem)]',
  lg: 'py-[clamp(4.5rem,9vw,8rem)]',
};

const WIDTH: Record<string, string> = {
  narrow: 'max-w-[46rem]',
  default: 'max-w-[80rem]',
  wide: 'max-w-[104rem]',
  full: 'max-w-none',
};

export function ElBand({
  tone = 'surface',
  pad = 'md',
  width = 'default',
  label,
  children,
  studio,
  parts,
  className,
}: ElBase & { tone?: string; pad?: string; width?: string; label?: string; children?: React.ReactNode }) {
  return (
    <section data-tone={tone} aria-label={label} {...part('band', 'root', parts, cn('relative isolate', PAD[pad] ?? PAD.md, className))} data-studio={studio}>
      <div {...part('band', 'inner', parts, cn('mx-auto w-full px-[var(--gutter)]', WIDTH[width] ?? WIDTH.default))}>{children}</div>
    </section>
  );
}
