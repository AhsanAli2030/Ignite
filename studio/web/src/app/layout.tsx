import type { Metadata } from 'next';
import { KilnScript } from '@/components/kiln/kiln-script';
import { ThemeProvider } from '@/components/theme';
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
    <html lang="en" suppressHydrationWarning>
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
