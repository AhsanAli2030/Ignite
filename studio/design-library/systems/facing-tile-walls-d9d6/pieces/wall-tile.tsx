import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/kit';

/** One tile on the wall: a note top-left, big words at the foot. */
export function WallTile({
  label,
  title,
  text,
  href,
  size = 'title',
  className,
  children,
}: {
  label?: string;
  title?: string;
  text?: string;
  href?: string;
  size?: 'title' | 'display';
  className?: string;
  children?: ReactNode;
}) {
  const body = (
    <>
      {label ? <p className="text-sm text-muted transition-colors group-hover:text-canvas/80">{label}</p> : <span />}
      <div className="mt-8 min-w-0">
        {children}
        {title ? (
          <h3
            className={cn(
              'break-words font-heading font-normal uppercase',
              size === 'display' ? 'text-display leading-[0.9] tracking-tight' : 'text-title leading-[0.95]',
            )}
          >
            {title}
          </h3>
        ) : null}
        {text ? <p className="mt-3 max-w-[44ch] text-muted transition-colors group-hover:text-canvas/80">{text}</p> : null}
      </div>
    </>
  );
  const box = 'flex h-full min-w-0 flex-col justify-between rounded-site bg-surface p-5 text-ink md:p-8';
  if (href) {
    return (
      <Link href={href} className={cn(box, 'group transition-colors hover:bg-ink hover:text-canvas', className)}>
        {body}
      </Link>
    );
  }
  return <div className={cn(box, className)}>{body}</div>;
}
