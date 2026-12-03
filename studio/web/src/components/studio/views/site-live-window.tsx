'use client';

/**
 * A website's live window (the app's is live-window.tsx): the REAL running site in one framed iframe, at the page that most recently became ready. A site
 * has no sign-in and no bridge, so this is the app's window without them: the same glass frame and its parts (live-window.css `s-lw`), the page and its
 * address in the bar, Following the build or Pinned to a page, Desktop or Phone, Open in a new tab; the site at 1280×800 (a phone 390×844), scaled to fit.
 * Moving to another page loads it under a frosted cover that waits for it (8 s at most); before the site answers it says the pages open here as they
 * are ready. The site is a dev server while it is built: a page that is still being written shows as far as it has got.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { tip } from '@/components/kiln/tooltip-attrs';
import { cn } from '@/lib/utils';
import './live-window.css';

const DEVICES = { desktop: { w: 1280, h: 800, label: 'Desktop', icon: 'monitor' }, phone: { w: 390, h: 844, label: 'Phone', icon: 'device-mobile' } } as const;
type Device = keyof typeof DEVICES;
const OPEN_MS = 8000, PAD = 20;
const hostOf = (url: string) => { try { return new URL(url, window.location.href).host; } catch { return url; } };

export type SiteWindowShows = 'none' | 'live';

export function SiteLiveWindow({ url, path, title, name, ready, pinned = null, onFollow, over, replay, className, onShows, onPrev, onNext, onClose, nav }: {
  /** The running site's address, once it answers, and the page to show (its path). */
  url: string | null; path: string | null;
  /** The page's name, for the bar and the cover. */
  title: string | null;
  name: string;
  /** How many pages are ready (before the site answers: what the empty window says). */
  ready: number;
  /** The page the person pinned (its title), else null: the window follows the build. No `onFollow`: a window that shows one page (the wall's expanded page), no toggle. */
  pinned?: string | null; onFollow?: () => void;
  over: 'running' | 'ready' | 'stopped' | 'failed'; replay: boolean;
  className?: string;
  onShows?: (s: SiteWindowShows) => void;
  /** The wall's expanded page: the page before and after it that are live (absent at the ends), where it is among them ("2 of 5"), and Close. */
  onPrev?: () => void; onNext?: () => void; onClose?: () => void; nav?: string;
}) {
  const [device, setDevice] = useState<Device>('desktop');
  const d = DEVICES[device];
  const base = url ?? '';
  const at = path ?? '/';
  const key = base ? `${base}|${at}` : '';
  const [loaded, setLoaded] = useState('');
  useEffect(() => {
    if (!key) return;
    const t = window.setTimeout(() => setLoaded(key), OPEN_MS);
    return () => clearTimeout(t);
  }, [key]);
  const opening = !!key && loaded !== key;
  // it has shown a page of the site: later moves are made under the cover, over the page before
  const [seen, setSeen] = useState('');
  if (base && loaded === key && seen !== base) setSeen(base);

  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const body = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = box ? Math.max(0.1, Math.min((box.w - PAD * 2) / d.w, (box.h - PAD * 2) / d.h, 1)) : 0;

  const state: SiteWindowShows = base ? 'live' : 'none';
  const told = useRef(onShows);
  useEffect(() => { told.current = onShows; });
  useEffect(() => { told.current?.(state); }, [state]);
  const stopped = !replay && (over === 'stopped' || over === 'failed');
  const pages = `${ready} ${ready === 1 ? 'page is' : 'pages are'}`;

  return (
    <section className={cn('s-lw', className)} data-state={state} data-device={device} data-cover={opening && seen === base ? '' : undefined} aria-label={`${name}, running live`}>
      <header className="s-lw__bar">
        <div className="s-lw__where" aria-live="polite">
          <span className="s-lw__title" data-trunc>{state === 'none' ? name : title ?? 'This page'}</span>
          <span className="s-lw__address" {...tip(base ? `${base}${at}` : null)}>
            <Icon name={base ? 'lock-simple' : 'globe'} size="sm" className="s-lw__addr-i" />
            {base ? <><span className="s-lw__host">{hostOf(base)}</span><span className="s-lw__path">{at}</span></> : <span className="s-lw__host">Not running yet</span>}
          </span>
        </div>
        <div className="s-lw__tools">
          {(onPrev || onNext || nav) && (
            <span className="s-lw__nav" role="group" aria-label="Pages">
              <button type="button" className="k-iconbtn k-iconbtn--sm" aria-label="The page before" disabled={!onPrev} onClick={onPrev} {...tip('The page before · ←')}><Icon name="caret-left" size="sm" /></button>
              {nav && <span className="s-lw__nav-n k-num">{nav}</span>}
              <button type="button" className="k-iconbtn k-iconbtn--sm" aria-label="The page after" disabled={!onNext} onClick={onNext} {...tip('The page after · →')}><Icon name="caret-right" size="sm" /></button>
            </span>
          )}
          {onFollow && <button
            type="button" className="s-lw__follow" data-on={pinned ? undefined : ''} onClick={onFollow} disabled={!pinned}
            {...tip(pinned ? 'Show each page as soon as it is ready' : null)}
          >
            {pinned ? (
              <><Icon name="push-pin" size="sm" className="s-lw__follow-i" /><span className="s-lw__follow-words" data-trunc>Pinned: <b>{pinned}</b></span><span className="s-lw__follow-again">Follow again</span></>
            ) : (
              <><span className="s-lw__dot" aria-hidden="true" /><span className="s-lw__follow-words" data-trunc>Following the build</span><span className="s-lw__follow-short">Following</span></>
            )}
          </button>}
          <Seg label="Device" size="sm" className="s-lw__size">
            {(Object.keys(DEVICES) as Device[]).map((k) => (
              <SegItem key={k} pressed={device === k} aria-label={DEVICES[k].label} {...tip(DEVICES[k].label)} onClick={() => setDevice(k)}><Icon name={DEVICES[k].icon} size="sm" /></SegItem>
            ))}
          </Seg>
          <button type="button" className="k-iconbtn k-iconbtn--sm s-lw__open" aria-label="Open in a new tab" disabled={!base} {...tip('Open in a new tab')} onClick={() => window.open(`${base}${at}`, '_blank', 'noopener')}>
            <Icon name="arrow-square-out" size="sm" />
          </button>
          {onClose && (
            <button type="button" className="k-iconbtn k-iconbtn--sm s-lw__close" aria-label="Close" onClick={onClose} {...tip('Back to every page · Esc')}>
              <Icon name="x" size="sm" />
            </button>
          )}
        </div>
      </header>
      <div className="s-lw__body" ref={body}>
        <div className="s-lw__device" style={{ width: Math.round(d.w * scale), height: Math.round(d.h * scale) } as CSSProperties} data-shown={seen === base && base ? '' : undefined}>
          {base && (
            <iframe
              key={key} src={`${base}${at}`} onLoad={() => setLoaded(key)} title={`${name}, the ${title ?? 'page'} page, running live`}
              style={{ width: d.w, height: d.h, transform: `scale(${scale})` }}
            />
          )}
          {base && opening && (
            <div className="s-lw__cover" role="status">
              <span className="k-spinner k-spinner--heat s-lw__spin" aria-hidden="true" />
              <b>Opening {title ?? 'the page'}…</b>
              <span>In the running site</span>
            </div>
          )}
        </div>
        {state === 'none' && (
          <div className="s-lw__none" role="status">
            <div className="s-lw__sketch" aria-hidden="true">
              <span className="s-lw__sketch-bar"><i /><i /><i /></span>
              <span className="s-lw__sketch-body"><i /><i /><i /><i /></span>
            </div>
            <b>{stopped ? `${name} didn’t start` : ready > 0 ? `${name} is starting` : 'The site starts as soon as its first page is written'}</b>
            <span>{stopped ? 'The build stopped before the site was running' : ready > 0 ? `${pages} ready: each opens here, live, as soon as the site answers` : 'Then each page opens here, live, the moment it is ready'}</span>
          </div>
        )}
      </div>
    </section>
  );
}
