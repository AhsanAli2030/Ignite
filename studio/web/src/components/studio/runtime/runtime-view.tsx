'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { buildKit, fetchManifest, start, warmUp, type Manifest, type Running } from './runtime';
import './runtime.css';

/** How often a running app's data is saved on its own (and when the tab is hidden). */
const AUTOSAVE_MS = 3 * 60_000;

type Phase =
  | { at: 'checking' }
  | { at: 'kit'; building: boolean }
  | { at: 'starting'; step: string }
  | { at: 'running'; url: string }
  | { at: 'unsupported'; why: string }
  | { at: 'failed'; why: string };

/**
 * /run/[slug]: the project running in this browser (runtime.ts). The first time a kind of app is opened its packages are
 * prepared on the server (a few minutes, once); after that it starts from the browser's cache in seconds.
 */
/** How long the page waits for the server's production build of the project before compiling it here instead (ms). */
const PREBUILD_WAIT_MS = 150_000;

export function RuntimeView({ slug }: { slug: string }) {
  const [phase, setPhase] = useState<Phase>({ at: 'checking' });
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const running = useRef<Running | null>(null);
  const manifest = useRef<Manifest | null>(null);
  const started = useRef(false);

  const log = useCallback((l: string) => setLines((xs) => [...xs.slice(-400), l]), []);

  const go = useCallback(async () => {
    // (claimed before the first wait: a second call meanwhile, React's second run of the effect in development, started it twice)
    if (started.current) return;
    started.current = true;
    warmUp();
    try {
      let m = await fetchManifest(slug);
      if (m.unsupported) return setPhase({ at: 'unsupported', why: m.unsupported });
      if (!m.chunks) {
        if (!m.building) m = await buildKit(slug);
        setPhase({ at: 'kit', building: true });
        while (!m.chunks) {
          await new Promise((r) => setTimeout(r, 5000));
          m = await fetchManifest(slug);
          if (m.buildError) throw new Error(m.buildError);
        }
      }
      // its production build under way on the server (started when its build passed, or by this visit): waited for a while, as it is quicker than compiling
      // the pages here; past that, it starts compiling here as before
      for (const until = Date.now() + PREBUILD_WAIT_MS; !m.prebuilt && m.prebuilding && Date.now() < until;) {
        setPhase({ at: 'starting', step: 'Getting it ready for your browser' });
        await new Promise((r) => setTimeout(r, 2000));
        m = await fetchManifest(slug);
      }
      manifest.current = m;
      running.current = await start(slug, m, (step) => setPhase({ at: 'starting', step }), log);
      setPhase({ at: 'running', url: running.current.url });
    } catch (e) {
      setPhase({ at: 'failed', why: (e as Error).message });
    }
  }, [slug, log]);

  useEffect(() => {
    void go();
  }, [go]);

  const save = useCallback(async () => {
    if (!running.current || manifest.current?.kind !== 'app') return;
    setSaving(true);
    setSaveError(null);
    try {
      const r = await running.current.save();
      setSaved(new Date(r.savedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, []);

  // the data is saved every few minutes and when the tab is hidden (switched away from, or closing)
  useEffect(() => {
    if (phase.at !== 'running' || manifest.current?.kind !== 'app') return;
    const t = setInterval(() => void save(), AUTOSAVE_MS);
    const onHide = () => { if (document.visibilityState === 'hidden') void save(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [phase.at, save]);

  const isApp = manifest.current?.kind === 'app';
  return (
    <div className="s-run">
      <header className="s-run__bar">
        <Link className="k-btn k-btn--secondary k-btn--sm" href={`/p/${slug}`}>
          <Icon name="caret-left" size="sm" />
          <span className="k-btn__label">Back to Studio</span>
        </Link>
        <span className="s-run__title">{slug}</span>
        <span className="s-run__status" role="status">
          {phase.at === 'checking' && 'Checking…'}
          {phase.at === 'kit' && 'Preparing the packages for this kind of app — a few minutes, only the first time'}
          {phase.at === 'starting' && phase.step}
          {phase.at === 'running' && (isApp ? (saved ? `Running in your browser · saved ${saved}` : 'Running in your browser') : 'Running in your browser')}
          {saveError && ` · save failed: ${saveError}`}
        </span>
        <span className="s-run__actions">
          {phase.at === 'running' && isApp && (
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-busy={saving || undefined} onClick={() => void save()}>
              <span className="k-btn__label">Save data</span>
              <span className="k-spinner" />
            </button>
          )}
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-pressed={showLog} onClick={() => setShowLog((v) => !v)}>
            <span className="k-btn__label">Log</span>
          </button>
        </span>
      </header>
      <main className="s-run__main">
        {phase.at === 'running' ? (
          <iframe className="s-run__frame" src={phase.url} title={`${slug} running in your browser`} allow="cross-origin-isolated; clipboard-read; clipboard-write" />
        ) : (
          <div className="s-run__state">
            {(phase.at === 'checking' || phase.at === 'kit' || phase.at === 'starting') && <span className="k-spinner s-run__spinner" />}
            <p>
              {phase.at === 'unsupported' && phase.why}
              {phase.at === 'failed' && `It couldn't start: ${phase.why}`}
              {phase.at === 'kit' && 'Preparing the packages for this kind of app. This happens once; next time it starts in seconds.'}
              {(phase.at === 'checking' || phase.at === 'starting') && (phase.at === 'starting' ? phase.step : 'Checking…')}
            </p>
          </div>
        )}
        {showLog && <pre className="s-run__log">{lines.join('\n')}</pre>}
      </main>
    </div>
  );
}
