'use client';

/**
 * `<Engine name="tiptap" props={…} />`: draws one of the app's open-source engines (an editor, a viewer), loaded in
 * the browser the first time a page needs it and kept for the rest of the visit. Until it arrives a skeleton holds
 * its place; if it fails to load, or throws while drawing, a short message and a Retry button take its place — the
 * rest of the page keeps working. An engine the app doesn't have (`@/app-gen/engines` lists them) is a mistake the
 * compiler catches; here it shows the same message.
 */
import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import { ENGINES } from '@/app-gen/engines';
import { t } from './text';

type Comp = React.ComponentType<any>;
const loaded = new Map<string, Comp>();
const loading = new Map<string, Promise<Comp>>();

function load(name: string): Promise<Comp> {
  const have = loaded.get(name);
  if (have) return Promise.resolve(have);
  let p = loading.get(name);
  if (!p) {
    const get = ENGINES[name];
    p = get ? get().then((m) => {
      loaded.set(name, m.default);
      return m.default;
    }) : Promise.reject(new Error(`no engine "${name}"`));
    // a failed load can be tried again
    p.catch(() => loading.delete(name));
    loading.set(name, p);
  }
  return p;
}

class Boundary extends React.Component<{ onRetry: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[engine]', err);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Failed
        onRetry={() => {
          this.setState({ failed: false });
          this.props.onRetry();
        }}
      />
    );
  }
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
      <span>{t('engine.failed')}</span>
      <button type="button" onClick={onRetry} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <RotateCcw aria-hidden className="size-3.5" />
        {t('engine.retry')}
      </button>
    </div>
  );
}

export function Engine({ name, props, fallback }: { name: string; props: Record<string, unknown>; fallback?: React.ReactNode }) {
  const [Comp, setComp] = React.useState<Comp | null>(() => loaded.get(name) ?? null);
  const [error, setError] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    if (Comp) return;
    let live = true;
    load(name)
      .then((c) => live && setComp(() => c))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [name, Comp, attempt]);
  const retry = () => {
    setError(false);
    setComp(null);
    setAttempt((a) => a + 1);
  };
  if (error) return <Failed onRetry={retry} />;
  if (!Comp)
    return (
      <div aria-busy role="status" aria-label={t('engine.loading')}>
        {fallback ?? <div className="h-24 animate-pulse rounded-lg bg-muted" />}
      </div>
    );
  return (
    <Boundary onRetry={retry}>
      <Comp {...props} />
    </Boundary>
  );
}
