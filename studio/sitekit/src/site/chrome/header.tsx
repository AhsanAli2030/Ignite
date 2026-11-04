import Link from 'next/link';
import { ActiveLink, Container, LinkButton, Logo, MobileMenu, ScrollHeader } from '@/kit';
import { site } from '@/site/config';

export function Header() {
  const { links, cta } = site.nav;
  return (
    <ScrollHeader hideOnScroll className="border-b border-transparent" scrolledClassName="border-rule bg-canvas/90 backdrop-blur-md">
      <Container width="wide" className="flex h-[4.5rem] items-center justify-between gap-6">
        <Link href="/" aria-label={`${site.name}, home`} className="min-w-0 shrink">
          <Logo height={32} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
          {links.map((link) => (
            <ActiveLink key={link.href} href={link.href} className="text-[0.9375rem] text-muted transition-colors duration-200 hover:text-ink" activeClassName="text-ink">
              {link.label}
            </ActiveLink>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {cta && (
            <LinkButton href={cta.href} size="sm" className="hidden md:inline-flex">
              {cta.label}
            </LinkButton>
          )}
          <MobileMenu links={links} cta={cta} className="-mr-2" />
        </div>
      </Container>
    </ScrollHeader>
  );
}
