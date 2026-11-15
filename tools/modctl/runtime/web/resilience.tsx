'use client';

/**
 * V11: what a page does when something goes wrong, the same in every app, in its own look.
 *
 *   ErrorPage      a page that failed while drawing: what happened in plain words, Try again, and the way home
 *   OfflineBanner  the device lost its connection: a line at the bottom of the screen until it is back
 *   PageSkeleton   a page still loading: the shape of a page (a heading and blocks), not a spinner
 */
import * as React from 'react';
import Link from 'next/link';
import { RotateCcw, WifiOff } from 'lucide-react';
import { t } from './text';

export function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => {
    console.error('[page]', error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
      <p className="text-sm font-medium text-danger">{t('error.page.eyebrow')}</p>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t('error.page.title')}</h1>
      <p className="text-base text-muted-foreground">{t('error.page.text')}</p>
      {error.digest ? <p className="font-mono text-xs text-muted-foreground">{t('error.page.reference', { ref: error.digest })}</p> : null}
      <div className="mt-2 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="ds-shape inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <RotateCcw aria-hidden className="size-4" />
          {t('error.page.retry')}
        </button>
        <Link href="/" className="ds-shape inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('error.page.home')}
        </Link>
      </div>
    </main>
  );
}

export function OfflineBanner() {
  const [offline, setOffline] = React.useState(false);
  React.useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 bottom-0 z-[60] flex justify-center p-3 print:hidden">
      <p className="inline-flex items-center gap-2 rounded-full border border-border bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
        <WifiOff aria-hidden className="size-4" />
        {t('offline.banner')}
      </p>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy role="status" aria-label={t('page.loading')} className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 sm:px-6">
      <div className="grid gap-3">
        <div className="h-3 w-24 rounded bg-muted motion-safe:animate-pulse" />
        <div className="h-9 w-2/3 max-w-md rounded-lg bg-muted motion-safe:animate-pulse" />
        <div className="h-4 w-1/2 max-w-sm rounded bg-muted motion-safe:animate-pulse" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-xl border border-border bg-muted/50 motion-safe:animate-pulse" />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-border bg-muted/40 motion-safe:animate-pulse" />
    </div>
  );
}
