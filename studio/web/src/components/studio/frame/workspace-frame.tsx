'use client';

import { CinderSays } from '@/components/studio/cinder-says';
import { seen } from '@/components/studio/home/since';
import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { TARGET_LABEL_CAP, TARGET_TEXT_CAP, type Note, type Target } from 'studio-shared';
import { Composer } from '@/components/kiln/composer';
import { YouMsg } from '@/components/kiln/msg';
import { Notice, NoticeSlot } from '@/components/kiln/notice';
import { Split } from '@/components/kiln/split';
import { OFFLINE_SENTENCE, useOnline } from '@/components/studio/states/connection';
import { Gone, StaleNotice, StateButton, Waiting } from '@/components/studio/states/states';
import { IMAGE_TYPES, useAttachments, type Taken } from '@/components/studio/thread/attachments';
import { approveHold, planMode } from '@/components/studio/thread/batch-host';
import { BuildContext, BuildThread, useBuildHost } from '@/components/studio/thread/build';
import { ChangeContext, ChangeThread, useChangeHost } from '@/components/studio/thread/change';
import { Interview, InterviewContext, useInterviewHost } from '@/components/studio/thread/interview';
import { PlanContext, PlanThread, usePlanHost } from '@/components/studio/thread/plan';
import { ThreadHead } from '@/components/studio/thread/head';
import { Thread } from '@/components/studio/thread/thread';
import { useCinder, type CinderApi } from '@/hooks/use-cinder';
import { useKeptWords } from '@/lib/use-kept-words';
import { minInside, splitOf, useSplits } from '@/hooks/use-split';
import type { Job, Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { isWorking, keys, useJobs, useProject } from '@/lib/studio/api';
import { lookAgainOf } from '@/lib/studio/brief-prep';
import { useDetail, useDetailShortcut, type Detail } from '@/lib/studio/detail';
import { loadFailed, staleFailed, whyFailed } from '@/lib/studio/failure';
import { NO_READ } from '@/lib/studio/reads';
import { askedView, composerMode, defaultView, PLAN_GAP, shown, viewLabel, viewLocks, type ComposerMode, type View } from '@/lib/studio/views';
import { CommandMenu } from './command-menu';
import { PhoneTabs, type Tab } from './phone-tabs';
import { NotePopover } from '../workspace/note-popover';
import { PointingHint } from '../workspace/pointing-hint';
import type { AppSurface } from '../workspace/point-app';
import { useFollowWork } from '../workspace/follow-work';
import { usePointing } from '../workspace/use-pointing';
import { TopBar } from './top-bar';
import { UsageSheet } from './usage-sheet';
import { RestoreDialog } from './versions';
import './frame.css';

/** The page of the plan that is zoomed into on the Build view (views/plan-page-zoom.tsx; `id`: its node), and the part or step of it that was pressed. */
type About = { id: string; title: string; sec?: string; part?: string };
/** The page or part the words are about, as the piece it is on the map: what is sent when nothing else was pointed at. */
const aboutTarget = (a: About): Target => ({
  surface: 'studio',
  piece: a.sec ? `sec:${a.id}/${a.sec}` : `node:${a.id}`,
  label: (a.sec && a.part ? `${a.title} › ${a.part}` : a.title).slice(0, TARGET_LABEL_CAP),
  text: (a.sec && a.part ? a.part : a.title).slice(0, TARGET_TEXT_CAP),
});
type Workspace = {
  slug: string;
  project: Project | undefined;
  view: View;
  setView: (v: View) => void;
  detail: Detail;
  setDetail: (d: Detail) => void;
  swapped: boolean;
  toggleSwap: () => void;
  /** `?sheet=`: a sheet over the workspace (`usage`), or an app's brief in its drawer over the Brief view's canvas (`brief`, views/brief-drawer.tsx). */
  sheet: string | null;
  setSheet: (s: string | null) => void;
  /**
   * The brief, to read: an app's on the Brief view with its drawer open (`?view=brief&sheet=brief`, one change of the address, so two calls in a moment cannot
   * undo each other), a website's on the Brief view (its brief is beside its map). On a phone the panel's tab comes forward. Every "show me the brief" (the
   * thread's rows and chips, the approval card's Open, ⌘K) calls it, never `setView('brief')`.
   */
  openBrief: () => void;
  /** The page's live Cinder (the frame's): views send it to work on what they make. */
  cinder: CinderApi | null;
  /** The page of the plan that is zoomed into on the map: what is said next is about it (the composer's chip). */
  setAbout: (page: About | null) => void;
  /** The cursor goes to the composer (a part of the zoomed page was pressed: what is typed next is about it). */
  focusComposer: () => void;
  /** Words sent as the person's own, as the composer sends them (a change the zoomed page offers, pressed). */
  say: (text: string) => void;
  /** Starts pointing at a piece of the screen (the composer's Point button, `.`); null while the composer is off. */
  startPointing: (() => void) | null;
  /** The App view gives the pointer the framed app to point into (and takes it back when it closes). */
  pointApp: (app: AppSurface | null) => void;
  /** The conversation's dock, between the thread and the composer: an app's round of questions is drawn there, always in view while it waits (null until it is laid out). */
  dock: HTMLElement | null;
  /**
   * An app's way into its build, once Approve has been answered (the canvas head's Approve and build and ⌘↵, ⌘K, an old plan's card): the Build view at once (the
   * project and the jobs as the approval left them, seeded, so nothing waits for them to be read again), and the stage takes the screen: once the view is
   * drawn the conversation slides away and the canvas widens to the whole width (folded for this visit, never saved); a phone shows the panel's tab.
   * `job`: the job the approval made; `project`: what it changed of the project.
   */
  enterBuild: (after?: { job?: Job; project?: Partial<Project> }) => void;
  /**
   * The conversation beside the panel: `hidden` while it is folded away (on a phone: while the panel's tab is shown); `show` and `hide` for this visit only
   * (never saved: the Build stage's "Show chat"). Leaving the Build view gives back a conversation the stage folded.
   */
  chat: { hidden: boolean; show: () => void; hide: () => void };
  /** Stop, as the composer's: the plan and the build of this turn, else a change being made; null while nothing can be stopped. */
  stop: (() => void) | null;
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const w = useContext(Ctx);
  if (!w) throw new Error('useWorkspace is for components inside <WorkspaceFrame>');
  return w;
}

type PanelProps = { slug: string; view: View };
/**
 * A view's panel whose code can be loaded before it is first shown (`preload`). Loaded by then, it is drawn as itself and never waits under the frame's Suspense
 * (React's lazy waits a turn even for code that is there); else it is loaded as it is shown, as every view's is.
 */
function preloadable(load: () => Promise<{ default: ComponentType<PanelProps> }>) {
  let got: ComponentType<PanelProps> | null = null;
  let loading: Promise<unknown> | null = null;
  const Lazy = lazy(load);
  function Panel(props: PanelProps) {
    const [Shown] = useState<ComponentType<PanelProps>>(() => got ?? Lazy);   // one or the other for the panel's life: a swap would make it again
    return <Shown {...props} />;
  }
  const preload = () => { loading ??= load().then((m) => { got = m.default; }, () => { loading = null; }); };
  return Object.assign(Panel, { preload });
}
/** The Build view: loaded once an app's brief can be approved, so Approve opens it at once (never "Loading the build"). */
const BUILD_PANEL = preloadable(() => import('../views/build-view'));
/** Each view's panel, loaded the first time it is shown (the frame draws it inside its own Suspense: a view's code loading must never hide the frame). */
const PANELS: Record<View, ComponentType<PanelProps>> = {
  brief: dynamic(() => import('../views/brief-view')),
  build: BUILD_PANEL,
  app: dynamic(() => import('../views/app-view')),
};
/** The width from which the conversation and the panel are two columns (hooks/use-split.ts `DESK`): below it they are two tabs. */
const DESK = '(min-width: 761px)';
const onDeskChange = (cb: () => void) => { const mq = matchMedia(DESK); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); };
const useDesk = () => useSyncExternalStore(onDeskChange, () => matchMedia(DESK).matches, () => true);

