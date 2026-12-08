'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '@/components/kiln/icon';
import { useBridge } from '@/components/studio/workspace/bridge';
import { useProject } from '@/lib/studio/api';
import { handover, hold } from './runtime';
import { copyLog, useBrowserCopy, useBrowserCopyDriver } from './use-browser-copy';
import { useSteer, type Shown } from './use-steer';
import './runtime.css';

/** The copy, behind the sandbox's app until it takes over: laid out the same, unseen and not reachable. */
const BEHIND: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none' };

/**
 * /run/[slug]: the project in a tab of its own, running in this browser (runtime.ts, use-browser-copy.ts). Opened right after a build
 * (builds in sandboxes), its copy is not ready yet: the page shows the sandbox's app meanwhile, and switches to its own copy when that
 * shows the same page as the same demo person, so the tab works at once and never stops. While it shows the sandbox's app it holds
 * the sandbox (the App tab's hand-over doesn't pause it under this tab).
 */
export function RuntimeView({ slug }: { slug: string }) {
  const { data: p } = useProject(slug);
  useBrowserCopyDriver(slug, p, { always: true });
  const copy = useBrowserCopy(slug, p);
  const copyUrl = copy.state.at === 'running' ? copy.state.url : '';
  // the sandbox still serves the app (a job just ended, its copy for the browser on its way)
  const sandbox = p?.preview && p.preview.runtime === 'server' && p.preview.browser && p.preview.awake ? p.preview.webUrl : '';
  const sbBridge = useBridge(sandbox);
  const wcBridge = useBridge(copyUrl);
  const { setFrame: sbFrame, onLoad: sbLoad } = sbBridge;
  const { setFrame: wcFrame, onLoad: wcLoad } = wcBridge;
  const [switched, setSwitched] = useState(false);
  if (!copyUrl && switched) setSwitched(false);
  const [showLog, setShowLog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const logins = p?.kind === 'SITE' ? [] : p?.preview?.logins ?? [];

  const handed = useRef(false);
  useEffect(() => { if (!copyUrl) handed.current = false; }, [copyUrl]);
  const take = useCallback(() => {
    setSwitched(true);
    if (!handed.current) {
      handed.current = true;
      void handover(slug).catch(() => undefined);
    }
  }, [slug]);
  // the copy is brought to the page on screen, as the person signed in there (kept after the sandbox's frame is gone)
  const [sbSeen, setSbSeen] = useState<Shown>({ path: null, who: null });
  if ((sbBridge.path && sbBridge.path !== sbSeen.path) || (sbBridge.who !== null && sbBridge.who !== sbSeen.who)) setSbSeen({ path: sbBridge.path ?? sbSeen.path, who: sbBridge.who ?? sbSeen.who });
  useSteer({ active: !!copyUrl && !switched, from: sbSeen, to: wcBridge, logins, onReady: take });
  const holding = !!sandbox && !switched;
  useEffect(() => {
    if (!holding) return;
    void hold(slug);
    const t = setInterval(() => void hold(slug), 10_000);
    return () => clearInterval(t);
  }, [holding, slug]);

  const save = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try { await copy.save(); } catch (e) { setSaveError((e as Error).message); } finally { setSaving(false); }
  }, [copy]);

  const isApp = p?.kind !== 'SITE';
  const saved = copy.state.at === 'running' && copy.state.savedAt ? new Date(copy.state.savedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : null;
  const starting = copy.state.at === 'starting' ? copy.state.step : 'Getting it ready for your browser';
  const title = `${p?.name ?? slug} running in your browser`;
  return (
    <div className="s-run">
      <header className="s-run__bar">
        <Link className="k-btn k-btn--secondary k-btn--sm" href={`/p/${slug}`}>
          <Icon name="caret-left" size="sm" />
          <span className="k-btn__label">Back to Studio</span>
        </Link>
        <span className="s-run__title">{slug}</span>
        <span className="s-run__status" role="status">
          {switched ? (saved ? `Running in your browser · saved ${saved}` : 'Running in your browser')
            : copy.state.at === 'failed' ? `It couldn’t start in your browser: ${copy.state.why}`
            : sandbox ? `Live from its build · ${starting.toLowerCase()}`
            : starting}
          {saveError && ` · save failed: ${saveError}`}
        </span>
        <span className="s-run__actions">
          {copy.state.at === 'failed' && (
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={copy.retry}><span className="k-btn__label">Try again</span></button>
          )}
          {switched && isApp && (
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
        {sandbox && !switched && (
          <iframe className="s-run__frame" ref={sbFrame} onLoad={sbLoad} src={sandbox} title={`${p?.name ?? slug}, live from its build`} />
        )}
        {copyUrl && (
          <iframe
            className="s-run__frame" ref={wcFrame} onLoad={wcLoad} src={copyUrl} title={title}
            allow="cross-origin-isolated; clipboard-read; clipboard-write" style={switched ? undefined : BEHIND} aria-hidden={switched ? undefined : true} tabIndex={switched ? undefined : -1}
          />
        )}
        {!sandbox && !switched && (
          <div className="s-run__state">
            {copy.state.at !== 'failed' && <span className="k-spinner s-run__spinner" />}
            <p>{copy.state.at === 'failed' ? `It couldn’t start: ${copy.state.why}` : !copy.isolated ? 'This page can’t run the project in this browser. Try Chrome, Edge or Firefox.' : starting}</p>
          </div>
        )}
        {showLog && <pre className="s-run__log">{copyLog().join('\n')}</pre>}
      </main>
    </div>
  );
}
