import type { Metadata } from 'next';
import { SettingsPanel, FloatingSettingsTrigger } from '@/components/settings-panel';
import { ThemeProvider } from '@/components/theme';
import { ThemePresetProvider } from '@/components/theme-preset-provider';
import { QueryProvider } from '@/components/query-provider';
import { Toaster } from '@/components/ui/sonner';
import { appConfig } from '@/lib/app-config';
import './globals.css';

export const metadata: Metadata = {
  title: appConfig.metadata.title,
  description: appConfig.metadata.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>
        <QueryProvider>
          <ThemeProvider>
            <ThemePresetProvider>
              {children}
              <SettingsPanel />
              <FloatingSettingsTrigger />
              <Toaster richColors />
            </ThemePresetProvider>
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
