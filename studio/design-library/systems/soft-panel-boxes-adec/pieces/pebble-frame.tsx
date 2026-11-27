import type { ReactNode } from 'react';

const SHAPES = {
  pebble: 'aspect-[4/5] rounded-[28px]',
  arch: 'aspect-[4/5] rounded-t-full rounded-b-[28px]',
  wide: 'aspect-[5/4] rounded-[28px]',
} as const;

export function PebbleFrame({
  shape = 'pebble',
  className = '',
  children,
}: {
  shape?: keyof typeof SHAPES;
  className?: string;
  children?: ReactNode;
}) {
  return <div className={`relative w-full overflow-hidden bg-surface ${SHAPES[shape]} ${className}`}>{children}</div>;
}
