'use client';

import Image, { type ImageLoaderProps } from 'next/image';
import { useEffect, useState, type CSSProperties } from 'react';
import { assets } from '@/site/assets';
import { pictures } from '@/site/pictures';
import { cn } from './cn';
import { aspectRatio } from './internal/aspect';

// Unsplash resizes on its own CDN, so these never pass through the site's image optimizer.
function unsplashLoader({ src, width }: ImageLoaderProps) {
  return `${src}?auto=format&fit=crop&w=${width}&q=72`;
}

// With no `sizes` given: browsers that can ('auto') choose by the size the picture is laid out at; the rest get 100vw.
const FIT_THE_BOX = 'auto, 100vw';

interface Source {
  url: string;
  isUnsplash?: boolean;
  unoptimized?: boolean;
  alt?: string;
  width?: number;
  height?: number;
  isLogo?: boolean;
}

function fromPath(path: string): Source | null {
  // An SVG is a drawing, not a photograph: shown whole, with nothing behind it, and it needs no resizing.
  if (path.startsWith('/') && !path.startsWith('//')) {
    const isSvg = /\.svg($|[?#])/i.test(path);
    return { url: path, unoptimized: isSvg, isLogo: isSvg };
  }
  // next/image refuses hosts it wasn't told about, by throwing; a full address is simply used as it is.
  if (/^https?:\/\//.test(path)) return { url: path, unoptimized: true };
  return null;
}

/** What a `src` points at, or null when it can't be drawn. Nothing here throws. */
function resolveSource(src: unknown): Source | null {
  if (typeof src !== 'string' || !src) return null;
  if (src.startsWith('unsplash:')) {
    const id = src.slice('unsplash:'.length).replace(/^photo-/, '');
    return /^[A-Za-z0-9_-]{6,}$/.test(id) ? { url: `https://images.unsplash.com/photo-${id}`, isUnsplash: true } : null;
  }
  if (src.startsWith('asset:')) {
    const key = src.slice('asset:'.length);
    const asset = Object.hasOwn(assets, key) ? assets[key] : undefined;
    const source = asset?.src ? fromPath(asset.src) : null;
    return source && asset ? { ...source, alt: asset.alt, width: asset.width, height: asset.height, isLogo: source.isLogo || asset.kind === 'logo' } : null;
  }
  if (src.startsWith('scene:')) {
    // a photo Studio prepared for a depth page: shown as the plain photo wherever a piece wants just the picture
    const key = src.slice('scene:'.length);
    const p = Object.hasOwn(pictures, key) ? pictures[key] : undefined;
    return p ? { url: p.photo, alt: p.alt, width: p.width, height: p.height } : null;
  }
  return fromPath(src);
}

export interface PhotoProps {
  /** `unsplash:<id>`, `asset:<key>`, `scene:<key>` (a photo prepared for depth) or `/path`. */
  src: string;
  /** Describes the picture. Defaults to the asset's own alt; empty marks it as decoration. */
  alt?: string;
  /** '4/3', '16/9', … Holds the space from the first paint. */
  aspect?: string;
  /** Fill the nearest positioned parent. */
  fill?: boolean;
  width?: number;
  height?: number;
  /** How wide it shows, e.g. '(min-width: 768px) 50vw, 100vw'. Tell the truth: this picks the file downloaded. */
  sizes?: string;
  /** Load it first: use for the hero picture. */
  priority?: boolean;
  /** CSS object-position, e.g. 'center top'. */
  position?: string;
  /** For the box: rounding, grid placement, height. */
  className?: string;
  /** For the image itself: object-contain, hover scale. */
  imgClassName?: string;
}

/**
 * The way to put a picture on a page. With none of aspect, fill or size given it takes the asset's own size, or 4/3.
 * An unknown asset, a bad address or a failed load shows a calm block with the alt text. It never throws.
 */
export function Photo({ src, alt, aspect, fill, width, height, sizes, priority, position, className, imgClassName }: PhotoProps) {
  const [failed, setFailed] = useState(false);
  const source = resolveSource(src);
  const label = alt ?? source?.alt ?? '';

  useEffect(() => setFailed(false), [src]);

  const w = width ?? (aspect ? undefined : source?.width);
  const h = height ?? (aspect ? undefined : source?.height);
  const sized = !fill && !aspect && Boolean(w && h);
  // A sized picture is responsive up to its own width: `w-full max-w-none` in className lets it grow past that.
  const box = (fill ? {} : sized ? { aspectRatio: `${w} / ${h}`, '--photo-width': `${w}px` } : { aspectRatio: aspectRatio(aspect) }) as CSSProperties;

  const boxClass = cn(
    'block',
    fill ? 'absolute inset-0' : 'relative w-full',
    sized && 'max-w-[var(--photo-width)]',
    source?.isLogo ? '' : 'overflow-hidden bg-surface',
    className,
  );

  if (!source || failed) {
    return (
      <span
        role={label ? 'img' : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
        className={cn(boxClass, 'flex items-center justify-center overflow-hidden bg-surface p-4 text-center text-sm text-muted')}
        style={box}
      >
        {label}
      </span>
    );
  }

  const shared = {
    src: source.url,
    alt: label,
    loader: source.isUnsplash ? unsplashLoader : undefined,
    unoptimized: source.unoptimized,
    preload: priority || undefined,
    fetchPriority: priority ? ('high' as const) : undefined,
    onError: () => setFailed(true),
    style: position ? { objectPosition: position } : undefined,
  };

  return (
    <span className={boxClass} style={box}>
      {sized ? (
        <Image {...shared} width={w} height={h} sizes={sizes} className={cn('block h-auto w-full', imgClassName)} />
      ) : (
        <Image {...shared} fill sizes={sizes ?? (priority ? '100vw' : FIT_THE_BOX)} className={cn(source.isLogo ? 'object-contain' : 'object-cover', imgClassName)} />
      )}
    </span>
  );
}
