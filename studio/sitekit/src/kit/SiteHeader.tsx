'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActiveLink } from './ActiveLink';
import { LinkButton } from './Button';
import { cn } from './cn';
import { Logo } from './Logo';
import { MobileMenu } from './MobileMenu';
import { ScrollHeader } from './ScrollHeader';
import { Container } from './Section';
import type { SiteLink } from './types';

/**
 * The header's form (2026-11-28: every site had the same bar, so a site's variety card picks one of these):
 *   bar       the mark at one side, the links at the other
 *   centred   the links either side of a centred mark
 *   pill      a floating pill over the page
 *   strip     a thin strip (a phone, hours, a task) above a bar
 *   overlay   only the mark and a Menu button, at every width: the links open full screen
 *   rail      a rail down the left of the page on wide screens (the page moves over), a bar on phones
 *   bottom    a tab bar at the foot of the screen on phones, a slim bar on wide screens
 *   stacked   a large mark on its own row, the links spread across a ruled row under it, the action as a text link
 *   ledger    the mark, then the links numbered (01, 02 …) between thin rules, the action as a text link
 * (2026-11-29: bar, strip and bottom all read "mark left, links, pill button right" on a desktop; stacked and ledger don't.)
 */
export type HeaderForm = 'bar' | 'centred' | 'pill' | 'strip' | 'overlay' | 'rail' | 'bottom' | 'stacked' | 'ledger';

export interface SiteHeaderProps {
  form: HeaderForm;
  links: SiteLink[];
  cta?: SiteLink | null;
  /** The strip's words, for form "strip": a phone number, opening hours, a short task. */
  strip?: ReactNode;
  /** Float over the opening (clear until scrolled). Not for rail or bottom. */
  floating?: boolean;
  hideOnScroll?: boolean;
  /** The header's own surface: its background, border, type. */
  className?: string;
  /** Once scrolled: a background, a hairline. */
  scrolledClassName?: string;
  /** Each link, and the open page's link. */
  linkClassName?: string;
  activeClassName?: string;
  logoHeight?: number;
}

const home = (h: number) => (
  <Link href="/" aria-label="Home" className="min-w-0 shrink">
    <Logo height={h} />
  </Link>
);

function Links({ links, className, linkClassName, activeClassName }: { links: SiteLink[]; className?: string; linkClassName?: string; activeClassName?: string }) {
  return (
    <nav aria-label="Main" className={className}>
      {links.map((l) => (
        <ActiveLink key={l.href} href={l.href} className={cn('whitespace-nowrap transition-colors duration-200', linkClassName ?? 'text-muted hover:text-ink')} activeClassName={activeClassName ?? 'text-ink'}>
          {l.label}
        </ActiveLink>
      ))}
    </nav>
  );
}

/** The action as a text link with an arrow (stacked, ledger): not every site's header ends on a filled button. */
const textAction = (cta: SiteLink | null | undefined, className?: string) =>
  cta ? (
    <Link href={cta.href} className={cn('hidden items-center gap-1.5 whitespace-nowrap text-[0.9375rem] font-medium underline decoration-1 underline-offset-[6px] transition-opacity hover:opacity-70 md:inline-flex', className)}>
      {cta.label}<span aria-hidden>→</span>
    </Link>
  ) : null;

