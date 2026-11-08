'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Composer } from '@/components/kiln/composer';
import { YouMsg } from '@/components/kiln/msg';
import { Notice } from '@/components/kiln/notice';
import { Split } from '@/components/kiln/split';
import { Gone, StateButton } from '@/components/studio/states/states';
import { IMAGE_TYPES, useAttachments, type Taken } from '@/components/studio/thread/attachments';
import { BuildContext, BuildThread, useBuildHost } from '@/components/studio/thread/build';
import { ChangeContext, ChangeThread, useChangeHost } from '@/components/studio/thread/change';
import { Interview, InterviewContext, useInterviewHost } from '@/components/studio/thread/interview';
import { PlanContext, PlanThread, usePlanHost } from '@/components/studio/thread/plan';
import { Thread } from '@/components/studio/thread/thread';
import { useCinder, type CinderApi } from '@/hooks/use-cinder';
import { useKeptWords } from '@/lib/use-kept-words';
import { minInside } from '@/hooks/use-split';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { isWorking, useProject } from '@/lib/studio/api';
import { useDetail, useDetailShortcut, type Detail } from '@/lib/studio/detail';
import { loadFailed, staleFailed, whyFailed } from '@/lib/studio/failure';
import { composerMode, defaultView, viewLabel, viewLocks, VIEWS, type ComposerMode, type View } from '@/lib/studio/views';
import { CommandMenu } from './command-menu';
import { PhoneTabs, type Tab } from './phone-tabs';
import { TopBar } from './top-bar';
import { UsageSheet } from './usage-sheet';
import { RestoreDialog } from './versions';
import './frame.css';

type Workspace = {
  slug: string;
  project: Project | undefined;
  view: View;
  setView: (v: View) => void;
  detail: Detail;
  setDetail: (d: Detail) => void;
  swapped: boolean;
  toggleSwap: () => void;
  /** `?sheet=`: a sheet over the workspace (usage). */
  sheet: string | null;
  setSheet: (s: string | null) => void;
  /** The page's live Cinder (the frame's): views send it to work on what they make. */
  cinder: CinderApi | null;
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const w = useContext(Ctx);
  if (!w) throw new Error('useWorkspace is for components inside <WorkspaceFrame>');
  return w;
}

/** Each view's panel, loaded the first time it is shown. */
const PANELS: Record<View, ComponentType<{ slug: string; view: View }>> = {
  brief: dynamic(() => import('../views/brief-view')),
  plan: dynamic(() => import('../views/plan-view')),
  build: dynamic(() => import('../views/build-view')),
  app: dynamic(() => import('../views/app-view')),
};

const SWAP_KEY = 'studio-swapped';
const CINDER_HOME = '.k-composer, .s-body > .k-rail .k-rail__foot';
const PLACEHOLDER: Record<ComposerMode, string> = {
  answer: 'Or answer in your own words',
  'edit-plan': 'Ask for a change to the plan',
  stop: 'Tell me what to change while I work',
  change: 'Tell me what to change',
  fix: 'Tell me what to change',
  wake: 'Tell me what to change',
  none: '',
};

const moodOf = (p: Project) =>
  isWorking(p) ? 'working'
  : p.status === 'FAILED' || p.status === 'SPEC_FAILED' ? 'help'
  : p.status === 'STOPPED' || p.status === 'ARCHIVED' ? 'asleep'
  : p.status === 'DRAFTING' ? 'listening'
  : 'idle';

/**
 * The workspace (spec §11.3): the top bar over the conversation and the panel, one split between them. The frame stays
 * mounted while the view changes: `?view=` is replaced in place. The view is `?view=` when it is open, else the status's
 * default, so with no view chosen it follows the status as it changes (the status-change rule); a chosen view stays.
 */
