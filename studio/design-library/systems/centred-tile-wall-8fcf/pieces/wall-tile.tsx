import Link from 'next/link';
import type { ReactNode } from 'react';
import { Photo, cn } from '@/kit';

type Props = {
  size?: 'big' | 'wide' | 'single';
  tone?: 'photo' | 'surface' | 'accent' | 'ink';
  src?: string;
  alt?: string;
  name?: string;
  title?: string;
  text?: string;
  href?: string;
  children?: ReactNode;
  className?: string;
};

const SIZE = {
  big: 'col-span-2 min-h-[18rem] md:col-span-2 md:row-span-2 md:min-h-0',
  wide: 'col-span-2 min-h-[11rem] md:col-span-2 md:min-h-0',
  single: 'col-span-1 min-h-[11rem] md:min-h-0',
};

const TONE = {
  photo: 'bg-surface text-ink',
  surface: 'bg-surface text-ink',
  accent: 'bg-accent text-accent-ink',
  ink: 'bg-ink text-canvas',
};

/** One tile on the wall: a photo with its name on a pill, or a solid block holding one fact. */
export function WallTile({
  size = 'single',
  tone = 'surface',
  src,
  alt = '',
  name,
  title,
  text,
  href,
  children,
  className,
}: Props) {
  const isPhoto = tone === 'photo' && src;
  const quiet = tone === 'surface' ? 'text-muted' : tone === 'ink' ? 'text-canvas/80' : 'text-accent-ink';
  const inner = (
    <>
      {isPhoto ? (
        <>
          <Photo
            fill
            src={src}
            alt={alt}
            sizes={size === 'single' ? '(min-width: 768px) 25vw, 50vw' : '(min-width: 768px) 50vw, 100vw'}
            className="absolute inset-0"
          />
          {name ? (
            <span className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-canvas px-3 py-1 font-semibold text-ink">
              {name}
            </span>
          ) : null}
        </>
      ) : (
        <div className="flex h-full flex-col justify-end gap-2 p-5 text-left md:p-6">
          {title ? <h3 className="text-xl font-bold">{title}</h3> : null}
          {text ? <p className={cn('text-sm', quiet)}>{text}</p> : null}
          {children}
        </div>
      )}
    </>
  );
  const box = cn('relative block overflow-hidden rounded-site', SIZE[size], TONE[tone], className);
  return href ? (
    <Link href={href} className={cn(box, 'transition-transform duration-300 hover:-translate-y-1')}>
      {inner}
    </Link>
  ) : (
    <div className={box}>{inner}</div>
  );
}
