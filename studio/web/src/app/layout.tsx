import type { Metadata } from 'next';
import { KilnScript } from '@/components/kiln/kiln-script';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { QueryProvider } from '@/components/query-provider';
import { PALETTE_INIT } from '@/lib/studio/palette';
import { PaletteSync } from '@/components/studio/palette-sync';
import './fonts.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Studio', template: '%s · Studio' },
  description: 'Describe the software you need. Studio writes the brief, the spec and the app.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* the character's room on <html data-palette>, before the first paint. An inline script here: Script's `beforeInteractive` runs after the page's first chunks, too late (lib/studio/palette.ts) */}
        <script dangerouslySetInnerHTML={{ __html: PALETTE_INIT }} />
        {/* the two latin files every screen draws with, fetched before the CSS asks for them */}
        <link rel="preload" href="/fonts/schibsted-grotesk-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/jetbrains-mono-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body className="k-root" suppressHydrationWarning>
        <KilnScript />
        <PaletteSync />
        <QueryProvider>
          <ThemeProvider>
            {children}
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
