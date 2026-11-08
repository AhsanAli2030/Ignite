'use client';

/**
 * Query Provider
 * Wraps the application with TanStack Query's QueryClientProvider.
 *
 * How a read that fails goes: a refusal (4xx) is the answer and is not asked again; anything else is tried once more a moment later,
 * and then the screen says so (the polls and the browser coming back online read again by themselves). A request goes out whether or
 * not the browser thinks it is online (`networkMode: 'always'`): offline, it fails at once and the screen says "not answering" and
 * offers Try again, where the default would hold it, paused, for ever. Coming back online reads everything again (`refetchOnReconnect`).
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { StudioError } from '@/lib/studio/api';

interface QueryProviderProps {
  children: ReactNode;
}

const refused = (e: unknown) => e instanceof StudioError && e.status >= 400 && e.status < 500;

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            refetchOnWindowFocus: false,
            networkMode: 'always',
            refetchOnReconnect: true,   // with `always` react-query would not: the browser coming back is what reads everything again
            retry: (tries, e) => tries < 1 && !refused(e),
            retryDelay: 800,
          },
          mutations: { networkMode: 'always' },
        },
      })
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
