'use client';

import { CinderSays } from '@/components/studio/cinder-says';
import { seen } from '@/components/studio/home/since';
import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { TARGET_LABEL_CAP, TARGET_TEXT_CAP, type Note, type Target } from 'studio-shared';
import { Composer } from '@/components/kiln/composer';
import { YouMsg } from '@/components/kiln/msg';
import { Notice, NoticeSlot } from '@/components/kiln/notice';
import { Split } from '@/components/kiln/split';
import { OFFLINE_SENTENCE, useOnline } from '@/components/studio/states/connection';
import { Gone, StaleNotice, StateButton, Waiting } from '@/components/studio/states/states';
import { IMAGE_TYPES, useAttachments, type Taken } from '@/components/studio/thread/attachments';
import { BuildContext, BuildThread, useBuildHost } from '@/components/studio/thread/build';
import { ChangeContext, ChangeThread, useChangeHost } from '@/components/studio/thread/change';
import { Interview, InterviewContext, useInterviewHost } from '@/components/studio/thread/interview';
import { PlanContext, PlanThread, usePlanHost } from '@/components/studio/thread/plan';
import { ThreadHead } from '@/components/studio/thread/head';
import { Thread } from '@/components/studio/thread/thread';
import { useCinder, type CinderApi } from '@/hooks/use-cinder';
import { useKeptWords } from '@/lib/use-kept-words';
import { minInside } from '@/hooks/use-split';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { isWorking, useJobs, useProject } from '@/lib/studio/api';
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
  /** `?sheet=`: a sheet over the workspace (usage). */
  sheet: string | null;
  setSheet: (s: string | null) => void;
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
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const w = useContext(Ctx);
  if (!w) throw new Error('useWorkspace is for components inside <WorkspaceFrame>');
  return w;
}

/** Each view's panel, loaded the first time it is shown (the frame draws it inside its own Suspense: a view's code loading must never hide the frame). */
const PANELS: Record<View, ComponentType<{ slug: string; view: View }>> = {
  brief: dynamic(() => import('../views/brief-view')),
  build: dynamic(() => import('../views/build-view')),
  app: dynamic(() => import('../views/app-view')),
};

