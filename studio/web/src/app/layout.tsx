import type { Metadata } from 'next';
import { KilnScript } from '@/components/kiln/kiln-script';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { QueryProvider } from '@/components/query-provider';
import { Toaster } from '@/components/ui/sonner';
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
        {/* the two latin files every screen draws with, fetched before the CSS asks for them */}
        <link rel="preload" href="/fonts/schibsted-grotesk-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/jetbrains-mono-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body className="k-root" suppressHydrationWarning>
        <KilnScript />
        <QueryProvider>
          <ThemeProvider>
            {children}
            <Toaster position="bottom-right" />
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
