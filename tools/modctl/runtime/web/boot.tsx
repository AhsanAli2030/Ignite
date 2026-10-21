'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLayoutStore } from '@/lib/stores';
import { errorStatus } from './api';
import { SPEC } from './spec';

/** React Query with app defaults: no retries on 4xx (a 403/404 should show at once). */
export function AppQueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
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
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** First visit: apply the manifest's theme preset + font (users can change them later). */
export function AppBoot() {
  React.useEffect(() => {
    const key = `appkit-theme-${SPEC.app.name}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    const st = useLayoutStore.getState();
    st.setColorTheme(SPEC.theme.preset as never);
    st.setFontTheme(SPEC.theme.font as never);
  }, []);
  return null;
}