const SWAP_KEY = 'studio-swapped';
/** Cinder's home: the composer; while an app's round is docked over it, the question box's top edge (the first of these in the page's order), so it never sits on the box's buttons. */
const CINDER_HOME = '.s-dock > .k-batch, .k-composer, .s-body > .k-rail .k-rail__foot';
/** The narrowest an app's Brief panel is dragged to: its brief's drawer at its narrowest (320), a frame of canvas as wide beside it (brief-canvas.tsx `ROOM`), and the camera's margins. */
const BRIEF_PANEL = 320 + 320 + 64;
/** Kiln's `--chat-width` (kiln.css): the conversation's width until it is dragged. */
const CHAT_WIDTH = 420;
/**
 * The frame's body as last laid out: its width less its padding, measured as it changes (a ResizeObserver, in WorkspaceFrame). The panel's floor is asked for
 * while the split renders, on every word typed, where reading the layout would force it.
 */
const bodyRoom = { inner: 0 };
/** The conversation's width as the person left it: hooks/use-split.ts keeps each split's in `studio-pane-<key>` (none until it is dragged). */
function chatKept(): number | null {
  try { const w: unknown = JSON.parse(localStorage.getItem('studio-pane-chat') ?? 'null')?.w; return typeof w === 'number' ? w : null; } catch { return null; }
}
/**
 * The room the panel keeps (the outer split's `min.b`): a split inside it needs room for its own two panes (`minInside`), an app's Brief view (`brief`)
 * `BRIEF_PANEL`, else 400. The Brief panel's floor only stops a drag: it never asks for more than the body leaves beside the conversation at the width the
 * person gave it (or at its default, when that is wider), so the panes are drawn as they are on every other view, and a narrow window does not fold the
 * conversation. Nothing here reads the layout.
 */
