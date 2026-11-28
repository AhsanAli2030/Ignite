'use client';

import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ActiveLink } from './ActiveLink';
import { LinkButton } from './Button';
import { cn } from './cn';
import { EASE, feel, useMediaQuery, useReducedMotion } from './internal/motion';
import { useOverlay } from './internal/overlay';
import { Logo } from './Logo';
import type { SiteLink } from './types';

export interface MobileMenuProps {
  links: SiteLink[];
  cta?: SiteLink | null;
  /** For the menu button. */
  className?: string;
  /** At every width, not only on phones: the header's only navigation (SiteHeader form "overlay"). */
  always?: boolean;
}

/** The phone navigation: a menu button and a full-screen panel. Shows only below `md`, so put it beside the desktop links. */
export function MobileMenu({ links, cta, className, always = false }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const wide = useMediaQuery('(min-width: 768px)');
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => setMounted(true), []);
  // Closes on any navigation, including the browser's back button, and if the window grows past the phone layout.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (wide && !always) setOpen(false);
  }, [wide, always]);
  useOverlay(open, close, panel);

  const quick = reduced ? { duration: 0 } : { duration: 0.4, ease: EASE };
  const list: Variants = {
    closed: {},
    open: { transition: reduced ? {} : { staggerChildren: 0.05, delayChildren: 0.08 } },
  };
  const item: Variants = {
    closed: { opacity: 0, y: reduced ? 0 : feel.distance * 0.75 },
    open: { opacity: 1, y: 0, transition: reduced ? { duration: 0 } : { duration: 0.55, ease: EASE } },
  };

  return (
    <>
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls={panelId}
        data-kit-menu-button=""
        onClick={() => setOpen(true)}
        className={cn('inline-flex size-11 items-center justify-center rounded-button', !always && 'md:hidden', className)}
      >
        <Menu aria-hidden="true" className="size-6" />
      </button>
      {mounted &&
        // On the body, because a header with a backdrop filter would otherwise trap a fixed panel inside itself.
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panel}
                id={panelId}
                role="dialog"
                aria-modal="true"
                aria-label="Menu"
                tabIndex={-1}
                data-lenis-prevent=""
                className={cn('fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-canvas text-ink', !always && 'md:hidden')}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={quick}
              >
                <div className="flex h-[4.5rem] shrink-0 items-center justify-between gap-6 px-[var(--gutter)]">
                  <Logo height={32} />
                  <button type="button" aria-label="Close menu" data-autofocus="" onClick={close} className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-button">
                    <X aria-hidden="true" className="size-6" />
                  </button>
                </div>
                <motion.nav
                  aria-label="Main"
                  className="flex flex-1 flex-col justify-center gap-1 px-[var(--gutter)] pb-16"
                  variants={list}
                  initial="closed"
                  animate="open"
                >
                  {links.map((link, i) => (
                    <motion.div key={`${link.href}-${i}`} variants={item}>
                      <ActiveLink href={link.href} onClick={close} className="block py-2 font-heading text-title" activeClassName="text-accent">
                        {link.label}
                      </ActiveLink>
                    </motion.div>
                  ))}
                  {cta && (
                    <motion.div variants={item} className="mt-8">
                      <LinkButton href={cta.href} size="lg" onClick={close}>
                        {cta.label}
                      </LinkButton>
                    </motion.div>
                  )}
                </motion.nav>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
