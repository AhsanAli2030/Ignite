'use client';

import Image from 'next/image';
import { useState } from 'react';
import { assets } from '@/site/assets';
import { site } from '@/site/config';
import { cn } from './cn';

export interface LogoProps {
  /** Pixels tall. The wordmark's type is sized to match. */
  height?: number;
  /** Overrides site.logo.mode, e.g. the name set large in a footer while the header uses the uploaded logo. */
  mode?: 'image' | 'wordmark';
  className?: string;
}

/** The site's logo: the uploaded picture, or the site's name in the heading face when there is none. */
export function Logo({ height = 32, mode, className }: LogoProps) {
  const [failed, setFailed] = useState(false);
  const key = site.logo.asset;
  const asset = key && Object.hasOwn(assets, key) ? assets[key] : undefined;

  if ((mode ?? site.logo.mode) === 'image' && asset?.src && !failed) {
    const ratio = asset.width && asset.height ? asset.width / asset.height : 4;
    return (
      <Image
        src={asset.src}
        alt={asset.alt || site.name}
        width={Math.round(height * ratio)}
        height={height}
        unoptimized={/\.svg($|[?#])/i.test(asset.src)}
        loading="eager"
        onError={() => setFailed(true)}
        className={cn('block max-w-full object-contain object-left', className)}
        style={{ height, width: 'auto' }}
      />
    );
  }

  return (
    <span
      className={cn('block font-heading font-semibold tracking-tight whitespace-nowrap', className)}
      style={{ fontSize: height * 0.72, lineHeight: `${height}px` }}
    >
      {site.name}
    </span>
  );
}
