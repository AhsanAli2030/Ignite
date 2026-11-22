// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { Magnetic } from './Magnetic';

type Variant = 'solid' | 'outline' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

// Labels may wrap rather than overflow a phone, which is why sizes are minimum heights.
const BASE =
  'inline-flex max-w-full items-center justify-center gap-2 rounded-[var(--radius-button-value)] text-center font-medium leading-tight transition-[background-color,border-color,color,opacity] duration-200 ease-out disabled:pointer-events-none disabled:opacity-50';
const VARIANTS: Record<Variant, string> = {
  solid: 'bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,var(--primary)_86%,var(--foreground))]',
  outline: 'border border-[color-mix(in_oklab,currentColor_40%,transparent)] hover:border-foreground hover:bg-foreground hover:text-background',
  ghost: 'hover:bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)]',
};
const SIZES: Record<Size, string> = {
  sm: 'min-h-9 px-4 py-1.5 text-sm',
  md: 'min-h-11 px-6 py-2 text-[0.9375rem]',
  lg: 'min-h-14 px-8 py-3 text-lg',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

/** A real button: use it for actions. Handlers need a 'use client' section. */
export function Button({ variant = 'solid', size = 'md', type = 'button', className, ...props }: ButtonProps) {
  return <button type={type} className={cn(BASE, VARIANTS[variant], SIZES[size], className)} {...props} />;
}

export interface LinkButtonProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  variant?: Variant;
  size?: Size;
  /** Add an arrow that slides on hover. */
  arrow?: boolean;
  /** Lean towards a nearby pointer. */
  magnetic?: boolean;
  children?: ReactNode;
}

/** A link that looks like a button: use it for going somewhere. Pages go through next/link; other addresses are plain links. */
export function LinkButton({ href, variant = 'solid', size = 'md', arrow = false, magnetic = false, className, children, ...props }: LinkButtonProps) {
  const classes = cn(BASE, VARIANTS[variant], SIZES[size], arrow && 'group', className);
  const body = (
    <>
      {children}
      {arrow && <ArrowRight aria-hidden="true" className="size-[1.1em] shrink-0 transition-transform duration-300 ease-out group-hover:translate-x-1" />}
    </>
  );

  let link: ReactNode;
  if (/^https?:\/\//.test(href)) {
    link = (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes} {...props}>
        {body}
      </a>
    );
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    link = (
      <a href={href} className={classes} {...props}>
        {body}
      </a>
    );
  } else {
    link = (
      <Link href={href} className={classes} {...props}>
        {body}
      </Link>
    );
  }

  return magnetic ? <Magnetic>{link}</Magnetic> : link;
}
