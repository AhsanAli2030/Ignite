'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Social and payment marks for the storefront footer. lucide-react ships no brand
 * icons, so these are simple stroke glyphs in lucide's style (24px grid, 2px
 * stroke) and neutral text badges — recognisable, not trademark artwork.
 */

type Glyph = React.FC<{ className?: string }>;

const svg = (children: React.ReactNode): Glyph =>
  function SocialGlyph({ className }) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cn('h-4 w-4', className)} aria-hidden>
        {children}
      </svg>
    );
  };

export const SOCIAL: Record<string, { label: string; Icon: Glyph }> = {
  instagram: {
    label: 'Instagram',
    Icon: svg(
      <>
        <rect width="20" height="20" x="2" y="2" rx="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </>,
    ),
  },
  facebook: { label: 'Facebook', Icon: svg(<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />) },
  x: {
    label: 'X',
    Icon: svg(
      <>
        <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
        <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
      </>,
    ),
  },
  youtube: {
    label: 'YouTube',
    Icon: svg(
      <>
        <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
        <path d="m10 15 5-3-5-3z" />
      </>,
    ),
  },
  linkedin: {
    label: 'LinkedIn',
    Icon: svg(
      <>
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
        <rect width="4" height="12" x="2" y="9" />
        <circle cx="4" cy="4" r="2" />
      </>,
    ),
  },
};

/** Card-network / wallet badge: a small neutral tile with the method's name (trademarks: text-lint-ignore). */
export function PaymentBadge({ method }: { method: string }) {
  const base = 'inline-flex h-7 min-w-11 items-center justify-center rounded-md border border-border bg-card px-2 text-[10px] font-bold tracking-tight shadow-[0_1px_0_rgba(16,24,40,0.04)]';
  switch (method) {
    case 'visa':
      return <span className={cn(base, 'italic text-[#1a1f71] dark:text-[#8ea2ff]')}>VISA</span>;
    case 'mastercard':
      return (
        <span className={base} aria-label="Mastercard" title="Mastercard">
          <svg viewBox="0 0 32 20" className="h-4 w-6" aria-hidden>
            <circle cx="12" cy="10" r="7" fill="#eb001b" />
            <circle cx="20" cy="10" r="7" fill="#f79e1b" fillOpacity="0.9" />
          </svg>
        </span>
      );
    case 'amex':
      return <span className={cn(base, 'border-transparent bg-[#2e77bc] text-white')}>AMEX</span>;
    case 'paypal':
      return (
        <span className={base}>
          <span className="text-[#003087] dark:text-[#6ea8ff]">Pay</span>
          <span className="text-[#009cde]">Pal</span>
        </span>
      );
    case 'applepay':
      return <span className={cn(base, 'border-transparent bg-foreground font-semibold text-background')}>Apple Pay</span>;
    case 'googlepay':
      return <span className={cn(base, 'font-semibold text-foreground')}>G Pay</span>;
    default:
      return <span className={base}>{method}</span>;
  }
}
