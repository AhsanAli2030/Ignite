'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface ActiveLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  /** Added when this link's page is open, or a page beneath it. */
  activeClassName?: string;
  children?: ReactNode;
}

/** A navigation link that knows when it points at the current page, and says so to screen readers. */
export function ActiveLink({ href, className, activeClassName, children, ...props }: ActiveLinkProps) {
  const pathname = usePathname();
  const path = href.split(/[?#]/)[0];
  const hasOwnSpot = href.includes('#');
  const exact = !hasOwnSpot && path === pathname;
  const within = !hasOwnSpot && path !== '' && path !== '/' && pathname.startsWith(`${path}/`);

  return (
    <Link href={href} aria-current={exact ? 'page' : undefined} className={cn(className, (exact || within) && activeClassName)} {...props}>
      {children}
    </Link>
  );
}