function panelRoom(brief: boolean): number {
  const panel = document.querySelector('.s-body > .s-panel');
  if (!brief || !bodyRoom.inner) return minInside(panel, 400);
  const beside = bodyRoom.inner - 8 - Math.max(CHAT_WIDTH, chatKept() ?? 0);   // (the 8 px edge between the panes)
  return minInside(panel, Math.max(400, Math.min(BRIEF_PANEL, beside)));
}
/** The placeholder while a question that is answered in words is open: the composer is the control. */
const WORDS_HERE = 'Write it here';
/** The placeholder while Studio reads (an answer, or the idea before its first question): what is written now is read with the question that comes next. */
const READS_NEXT = 'Add more. Studio reads it next';
const PLACEHOLDER: Record<ComposerMode, string> = {
  answer: 'Or answer in your own words',
  'edit-plan': 'Ask for a change to the plan',
  stop: 'Tell me what to change while I work',
  change: 'Tell me what to change',
  fix: 'Tell me what to change',
  wake: 'Tell me what to change',
  none: '',
};

/** `reading`: the interview host says Studio is reading an answer or writing the opening question (`useInterviewHost`), the one place that does. */
const moodOf = (p: Project, reading: boolean) =>
  isWorking(p) ? 'working'
  : p.status === 'FAILED' || p.status === 'SPEC_FAILED' ? 'help'
  : p.status === 'STOPPED' || p.status === 'ARCHIVED' ? 'asleep'
  : p.status === 'DRAFTING' ? (reading ? 'working' : 'listening')   // while it reads an answer, or writes the opening question, it is at work
  : 'idle';

/**
 * The workspace (spec §11.3): the top bar over the conversation and the panel, one split between them. The frame stays
 * mounted while the view changes: `?view=` is replaced in place. The view is `?view=` when it is open, else the status's
 * default, so with no view chosen it follows the status as it changes (the status-change rule); a chosen view stays.
 */
