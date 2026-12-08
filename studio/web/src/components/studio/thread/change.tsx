'use client';

/**
 * A live app's changes in the conversation (live.html, asleep.html): each exchange is the person's request, Studio's "Thought
 * for" (the why and the steps behind it), its one sentence and the ChangeCard (Undo on the latest, Restore on older ones,
 * Compare); while Studio works, the steps tick under it. Older changes fold to one line ("2 earlier changes").
 *
 * `useChangeHost` (the frame, once) follows every CHANGE job of the project: one subscription each, told by a ChangeRun
 * (change-run.ts), so a change goes on, and stays in the thread, whatever view the panel shows. It also holds what the App view,
 * the top bar and the conversation share: the page on screen (the composer's chip), Follow Studio, a page to open, Compare,
 * waking the preview and the Restore question. Undo and Restore are one API call (lib/studio/changes.ts).
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChangeCard, type ChangePage } from '@/components/kiln/change-card';
import { Icon } from '@/components/kiln/icon';
import type { Think } from '@/components/kiln/msg';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { Steps, type StepItem } from '@/components/kiln/steps';
import { Notice } from '@/components/kiln/notice';
import { toast } from '@/components/kiln/toast';
import { Waiting } from '@/components/studio/states/states';
import { ASSET_GONE, type ChangeAsset, type Note, type Target } from 'studio-shared';
import { pageAt } from '@/components/studio/preview/change-state';
import type { CinderApi } from '@/hooks/use-cinder';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { StudioError, keys, siteKeys, srcUrl, useJobAction, useJobs, useRequestChange, useSite, useSpecModel, useUndoChange, useWakePreview } from '@/lib/studio/api';
import { agoOf, changesOf, titleOf, tookOf, usd } from '@/lib/studio/changes';
import { actionFailed, loadFailed } from '@/lib/studio/failure';
import { readOf } from '@/lib/studio/reads';
import type { View } from '@/lib/studio/views';
import { ChangeRun } from './change-run';
import { fresh, followJob, Runs, Streamed, useTicks } from './runs';
import './change.css';

/** A page of the running app (the spec's pages; `param`: it needs a record, so it opens from its list). */
export type AppPage = { id: string; title: string; path: string; surface: string | null; param: boolean };
/** Words sent and not yet a change in the thread (`id`: its job, once Studio took it; `images`: what went with them). */
type Pending = { key: number; text: string; page: AppPage | null; images: ChangeAsset[]; target?: Target; notes?: Note[]; id?: string };
/** How a request ended: Studio took it, an image it names is gone (the 422), or it could not be started (the words and the images go back). */
export type Requested = 'sent' | 'gone' | 'failed';
/** An attached image as the thread shows it: its label, and where it opens (none once it has been removed). */
const youImages = (assets: ChangeAsset[]) => assets.map((a) => ({ name: a.label, href: a.url ? srcUrl(a.url) : undefined }));

