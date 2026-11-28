'use client';

import * as React from 'react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
// filters a benign React 19 dev warning about next-themes' pre-paint script (import for its side effect)
import '@/lib/suppress-next-themes-warning';
import { useLayoutStore } from '@/lib/stores';
import { errorStatus } from './api';
import { CallProvider } from './el-call';
import { LiveProvider } from './live';
import { SPEC } from './spec';
import { t } from './text';

/** React Query with app defaults: no retries on 4xx (a 403/404 should show at once). */
export function AppQueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        // a list an element draws (a diary, a chart, a map) that fails to load says so, instead of looking empty
        queryCache: new QueryCache({
          onError: (err, query) => {
            const s = errorStatus(err);
            if (query.queryKey[0] === 'view' && (s === undefined || s >= 500)) toast.error(t('error.list'), { id: 'list-load-failed' });
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => {
              const s = errorStatus(err);
              return (s === undefined || s >= 500) && count < 2;
            },
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <LiveProvider>
        <CallProvider>{children}</CallProvider>
      </LiveProvider>
    </QueryClientProvider>
  );
}

const RADIUS: Record<string, string> = { sm: '0.375rem', md: '0.625rem', lg: '0.875rem', xl: '1.125rem' };

/**
 * Light and dark, starting in the manifest's mode (`theme.mode`): next-themes paints the first frame in it, so a first
 * visit to a dark app never flashes light while the page loads. A visitor's own choice (the toggle) wins after that.
 */
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme={SPEC.theme.mode ?? 'system'} enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}

/**
 * The manifest's theme, applied on every load (so editing the manifest reaches returning browsers):
 * colour preset, the real web font (loaded by the root layout as --font-app), corner radius, and the
 * default light/dark mode (only until the visitor picks one with the toggle).
 */
export function AppBoot() {
  const { setTheme } = useTheme();
  React.useEffect(() => {
    const st = useLayoutStore.getState();
    // A manifest palette is compiled into design.css; the preset would only paint under it first.
    st.setColorTheme((SPEC.design.palette ? 'default' : SPEC.theme.preset) as never);
    const root = document.documentElement;
    // the kit's entrance pieces hold back only once the page is live: before that, or if it never is, everything shows
    root.setAttribute('data-hydrated', '');
    if (getComputedStyle(root).getPropertyValue('--font-app').trim()) {
      // 'design-system' makes the preset provider use var(--font-primary); point that at the loaded font.
      root.style.setProperty('--font-primary', 'var(--font-app)');
      st.setFontTheme('design-system' as never);
    } else {
      st.setFontTheme(SPEC.theme.font as never);
    }
    const mode = SPEC.theme.mode;
    if (mode) {
      const key = `appkit-mode-${SPEC.app.name}`;
      try {
        if (localStorage.getItem(key) !== mode) {
          localStorage.setItem(key, mode);
          setTheme(mode);
        }
      } catch {
        /* private mode: keep the default */
      }
    }
  }, [setTheme]);
  const radius = SPEC.theme.radius ? RADIUS[SPEC.theme.radius] : undefined;
  // Wins over the preset's inline --radius (stylesheet !important beats inline styles).
  return radius ? (
    <style href="appkit-radius" precedence="default">{`:root{--radius:${radius} !important}`}</style>
  ) : null;
}