export function WorkspaceFrame({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const projectRead = useProject(slug);
  const { data: p, error } = projectRead;
  const gone = !!error && whyFailed(error) === 'gone';   // no such project: it was never here, or it was deleted while it was open
  const search = useSearchParams();
  const router = useRouter();
  const [detail, setDetail] = useDetail();
  const [swapped, setSwapped] = useState(() => { try { return localStorage.getItem(SWAP_KEY) === '1'; } catch { return false; } });
  const [cmdk, setCmdk] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const words = useKeptWords(`studio.words.${slug}`, search.get('ask') ?? undefined);   // the composer's text, kept as it is typed: `?ask=` brings a sentence to send
  const { text: draft, set: setDraft } = words;
  const flip = useRef<[Element, DOMRect][] | null>(null);
  const cinder = useCinder(CINDER_HOME);
  const giveBack = useCallback((text: string) => setDraft((d) => (d.trim() ? `${d}\n${text}` : text)), [setDraft]);   // words handed back never replace new ones
  const interview = useInterviewHost(slug, p, giveBack);
  const replace = useCallback((set: Record<string, string | null>) => {
    const q = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(set)) { if (v === null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.replace(`/p/${slug}${s ? `?${s}` : ''}`, { scroll: false });
  }, [router, search, slug]);
  const setView = useCallback((v: View) => replace({ view: v }), [replace]);
  const setSheet = useCallback((s: string | null) => replace({ sheet: s }), [replace]);
  const plan = usePlanHost(slug, p, giveBack);
  const build = useBuildHost(slug, p, giveBack, plan.map);
  const site = p?.kind === 'SITE';
  const attach = useAttachments(slug, p?.kind);   // the images ride with the next message: a website's, and an app's change
  const [held, setHeld] = useState<{ key: number; text: string }[]>([]);   // words waiting for an image that is being added
  const heldKey = useRef(0);
  useEffect(() => {   // words the person typed are not lost with the page: it asks first
    if (!held.length) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [held.length]);
  const change = useChangeHost(slug, p, giveBack, attach.adopt, setView, cinder);
  useDetailShortcut();

  const asked = VIEWS.find((v) => v === search.get('view')) ?? null;
  // the first build ends on Build (the pages light, Open the app): a build that turns live while you watch it keeps its view
  const [kept, setKept] = useState<{ status?: ProjectStatus; build: boolean }>({ status: p?.status, build: false });
  if (p?.status !== kept.status) setKept({ status: p?.status, build: kept.build || (kept.status === 'BUILDING' && p?.status === 'LIVE' && !asked) });
  const view: View = !p ? asked ?? 'brief' : asked && !viewLocks(p)[asked] ? asked : kept.build && p.status === 'LIVE' ? 'build' : defaultView(p);
  // a live app's Plan view changes the plan: a change that needs new data is made there (spec §5.3, the card's Open the plan)
  const mode: ComposerMode = !p ? 'none' : view === 'plan' && composerMode(p) === 'change' ? 'edit-plan' : composerMode(p);
  // the images attached go with a message sent in these modes (a website's with any message; an app's only with a change), wherever it is sent from
  const asking = mode === 'change' || mode === 'wake';
  const takes = asking || (site && mode === 'answer');   // chips are taken only where a message can carry them: they are not drained by words that are queued or sent to the plan
  const label = viewLabel(p ?? { kind: 'APP' }, view);
  const mood = p ? moodOf(p) : null;

  // swap sides: measure where the panes are, swap, then slide them from there (FLIP), unless motion is reduced
  const toggleSwap = useCallback(() => {
    const body = document.querySelector('.s-body');
    flip.current = body ? [...body.children].filter((k) => k.matches('.s-convo, .s-panel, .k-rail') && k.getClientRects().length).map((k) => [k, k.getBoundingClientRect()]) : null;
    setSwapped((s) => !s);
  }, []);
  useLayoutEffect(() => {
    const first = flip.current;
    flip.current = null;
    if (!first || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [k, r] of first) {
      const last = k.getBoundingClientRect();
      k.animate([{ transform: `translateX(${r.left - last.left}px)` }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.77,0,.175,1)' });
    }
  }, [swapped]);
  useEffect(() => { try { if (swapped) localStorage.setItem(SWAP_KEY, '1'); else localStorage.removeItem(SWAP_KEY); } catch {} }, [swapped]);

  // ⌘\ swaps, ⌘K opens the command menu (⇧⌘T is useDetailShortcut)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.key === '\\') { e.preventDefault(); toggleSwap(); }
      else if (!e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdk((o) => !o); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [toggleSwap]);

  // Cinder's mood tells the truth about the project; the views send it to work on what they make
  useEffect(() => { if (cinder && mood) cinder.mood(mood); }, [cinder, mood]);

  // what the panel and the thread show changes with the project, the view or the plan, not with each word typed
  const sheet = search.get('sheet');
  const ws = useMemo<Workspace>(() => ({ slug, project: p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, cinder }),
    [slug, p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, cinder]);
  const Panel = PANELS[view];
  const panel = useMemo(() => <Panel slug={slug} view={view} />, [Panel, slug, view]);
  const planThread = useMemo(() => <PlanThread project={p} setView={setView} />, [p, setView]);
  const buildThread = useMemo(() => <BuildThread project={p} setView={setView} />, [p, setView]);
  const changeThread = useMemo(() => <ChangeThread project={p} />, [p]);

  // drafting, words go to the interview; with a plan, they change it (while Studio plans, once it is done); while it builds,
  // they wait to change the running app (a build that needs help is fixed first); a live app is changed (a sleeping one wakes
  // first); while a change is made, they stay in the composer for the next one. They come back if Studio couldn't take them
  const planning = p?.status === 'SPECCING' || p?.status === 'READY';
  const building = p?.status === 'BUILDING';
  const dispatch = (text: string, taken: Taken | null) => {
    const back = (ok: boolean) => { if (ok) words.finish(); else setDraft((d) => d || text); };   // the words stay kept until it is known they went
    if (mode === 'answer') { words.begin(); void interview.ask(text.trim()).then(back); }
    else if (mode === 'edit-plan' || (mode === 'fix' && p?.status === 'SPEC_FAILED')) { words.begin(); void plan.edit(text.trim()).then(back); }
    else if (mode === 'fix' && p?.status === 'FAILED') { words.begin(); words.finish(); build.queue(text.trim()); build.fix(); }   // the change waits for the app; the fix goes now
    else if (mode === 'stop' && planning) { words.begin(); words.finish(); plan.queue(text.trim()); }
    else if (mode === 'stop' && building) { words.begin(); words.finish(); build.queue(text.trim()); }
    else if (mode === 'change' || mode === 'wake') {
      words.begin();
      // an app's change names the images that go with it; a website's reads them all. A change that could not be started gives its chips back
      void change.request(text.trim(), site ? [] : taken?.images ?? []).then((out) => { back(out === 'sent'); if (taken && out !== 'sent') void attach.restore(taken, out === 'gone'); });
    }
  };
  // words that refer to an image go after it has been added (its chip says so); until then they show in the thread, and if the image
  // did not go they come back to the composer with its chip and Try again, never sent without it. A website's images go with any message;
  // an app's only with a change
  const send = (text: string) => {
    const go = () => dispatch(text, takes ? attach.take() : null);
    if (!(takes && attach.busy)) { go(); return; }
    const key = ++heldKey.current;
    words.begin();
    setHeld((h) => [...h, { key, text }]);
    void attach.settled().then((ok) => {
      setHeld((h) => h.filter((x) => x.key !== key));
      if (ok) go(); else giveBack(text);
    });
  };
  const stop = () => { if (planning) plan.stop(); else if (building) build.stop(); else if (p?.changing) change.stop(); };
  // in the App view the page on screen goes with what is said, as a chip that can be removed
  const here = view === 'app' && (mode === 'change' || mode === 'wake') && change.chip ? change.here : null;
  const chip = here ? { text: here.title, tech: here.path, tip: 'The page you’re on', removeLabel: 'Remove the page', onRemove: () => change.setChip(false) } : undefined;
  // an approval waits in the thread: the brief when it is ready (interview-brief.js), the plan when it has passed
  const approving = (p?.status === 'SPEC_READY' && !!plan.newest?.run.outcome?.ok && !plan.newest.job.approvedAt) || (p?.status === 'DRAFTING' && p.briefReady);
  // a website's images are added where the person talks about the site: the Brief's interview, and the Site's changes (live.html,
  // asleep.html); an app's only where they ask for a change to the running app (the App view: live.html, asleep.html); never while Studio
  // plans or builds, and not on the Plan's changes
  const offersImages = site ? asking || mode === 'answer' : asking && view === 'app';
  const shownTab: Tab = tab ?? (mode === 'answer' || mode === 'fix' ? 'chat' : 'panel');
  // no project to work on: it could not be read, or it is not there (deleted while it was open too). The top bar stays, so the person can go elsewhere. While it loads the frame
  // is drawn as it will be (the composer and the panes in their places, each pane waiting in its own words), so nothing moves when the project arrives
  const blocked = (!p && !!error) || gone;
  const why = error ? whyFailed(error) : null;
  const projectState = !blocked ? null : (
    <Gone
      sentence={why === 'gone' ? 'This project isn’t here.' : why === 'forbidden' ? 'You don’t have access to this project.' : loadFailed(error, 'This project')}
      tech={error instanceof Error ? error.message : undefined}
    >
      {why !== 'gone' && why !== 'forbidden' && <StateButton primary busy={projectRead.isFetching} onClick={() => void qc.invalidateQueries({ queryKey: ['studio'] })}>Try again</StateButton>}   {/* everything that failed with it is read again, not only the project */}
      <StateButton primary={why === 'gone' || why === 'forbidden'} onClick={() => router.push('/')}>All projects</StateButton>
    </Gone>
  );
  return (
    <Ctx.Provider value={ws}><InterviewContext.Provider value={interview}><PlanContext.Provider value={plan}><BuildContext.Provider value={build}><ChangeContext.Provider value={change}>
      <div className="s-app">
        <TopBar onSearch={() => setCmdk(true)} />
        {projectState ?? <>
        <Split
          className="s-body"
          data-tab={shownTab}
          opts={{
            key: 'chat', label: 'Resize the conversation', kind: 'gap', def: 'var(--chat-width)', swapped,
            // the conversation keeps its width across every view; the panel keeps room for a split inside it
            min: { a: 320, b: () => minInside(document.querySelector('.s-body > .s-panel'), 400) },
            fold: { a: { icon: 'chat-circle', label: 'Conversation', foot: true } },
          }}
          a={{
            className: 's-convo', label: 'Conversation', children: <>
              <Thread><Interview project={p} setView={setView} />{planThread}{buildThread}{changeThread}{held.map((h) => <YouMsg key={h.key} text={h.text} />)}</Thread>
              <div className="s-composer" data-cinder-scope>
                <Composer mode={mode} value={draft} onChange={setDraft} onSend={send} onStop={stop} chip={chip} images={takes ? attach.chips : undefined} attach={offersImages ? { accept: IMAGE_TYPES, onFiles: attach.add } : undefined} choices={interview.open?.options.length} approve={approving} placeholder={mode === 'answer' && !interview.open ? PLACEHOLDER.change : PLACEHOLDER[mode]} />
              </div>
            </>,
          }}
          b={{ className: 's-panel', label, children: panel }}
        />
        <PhoneTabs tab={shownTab} onTab={setTab} panel={label} />
        {error && p && !gone && (
          <div className="s-over">
            <Notice kind="warning" action={{ label: 'Try again', onClick: () => void projectRead.refetch(), busy: projectRead.isFetching }}>{staleFailed(error, 'This project')}</Notice>
          </div>
        )}
        </>}
      </div>
      <CommandMenu open={cmdk} onClose={() => setCmdk(false)} />
      {sheet === 'usage' && <UsageSheet onClose={() => setSheet(null)} />}
      <RestoreDialog />
    </ChangeContext.Provider></BuildContext.Provider></PlanContext.Provider></InterviewContext.Provider></Ctx.Provider>
  );
}
