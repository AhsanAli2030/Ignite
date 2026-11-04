import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StudioBridge } from '@/components/studio-bridge';
import { Providers } from '@/kit/providers';
import { siteUrl } from '@/kit/internal/site-url';
import { Footer } from '@/site/chrome/footer';
import { Header } from '@/site/chrome/header';
import { site } from '@/site/config';
import { fontBody, fontHeading } from '@/site/fonts';
import './globals.css';
import '@/site/tokens.css';

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: site.name, template: `%s — ${site.name}` },
  description: site.description,
  // No title or description here: left out, each page's own are used.
  openGraph: {
    siteName: site.name,
    locale: site.locale.replace('-', '_'),
    type: 'website',
  },
};

// With scripts off nothing can reveal or open, so everything starts out shown. No `>` or quotes: React escapes them.
const NO_SCRIPT = [
  '[data-reveal]{opacity:1!important;transform:none!important;filter:none!important;clip-path:none!important}',
  '.kit-accordion-panel{grid-template-rows:1fr!important;visibility:visible!important}',
  '[data-kit-tabpanel]{display:block!important}',
  '[data-carousel-track]{scrollbar-width:auto!important}',
  '[data-carousel-buttons],[data-kit-menu-button],[data-marquee-clone]{display:none!important}',
  '.kit-marquee{contain:none!important;overflow:visible!important}',
  '.kit-marquee-track{width:auto!important;animation:none!important}',
  '.kit-marquee-half,.kit-marquee-unit{flex:0 1 auto!important;flex-wrap:wrap!important;padding-inline-end:0!important}',
].join('');

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={site.locale} className={`${fontHeading.variable} ${fontBody.variable}`} style={{ colorScheme: site.darkMode ? 'light dark' : 'light' }}>
      <head>
        <noscript>
          <style>{NO_SCRIPT}</style>
        </noscript>
      </head>
      <body>
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:rounded-button focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink"
          >
            Skip to content
          </a>
          <Header />
          <main id="main" tabIndex={-1} className="outline-none">
            {children}
          </main>
          <Footer />
        </Providers>
        <StudioBridge />
      </body>
    </html>
  );
}
