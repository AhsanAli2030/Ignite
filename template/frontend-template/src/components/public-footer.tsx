/**
 * Public Footer
 * Config-driven footer for public-facing pages.
 */

'use client';

import Link from 'next/link';
import { ArrowUp, Facebook, Github, Globe, Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { navbarConfig } from '@/config/navbar.config';
import { publicChromeConfig, type PublicFooterLink } from '@/config/public-chrome.config';

interface PublicFooterProps {
  appName?: string;
}

const SOCIAL_ICONS: Record<string, LucideIcon> = {
  facebook: Facebook,
  github: Github,
  instagram: Instagram,
  linkedin: Linkedin,
  twitter: Twitter,
  x: Twitter,
  youtube: Youtube,
};

function isExternalHref(href: string, explicit?: boolean): boolean {
  if (explicit) return true;
  return /^(https?:\/\/|mailto:|tel:)/.test(href);
}

function renderFooterLink(link: PublicFooterLink, className?: string) {
  const external = isExternalHref(link.href, link.external);

  if (external) {
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noreferrer"
        className={className}
      >
        {link.label}
      </a>
    );
  }

  return (
    <Link href={link.href} className={className}>
      {link.label}
    </Link>
  );
}

export function PublicFooter({ appName }: PublicFooterProps) {
  const footer = publicChromeConfig.footer;
  const brandName = navbarConfig.brand.name || appName || publicChromeConfig.appName;

  const handleBackToTop = () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  if (footer.variant === 'marketing-columns') {
    return (
      <footer className="border-t border-border/60 bg-background/95">
        <div className="w-full px-4 py-14 md:px-6 lg:px-8">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">Brand</p>
                <h2 className="text-2xl font-semibold text-foreground">{brandName}</h2>
              </div>
              {footer.description ? (
                <p className="max-w-xl text-sm leading-7 text-muted-foreground">{footer.description}</p>
              ) : null}
              {footer.socials.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  {footer.socials.map((social) => {
                    const SocialIcon = SOCIAL_ICONS[social.platform.toLowerCase()] ?? Globe;
                    return (
                      <a
                        key={`${social.platform}-${social.href}`}
                        href={social.href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={social.label || social.platform}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-muted/50 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                      >
                        <SocialIcon className="h-4 w-4" />
                      </a>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {footer.columns.map((column) => (
                <div key={column.title} className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-foreground/80">{column.title}</h3>
                  <div className="flex flex-col gap-3">
                    {column.links.map((link) => (
                      <div key={`${column.title}-${link.label}-${link.href}`}>
                        {renderFooterLink(
                          link,
                          'text-sm text-muted-foreground transition-colors hover:text-foreground'
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mx-auto mt-12 flex max-w-7xl flex-col gap-4 border-t border-border/60 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">&copy; {new Date().getFullYear()} {brandName}. All rights reserved.</p>
            {footer.showBackToTop ? (
              <Button type="button" variant="outline" size="sm" onClick={handleBackToTop} className="w-fit">
                <ArrowUp className="mr-2 h-4 w-4" />
                Back to top
              </Button>
            ) : null}
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-border/60 bg-muted/30">
      <div
        className={cn(
          'mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground md:px-6 lg:px-8',
          footer.socials.length > 0 || footer.showBackToTop ? 'sm:flex-row sm:items-center sm:justify-between' : 'items-center text-center'
        )}
      >
        <div className="space-y-1">
          <p>&copy; {new Date().getFullYear()} {brandName}. All rights reserved.</p>
          {footer.description ? <p>{footer.description}</p> : null}
        </div>

        {(footer.socials.length > 0 || footer.showBackToTop) && (
          <div className="flex flex-wrap items-center gap-2">
            {footer.socials.map((social) => {
              const SocialIcon = SOCIAL_ICONS[social.platform.toLowerCase()] ?? Globe;
              return (
                <a
                  key={`${social.platform}-${social.href}`}
                  href={social.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={social.label || social.platform}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <SocialIcon className="h-4 w-4" />
                </a>
              );
            })}
            {footer.showBackToTop ? (
              <Button type="button" variant="ghost" size="sm" onClick={handleBackToTop}>
                <ArrowUp className="mr-2 h-4 w-4" />
                Back to top
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </footer>
  );
}
