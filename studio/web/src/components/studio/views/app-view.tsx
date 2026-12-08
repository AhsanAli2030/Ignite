'use client';

/**
 * The App view (live.html, asleep.html): the running app in Kiln's DeviceFrame; for a website, the Site view: the same frame and bar
 * over the running site, its pages in the picker and its Inbox beside Follow Studio. Its bar has the size (Desktop, Tablet, Phone;
 * the arrow keys switch it), Reload, the page picker (the page on screen goes with the next message as the composer's chip),
 * Follow Studio and Open in a new tab. While a change is made the preview follows it (thread/change.tsx): to the page Studio
 * works on, unless Follow is off or the person moved around a moment ago, and it refreshes as each part reaches the app. An undo
 * keeps the last working version, dimmed, while the app updates. A sleeping preview shows its card with Wake it, and Cinder
 * sleeps on it. Compare lays the change's before and after over the device, with a line to drag.
 *
 * Its demo people (one per role) are in the page picker: Sign in as each (through the app's own sign-in, bridge v4: the frame loads afresh at their own first
 * page, under a frosted "Signing in as …"), or copy their email and password. "Open as" on the Build (demo-logins.tsx) asks for the same sign-in before
 * this view is open (lib/studio/open-as.ts): it is made as soon as the app answers.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Menu, MenuItem, MenuSep } from '@/components/kiln/menu';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { pageAt, type Shot } from '@/components/studio/preview/change-state';
import { useChange, type AppPage } from '@/components/studio/thread/change';
import { useTicks } from '@/components/studio/thread/runs';
import { useAnswering, useBridge } from '@/components/studio/workspace/bridge';
import { credentials, isWorking, srcUrl } from '@/lib/studio/api';
import { COPY_DENIED } from '@/lib/studio/failure';
import { titleOf } from '@/lib/studio/changes';
import { doneOpenAs, setOpenAs, takeOpenAs, useOpenAs } from '@/lib/studio/open-as';
import { handover } from '@/components/studio/runtime/runtime';
import { canRunHere, stopCopy, useBrowserCopy } from '@/components/studio/runtime/use-browser-copy';
import { SiteInbox } from './site-inbox';
import './app-view.css';

type Device = 'desktop' | 'tablet' | 'phone';
const DEVICES: [Device, string, string][] = [['desktop', 'Desktop', 'monitor'], ['tablet', 'Tablet', 'device-tablet'], ['phone', 'Phone', 'device-mobile']];
/** After the person moves around the preview themselves, following Studio waits this long. */
const HANDS_OFF_MS = 10_000;
/** An app that has not answered Studio's hello this long after its frame loaded is one built before the link (or before marks): it can only be pointed at as a page. */
const STARTING_MS = 3500;
/** A preview that takes focus this soon after a key in the composer took it from someone typing: it goes back. */
const TYPING_MS = 1000;
const same = (a: string, b: string) => (a.split(/[?#]/)[0] || '/') === (b.split(/[?#]/)[0] || '/');
const openable = (path?: string | null): path is string => !!path && !path.includes('[');
const clock = () => Date.now();
/** How long a sign-in asked for here may take before its cover gives up (the bridge waits as long for the app's answer). */
const SIGN_IN_WAIT_MS = 16_000;
const personOf = (label: string) => label.split(' · ')[0] || label;

/**
 * The App view. With builds in sandboxes (STUDIO_RUNNER=e2b) the sandbox serves the app while a job works on it; when the job is done
 * the app's copy that runs in this browser starts behind it (use-browser-copy.ts) and the view switches to it when it shows the same
 * page, signed in as the same demo person: nothing on screen changes, and the sandbox stops. In a Studio that can't run it here (not
 * cross-origin isolated) a project nothing works on says so, and opens in its own tab (/run/<slug>).
 */
export default function AppView() {
  const { project: p, slug } = useWorkspace();
  if (p?.preview?.runtime === 'browser' && !canRunHere()) return <BrowserRuntimePanel slug={slug} site={p.kind === 'SITE'} />;
  return <ServerAppView />;
}

/** The browser copy, behind the sandbox's frame until it takes over: laid out the same, unseen and not reachable. */
const BEHIND: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none' };
/** An app whose bridge never answers (built before it had one): its copy takes over this long after its frame loaded (ms). */
const SILENT_MS = 4000;

function BrowserRuntimePanel({ slug, site }: { slug: string; site: boolean }) {
  return (
    <div className="s-run-panel">
      <Icon name="browser" size="lg" />
      <h2 className="s-run-panel__title">{site ? 'Your website runs in your browser' : 'Your app runs in your browser'}</h2>
      <p className="s-run-panel__text">
        {site
          ? 'It starts on this computer, with nothing running on a server.'
          : 'It starts on this computer with its own data, saved as you use it. Nothing runs on a server until you ask Studio for a change.'}
      </p>
      <button type="button" className="k-btn k-btn--primary" onClick={() => window.open(`/run/${slug}`, '_blank', 'noopener')}>
        <span className="k-btn__label">{site ? 'Open website' : 'Open app'}</span>
      </button>
    </div>
  );
}

function ServerAppView() {
  const { project: p, slug, cinder, pointApp } = useWorkspace();
  const site = p?.kind === 'SITE';
  const ch = useChange();
  // the sandbox's app (while a job works on it, and until the browser copy takes over), and the copy that runs in this browser
  const copy = useBrowserCopy(slug, p);
  const copyUrl = copy.state.at === 'running' ? copy.state.url : '';
  const inBrowser = p?.preview?.runtime === 'browser';   // the sandbox is gone: only the copy can show it
  const [switched, setSwitched] = useState(() => !!copyUrl);
  const sandboxBase = p?.preview?.webUrl ?? '';
  const base = switched ? copyUrl : sandboxBase;
  const awake = switched || !!p?.preview?.awake;
  const logins = site ? [] : p?.preview?.logins ?? [];
  const sbBridge = useBridge(sandboxBase);
  const wcBridge = useBridge(copyUrl);
  const bridge = switched ? wcBridge : sbBridge;
  const [device, setDevice] = useState<Device>('desktop');
  const [src, setSrc] = useState<string | null>(() => ch.go?.path ?? null);   // a page asked for before the view opened
  const [reloadKey, setReloadKey] = useState(0);
  const working = isWorking(p);
  // (asked while the copy is shown too when a job works on the project: the sandbox takes over again once it answers)
  const sbUp = useAnswering((!switched || working) && !inBrowser && !!p?.preview?.awake ? sandboxBase : '', `${p?.preview?.awake}|${ch.woke}|${reloadKey}|${working}`);   // a sleeping app is not asked (its port refuses and the console says so); asked again when it wakes, and when the person reloads
  const up = switched ? true : inBrowser ? null : sbUp;
  const at = bridge.path ?? src ?? '/';   // the app opens where it lands (a real app sends each role to its own first page)
  const here = pageAt(ch.pages, at);

  // the change running now (or the undo): its page, as it moves
  const run = ch.running ? ch.runOf(ch.running.id) : undefined;
  useTicks(run);
  const target = run?.state.focus?.page ?? null;
  const asleep = !switched && !inBrowser && !!p && (p.status === 'STOPPED' || !awake || up === false);   // no project yet: nothing to call asleep, the frame says it is reaching it
  const down = asleep && awake && p?.status !== 'STOPPED';   // it is meant to be running and does not answer: not asleep, so it is not called that
  const state = asleep ? 'asleep'
    : ch.changes.undoing ? 'updating'
    : ch.running && ch.follow && target && (target.path ? same(target.path, at) : target.id === here?.id) ? 'following'
    : 'live';
  const name = here?.title ?? (site ? 'the site' : 'the app');

  // the page on screen goes with the next message; while the preview follows Studio, Cinder works on it
  const { setHere, setFollowing } = ch;
  useEffect(() => { setHere(here); }, [here, setHere]);
  useEffect(() => { setFollowing(state === 'following'); }, [state, setFollowing]);
  useEffect(() => () => { setHere(null); setFollowing(false); }, [setHere, setFollowing]);

  /* ---- moving the preview: asked by Studio (following), or by the person ---- */
  const asked = useRef<string | null>(null);
  const handsOn = useRef(0);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const deviceEl = useRef<HTMLDivElement>(null);   // the device the app is shown in, there when the frame is not (what pointing draws round "this page", and its line over the frame)
  // why pointing into the app is off (read when it is needed: the time since the frame loaded counts)
  const covered = !!ch.comparing && !asleep;
  const pointOff = () => asleep ? (down ? 'The preview isn’t answering, so you can’t point at the app.' : 'The preview is asleep. Wake it to point at the app.')
    : up === null || (!bridge.ready && (!bridge.loadedAt() || Date.now() - bridge.loadedAt() < STARTING_MS)) ? 'The preview is starting. You can point at it once it is up.'
    : covered ? 'Close Compare to point at the app.'
    : null;
  const shown = here || bridge.path ? { id: here?.id, title: here?.title ?? 'This page', path: here?.path ?? at.split(/[?#]/)[0], url: at } : null;   // an app that does not say where it is has no page Studio can name
  const now = useRef({ bridge, at, here, follow: ch.follow, off: pointOff, shown });
  useLayoutEffect(() => { now.current = { bridge, at, here, follow: ch.follow, off: pointOff, shown }; });
  const go = (to: string) => {
    asked.current = to;
    if (now.current.bridge.ready) now.current.bridge.navigate(to);
    else setSrc(to);
  };
  const refresh = () => { if (now.current.bridge.ready) now.current.bridge.refresh(); else setReloadKey((k) => k + 1); };
  const goRef = useRef({ go, refresh });
  useLayoutEffect(() => { goRef.current = { go, refresh }; });
  /** The person chose a page (the picker, a chip, a step): following waits a moment. */
  const open = (to: string) => { handsOn.current = clock(); ch.compare(null); go(to); };

  // the app moved: if Studio didn't ask for it (and it isn't where the frame first landed), the person is clicking around
  const landing = useRef(true);
  useEffect(() => {
    if (!bridge.path) return;
    if (landing.current || (asked.current && same(bridge.path, asked.current))) asked.current = null;
    else handsOn.current = Date.now();
    landing.current = false;
  }, [bridge.path]);
  // the pointer (use-pointing.ts) reaches the framed app through this, while the view is open
  useEffect(() => {
    pointApp({
      frame: () => frame.current,
      device: () => deviceEl.current,
      bridge: () => now.current.bridge,
      page: () => now.current.shown,
      off: () => now.current.off(),
    });
    return () => pointApp(null);
  }, [pointApp]);
  const { setFrame: sbFrame, onLoad: bridgeLoad } = sbBridge;
  const { setFrame: wcSetFrame, onLoad: wcLoad } = wcBridge;
  const switchedRef = useRef(switched);
  const wcEl = useRef<HTMLIFrameElement | null>(null);
  const sbEl = useRef<HTMLIFrameElement | null>(null);
  const setFrame = useCallback((el: HTMLIFrameElement | null) => { sbEl.current = el; if (!switchedRef.current) frame.current = el; sbFrame(el); }, [sbFrame]);
  const setWcFrame = useCallback((el: HTMLIFrameElement | null) => { wcEl.current = el; if (switchedRef.current) frame.current = el; wcSetFrame(el); }, [wcSetFrame]);
  // the frame shown is the one pointing reads
  useLayoutEffect(() => {
    switchedRef.current = switched;
    frame.current = switched ? wcEl.current : sbEl.current;
  }, [switched]);

  /* ---- the hand-over: the browser copy, behind, opens the page on screen as the person on screen; then it is the one shown ---- */
  const [wcSrc, setWcSrc] = useState(() => src ?? '/');
  const [wcKey, setWcKey] = useState(0);
  // a new copy (or none: a job works on the project again): the sandbox's frame is the one shown until the copy takes over; the copy
  // opens at the page on screen (adjusted as it renders, not after)
  const [copyFor, setCopyFor] = useState(copyUrl);
  if (copyFor !== copyUrl) {
    setCopyFor(copyUrl);
    if (copyUrl) setWcSrc(inBrowser || !sbBridge.path ? src ?? '/' : sbBridge.path);
    else setSwitched(false);
  }
  // a job works on the project (a change): the copy stays on screen until the sandbox answers, then the sandbox's frame is shown and the
  // copy stops (it was saved before the change was asked for); the new version's copy takes over again when the job is done
  const giveBack = switched && working && !inBrowser && sbUp === true;
  if (giveBack) setSwitched(false);
  const handedBack = working && !switched && !!copyUrl && !inBrowser;
  useEffect(() => { if (handedBack) stopCopy(slug); }, [handedBack, slug]);
  // what the hand-over has done for the copy on screen (its address is the same each time the container runs one: reset when it goes)
  const handed = useRef(false);
  const steer = useRef({ signed: '', went: '' });
  useEffect(() => {
    if (copyUrl) return;
    handed.current = false;
    steer.current = { signed: '', went: '' };
  }, [copyUrl]);
  const take = useCallback(() => {
    setSwitched(true);
    if (!handed.current) {
      handed.current = true;
      void handover(slug).catch(() => undefined);   // the sandbox stops now
    }
  }, [slug]);
  useEffect(() => {
    if (!copyUrl || switched || working) return;
    // nothing else shows it (the sandbox is gone, or asleep): it is shown as it is
    if (inBrowser || !p?.preview?.awake || sbUp === false) { queueMicrotask(take); return; }
    if (!wcBridge.ready) return;
    const there = sbBridge.path ?? '/';
    const login = logins.find((l) => l.email === sbBridge.who);
    if (login && wcBridge.version >= 4 && wcBridge.who !== login.email) {
      if (steer.current.signed !== login.email) { steer.current.signed = login.email; void wcBridge.signIn(login.email, login.password, there); }
      return;
    }
    if (!same(wcBridge.path ?? '', there)) {
      if (steer.current.went !== there) { steer.current.went = there; wcBridge.navigate(there); }
      return;
    }
    if (!wcBridge.paints || (wcBridge.painted && same(wcBridge.painted, there))) queueMicrotask(take);
  });
  // an app that never answers Studio (built before the bridge): it takes over a moment after it loaded
  useEffect(() => {
    if (!copyUrl || switched || wcBridge.ready) return;
    const t = setInterval(() => { const l = wcBridge.loadedAt(); if (l && Date.now() - l > SILENT_MS) take(); }, 500);
    return () => clearInterval(t);
  }, [copyUrl, switched, wcBridge, take]);

  // a page opened from the conversation (a card's page, a step, a chip)
  const seen = useRef(ch.go?.n ?? 0);
  useEffect(() => {
    if (!ch.go || ch.go.n <= seen.current) return;
    seen.current = ch.go.n;
    handsOn.current = Date.now();
    goRef.current.go(ch.go.path);
  }, [ch.go]);

  // the preview follows the change as its events arrive: to the page it works on, a refresh when part of it reaches the app,
  // the pages it changed when it is done. A replay (the page opened on a change already under way) moves nothing.
  useEffect(() => {
    const r = run;
    if (!r) return;
    return r.listen((e) => {
      const { at: there, here: page, follow } = now.current, free = Date.now() - handsOn.current >= HANDS_OFF_MS;
      const to = e.type === 'step' && e.state === 'run' ? e.page?.path : null;
      if (openable(to)) {
        if (follow && free && !same(there, to)) goRef.current.go(to);
      } else if (e.type === 'live') {
        if (e.pages.includes('*') || (!!page && e.pages.includes(page.id))) goRef.current.refresh();
      } else if (e.type === 'done' && e.ok) {
        goRef.current.refresh();
        const changed = r.state.pages.map((x) => x.path).filter(openable);
        if (follow && free && changed.length && !changed.some((c) => same(c, there))) goRef.current.go(changed[0]);
      }
    });
  }, [run]);

  // Cinder sleeps on the sleeping preview, and goes home when it wakes or the view closes
  const nest = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = nest.current;
    if (!cinder || !asleep || !el) return;
    cinder.sit(el);
    void cinder.work(el, { mood: 'asleep' });
    return () => { void cinder.home(); };
  }, [cinder, asleep]);
  const wake = () => { void cinder?.react('nod'); ch.wake(); };

  // keys: Esc closes Compare (not while typing); the preview never takes the keys of someone typing in the composer, unless
  // the pointer is on it (a click into the app is the person's own)
  const comparing = useRef(ch.comparing);
  useLayoutEffect(() => { comparing.current = ch.comparing; });
  const overFrame = useRef(false);
  const { compare } = ch;
  /** Compare closes, and focus goes back to the card's Compare button (Esc and Close alike). */
  const closeCompare = useCallback(() => {
    document.querySelector<HTMLElement>('.k-change__compare[aria-pressed="true"]')?.focus({ preventScroll: true });
    compare(null);
  }, [compare]);
  const closeRef = useRef(closeCompare);
  useLayoutEffect(() => { closeRef.current = closeCompare; });
  useEffect(() => {   // once: what it reads lives in refs, so the time of the last key survives every render
    let typedAt = 0;
    const editing = (el: Element | null) => !!el?.closest('input, textarea, [contenteditable="true"]');
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' && (e.target as Element | null)?.closest?.('.k-composer')) typedAt = Date.now();   // Tab is a person moving on, not typing: counted, it sent focus back to the composer from a preview reached by keyboard within a second
      if (e.key !== 'Escape' || !comparing.current || editing(e.target as Element | null)) return;
      closeRef.current();
    };
    const onBlur = () => setTimeout(() => {
      if (overFrame.current || document.activeElement !== frame.current || Date.now() - typedAt >= TYPING_MS) return;
      document.querySelector<HTMLTextAreaElement>('.k-composer__input')?.focus({ preventScroll: true });
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('blur', onBlur); };
  }, []);

  const reload = useRef<HTMLButtonElement>(null);
  const onReload = () => {
    const b = reload.current;
    if (b) { b.classList.remove('is-spinning'); void b.offsetWidth; b.classList.add('is-spinning'); }
    if (asleep) { wake(); return; }
    ch.compare(null);
    asked.current = at;
    if (switched) { setWcSrc(at); setWcKey((k) => k + 1); return; }
    setSrc(at);
    setReloadKey((k) => k + 1);
  };

  // Compare: the change's pictures of the page on screen (else of its first page, which the preview opens)
  const cmpRun = ch.comparing ? ch.runOf(ch.comparing) : undefined;
  const shots = cmpRun?.state.shots ?? [];
  const shot = shots.find((x) => (x.path ? same(x.path, at) : x.page === here?.id)) ?? shots[0] ?? null;
  const cmpJob = ch.changes.asks.find((j) => j.id === ch.comparing);
  const cmpTitle = cmpJob ? titleOf(cmpJob) : '';
  useEffect(() => {
    if (shot?.path && openable(shot.path) && !same(shot.path, now.current.at)) goRef.current.go(shot.path);
  }, [shot?.path]);

  // the demo people, one per role: Sign in as one (the frame through the app's own sign-in), or copy their email and password
  const copyLogin = (l: { label: string; email: string; password: string }) => {
    (navigator.clipboard?.writeText(`${l.email} ${l.password}`) ?? Promise.reject()).then(   // no clipboard off https: say so
      () => toast.success(`Copied the ${l.label.toLowerCase()} sign-in.`),
      () => toast.error(COPY_DENIED),
    );
  };
  // a sign-in asked for (here, or "Open as" on the Build): made once the app has answered, with a frosted cover until the frame is signed in as them
  const ask = useOpenAs(slug);
  const { ready: bridgeReady, version: bridgeVersion, who: signedIn, signIn } = bridge;
  useEffect(() => {
    if (!ask || ask.signing || !bridgeReady || asleep || site) return;
    const login = takeOpenAs(slug);
    if (!login) return;
    if (bridgeVersion < 4) {
      toast.error('This app was built before Studio could sign in here. Build it again to sign in from Studio, or copy the sign-in from the page menu.');
      doneOpenAs(slug, ask.n);
      return;
    }
    handsOn.current = Date.now();   // (the frame goes to their own first page: following waits)
    void signIn(login.email, login.password).then((a) => {
      if (a.ok) return;
      toast.error(`Couldn’t sign in as ${personOf(login.label)}: ${a.error ?? 'it did not work'}.`);
      doneOpenAs(slug, ask.n);
    });
  }, [ask, bridgeReady, bridgeVersion, asleep, site, slug, signIn]);
  // signed in as them: the cover goes; it gives up after a while (an answer that never came)
  useEffect(() => {
    if (!ask?.signing) return;
    if (bridgeReady && signedIn === ask.login.email) { doneOpenAs(slug, ask.n); return; }
    const t = setTimeout(() => doneOpenAs(slug, ask.n), SIGN_IN_WAIT_MS);
    return () => clearTimeout(t);
  }, [ask, bridgeReady, signedIn, slug]);
  const signingIn = !!ask && !asleep && !site;
  const canSignIn = bridge.ready && bridge.version >= 4;

  const groups = ch.pages.filter((x) => !x.param).reduce<AppPage[][]>((out, x) => {
    const last = out[out.length - 1];
    if (last && last[0].surface === x.surface) last.push(x); else out.push([x]);
    return out;
  }, []);

  return (
    <div className="k-deviceframe k-deviceframe--fill s-live-frame" data-state={state} data-device={device} data-point-off={pointOff() ? '' : undefined}>
      <div className="k-deviceframe__bar">
        <Seg label="Device size">
          {DEVICES.map(([d, label, icon]) => (
            <SegItem key={d} pressed={device === d} aria-label={label} {...tip(label)} onClick={() => setDevice(d)}><Icon name={icon} /></SegItem>
          ))}
        </Seg>
        <button ref={reload} type="button" className="k-iconbtn k-deviceframe__reload" aria-label="Reload the preview" {...tip('Reload')} onClick={onReload} onAnimationEnd={(e) => e.currentTarget.classList.remove('is-spinning')}>
          <Icon name="arrow-clockwise" />
        </button>
        <Menu
          label="Pages"
          className="s-live-pick"
          menuClassName="s-live-pick__menu"
          trigger={(t) => (
            <button type="button" className="k-deviceframe__page" {...t} aria-label={here ? `Page: ${here.title}, ${here.path}` : 'Page'}>
              <Icon name="browser" size="sm" />
              <span className="k-deviceframe__page-name" data-trunc>{here?.title ?? 'This page'}</span>
              <span className="k-deviceframe__page-path">{here?.path ?? at}</span>
              <Icon name="caret-up-down" size="sm" />
            </button>
          )}
        >
          {groups.map((g, i) => [
            i > 0 && <MenuSep key={`sep${i}`} />,
            ...g.map((x) => <MenuItem key={x.id} label={x.title} checked={x.id === here?.id} radio end={x.path} mono onSelect={() => open(x.path)} />),
          ])}
          {logins.length > 0 && <MenuSep />}
          {logins.map((l) => (
            <MenuItem
              key={`in:${l.email}`} icon="user-circle" label={`Sign in as ${l.label}`} end={bridge.who === l.email ? 'Signed in' : l.email} mono={bridge.who !== l.email}
              disabled={bridge.who === l.email ? 'Signed in as them now' : !bridge.ready ? 'The app hasn’t answered yet' : bridge.version < 4 ? 'This app was built before Studio could sign in here: copy the sign-in instead' : null}
              onSelect={() => setOpenAs(slug, l)}
            />
          ))}
          {logins.length > 0 && <MenuSep />}
          {logins.map((l) => <MenuItem key={l.email} icon="copy" label={`Copy ${personOf(l.label)}’s sign-in`} end={l.password} mono onSelect={() => copyLogin(l)} />)}
        </Menu>
        <span className="k-deviceframe__switch" onClick={() => ch.setFollow(!ch.follow)}>
          <button type="button" className="k-switch" role="switch" aria-checked={ch.follow} aria-label="Follow Studio" {...tip('Show the page Studio is changing')} />
          <span className="k-deviceframe__switch-label">Follow Studio</span>
        </span>
        {site && <SiteInbox slug={slug} />}
        {copy.isolated && (copyUrl || p?.preview?.browser || inBrowser) ? (
          // builds in sandboxes: the app opens in a new tab once it runs in this browser (saved first, so that tab starts with this data)
          <button
            type="button" className="k-iconbtn" aria-label="Open in a new tab" disabled={!switched}
            {...tip(switched ? 'Open in a new tab' : `Opens in a new tab once it runs in your browser${copy.state.at === 'starting' ? ` (${copy.state.step.toLowerCase()})` : ''}`)}
            onClick={() => { void copy.save().catch(() => undefined).then(() => window.open(`/run/${slug}`, '_blank', 'noopener')); }}
          >
            <Icon name="arrow-square-out" />
          </button>
        ) : (
          <>
            <button type="button" className="k-iconbtn" aria-label="Open in a new tab" {...tip('Open in a new tab')} onClick={() => window.open(`${base}${at}`, '_blank', 'noopener')}>
              <Icon name="arrow-square-out" />
            </button>
            {/* the same project running in the person's own browser (/run/[slug]: a file-database app or a website) */}
            <button type="button" className="k-iconbtn" aria-label="Run in your browser" {...tip('Run in your browser')} onClick={() => window.open(`/run/${slug}`, '_blank', 'noopener')}>
              <Icon name="browser" />
            </button>
          </>
        )}
      </div>
      <div className="k-deviceframe__ground">
        <div className="k-deviceframe__device s-live-device" ref={deviceEl}>
          <span className="k-deviceframe__edge" aria-hidden="true"><i /></span>
          <div className="k-deviceframe__screen" data-cinder-perch="center">
            {!switched && (sbUp && !inBrowser ? (
              <iframe key={reloadKey} ref={setFrame} onLoad={bridgeLoad} src={`${sandboxBase}${src ?? '/'}`} title={`${p?.name ?? (site ? 'The site' : 'The app')}, the ${name} page`}
                onPointerEnter={() => { overFrame.current = true; }} onPointerLeave={() => { overFrame.current = false; }} />
            ) : !asleep && (
              <p className="s-live-reach" role="status">
                {inBrowser ? (copy.state.at === 'failed' ? `It couldn’t start in your browser: ${copy.state.why}` : copy.state.at === 'starting' ? `${copy.state.step}…` : 'Starting in your browser…') : 'Reaching the preview…'}
                {inBrowser && copy.state.at === 'failed' && (
                  <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={copy.retry}><span className="k-btn__label">Try again</span></button>
                )}
              </p>
            ))}
            {copyUrl && (
              <iframe
                key={`wc${wcKey}`} ref={setWcFrame} onLoad={wcLoad} src={`${copyUrl}${wcSrc}`} title={`${p?.name ?? (site ? 'The site' : 'The app')}, the ${name} page`}
                allow="cross-origin-isolated; clipboard-read; clipboard-write" style={switched ? undefined : BEHIND} aria-hidden={switched ? undefined : true} tabIndex={switched ? undefined : -1}
                onPointerEnter={() => { overFrame.current = true; }} onPointerLeave={() => { overFrame.current = false; }}
              />
            )}
          </div>
          <div className="k-deviceframe__live" role="status"><span className="k-live" /><span>Editing <b>{name}</b></span></div>
          <div className="k-deviceframe__notice" role="status"><span className="k-spinner k-spinner--heat" /><span>Updating {name}</span></div>
          <div className="k-deviceframe__sleep" role="status">
            <div className="s-live-sleep" data-cinder-perch="center" ref={nest}>
              <h4 className="k-deviceframe__sleep-title">{down ? 'The preview isn’t answering' : 'The preview is asleep'}</h4>
              <p className="s-live-sleep-why">{down ? 'Waking it starts it again' : 'It sleeps after 30 minutes unused'}</p>
            </div>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-busy={ch.waking || undefined} onClick={wake}>
              <span className="k-btn__label"><Icon name="power" size="sm" />Wake it</span><span className="k-spinner" />
            </button>
          </div>
          {shot && !asleep && <Compare key={ch.comparing} shot={shot} title={cmpTitle} onClose={closeCompare} />}
          {signingIn && ask && (
            <div className="s-live-signin" role="status">
              <span className="k-spinner k-spinner--heat s-live-signin__spin" aria-hidden="true" />
              <b>Signing in as {ask.login.label}…</b>
              <span>{canSignIn || ask.signing ? 'Through the app’s own sign-in' : 'As soon as the app answers'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Before and after, over the device: the "after" from the line rightwards; drag the line, or ← → Home End on its handle. */
function Compare({ shot, title, onClose }: { shot: Shot; title: string; onClose: () => void }) {
  const [at, setAt] = useState(50);
  const [drag, setDrag] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const set = (v: number) => setAt(Math.max(0, Math.min(100, v)));
  const move = (e: ReactPointerEvent) => { const r = box.current!.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
  const keys = (e: ReactKeyboardEvent) => {
    const to = { ArrowLeft: at - 5, ArrowRight: at + 5, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  };
  if (!shot.before || !shot.after) return null;
  return (
    <div
      ref={box}
      className={`s-live-cmp${drag ? ' is-drag' : ''}`}
      role="group"
      aria-label={`${shot.title} before and after “${title}”`}
      style={{ '--p': `${at}%` } as CSSProperties}
      onPointerDown={(e) => { if ((e.target as Element).closest('.s-live-cmp__bar')) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); move(e); }}
      onPointerMove={(e) => { if (drag) move(e); }}
      onPointerUp={() => setDrag(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the change's own pictures, any size */}
      <div className="s-live-cmp__layer"><img src={srcUrl(shot.before)} crossOrigin={credentials(srcUrl(shot.before))} alt={`${shot.title}, before`} draggable={false} /></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="s-live-cmp__layer s-live-cmp__layer--after" aria-hidden="true"><img src={srcUrl(shot.after)} crossOrigin={credentials(srcUrl(shot.after))} alt="" draggable={false} /></div>
      <span className="s-live-cmp__line" />
      <button type="button" className="s-live-cmp__handle" role="slider" aria-label="Before and after" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at)} aria-valuetext={`${Math.round(at)}% before`} onKeyDown={keys}>
        <Icon name="arrows-left-right" size="sm" />
      </button>
      <div className="s-live-cmp__bar">
        <b>Before</b><Icon name="arrows-left-right" size="sm" /><b>After</b>
        <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label="Close" {...tip('Close', 'Esc')} onClick={onClose}><Icon name="x" size="sm" /></button>
      </div>
    </div>
  );
}