/** The site's header in one of nine forms; style it with className, linkClassName and the design's own type. */
export function SiteHeader(p: SiteHeaderProps) {
  const { form, links, cta, strip, floating, hideOnScroll = false, className, scrolledClassName, linkClassName, activeClassName, logoHeight = 32 } = p;
  const float = floating && form !== 'rail' && form !== 'bottom' ? 'fixed inset-x-0' : '';
  const scrolled = scrolledClassName ?? 'bg-canvas/90 backdrop-blur-md';
  const button = cta ? <LinkButton href={cta.href} size="sm" className="hidden whitespace-nowrap md:inline-flex">{cta.label}</LinkButton> : null;
  // the links show on wide screens; below that (a phone, a tablet, a crowded nav) the menu opens them
  const menu = <MobileMenu links={links} cta={cta} always className="-mr-2 lg:hidden" />;
  const linkProps = { linkClassName, activeClassName };

  if (form === 'rail') {
    return (
      <>
        <ScrollHeader hideOnScroll={hideOnScroll} className={cn('md:hidden', className)} scrolledClassName={scrolled}>
          <Container width="wide" className="flex h-16 items-center justify-between gap-4">{home(logoHeight)}{menu}</Container>
        </ScrollHeader>
        <aside data-kit-rail="" aria-label="Site" className={cn('fixed inset-y-0 left-0 z-40 hidden w-[var(--rail-width)] flex-col justify-between gap-10 border-r border-rule px-6 py-8 md:flex', className)}>
          {home(logoHeight)}
          <Links links={links} className="flex flex-col gap-3 text-[0.9375rem]" {...linkProps} />
          {cta ? <LinkButton href={cta.href} size="sm" className="self-start">{cta.label}</LinkButton> : <span />}
        </aside>
      </>
    );
  }

  if (form === 'bottom') {
    const tabs = links.slice(0, 3);
    return (
      <>
        <ScrollHeader hideOnScroll={hideOnScroll} className={cn(className)} scrolledClassName={scrolled}>
          <Container width="wide" className="flex h-16 items-center justify-between gap-6">
            {home(logoHeight)}
            <Links links={links} className="hidden min-w-0 items-center gap-7 lg:flex" {...linkProps} />
            {button ?? <span />}
          </Container>
        </ScrollHeader>
        <nav data-kit-bottom-bar="" aria-label="Main" className={cn('fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around gap-1 overflow-hidden border-t border-rule bg-canvas/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:hidden', className)}>
          {tabs.map((l) => (
            <ActiveLink key={l.href} href={l.href} className={cn('flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-button px-1.5 text-center text-xs leading-tight [overflow-wrap:anywhere]', linkClassName ?? 'text-muted')} activeClassName={activeClassName ?? 'text-ink'}>
              {l.label}
            </ActiveLink>
          ))}
          {/* the bar never runs past a phone's edge: three tabs share what the button leaves (QA 2026-11-29: 162 px of sideways scroll) */}
          {cta ? <LinkButton href={cta.href} size="sm" className="my-auto max-w-[42%] shrink-0 truncate">{cta.label}</LinkButton> : <MobileMenu links={links} />}
        </nav>
      </>
    );
  }

  if (form === 'overlay') {
    return (
      <ScrollHeader hideOnScroll={hideOnScroll} className={cn(float, className)} scrolledClassName={scrolled}>
        <Container width="wide" className="flex h-[4.5rem] items-center justify-between gap-6">
          {home(logoHeight)}
          <div className="flex items-center gap-3">{button}<MobileMenu links={links} cta={cta} always className="-mr-2" /></div>
        </Container>
      </ScrollHeader>
    );
  }

  if (form === 'centred') {
    const half = Math.ceil(links.length / 2);
    return (
      <ScrollHeader hideOnScroll={hideOnScroll} className={cn(float, className)} scrolledClassName={scrolled}>
        <Container width="wide" className="grid h-[4.75rem] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6">
          <Links links={links.slice(0, half)} className="hidden min-w-0 items-center gap-6 lg:flex" {...linkProps} />
          <span className="lg:hidden" />
          <div className="justify-self-center">{home(logoHeight)}</div>
          <div className="flex min-w-0 items-center justify-end gap-6">
            <Links links={links.slice(half)} className="hidden min-w-0 items-center gap-6 lg:flex" {...linkProps} />
            {button}
            <MobileMenu links={links} cta={cta} always className="-mr-2 lg:hidden" />
          </div>
        </Container>
      </ScrollHeader>
    );
  }

  if (form === 'pill') {
    return (
      <ScrollHeader hideOnScroll={hideOnScroll} className="fixed inset-x-0 top-0 bg-transparent px-3 pt-3" scrolledClassName="">
        <div className={cn('mx-auto flex h-14 max-w-5xl items-center justify-between gap-6 rounded-full border border-rule bg-canvas/85 pl-5 pr-2 backdrop-blur-md', className)}>
          {home(Math.min(logoHeight, 28))}
          <Links links={links} className="hidden min-w-0 items-center gap-6 text-[0.9375rem] lg:flex" {...linkProps} />
          <div className="flex items-center gap-2">{button}{menu}</div>
        </div>
      </ScrollHeader>
    );
  }

  if (form === 'stacked') {
    return (
      <ScrollHeader hideOnScroll={hideOnScroll} className={cn(float, className)} scrolledClassName={scrolled}>
        <Container width="wide" className="flex h-20 items-center justify-between gap-6 lg:h-24">
          {home(Math.round(logoHeight * 1.35))}
          <div className="flex shrink-0 items-center gap-3">{textAction(cta)}{menu}</div>
        </Container>
        <div className="hidden border-y border-rule lg:block">
          <Container width="wide">
            <Links links={links} className="flex h-11 items-center justify-between gap-6 text-[0.875rem] tracking-wide" {...linkProps} />
          </Container>
        </div>
      </ScrollHeader>
    );
  }

  if (form === 'ledger') {
    return (
      <ScrollHeader hideOnScroll={hideOnScroll} className={cn(float, 'border-b border-rule', className)} scrolledClassName={scrolled}>
        <Container width="wide" className="flex h-[4.5rem] items-stretch justify-between gap-6">
          <div className="flex items-center">{home(logoHeight)}</div>
          <nav aria-label="Main" className="hidden min-w-0 items-stretch lg:flex">
            {links.map((l, i) => (
              <ActiveLink key={l.href} href={l.href} className={cn('flex items-center gap-2 whitespace-nowrap border-l border-rule px-5 text-[0.9375rem] transition-colors duration-200', linkClassName ?? 'text-muted hover:text-ink')} activeClassName={activeClassName ?? 'text-ink'}>
                <span className="text-xs tabular-nums opacity-60">{String(i + 1).padStart(2, '0')}</span>{l.label}
              </ActiveLink>
            ))}
            {cta ? <div className="flex items-center border-l border-rule pl-5">{textAction(cta)}</div> : null}
          </nav>
          <div className="flex items-center lg:hidden">{menu}</div>
        </Container>
      </ScrollHeader>
    );
  }

  // bar, and strip (a bar under a thin strip)
  return (
    <ScrollHeader hideOnScroll={hideOnScroll} className={cn(float, className)} scrolledClassName={scrolled}>
      {form === 'strip' && strip ? (
        <div data-kit-strip="" className="bg-ink text-canvas">
          <Container width="wide" className="flex min-h-9 items-center justify-between gap-4 py-1.5 text-sm">{strip}</Container>
        </div>
      ) : null}
      <Container width="wide" className="flex h-[4.5rem] items-center justify-between gap-6">
        {home(logoHeight)}
        <Links links={links} className="hidden min-w-0 items-center gap-7 lg:flex" {...linkProps} />
        <div className="flex shrink-0 items-center gap-2">{button}{menu}</div>
      </Container>
    </ScrollHeader>
  );
}
