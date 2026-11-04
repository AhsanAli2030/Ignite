'use client';

/**
 * The workspace: the running app on the left, the chat with Studio on the right, edge to edge under one slim bar.
 * Ask for a change and watch it happen — while Studio works, the preview opens each page it is editing (unless
 * Follow is off, or you moved around yourself a moment ago) and refreshes as each part lands in the running app;
 * the finished change can be compared before and after, and undone.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import type { StoredJobEvent } from 'studio-shared';
import { foldChange, pageAt, type Shot } from '@/components/studio/preview/change-state';
import { DeviceFrame, type Device } from '@/components/studio/preview/device-frame';
import { Display, EmptyNote, Ghost } from '@/components/studio/primitives';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { keys, useJobs, useProject, useSite, useSpecModel, useWakePreview } from '@/lib/studio/api';
import { AttachButton } from '@/components/studio/site/assets';
import { Inbox } from '@/components/studio/site/inbox';
import { SITE_SUGGESTIONS } from '@/components/studio/site/suggestions';
import { useBridge } from './bridge';
import { Chat } from './chat';
import { Compare } from './compare';
import { NounContext } from './noun';
import { WorkspaceTopBar, type AppPage } from './top-bar';
import { useJobStream } from './use-job-stream';

const WIDE = '(min-width: 1024px)';
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

const FOLLOW_KEY = 'studio.workspace.follow';
/** After the person moves around the preview themselves, following Studio waits this long. */
const HANDS_OFF_MS = 10_000;
/** An event older than this was replayed (the page opened on a change already under way): it moves nothing. */
const FRESH_MS = 5_000;
const same = (a: string, b: string) => (a.split(/[?#]/)[0] || '/') === (b.split(/[?#]/)[0] || '/');
const NO_PAGES: AppPage[] = [];

export function Workspace({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const { data: p, isLoading, error } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  const isSite = p?.kind === 'SITE';
  const model = useSpecModel(slug, !!p && !isSite);
  // a website's pages and uploads come from its plan, not an app spec
  const site = useSite(slug, false, isSite);
  const wake = useWakePreview(slug);
  const wide = useWide();
  const [device, setDevice] = useState<Device>('desktop');
  /** Where the frame opens; a new value (or reloadKey) reloads it. Moving around otherwise goes through the link. */
  const [src, setSrc] = useState('/');
  const [reloadKey, setReloadKey] = useState(0);
  const [follow, setFollowState] = useState(() => typeof window === 'undefined' || localStorage.getItem(FOLLOW_KEY) !== '0');
  const setFollow = (on: boolean) => {
    setFollowState(on);
    localStorage.setItem(FOLLOW_KEY, on ? '1' : '0');
  };
  const [view, setView] = useState<'chat' | 'preview'>('preview');
  const [compare, setCompare] = useState<Shot[] | null>(null);
  const [flash, setFlash] = useState(0);
  const chatPanel = usePanelRef();
  const [chatOpen, setChatOpen] = useState(true);
  const layout = useDefaultLayout({ id: 'studio-workspace', panelIds: ['preview', 'chat'] });

  const webUrl = p?.preview?.webUrl ?? '';
  const bridge = useBridge(webUrl);
  const hasLogo = !!site.data?.assets.some((a) => a.kind === 'logo');
  // the chat's image button: an upload becomes a line in the message, so the change agent knows which image
  const attachImage = useMemo(() => function AttachImage({ add }: { add: (line: string) => void }) {
    return <AttachButton slug={slug} compact label="Attach an image" hasLogo={hasLogo} onDone={(a) => add(`Use my image “${a.label || a.file}” (asset:${a.key})`)} className="grid size-8 place-items-center rounded-full" />;
  }, [slug, hasLogo]);
  const sitePages = useMemo(() => site.data?.pages.map((x) => ({ ...x, surface: 'pages', param: false })), [site.data]);
  const pages = (isSite ? sitePages ?? NO_PAGES : model.data?.pages ?? NO_PAGES) as AppPage[];
  const here = bridge.path ?? src;
  const herePage = pageAt(pages, here);

  /* ---- moving the preview: asked by Studio (following) or by the person ---- */
  const asked = useRef<string | null>('/');
  const handsOnAt = useRef(0);
  const go = useCallback((to: string) => {
    asked.current = to;
    if (bridge.ready) bridge.navigate(to);
    else setSrc(to);
  }, [bridge]);
  /** The person chose a page (the address bar, a step, a chip): following waits a moment. */
  const open = useCallback((to: string) => {
    handsOnAt.current = Date.now();
    go(to);
  }, [go]);
  // the app moved: if Studio didn't ask for it, the person is clicking around
  useEffect(() => {
    if (!bridge.path) return;
    if (asked.current && same(bridge.path, asked.current)) asked.current = null;
    else handsOnAt.current = Date.now();
  }, [bridge.path]);

  /* ---- the change: the one running, else the latest (its card keeps its steps, pages and pictures) ---- */
  const changes = useMemo(() => (jobs ?? []).filter((j) => j.kind === 'CHANGE').sort((a, b) => a.number - b.number), [jobs]);
  const running = changes.find((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
  const streamId = running?.id ?? changes.at(-1)?.id ?? null;

  // what the handler below needs, as it is now (it runs from the event stream, outside render)
  const now = useRef({ follow, here, herePage, bridge, go });
  useEffect(() => {
    now.current = { follow, here, herePage, bridge, go };
  });
  /**
   * The preview follows the change as its events arrive: to the page the agent starts on, a refresh when part of
   * it reaches the app, the pages it changed when it is done. A replayed event (opening the page on a change that
   * already did these things) moves nothing.
   */
  const onEvent = useCallback((e: StoredJobEvent, all: StoredJobEvent[]) => {
    if (e.type === 'done') {
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      void qc.invalidateQueries({ queryKey: keys.project(slug) });
      void qc.invalidateQueries({ queryKey: keys.spec(slug) });
    }
    if (Date.now() - Date.parse(e.at) > FRESH_MS) return;
    const { follow: following, here: at, herePage: page, bridge: link, go: move } = now.current;
    const free = Date.now() - handsOnAt.current >= HANDS_OFF_MS;
    if (e.type === 'step' && e.state === 'run' && e.page?.path && !e.page.path.includes('[')) {
      if (following && free && !same(at, e.page.path)) move(e.page.path);
    } else if (e.type === 'live') {
      void qc.invalidateQueries({ queryKey: keys.spec(slug) });
      if (e.pages.includes('*') || (!!page && e.pages.includes(page.id))) {
        if (link.ready) link.refresh();
        setFlash((n) => n + 1);
      }
    } else if (e.type === 'done' && e.ok) {
      if (link.ready) link.refresh();
      else setReloadKey((k) => k + 1);
      setFlash((n) => n + 1);
      const changed = foldChange(all).pages.map((x) => x.path).filter((x): x is string => !!x && !x.includes('['));
      if (following && free && changed.length && !changed.some((c) => same(c, at))) move(changed[0]);
    }
  }, [qc, slug]);
  const stream = useJobStream(streamId, onEvent);
  const state = useMemo(() => foldChange(stream.events), [stream.events]);
  const live = streamId ? { jobId: streamId, live: { state, thinking: stream.thinking } } : null;

  const reload = () => {
    asked.current = here;
    setSrc(here);
    setReloadKey((k) => k + 1);
  };
  const changeDevice = (d: Device) => {
    asked.current = here;
    setSrc(here);
    setDevice(d);
  };
  const toggleChat = () => {
    const panel = chatPanel.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    else panel.collapse();
  };

  if (isLoading) {
    return (
      <div className="flex h-dvh flex-col">
        <div className="h-12 shrink-0 border-b border-border" />
        <div className="flex min-h-0 flex-1 gap-3 p-3"><Ghost className="h-full flex-1" /><Ghost className="hidden h-full w-[30%] lg:block" /></div>
      </div>
    );
  }
  if (error || !p) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <Display size="sm">This project isn’t here.</Display>
        <p className="mt-2 text-muted-foreground">It may have been removed, or the link is wrong. <Link className="text-foreground underline underline-offset-4" href="/">See all projects</Link>.</p>
      </div>
    );
  }
  if (!p.preview) {
    const build = jobs?.find((j) => j.status === 'RUNNING' && j.kind === 'BUILD');
    return (
      <div className="mx-auto max-w-2xl px-6 py-16">
        <Link href={`/p/${slug}`} className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> {p.name}</Link>
        <EmptyNote
          title="There’s nothing to preview yet."
          action={<Link href={build ? `/p/${slug}/build/${build.id}` : `/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4">{build ? 'Watch the build' : 'See the build status'} <ArrowRight className="size-3.5" /></Link>}
        >
          {build ? 'A build is running. The preview opens here when it is ready.' : p.kind === 'SITE' ? 'The preview appears here once a build passes: the running site, with its forms sending to an Inbox.' : 'The preview appears here once a build passes: the running app, with demo data and demo sign-ins.'}
        </EmptyNote>
      </div>
    );
  }

  const updating = running
    ? running.ref ? `Putting the ${isSite ? 'site' : 'app'} back` : state.focus && streamId === running.id ? `Editing ${state.focus.page.title}…` : running.status === 'QUEUED' ? 'Starting' : (streamId === running.id && state.activity) || 'Reading your request'
    : null;
  const preview = (
    <div className="h-full min-h-0 bg-muted/40 p-2 sm:p-3">
      <DeviceFrame
        base={webUrl}
        path={src}
        device={device}
        awake={p.preview.awake}
        title={p.name}
        waking={wake.isPending}
        onWake={() => wake.mutate()}
        reloadKey={reloadKey}
        updating={updating}
        onFrame={bridge.setFrame}
        onLoad={bridge.onLoad}
        overlay={
          <>
            {flash > 0 && (
              <div key={flash} className="studio-updated pointer-events-none absolute inset-0 z-10 rounded-[inherit]">
                <span className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2.5 py-0.5 text-[0.75rem] text-primary-foreground shadow-[var(--shadow-lift)]">Updated</span>
              </div>
            )}
            {compare && <Compare shots={compare} onClose={() => setCompare(null)} />}
          </>
        }
      />
    </div>
  );
  const chat = (
    <Chat
      slug={slug}
      jobs={jobs ?? []}
      live={live}
      here={herePage ? { title: herePage.title, path: here.split('#')[0] } : null}
      onOpen={(to) => { open(to); if (!wide) setView('preview'); }}
      onCompare={(shots) => { setCompare(shots); if (!wide) setView('preview'); }}
      suggestions={isSite ? SITE_SUGGESTIONS : undefined}
      attach={isSite ? attachImage : undefined}
    />
  );

  return (
    <NounContext.Provider value={isSite ? 'site' : 'app'}>
    <div className="flex h-dvh flex-col bg-background">
      <WorkspaceTopBar
        slug={slug}
        project={p}
        jobs={jobs ?? []}
        pages={pages}
        here={here}
        onGo={open}
        device={device}
        onDevice={changeDevice}
        onReload={reload}
        follow={follow}
        onFollow={setFollow}
        chatOpen={chatOpen}
        onChat={toggleChat}
        onWake={() => wake.mutate()}
        waking={wake.isPending}
        view={wide ? null : view}
        onView={setView}
        extra={isSite ? <Inbox slug={slug} /> : undefined}
      />
      {wide ? (
        <ResizablePanelGroup orientation="horizontal" id="studio-workspace" defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged} className="min-h-0 flex-1">
          <ResizablePanel id="preview" minSize="35%" className="h-full">{preview}</ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel
            id="chat"
            panelRef={chatPanel}
            collapsible
            collapsedSize={0}
            defaultSize="30%"
            minSize="340px"
            maxSize="45%"
            onResize={(size) => setChatOpen(size.inPixels > 0)}
            className="h-full"
          >
            {chat}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <div className="min-h-0 flex-1">{view === 'chat' ? chat : preview}</div>
      )}
    </div>
    </NounContext.Provider>
  );
}