export function WorkspaceFrame({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const online = useOnline();
  const projectRead = useProject(slug);
  const { data: read, error } = projectRead;
  // a plan that has just passed reads as being built until its gap is over (views.ts `shown`): its end is the project's to say, else the jobs'
  // (a job the list still has running is the gap itself), and the screen is drawn again when the gap ends
  const { data: jobsNow } = useJobs(slug, read?.status === 'SPEC_READY' || (read?.status === 'DRAFTING' && !!read.briefReady));
  const lastPlan = jobsNow?.filter((j) => j.kind === 'SPEC').sort((a, b) => b.number - a.number)[0];
  const ended = read?.spec?.endedAt ?? (lastPlan && (lastPlan.endedAt ?? (lastPlan.status === 'RUNNING' ? new Date(projectRead.dataUpdatedAt).toISOString() : undefined)));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (read?.status !== 'SPEC_READY' || !ended) return;
    const left = PLAN_GAP - (Date.now() - Date.parse(ended));
    if (left <= 0) { setNow(Date.now()); return; }
    const t = window.setTimeout(() => setNow(Date.now()), left + 50);
    return () => clearTimeout(t);
  }, [read?.status, ended]);
  const p = useMemo(() => read && shown(read, now, ended), [read, now, ended]);
  const why = error ? whyFailed(error) : null;
  useEffect(() => { if (read) seen(read); }, [read]);   // Home's "Since you were here" compares each project with how it was when it was last open: this is the one place that says so
  // no such project (it was never here, or it was deleted while it was open), or a project that has since been closed to the person: a project that was open is no longer one
  const lost = why === 'gone' || (!!p && why === 'forbidden');
  const blocked = (!p && !!error) || lost;   // no project to work on: the frame says so in place of its panes
  const search = useSearchParams();
  const router = useRouter();
  const [detail, setDetail] = useDetail();
  const [swapped, setSwapped] = useState(() => { try { return localStorage.getItem(SWAP_KEY) === '1'; } catch { return false; } });
  const [cmdk, setCmdk] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [about, setAbout] = useState<About | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const focusComposer = useCallback(() => composer.current?.focus({ preventScroll: true }), []);
  const sending = useRef<(text: string) => void>(() => {});
  const say = useCallback((text: string) => sending.current(text), []);
  const stopping = useRef<() => void>(() => {});   // the composer's Stop, as the frame makes it (below), for the Build view's head
  const words = useKeptWords(slug, search.get('ask') ?? undefined);   // the composer's text, kept as it is typed (and what is on its way, and what waits for a stage): `?ask=` brings a sentence to send
  const { text: draft, set: setDraft } = words;
  const flip = useRef<[Element, DOMRect][] | null>(null);
  const slid = useRef(0);   // the timer that hands the panes' transitions back after a swap
  const cinder = useCinder(CINDER_HOME);
  const giveTarget = useRef<(t?: Target, notes?: Note[]) => void>(() => {});   // what they pointed at, and the notes they wrote (`pointing.restore`, made below)
  const { restore: restoreWords } = words;
  const giveBack = useCallback((text: string, target?: Target, notes?: Note[]) => { if (text) restoreWords(text); if (target || notes?.length) giveTarget.current(target, notes); }, [restoreWords]);   // words handed back go in front of what has been typed since: they never replace it; what they pointed at comes back with them, and every note
  const interview = useInterviewHost(slug, p, giveBack);
  // a question that is answered in words is open (the id of it): the composer wears the room's heat (`data-ask`) and takes the cursor when it arrives, never from another field being typed in
  const open = interview.open, wordsAsked = open?.control?.kind === 'words' ? open.id : null;
  const wordsSeen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const before = wordsSeen.current;
    wordsSeen.current = wordsAsked;
    if (!wordsAsked || before === undefined || before === wordsAsked) return;   // the first look at the page is not a question that arrived
    const at = document.activeElement;
    if (!at || at === document.body || at === composer.current || !at.closest('input, textarea, select, [contenteditable]')) focusComposer();
  }, [wordsAsked, focusComposer]);
  const replace = useCallback((set: Record<string, string | null>) => {
    const q = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(set)) { if (v === null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.replace(`/p/${slug}${s ? `?${s}` : ''}`, { scroll: false });
  }, [router, search, slug]);
  // `?ask=` is used once, by the first mount: it is out of the URL then, so a reload or a sign-in return does not bring the sentence a second time (replace: no history entry)
  const asked0 = useRef(search.has('ask'));
  useEffect(() => { if (asked0.current) { asked0.current = false; replace({ ask: null }); } }, [replace]);
  // a build pinned by `?job=`, or a build being watched again (`?watch=`), is for the view it was opened on: another view starts clean. The brief's drawer is the
  // Brief view's: leaving the view closes it (the address says what is on screen; another sheet, Usage, is left as it is)
  const setView = useCallback((v: View) => replace({ view: v, job: null, watch: null, speed: null, from: null, ...(v !== 'brief' && search.get('sheet') === 'brief' ? { sheet: null } : {}) }), [replace, search]);
  // the brief's drawer closing (or giving way to another sheet) keeps the Brief view: a link that named only the drawer (`?sheet=brief`, which alone means the
  // Brief view) is given the view in the same change of the address, so the view never changes under the person to the one the project's status would choose
  const setSheet = useCallback((s: string | null) => replace({ sheet: s, ...(s !== 'brief' && search.get('sheet') === 'brief' && !askedView(search.get('view')) ? { view: 'brief' } : {}) }), [replace, search]);
  const toBuild = useRef<(text: string, target?: Target) => void>(() => {});   // words that waited for a plan that went on to build by itself wait for the app instead
  const onward = useCallback((text: string, target?: Target) => toBuild.current(text, target), []);
  const plan = usePlanHost(slug, p, giveBack, onward);
  const build = useBuildHost(slug, p, giveBack, plan.map);
  useLayoutEffect(() => { toBuild.current = build.queue; });
  const site = p?.kind === 'SITE';
  // the Brief is a drawer over the canvas in plan mode (an app's, a website's from the interview); a website read from its address keeps its Brief beside its map
  const drawer = planMode(p);
  const openBrief = useCallback(() => {
    replace({ view: 'brief', job: null, watch: null, speed: null, from: null, ...(drawer ? { sheet: 'brief' } : {}) });
    setTab('panel');   // (a phone: the panel's tab; nothing on a desk)
  }, [replace, drawer]);
  // the Build stage (`enterBuild`): what the approval changed is put in the cache, so the Build view opens on the approved project at once (its lock, and the
  // Brief, never show for the round trip a read would take), and the view changes; the conversation is folded once the Build view is drawn (below)
  const [staging, setStaging] = useState(0);
  const stagedAt = useRef(0);   // (when Approve asked for the stage: one asked a while ago, its view left before it was drawn, is not made later)
  const enterBuild = useCallback((after?: { job?: Job; project?: Partial<Project> }) => {
    const job = after?.job, seed = after?.project;
    if (job) qc.setQueryData<Job[]>(keys.jobs(slug), (old) => [job, ...(old ?? []).filter((j) => j.id !== job.id)]);
    if (seed) qc.setQueryData<Project>(keys.project(slug), (x) => (x ? { ...x, ...seed } : x));
    setTab('panel');   // (a phone: the panel's tab; nothing on a desk)
    setView('build');
    stagedAt.current = Date.now();
    setStaging((n) => n + 1);
  }, [qc, slug, setView]);
  const buildable = planMode(p) && p?.status === 'DRAFTING' && !!p.briefReady;
  useEffect(() => {   // the Build view's code, while the brief waits for Approve (when the page is idle): Approve opens it with nothing to load
    if (!buildable) return;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 600));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const id = idle(() => BUILD_PANEL.preload());
    return () => cancel(id);
  }, [buildable]);
  const attach = useAttachments(slug, p?.kind);   // the images ride with the next message: a website's, and an app's change
  const [held, setHeld] = useState<{ key: number; text: string }[]>([]);   // words waiting for an image that is being added
  const heldKey = useRef(0);
  useEffect(() => {   // words the person typed are not lost with the page: it asks first
    if (!held.length) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [held.length]);
  const planEdit = useRef(plan.edit);
  useLayoutEffect(() => { planEdit.current = plan.edit; });
  const editPlan = useCallback((text: string) => planEdit.current(text), []);
  const change = useChangeHost(slug, p, giveBack, attach.adopt, setView, cinder, editPlan);
  useDetailShortcut();

  const asked = askedView(search.get('view')) ?? (search.get('sheet') === 'brief' ? 'brief' : null);   // `?sheet=brief` alone is a whole link: the brief, open to read
  // the first build ends on Build (the pages light, Open the app): a build that turns live while you watch it keeps its view
  const [kept, setKept] = useState<{ status?: ProjectStatus; build: boolean }>({ status: p?.status, build: false });
  if (p?.status !== kept.status) setKept({ status: p?.status, build: kept.build || (kept.status === 'BUILDING' && p?.status === 'LIVE' && !asked) });
  const view: View = !p ? asked ?? 'brief' : asked && !viewLocks(p)[asked] ? asked : kept.build && p.status === 'LIVE' ? 'build' : defaultView(p);
  // a page of the plan zoomed into on Build is what the words change: a live app's plan, about that page (a change to the running app is asked anywhere else)
  const mode: ComposerMode = !p ? 'none' : view === 'build' && about && composerMode(p) === 'change' ? 'edit-plan' : composerMode(p);
  // the images attached go with a message sent in these modes (a website's with any message; an app's only with a change), wherever it is sent from
  const asking = mode === 'change' || mode === 'wake';
  const takes = asking || (site && mode === 'answer');   // chips are taken only where a message can carry them: they are not drained by words that are queued or sent to the plan
  const label = viewLabel(p ?? { kind: 'APP' }, view);
  const mood = p ? moodOf(p, interview.reading) : null;
  const pointing = usePointing({ on: mode !== 'none', cinder, mood, focus: focusComposer, tab, setTab, slug, send: mode === 'change' || mode === 'wake' ? () => sending.current(draft) : undefined });
  useLayoutEffect(() => { giveTarget.current = pointing.restore; });
  // a part of the app that was pointed at stays outlined while its change is made, and is let go when the change ends (done, failed or stopped)
  const runningId = change.running?.id, { settle } = pointing;
  useEffect(() => { settle(!!runningId); }, [runningId, settle]);

  // the Build stage takes the screen once the Build view is drawn, its canvas laid out and framed (its first frames are made before the fold moves it, never on
  // the fold's frames, and nothing pops in while it moves; a view that is slow to draw is not waited for long): the conversation slides away as the canvas
  // widens, framed again as it goes. A phone shows the panel's tab instead (`enterBuild`)
  const staged = useRef(false);   // the conversation is folded by the stage, not by the person: leaving the Build view gives it back
  useEffect(() => {
    if (!staging || view !== 'build' || Date.now() - stagedAt.current > 8000) return;
    let raf = 0, n = 0;
    const go = () => {
      if (!document.querySelector('.s-body > .s-panel .s-build-panel .theater[data-fitted]') && ++n < 90) { raf = requestAnimationFrame(go); return; }
      setStaging(0);
      const s = splitOf('chat');
      if (!s || s.folded('a') || !matchMedia(DESK).matches) return;
      staged.current = true;
      s.fold('a', { keep: true });
    };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [staging, view]);
  const shownView = useRef(view);
  useEffect(() => {
    const was = shownView.current;
    shownView.current = view;
    if (was !== 'build' || view === 'build' || !staged.current) return;
    // (from the next frame: the split lays out its state at once, which it cannot do while React commits this one)
    const raf = requestAnimationFrame(() => { staged.current = false; splitOf('chat')?.unfold('a', { keep: true }); });
    return () => cancelAnimationFrame(raf);
  }, [view]);
  // the conversation as it is laid out (the split says when it folds or opens): opened by any hand, it is the person's again
  const chatFolded = !!useSplits().find((x) => x.key === 'chat')?.folded('a');
  useEffect(() => { if (!chatFolded) staged.current = false; }, [chatFolded]);
  const onDesk = useDesk();
  const onPhoneChat = (tab ?? (mode === 'answer' || mode === 'fix' ? 'chat' : 'panel')) === 'chat';   // (the phone's tab shown, as `shownTab` below)
  const showChat = useCallback(() => {
    if (!matchMedia(DESK).matches) { setTab('chat'); return; }
    staged.current = false;
    splitOf('chat')?.unfold('a', { keep: true });
  }, []);
  const hideChat = useCallback(() => {
    if (!matchMedia(DESK).matches) { setTab('panel'); return; }
    const s = splitOf('chat');
    if (!s || s.folded('a')) return;
    staged.current = true;
    s.fold('a', { keep: true });
  }, []);
  const chatHidden = onDesk ? chatFolded : !onPhoneChat;
  const chat = useMemo(() => ({ hidden: chatHidden, show: showChat, hide: hideChat }), [chatHidden, showChat, hideChat]);

  // swap sides: measure where the panes are drawn, swap, then slide them from there (FLIP). A CSS transition on `transform`, not a Web Animation: Cinder
  // sees a transition begin and rides its perch from the first frame, and a second swap in the middle goes on from where the panes are drawn.
  // Nothing slides under reduced motion: the body dips (Kiln.crossfade), the sides swap at the trough, and it comes back. A key asked for it: it is just done.
  const toggleSwap = useCallback(() => {
    const body = document.querySelector('.s-body');
    if (body && matchMedia('(prefers-reduced-motion: reduce)').matches && !window.Kiln.byKey()) {
      window.Kiln.crossfade(() => setSwapped((s) => !s), { regions: [body] });
      return;
    }
    flip.current = body ? [...body.children].filter((k) => k.matches('.s-convo, .s-panel, .k-rail') && k.getClientRects().length).map((k) => [k, k.getBoundingClientRect()]) : null;
    setSwapped((s) => !s);
  }, []);
  useLayoutEffect(() => {
    const first = flip.current;
    flip.current = null;
    if (!first || matchMedia('(prefers-reduced-motion: reduce)').matches || window.Kiln.byKey()) return;
    const els = first.map(([k]) => k as HTMLElement);
    clearTimeout(slid.current);
    for (const el of els) { el.style.transition = 'none'; el.style.transform = 'none'; }   // where each is laid out now, not where a slide in progress has it
    const last = first.map(([k]) => k.getBoundingClientRect());
    first.forEach(([, r], i) => { els[i].style.transform = `translateX(${r.left - last[i].left}px)`; });
    void els[0]?.offsetWidth;
    for (const el of els) {
      el.style.transition = 'transform 360ms var(--ease-in-out)';
      el.style.transform = '';
    }
    slid.current = window.setTimeout(() => { for (const el of els) el.style.transition = ''; }, 400);   // the panes' own transitions (frame.css) are theirs again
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

  // a frame that cannot go on has no composer to wait on: Cinder waits by the sentence, asking for help, and goes home when the project is back
  useLayoutEffect(() => {
    const el = blocked && cinder ? document.querySelector('.s-gone__text') : null;
    if (!el || !cinder) return;
    cinder.sit(el);
    void cinder.work(el, { mood: 'help' });
    return () => { void cinder.home(); };
  }, [blocked, cinder]);

  // the body's room, for the panel's floor (`panelRoom`): measured as it changes, so the split never reads the layout while it renders. Its observer is made
  // in a layout effect, before the split's own (a passive one): a change of size is told here first, and the split, which checks the floor as the body
  // resizes (whether the conversation must fold) and lays out again after, reads the new room
  useLayoutEffect(() => {
    const body = blocked ? null : document.querySelector('.s-body');
    if (!body) return;
    const ro = new ResizeObserver(([e]) => { bodyRoom.inner = e.contentRect.width; });
    ro.observe(body);
    return () => { ro.disconnect(); bodyRoom.inner = 0; };
  }, [blocked]);

  // Cinder's mood tells the truth about the project; the views send it to work on what they make
  useEffect(() => { if (cinder && mood) cinder.mood(mood); }, [cinder, mood]);

  // what the panel and the thread show changes with the project, the view or the plan, not with each word typed
  const sheet = search.get('sheet');
  const startPointing = mode !== 'none' ? pointing.start : null;
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const canStop = mode === 'stop';
  const stopNow = useMemo(() => (canStop ? () => stopping.current() : null), [canStop]);
  const ws = useMemo<Workspace>(() => ({ slug, project: p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, openBrief, cinder, setAbout, focusComposer, say, startPointing, pointApp: pointing.attach, dock, enterBuild, chat, stop: stopNow }),
    [slug, p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, openBrief, cinder, focusComposer, say, startPointing, pointing.attach, dock, enterBuild, chat, stopNow]);
  const Panel = PANELS[view];
  const panel = useMemo(() => <Suspense fallback={<Waiting label={`Loading the ${label.toLowerCase()}`} />}><Panel slug={slug} view={view} /></Suspense>, [Panel, slug, view, label]);
  const planThread = useMemo(() => <PlanThread project={p} setView={setView} />, [p, setView]);
  const buildThread = useMemo(() => <BuildThread project={p} setView={setView} />, [p, setView]);
  const changeThread = useMemo(() => <ChangeThread project={p} />, [p]);

  // drafting, words go to the interview; with a plan, they change it (while Studio plans, once it is done, or, when it goes on to build
  // by itself, they wait for the app as the build's words do); while it builds,
  // they wait to change the running app (a build that needs help is fixed first); a live app is changed (a sleeping one wakes
  // first); while a change is made, they stay in the composer for the next one. They come back if Studio couldn't take them
  const planning = p?.status === 'SPECCING' || p?.status === 'READY';
  const building = p?.status === 'BUILDING';
  const dispatch = (text: string, taken: Taken | null) => {
    // a message that has nowhere to go (a change is being made to a live app: its words stay in the composer) takes nothing with it: what they pointed at stays pointed at
    const goes = mode === 'answer' || mode === 'edit-plan' || mode === 'fix' || mode === 'change' || mode === 'wake' || (mode === 'stop' && (planning || building));
    if (!goes) return;
    const target = pointing.take();   // what they pointed at; none when its piece has since left the document (the chip said so: the words go without it)
    const notes = mode === 'change' || mode === 'wake' ? pointing.takeNotes() : [];   // the notes they wrote in the app go together as one request: their pins stay while it is made
    const back = (ok: boolean) => { if (ok) words.finish(text); else giveBack(text, target); };   // the words stay kept until it is known they went, and come back (with what they pointed at) if they did not
    let ran: Promise<unknown> | undefined;   // a request that makes no run (a brief edit): the character stops working on the piece when it ends
    if (mode === 'answer') {
      words.begin(text);
      // an app's interview (plan mode) takes words by where it stands (thread/batch-host.ts): pointed words are a change to that piece once it is done (a change
      // request, with Studio's reply), and before that a silent edit of the brief, as a website's; other words go into its round, or are a change, or more to read
      const batch = interview.batch;
      if (target && !batch?.takesChanges) { ran = interview.edit(text, target); void ran.then((out) => { if (out === 'unsent') giveBack(text, target); else words.finish(text); }); }   // `failed` and `unsaved` give them back inside the edit   // a change to the piece, never the answer to the question
      else void (batch ? batch.say(text, target) : interview.ask(text)).then(back);
    }
    else if (mode === 'edit-plan' || (mode === 'fix' && p?.status === 'SPEC_FAILED')) { words.begin(text); void plan.edit(text, target ?? (view === 'build' && about ? aboutTarget(about) : undefined)).then(back); }
    else if (mode === 'fix' && p?.status === 'FAILED') { words.begin(text); build.queue(text, target); words.finish(text); build.fix(); }   // the change waits for the app (kept as queued words); the fix goes now
    else if (mode === 'stop' && planning) { words.begin(text); plan.queue(text, target); words.finish(text); }
    else if (mode === 'stop' && building) { words.begin(text); build.queue(text, target); words.finish(text); }
    else if (mode === 'change' || mode === 'wake') {
      if (text) words.begin(text);
      // an app's change names the images that go with it; a website's reads them all. A change that could not be started gives its words back itself (`giveBack`) and its chips here
      void change.request(text, site ? [] : taken?.images ?? [], target, notes).then((out) => { if (out === 'sent') { words.finish(text); pointing.took(); } else if (taken) void attach.restore(taken, out === 'gone'); });
    }
    pointing.sent(ran);
  };
  // words that refer to an image go after it has been added (its chip says so); until then they show in the thread, and if the image
  // did not go they come back to the composer with its chip and Try again, never sent without it. A website's images go with any message;
  // an app's only with a change
  const send = (typed: string) => {
    const text = typed.trim();
    const go = () => dispatch(text, takes ? attach.take() : null);
    if (!(takes && attach.busy)) { go(); return; }
    const key = ++heldKey.current;
    if (text) { words.begin(text); setHeld((h) => [...h, { key, text }]); }   // notes with no words of their own wait with nothing to show
    void attach.settled().then((ok) => {
      if (text) setHeld((h) => h.filter((x) => x.key !== key));
      if (ok) { if (text) words.finish(text); go(); } else if (text) words.restore(text);
    });
  };
  useLayoutEffect(() => { sending.current = send; });
  // Stop ends the whole turn: the plan and the build that follows it run side by side
  const stop = () => {
    const planLive = !!plan.newest?.run.live;
    if (planLive) plan.stop();
    if (building) build.stop();
    else if (!planLive && p?.changing) change.stop();
  };
  useLayoutEffect(() => { stopping.current = stop; });
  // in the App view the page on screen goes with what is said, as a chip that can be removed
  const here = view === 'app' && (mode === 'change' || mode === 'wake') && change.chip ? change.here : null;
  const pointed = mode !== 'none' ? pointing.target : null;   // what they pointed at takes the place of the page's chip
  const chip = pointed ? { text: pointing.gone ? `${pointed.label} (gone)` : pointed.label, icon: 'cursor-click', tip: 'What you say next is about this', removeLabel: 'Remove the target', wide: true, onRemove: pointing.clear, state: pointing.gone ? 'gone' as const : undefined }
    : here ? { text: here.title, tech: here.path, tip: 'The page you’re on', removeLabel: 'Remove the page', onRemove: () => change.setChip(false) }
    : view === 'build' && about && mode !== 'none' ? { text: `About ${about.title}${about.part ? ` › ${about.part}` : ''}`, tip: 'What you say next is about this page', removeLabel: 'Remove the page', onRemove: () => setAbout(null) } : undefined;
  // an approval waits in the thread: the brief when it is ready (interview-brief.js), and an old plan that waits to be built (views.ts `shown`)
  const approving = (p?.status === 'SPEC_READY' && !!plan.newest?.run.outcome?.ok && !plan.newest.job.approvedAt) || (p?.status === 'DRAFTING' && p.briefReady && (interview.batch ? !approveHold(interview.batch, lookAgainOf(jobsNow)) : !lookAgainOf(jobsNow)));   // not while an app's Approve is held (batch-host.ts `approveHold`: a round waits, Studio writes, a change or a new look is being made)
  // a website's images are added where the person talks about the site: the Brief's interview, and the Site's changes (live.html,
  // asleep.html); an app's only where they ask for a change to the running app (the App view: live.html, asleep.html); never while Studio
  // plans or builds, and not on the plan's changes
  const offersImages = site ? asking || mode === 'answer' : asking && view === 'app';
  const shownTab: Tab = tab ?? (mode === 'answer' || mode === 'fix' ? 'chat' : 'panel');
  useFollowWork(shownTab, setTab);   // the view follows the work: its status region, and a phone's other tab opened by its line
  // no project to work on: it could not be read, or it is not there (deleted while it was open too). The top bar stays, so the person can go elsewhere. While it loads the frame
  // is drawn as it will be (the composer and the panes in their places, each pane waiting in its own words), so nothing moves when the project arrives
  // the conversation or the changes read again and failed while the project read fine: what is shown there may be old (one sentence, in the composer's region)
  const threadStale = interview.stale?.error ? { thing: 'The conversation', read: interview.stale } : change.stale?.error ? { thing: 'The changes', read: change.stale } : { thing: 'The conversation', read: NO_READ };
  const projectState = !blocked ? null : (
    <Gone
      sentence={why === 'gone' ? 'This project isn’t here.' : why === 'forbidden' ? `You don’t have access to this project${p ? ' any more' : ''}.` : loadFailed(error, 'This project')}
      tech={error instanceof Error ? error.message : undefined}
    >
      {why !== 'gone' && why !== 'forbidden' && <StateButton primary busy={projectRead.isFetching} onClick={() => void qc.invalidateQueries({ queryKey: ['studio'], predicate: (q) => q.state.status === 'error' })}>Try again</StateButton>}   {/* what failed with it is read again, and only that */}
      <StateButton primary={why === 'gone' || why === 'forbidden'} onClick={() => router.push('/')}>All projects</StateButton>
    </Gone>
  );
  return (
    <Ctx.Provider value={ws}><InterviewContext.Provider value={interview}><PlanContext.Provider value={plan}><BuildContext.Provider value={build}><ChangeContext.Provider value={change}>
      <div className="s-app">
        <TopBar onSearch={() => setCmdk(true)} />
        <CinderSays />
        <div className="s-note s-note--frame" aria-live="polite">
          <NoticeSlot open={!online || (!!error && !!p && !lost)}>
            {!online ? <Notice kind="warning" className="s-note__item">{OFFLINE_SENTENCE}</Notice> : error && p && !lost && (
              <Notice kind="warning" className="s-note__item" action={{ label: 'Try again', onClick: () => void projectRead.refetch(), busy: projectRead.isFetching }}>{staleFailed(error, 'This project')}</Notice>
            )}
          </NoticeSlot>
        </div>
        {projectState ?? <>
        <Split
          className="s-body"
          data-tab={shownTab}
          data-ws-view={view}
          opts={{
            key: 'chat', label: 'Resize the conversation', kind: 'gap', def: 'var(--chat-width)', swapped,
            // the conversation keeps its width across every view; the panel keeps room for a split inside it, or an app's brief drawer beside a frame of canvas
            min: { a: 320, b: () => panelRoom(view === 'brief' && planMode(p)) },
            fold: { a: { icon: 'chat-circle', label: 'Conversation', foot: true } },
          }}
          a={{
            className: 's-convo', label: 'Conversation', children: <>
              <div className="s-convo__top"><ThreadHead slug={slug} project={p} /><StaleNotice thing={threadStale.thing} read={threadStale.read} /></div>
              {/* the room a character needs under a website's turn; an app's round is in the dock, over the composer, not in the thread */}
              <Thread turn={!interview.batch && (!!interview.open || interview.reading)}><Interview project={p} setView={setView} onShow={() => setTab('panel')} />{planThread}{buildThread}{changeThread}{held.map((h) => <YouMsg key={h.key} text={h.text} />)}</Thread>
              <div className="s-dock" ref={setDock} />
              <div className="s-composer" data-cinder-scope data-ask={wordsAsked ? '' : undefined}>
                <Composer inputRef={composer} mode={mode} value={draft} onChange={setDraft} onSend={send} onStop={stop} chip={chip} point={mode !== 'none' ? { aiming: pointing.aiming, onToggle: pointing.aiming ? pointing.stop : pointing.start } : undefined} notesSend={mode === 'change' || mode === 'wake'} notes={mode !== 'none' ? pointing.notes.map((x) => ({ ...x, onOpen: () => pointing.note.edit(x.id), onRemove: () => pointing.note.remove(x.id) })) : undefined} images={takes ? attach.chips : undefined} attach={offersImages ? { accept: IMAGE_TYPES, onFiles: attach.add } : undefined} choices={open && open.control?.kind !== 'words' && open.control?.kind !== 'number' ? open.options.length : undefined} approve={approving} placeholder={pointing.aiming ? 'Click what you mean, or drag a box' : mode === 'answer' && interview.batch ? interview.batch.placeholder ?? PLACEHOLDER.change : mode === 'answer' && wordsAsked ? WORDS_HERE : mode === 'answer' && (interview.turn?.you || (interview.reading && !interview.open)) ? READS_NEXT : mode === 'answer' && !interview.open && !interview.reading ? PLACEHOLDER.change : PLACEHOLDER[mode]} />
              </div>
            </>,
          }}
          b={{ className: 's-panel', label, children: panel }}
        />
        <PhoneTabs tab={shownTab} onTab={setTab} panel={label} />
        <PointingHint pointing={pointing} />
        <NotePopover pointing={pointing} />
        </>}
      </div>
      <CommandMenu open={cmdk} onClose={() => setCmdk(false)} />
      <UsageSheet open={sheet === 'usage'} onClose={() => setSheet(null)} />
      <RestoreDialog />
    </ChangeContext.Provider></BuildContext.Provider></PlanContext.Provider></InterviewContext.Provider></Ctx.Provider>
  );
}