const FOLLOW_KEY = 'studio.workspace.follow';
/** What Studio says when a change that needs new data has gone to the plan. */
const TO_PLAN = 'I’m changing the plan for that. You can watch it on Build.';
const NONE: AppPage[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const openable = (path?: string | null): path is string => !!path && !path.includes('[');

/**
 * `giveBack`: words Studio couldn't take go back to the composer, with what they pointed at and every note they wrote. `giveBackImages`: so do the images of a request made again from the
 * thread (`retry`); `gone`: one of them was reported gone, so the chips of those that no longer exist go. `editPlan`: a change to the plan in words (the plan host's `edit`),
 * which a change that needs new data becomes.
 */
export function useChangeHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target, notes?: Note[]) => void, giveBackImages: (images: ChangeAsset[], gone: boolean) => void, setView: (v: View) => void, cinder: CinderApi | null, editPlan: (text: string) => Promise<boolean>) {
  const qc = useQueryClient();
  const site = p?.kind === 'SITE', built = !!p?.preview;
  const jobsRead = useJobs(slug, built);
  const { data: jobs } = jobsRead;
  const { data: model } = useSpecModel(slug, built && !site);
  const { data: siteView } = useSite(slug, false, built && site);
  // an app's pages are its spec's; a website's are its plan's (none needs a record, none has a surface)
  const pages = useMemo<AppPage[]>(() => (site ? (siteView?.pages ?? []).map((x) => ({ id: x.id, title: x.title, path: x.path, surface: null, param: false })) : model?.pages ?? NONE), [site, siteView, model]);
  const { mutateAsync: requestChange } = useRequestChange(slug);
  const { mutateAsync: undoChange } = useUndoChange(slug);   // each call's own outcome (a mutate callback only hears the latest)
  const { mutateAsync: act } = useJobAction(slug);
  const { mutateAsync: wakeUp, isPending: waking } = useWakePreview(slug);
  const [store] = useState(() => new Runs<ChangeRun>());
  const version = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);

  const all = useMemo(() => (jobs ?? []).filter((j) => j.kind === 'CHANGE').sort((a, b) => a.number - b.number), [jobs]);
  const changes = useMemo(() => changesOf(all), [all]);

  // one subscription per CHANGE job, made once, kept for the page's life
  const ids = all.map((j) => j.id).join(' ');
  useEffect(() => {
    store.sync(all, (j, _prev, changed) => {
      const run = new ChangeRun(j.id, changed);
      const off = followJob(j.id, (e, burst) => {
        run.push(e, !burst || fresh(e));   // even in the first burst, an event this young is happening now
        if (e.type !== 'done') return;
        for (const k of [keys.project(slug), keys.jobs(slug), keys.spec(slug), siteKeys.site(slug)]) void qc.invalidateQueries({ queryKey: k });
      }, (e) => run.think(e));
      return { run, off };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids say which jobs there are
  }, [ids, slug, qc, store]);
  useEffect(() => () => store.close(), [store]);

  // what the App view and the conversation share
  const [here, setHereState] = useState<AppPage | null>(null);
  const [chip, setChip] = useState(true);
  const setHere = useCallback((pg: AppPage | null) => { setHereState(pg); setChip(true); }, []);   // a new page goes with the next message
  const [follow, setFollowState] = useState(() => { try { return localStorage.getItem(FOLLOW_KEY) !== '0'; } catch { return true; } });
  const setFollow = useCallback((on: boolean) => {
    setFollowState(on);
    try { localStorage.setItem(FOLLOW_KEY, on ? '1' : '0'); } catch { /* private mode: it holds for this visit */ }
  }, []);
  const [following, setFollowing] = useState(false);
  const [go, setGo] = useState<{ path: string; n: number } | null>(null);
  const [comparing, setComparing] = useState<string | null>(null);
  const [planned, setPlanned] = useState<ReadonlySet<string>>(() => new Set());   // the changes that needed new data and were sent to the plan, this visit
  useEffect(() => () => setRestoring(null), [slug]);   // a question left open goes with the project

  // words sent: each shown at once, until its change is in the thread; back in the composer if Studio couldn't take it
  const [pending, setPending] = useState<Pending[]>([]);
  const shown = useMemo(() => pending.filter((x) => !(x.id && all.some((j) => j.id === x.id))), [pending, all]);
  // (a project that runs in the browser between jobs has nothing to wake: the change's job starts its sandbox itself)
  const asleep = p?.preview?.runtime !== 'browser' && !p?.preview?.browser && (p?.status === 'STOPPED' || p?.preview?.awake === false);
  const latest = useRef({ here, chip, asleep, giveBack });
  useLayoutEffect(() => { latest.current = { here, chip, asleep, giveBack }; });

  // one wake at a time: Wake it and every message sent while the preview wakes wait for the same one
  const wakeRef = useRef<Promise<unknown> | null>(null);
  const [woke, setWoke] = useState(0);   // how many times a wake has ended: the App view asks again whether the preview answers
  const wakeOnce = useCallback(() => (wakeRef.current ??= wakeUp().finally(() => { wakeRef.current = null; setWoke((n) => n + 1); })), [wakeUp]);
  const seq = useRef(0);
  const stopping = useRef(false), undoing = useRef(new Set<string>());   // a second press while the first is on its way asks nothing
  const sends = useRef<Promise<void>>(Promise.resolve());   // the requests asked so far, each until the server has taken or refused it
  // `assets`: the images that go with the words (an app's); they go with the request, after the wake when it is asleep. `target`: what they pointed at. `notes`: what they wrote at parts of the app, which go together with the words (`text` may be none then)
  const request = useCallback((text: string, assets: ChangeAsset[] = [], target?: Target, notes: Note[] = []): Promise<Requested> => {
    const { here: pg, chip: on, asleep: sleeping, giveBack: back } = latest.current;
    const page = on ? pg : null, key = ++seq.current;
    const fail = (why: string): Requested => { toast.error(why); setPending((xs) => xs.filter((x) => x.key !== key)); back(text, target, notes); return 'failed'; };
    const send = () => requestChange({ prompt: text, page: page?.path ?? null, assets: assets.map((a) => a.key), target, notes }).then(
      (j): Requested => { setPending((xs) => xs.map((x) => (x.key === key ? { ...x, id: j.id } : x))); return 'sent'; },
      (e): Requested => {
        if (e instanceof StudioError && e.status === 422) {
          fail(ASSET_GONE);   // an image it names was removed (another tab): the words come back, the chips of the gone images go
          return 'gone';
        }
        // the API's own sentence when it refused with a reason (a change already under way, more images than one change takes), else ours
        return fail(actionFailed(e, 'Studio couldn’t start that change.'));
      },
    );
    setPending((xs) => [...xs, { key, text, page, images: assets, target, notes }]);
    setComparing(null);
    const before = sends.current;
    const sent = (async (): Promise<Requested> => {
      // sending while asleep wakes it first
      if (sleeping || wakeRef.current) { try { await wakeOnce(); } catch (e) { return fail(actionFailed(e, 'Studio couldn’t wake the preview.')); } }
      await before;   // a request asked before this one is taken or refused first, so which of two is refused never depends on which arrived first
      return send();
    })();
    sends.current = sent.then(() => {}, () => {});
    return sent;
  }, [requestChange, wakeOnce]);

  // Try again on a change that failed: the same words and the images of it that are still there; if it can't be started they all come back to the composer
  const retry = useCallback((job: Job) => {
    const images = job.assets.filter((a) => a.url);
    void request(job.prompt ?? '', images, job.target ?? undefined, job.notes).then((out) => { if (out !== 'sent') giveBackImages(images, out === 'gone'); });
  }, [request, giveBackImages]);

  const running = changes.asks.find((j) => changes.standing(j) === 'applying') ?? changes.undoing;
  return useMemo(() => ({
    slug,
    /** What the project is, in the person's word, for the sentences about it. */
    thing: (site ? 'site' : 'app') as 'app' | 'site',
    pages,
    changes,
    runOf: (id: string) => store.get(id),
    /** The job running now: a change being made, or an undo. */
    running,
    pending: shown,
    cinder,
    request,
    retry,
    /** The changes while they are not there (loading, or why not); null once read. A project with nothing built has none to read. */
    read: !built || jobs ? null : readOf(jobsRead),
    /** The changes were read and a later read failed: they may be old. */
    stale: built && jobs ? readOf(jobsRead) : null,
    /** Stop the change being made: the app stays as it was. */
    stop: () => { if (running && !stopping.current) { stopping.current = true; act({ id: running.id, action: 'cancel' }).catch((e) => toast.error(actionFailed(e, 'Studio couldn’t stop.', 'This change isn’t here any more.'))).finally(() => { stopping.current = false; }); } },
    undo: (id: string) => { if (!undoing.current.has(id)) { undoing.current.add(id); undoChange(id).catch((e) => toast.error(actionFailed(e, 'Studio couldn’t undo that.', 'This change isn’t here any more.'))).finally(() => undoing.current.delete(id)); } },
    askRestore: setRestoring,
    closeRestore: closeRestoring,
    wake: () => { wakeOnce().catch((e) => toast.error(actionFailed(e, 'Studio couldn’t wake the preview.'))); },
    waking,
    woke,
    here, setHere, chip, setChip, follow, setFollow, following, setFollowing,
    /** A page to open in the preview (a chip, a step, a card): the App view goes there. */
    go,
    open: (path: string) => { setView('app'); setGo((g) => ({ path, n: (g?.n ?? 0) + 1 })); },
    comparing,
    compare: (id: string | null) => { if (id) setView('app'); setComparing((c) => (id && c !== id ? id : null)); },
    /** Needs new data: the ask goes to the plan as a change, now, and Build shows it made; if it could not start, the ask is back in the composer. */
    toPlan: (job: Job, ask: string) => {
      setPlanned((x) => new Set(x).add(job.id));
      setView('build');
      void editPlan(ask).then((ok) => { if (!ok) { setPlanned((x) => { const y = new Set(x); y.delete(job.id); return y; }); latest.current.giveBack(ask); } });
    },
    planned,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` says a run was added
  }), [slug, site, pages, changes, version, store, running, shown, built, jobs, jobsRead, cinder, request, retry, act, undoChange, wakeOnce, waking, woke, here, setHere, chip, follow, setFollow, following, go, setView, comparing, editPlan, planned]);
}

export type ChangeHost = ReturnType<typeof useChangeHost>;

/**
 * The change Restore is asking about. It is not in the host's value: a value that changes re-renders every card of the thread, and the dialog must start
 * its transition on the frame the pointer pressed (a re-render of the whole conversation held the page for 100 ms). Only the dialog subscribes.
 */
let restoreOf: Job | null = null;
const restoreSubs = new Set<() => void>();
const closeRestoring = () => setRestoring(null);
const setRestoring = (j: Job | null) => { restoreOf = j; restoreSubs.forEach((f) => f()); };
export const useRestoring = () => useSyncExternalStore((f) => { restoreSubs.add(f); return () => { restoreSubs.delete(f); }; }, () => restoreOf, () => null);
export const ChangeContext = createContext<ChangeHost | null>(null);
export function useChange(): ChangeHost {
  const h = useContext(ChangeContext);
  if (!h) throw new Error('useChange is for components inside <WorkspaceFrame>');
  return h;
}

/** The person's words with the pages they name as mentions; `named`: they name one (then no page chip goes with them). */
function mentioned(text: string, pages: AppPage[]) {
  const ps = pages.filter((x) => !x.param && x.title).sort((a, b) => b.title.length - a.title.length);
  if (!ps.length) return { text, named: false };
  const re = new RegExp(`\\b(${ps.map((x) => x.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'g');
  let named = false;
  const out = text.replace(re, (m) => { named = true; return `[[${m}|page:${ps.find((x) => x.title === m)!.id}]]`; });
  return { text: out, named };
}

/**
 * The changes, oldest first. At first the latest two show and the rest fold into a line; then, until the person touches the
 * thread or a change starts, more fold while those don't fit (never fewer than one shows). A change made now never folds one away.
 */
export function ChangeThread({ project: p }: { project: Project | undefined }) {
  const ch = useChange();
  const asks = ch.changes.asks;
  const [foldAt, setFoldAt] = useState<number | null>(null);
  if (foldAt === null && asks.length) setFoldAt(Math.max(0, asks.length - 2));
  const [touched, setTouched] = useState(false);
  const busy = asks.some((j) => ch.changes.standing(j) === 'applying') || ch.pending.length > 0;
  useEffect(() => {
    const t = document.querySelector<HTMLElement>('.s-thread');
    if (!t || touched || busy || foldAt === null) return;
    const parts = () => t.querySelectorAll<HTMLElement>(':scope > .s-live-fold, :scope > .s-live-turn');
    const fit = () => {
      if (!t.clientHeight) return;   // hidden (the phone's other tab): no height to fit in, nothing to fold yet
      const all = parts(), cs = getComputedStyle(t);
      if (all.length < 2 || foldAt >= asks.length - 1) return;
      const room = t.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (all[all.length - 1].getBoundingClientRect().bottom - all[0].getBoundingClientRect().top > room + 1) setFoldAt(foldAt + 1);
    };
    const touch = () => setTouched(true);
    const ro = new ResizeObserver(fit);
    ro.observe(t);
    parts().forEach((el) => ro.observe(el));
    const kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;   // once someone reads back, the thread is theirs
    kinds.forEach((k) => t.addEventListener(k, touch, { passive: true }));
    return () => { ro.disconnect(); kinds.forEach((k) => t.removeEventListener(k, touch)); };
  }, [foldAt, touched, busy, asks.length]);
  if (!p) return null;
  const at = foldAt ?? 0;
  return (
    <>
      {ch.read && (ch.read.error
        ? <Notice kind="danger" action={{ label: 'Try again', onClick: ch.read.retry, busy: ch.read.fetching }}>{loadFailed(ch.read.error, 'The changes')}</Notice>
        : <Waiting label="Loading the changes" />)}
      {at > 0 && <Fold n={at}>{asks.slice(0, at).map((j) => <ChangeTurn key={j.id} job={j} />)}</Fold>}
      {asks.slice(at).map((j) => <ChangeTurn key={j.id} job={j} />)}
      {ch.pending.map((w) => {
        const said = mentioned(w.text, ch.pages);
        return <div key={w.key} className="s-live-turn"><YouMsg text={said.text} page={w.page && !said.named && !w.target && !w.notes?.length ? { name: w.page.title, path: w.page.path } : undefined} images={youImages(w.images)} target={w.target} notes={w.notes} /></div>;
      })}
    </>
  );
}

/** Older changes, folded to one line at the top (the interview folds its answers the same way). */
function Fold({ n, children }: { n: number; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="k-msg k-msg--folded s-live-fold">
      <div className="k-msg__think" data-state="done">
        <span className="k-msg__layer k-msg__layer--done">
          <button type="button" className="k-msg__done" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            <Icon name="caret-right" size="sm" />
            <span><span className="k-num">{n}</span> earlier change{n === 1 ? '' : 's'}</span>
          </button>
        </span>
      </div>
      <div className="k-msg__sum" id={id} data-open={open ? '' : undefined} inert={!open}>
        <div className="k-msg__clip"><div className="s-live-past">{children}</div></div>
      </div>
    </div>
  );
}

type Where = { id: string; title?: string; path?: string };

/** One exchange: what was asked, Studio's thinking and sentence, the steps while it works, the card. */
function ChangeTurn({ job }: { job: Job }) {
  const ch = useChange();
  const run = ch.runOf(job.id);
  useTicks(run);   // its steps tick here, not in the frame
  const s = run?.state;
  const standing = ch.changes.standing(job);
  const applying = standing === 'applying';
  const [enter] = useState(applying);   // a card that arrives while you watch rises in; one that was there doesn't
  const from = job.pagePath ? pageAt(ch.pages, job.pagePath) : null;
  const said = mentioned(job.prompt ?? '', ch.pages);
  const steps = (s?.beats ?? []).flatMap((b) => (b.kind === 'step' ? [b.step] : []));
  const target: Where | null = s?.focus?.page ?? [...steps].reverse().find((x) => x.page)?.page ?? from;

  const items = (links: boolean): StepItem[] => steps.map((x) => {
    const state = x.state === 'ok' ? 'done' : x.state === 'fail' || standing === 'failed' ? 'failed' : applying ? 'doing' : 'stopped';
    const path = x.page?.path;
    return { label: x.label, state, ...(links && openable(path) && state !== 'failed' ? { href: `#${path}`, onOpen: () => ch.open(path) } : {}) };
  });
  const t0 = Date.parse(job.startedAt ?? job.createdAt);
  const first = run?.events.find((e) => e.type === 'step') ?? run?.events.find((e) => e.type === 'reply' || e.type === 'done');
  const took = tookOf(job.startedAt, job.endedAt);
  const think: Think = {
    state: applying && !steps.length ? 'live' : 'done',
    task: run?.thinking.at(-1) ?? s?.activity ?? 'Reading your request',
    secs: first ? Math.max(1, Math.round((Date.parse(first.at) - t0) / 1000)) : 1,
    sum: s?.beats.flatMap((b) => (b.kind === 'say' ? [b.text] : [])).join(' ') || undefined,
    meta: [job.turns ? `${job.turns} turn${job.turns === 1 ? '' : 's'}` : '', took, job.endedAt ? usd(job.costUsd) : ''].filter(Boolean).join(' · ') || undefined,
    steps: !applying && steps.length ? <Steps steps={items(false)} className="s-live-steps" /> : undefined,
  };
  const sentence = standing === 'stopped' ? (target?.title ? `Stopped. ${target.title} hasn’t changed.` : 'Stopped. Nothing changed.')
    : applying || standing === 'failed' ? '' : s?.reply ?? job.reply ?? '';

  // the card's pages: what it changed, and the page being changed now (an ember dot); before it touched any, where it goes
  const chipOf = (x: Where, live: boolean): ChangePage => ({ name: x.title ?? x.id, path: x.path, live });
  const now = applying ? s?.focus?.page ?? null : null;
  const pages = (s?.pages ?? []).filter((x) => x.id !== '#look').map((x) => chipOf(x, now?.id === x.id));
  if (now && !pages.some((x) => x.live)) pages.push(chipOf(now, true));
  if (!pages.length && target) pages.push(chipOf(target, applying));
  const latest = ch.changes.current?.id === job.id;
  const shots = !!s?.shots.length && (standing === 'applied' || standing === 'undone');

  // Cinder works where the change is: on the page in the preview while it follows (the screen's top edge: the app inside is
  // another document it can't see), else on the card; it nods when it lands
  const turn = useRef<HTMLDivElement>(null);
  const { cinder, following } = ch;
  useLayoutEffect(() => {
    if (!cinder || !applying) return;
    if (cinder.state().work?.matches('.s-point-at')) return;   // it is already working at a part of the app that was pointed at (use-pointing.ts): that is where the change is
    const el = (following && document.querySelector('.s-live-frame .k-deviceframe__screen')) || turn.current?.querySelector('.k-change');
    if (el) void cinder.work(el);
  }, [cinder, applying, following]);
  const was = useRef(standing);
  useEffect(() => {
    const before = was.current;
    was.current = standing;
    if (!cinder || before !== 'applying' || standing === 'applying') return;
    if (standing === 'applied') { void cinder.react('nod').then(() => sleep(500)).then(() => cinder.home()); }
    else { void cinder.home(); }
  }, [cinder, standing]);

  return (
    <div className="s-live-turn" ref={turn}>
      <YouMsg text={said.text} page={from && !said.named && !job.target && !job.notes?.length ? { name: from.title, path: from.path, onOpen: openable(from.path) ? () => ch.open(from.path) : undefined } : undefined} images={youImages(job.assets)} target={job.target ?? undefined} notes={job.notes} />
      <Streamed text={sentence} think={think} whole tight />
      {applying && steps.length > 0 && <div className="s-live-run"><Steps steps={items(true)} enter label="Steps" className="s-live-steps" /></div>}
      {standing !== 'unchanged' && (
        <ChangeCard
          state={standing}
          title={titleOf(job)}
          pages={pages}
          when={job.endedAt ? agoOf(job.endedAt) : undefined}
          tip={job.endedAt ? (standing === 'stopped' ? `Stopped after ${took} · nothing changed` : `Change ${job.number} · ${took} · ${usd(job.costUsd)}`) : undefined}
          latest={latest}
          thing={ch.thing}
          say={standing === 'failed' ? `Nothing changed in the ${ch.thing}.` : undefined}
          detail={standing === 'data' ? job.needsSpec ?? undefined : undefined}
          startedAt={applying ? t0 : undefined}
          fresh={!!run?.watched && standing === 'applied'}
          enter={enter}
          comparing={ch.comparing === job.id}
          onUndo={standing === 'applied' && latest ? () => ch.undo(job.id) : undefined}
          onRestore={standing === 'applied' && !latest ? () => ch.askRestore(job) : undefined}
          onCompare={shots ? () => ch.compare(job.id) : undefined}
          onRetry={standing === 'failed' && (job.prompt || job.notes?.length) ? () => ch.retry(job) : undefined}
          onPlan={standing === 'data' && !ch.planned.has(job.id) ? () => ch.toPlan(job, job.needsSpec ?? job.prompt ?? '') : undefined}
          onOpenPage={(pg) => { if (openable(pg.path)) ch.open(pg.path); }}
        />
      )}
      {ch.planned.has(job.id) && <StudioLine text={TO_PLAN} />}
    </div>
  );
}