const SWAP_KEY = 'studio-swapped';
const CINDER_HOME = '.k-composer, .s-body > .k-rail .k-rail__foot';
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
  const setView = useCallback((v: View) => replace({ view: v, job: null, watch: null, speed: null, from: null }), [replace]);   // a build pinned by `?job=`, or a build being watched again (`?watch=`), is for the view it was opened on: another view starts clean
  const setSheet = useCallback((s: string | null) => replace({ sheet: s }), [replace]);
  const toBuild = useRef<(text: string, target?: Target) => void>(() => {});   // words that waited for a plan that went on to build by itself wait for the app instead
  const onward = useCallback((text: string, target?: Target) => toBuild.current(text, target), []);
  const plan = usePlanHost(slug, p, giveBack, onward);
  const build = useBuildHost(slug, p, giveBack, plan.map);
  useLayoutEffect(() => { toBuild.current = build.queue; });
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
  const planEdit = useRef(plan.edit);
  useLayoutEffect(() => { planEdit.current = plan.edit; });
  const editPlan = useCallback((text: string) => planEdit.current(text), []);
  const change = useChangeHost(slug, p, giveBack, attach.adopt, setView, cinder, editPlan);
  useDetailShortcut();

  const asked = askedView(search.get('view'));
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

  // Cinder's mood tells the truth about the project; the views send it to work on what they make
  useEffect(() => { if (cinder && mood) cinder.mood(mood); }, [cinder, mood]);

  // what the panel and the thread show changes with the project, the view or the plan, not with each word typed
  const sheet = search.get('sheet');
  const startPointing = mode !== 'none' ? pointing.start : null;
  const ws = useMemo<Workspace>(() => ({ slug, project: p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, cinder, setAbout, focusComposer, say, startPointing, pointApp: pointing.attach }),
    [slug, p, view, setView, detail, setDetail, swapped, toggleSwap, sheet, setSheet, cinder, focusComposer, say, startPointing, pointing.attach]);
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
      if (target) { ran = interview.edit(text, target); void ran.then((out) => { if (out === 'unsent') giveBack(text, target); else words.finish(text); }); }   // `failed` and `unsaved` give them back inside the edit   // a change to the piece, never the answer to the question
      else void interview.ask(text).then(back);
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
  // in the App view the page on screen goes with what is said, as a chip that can be removed
  const here = view === 'app' && (mode === 'change' || mode === 'wake') && change.chip ? change.here : null;
  const pointed = mode !== 'none' ? pointing.target : null;   // what they pointed at takes the place of the page's chip
  const chip = pointed ? { text: pointing.gone ? `${pointed.label} (gone)` : pointed.label, icon: 'cursor-click', tip: 'What you say next is about this', removeLabel: 'Remove the target', wide: true, onRemove: pointing.clear, state: pointing.gone ? 'gone' as const : undefined }
    : here ? { text: here.title, tech: here.path, tip: 'The page you’re on', removeLabel: 'Remove the page', onRemove: () => change.setChip(false) }
    : view === 'build' && about && mode !== 'none' ? { text: `About ${about.title}${about.part ? ` › ${about.part}` : ''}`, tip: 'What you say next is about this page', removeLabel: 'Remove the page', onRemove: () => setAbout(null) } : undefined;
  // an approval waits in the thread: the brief when it is ready (interview-brief.js), and an old plan that waits to be built (views.ts `shown`)
  const approving = (p?.status === 'SPEC_READY' && !!plan.newest?.run.outcome?.ok && !plan.newest.job.approvedAt) || (p?.status === 'DRAFTING' && p.briefReady && !lookAgainOf(jobsNow));   // not while another look is being made: the card holds Approve then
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
            // the conversation keeps its width across every view; the panel keeps room for a split inside it
            min: { a: 320, b: () => minInside(document.querySelector('.s-body > .s-panel'), 400) },
            fold: { a: { icon: 'chat-circle', label: 'Conversation', foot: true } },
          }}
          a={{
            className: 's-convo', label: 'Conversation', children: <>
              <div className="s-convo__top"><ThreadHead slug={slug} project={p} /><StaleNotice thing={threadStale.thing} read={threadStale.read} /></div>
              <Thread turn={!!interview.open || interview.reading}><Interview project={p} setView={setView} onShow={() => setTab('panel')} />{planThread}{buildThread}{changeThread}{held.map((h) => <YouMsg key={h.key} text={h.text} />)}</Thread>
              <div className="s-composer" data-cinder-scope data-ask={wordsAsked ? '' : undefined}>
                <Composer inputRef={composer} mode={mode} value={draft} onChange={setDraft} onSend={send} onStop={stop} chip={chip} point={mode !== 'none' ? { aiming: pointing.aiming, onToggle: pointing.aiming ? pointing.stop : pointing.start } : undefined} notesSend={mode === 'change' || mode === 'wake'} notes={mode !== 'none' ? pointing.notes.map((x) => ({ ...x, onOpen: () => pointing.note.edit(x.id), onRemove: () => pointing.note.remove(x.id) })) : undefined} images={takes ? attach.chips : undefined} attach={offersImages ? { accept: IMAGE_TYPES, onFiles: attach.add } : undefined} choices={open && open.control?.kind !== 'words' && open.control?.kind !== 'number' ? open.options.length : undefined} approve={approving} placeholder={pointing.aiming ? 'Click what you mean, or drag a box' : mode === 'answer' && wordsAsked ? WORDS_HERE : mode === 'answer' && (interview.turn?.you || (interview.reading && !interview.open)) ? READS_NEXT : mode === 'answer' && !interview.open && !interview.reading ? PLACEHOLDER.change : PLACEHOLDER[mode]} />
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
