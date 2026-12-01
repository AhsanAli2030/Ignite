'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Command, useCommandState } from 'cmdk';
import { toast } from '@/components/kiln/toast';
import { Icon } from '@/components/kiln/icon';
import { Kbds } from '@/components/kiln/kbd';
import { useApproveBrief, useApproveSpec, useJobAction, useJobs, useProjects } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import type { Project } from '@/lib/mock/studio/schemas';
import { useDetail, type Detail } from '@/lib/studio/detail';
import { useAuthStore } from '@/lib/stores';
import { homeHref, statusWords, viewLocks, VIEWS, type View } from '@/lib/studio/views';
import { approveHold, planMode } from '@/components/studio/thread/batch-host';
import { lookAgainOf } from '@/lib/studio/brief-prep';
import { useInterview } from '@/components/studio/thread/interview';
import { usePlan } from '@/components/studio/thread/plan';
import { useWorkspace } from './workspace-frame';

const OPEN: Record<View, string> = { brief: 'Open the brief', build: 'Open the build', app: 'Open the app' };
const ICON: Record<View, string> = { brief: 'file-text', build: 'wrench', app: 'app-window' };
const DOT = { heat: 'k-cmdk__dot k-cmdk__dot--live', ok: 'k-cmdk__dot', danger: 'k-cmdk__dot k-cmdk__dot--draft', muted: 'k-cmdk__dot k-cmdk__dot--draft' } as const;

function Row({ icon, label, end, disabled, onSelect }: { icon: ReactNode; label: string; end?: ReactNode; disabled?: string | null; onSelect: () => void }) {
  return (
    <Command.Item className="k-cmdk__row" value={label} disabled={!!disabled} onSelect={onSelect} {...(disabled ? { 'data-tip': disabled } : {})}>
      {typeof icon === 'string' ? <Icon name={icon} /> : icon}
      <span className="k-cmdk__label" data-trunc>{label}</span>
      <span className="k-cmdk__end">{end}</span>
    </Command.Item>
  );
}

function Empty({ q }: { q: string }) {
  const none = useCommandState((s) => s.filtered.count === 0);
  return none ? <div className="k-cmdk__empty" role="status">No commands match “<b>{q}</b>”</div> : null;
}

/** The menu closes, and the focus goes back to where it was when the menu opened (read before the input takes it). */
function useClose(onClose: () => void) {
  const [opener] = useState(() => document.activeElement);
  return () => {
    onClose();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };
}

/** The menu's frame: the scrim, the input, the list and the line for no match. Esc closes; Tab keeps the focus in the input. */
function Frame({ close, children }: { close: () => void; children: ReactNode }) {
  const [q, setQ] = useState('');
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') e.preventDefault();   // focus stays in the input
  };
  return (
    <>
      <div className="k-cmdk__scrim" onClick={close} />
      <Command className="k-cmdk" role="dialog" aria-modal="true" aria-label="Command menu" label="Type a command or search" vimBindings={false} onKeyDown={onKeyDown}>
        <div className="k-cmdk__input">
          <Icon name="magnifying-glass" />
          <Command.Input autoFocus placeholder="Type a command or search" value={q} onValueChange={setQ} />
        </div>
        <Command.List className="k-cmdk__list" label="Commands" data-q={q ? '' : undefined}>
          {children}
          <Empty q={q} />
        </Command.List>
      </Command>
    </>
  );
}

const Projects = ({ projects, detail, open }: { projects: Project[]; detail: Detail; open: (p: Project) => void }) => projects.length > 0 && (
  <Command.Group heading={<div className="k-cmdk__group">Projects</div>}>
    {projects.map((x) => (
      <Row key={x.slug} icon={<span className={DOT[statusWords(x, detail).tone]} aria-hidden="true" />} label={x.name} end={statusWords(x, detail).label} onSelect={() => open(x)} />
    ))}
  </Command.Group>
);

/**
 * ⌘K on Home and Settings, where there is no project: start something new, Simple/Technical, the theme, Settings (admins), and every project that is not archived.
 * The same menu as a workspace's, with the rows that make sense here.
 */
export function PageCommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <PageMenu onClose={onClose} />;
}

function PageMenu({ onClose }: { onClose: () => void }) {
  const [detail, setDetail] = useDetail();
  const { resolvedTheme, setTheme } = useTheme();
  const { data: projects } = useProjects();
  const { hasRole } = useAuthStore();
  const router = useRouter();
  const path = usePathname();
  const close = useClose(onClose);
  const run = (f: () => unknown) => () => { close(); void f(); };
  // on Home the composer is there to be written in (after the menu has given the focus back); from anywhere else, Home is where it is
  const start = () => { const box = document.querySelector<HTMLElement>('.k-hstart .k-composer__input'); if (path === '/' && box) box.focus(); else router.push('/'); };
  return (
    <Frame close={close}>
      <Command.Group heading={<div className="k-cmdk__group">Actions</div>}>
        <Row icon="plus" label="Start something new" onSelect={run(start)} />
        <Row icon="eye" label={detail === 'technical' ? 'Switch to Simple' : 'Switch to Technical'} end={<Kbds keys={['⇧', '⌘', 'T']} />} onSelect={run(() => setDetail(detail === 'technical' ? 'simple' : 'technical'))} />
        <Row icon={resolvedTheme === 'light' ? 'moon' : 'sun'} label={resolvedTheme === 'light' ? 'Use the dark theme' : 'Use the light theme'} onSelect={run(() => setTheme(resolvedTheme === 'light' ? 'dark' : 'light'))} />
        {path !== '/' && <Row icon="house" label="Go to Home" onSelect={run(() => router.push('/'))} />}
        {path !== '/characters' && <Row icon="user-circle" label="Choose your character" onSelect={run(() => router.push('/characters'))} />}
        {hasRole('ADMIN') && path !== '/settings' && <Row icon="gear-six" label="Open Settings" onSelect={run(() => router.push('/settings'))} />}
      </Command.Group>
      <Projects projects={(projects ?? []).filter((x) => x.status !== 'ARCHIVED')} detail={detail} open={(x) => run(() => router.push(homeHref(x)))()} />
    </Frame>
  );
}

/**
 * ⌘K (Kiln CommandMenu over cmdk): views, approve and stop when there is something to approve or stop, an app's brief to read (or close), point at
 * something while the composer is on, Simple/Technical, the theme, swap sides, other projects. Opens and closes with no motion; Esc closes and gives focus back.
 */
export function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <Menu onClose={onClose} />;
}

function Menu({ onClose }: { onClose: () => void }) {
  const { project: p, slug, view, setView, sheet, setSheet, openBrief, toggleSwap, startPointing, enterBuild } = useWorkspace();
  const reading = view === 'brief' && sheet === 'brief';   // an app's brief is open in its drawer
  const [detail, setDetail] = useDetail();
  const { resolvedTheme, setTheme } = useTheme();
  const { data: projects } = useProjects();
  const { data: jobs } = useJobs(slug);
  const approveBrief = useApproveBrief(slug);
  const approveSpec = useApproveSpec(slug);
  const jobAction = useJobAction(slug);
  const plan = usePlan();
  const { batch } = useInterview();
  const router = useRouter();
  const close = useClose(onClose);
  /** The menu closes (and unmounts) as it runs, and a mutation's per-call callbacks do not run once its component is gone: the follow-ups ride on the promise. */
  const run = (f: () => unknown) => () => { close(); void f(); };
  const locks = p ? viewLocks(p) : {};
  const running = jobs?.find((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
  const fail = (what: string, gone?: string) => (e: Error) => toast.error(actionFailed(e, what, gone));
  // in plan mode (an app, a website from the interview) the approval opens its build on the stage (`enterBuild`: the stage takes the screen);
  // a website read from its address opens its Build view
  const app = planMode(p);
  const actions = [
    // not while an app's Approve is held (batch-host.ts `approveHold`: a round waits, Studio writes, a change or a new look is being made), as the canvas head's is
    p?.status === 'DRAFTING' && p.briefReady && !approveHold(batch, lookAgainOf(jobs)) && (
      <Row key="ab" icon="check-circle" label="Approve the brief" end={<Kbds keys={['⌘', '↵']} />} onSelect={run(() => approveBrief.mutateAsync().then((r) => (app ? enterBuild({ job: r.job, project: { briefApproved: true, status: 'SPECCING' } }) : setView('build')), fail('The brief wasn’t approved.')))} />
    ),
    p?.status === 'SPEC_READY' && (
      <Row key="ap" icon="check-circle" label="Approve the plan and build" end={<Kbds keys={['⌘', '↵']} />} onSelect={run(() => approveSpec.mutateAsync().then((r) => (app ? enterBuild({ job: r.job, project: { specApproved: true, status: 'BUILDING' } }) : setView('build')), fail('The plan wasn’t approved.')))} />
    ),
    // the brief, to read, in plan mode: the Brief view with its drawer open over the canvas (a website read from its address has its brief beside its map)
    planMode(p) && <Row key="read" icon="file-text" label={reading ? 'Close the brief' : 'Read the brief'} onSelect={run(() => (reading ? setSheet(null) : openBrief()))} />,
    // the plan's other look, which the plan's approval offered: a running app is planned again in it, and built
    (p?.status === 'LIVE' || p?.status === 'STOPPED') && p.kind !== 'SITE' && <Row key="look" icon="palette" label="Try another look" onSelect={run(plan.anotherLook)} />,   // an app: a website that is built is changed in words
    running && <Row key="stop" icon="stop" label="Stop" end={<Kbds keys={['Esc']} />} onSelect={run(() => jobAction.mutateAsync({ id: running.id, action: 'cancel' }).catch(fail('Studio couldn’t stop.', running.kind === 'CHANGE' ? 'This change isn’t here any more.' : 'This run isn’t here any more.')))} />,
    startPointing && <Row key="point" icon="cursor-click" label="Point at something" end={<Kbds keys={['.']} />} onSelect={run(startPointing)} />,
    p?.preview && <Row key="tab" icon="arrow-square-out" label="Open in a new tab" onSelect={run(() => window.open(p.preview!.webUrl, '_blank', 'noopener'))} />,
    p?.preview && <Row key="run" icon="browser" label="Run in your browser" onSelect={run(() => window.open(`/run/${p.slug}`, '_blank', 'noopener'))} />,
    <Row key="detail" icon="eye" label={detail === 'technical' ? 'Switch to Simple' : 'Switch to Technical'} end={<Kbds keys={['⇧', '⌘', 'T']} />} onSelect={run(() => setDetail(detail === 'technical' ? 'simple' : 'technical'))} />,
    <Row key="theme" icon={resolvedTheme === 'light' ? 'moon' : 'sun'} label={resolvedTheme === 'light' ? 'Use the dark theme' : 'Use the light theme'} onSelect={run(() => setTheme(resolvedTheme === 'light' ? 'dark' : 'light'))} />,
    <Row key="swap" icon="arrows-left-right" label="Swap sides" end={<Kbds keys={['⌘', '\\']} />} onSelect={run(toggleSwap)} />,
  ].filter(Boolean);
  const others = (projects ?? []).filter((x) => x.slug !== slug && x.status !== 'ARCHIVED');

  return (
    <Frame close={close}>
      <Command.Group heading={<div className="k-cmdk__group">Actions</div>}>{actions}</Command.Group>
      <Command.Group heading={<div className="k-cmdk__group">Views</div>}>
        {VIEWS.map((v) => (
          <Row key={v} icon={ICON[v]} label={p?.kind === 'SITE' && v === 'app' ? 'Open the site' : OPEN[v]} disabled={locks[v]} onSelect={run(() => setView(v))} />
        ))}
      </Command.Group>
      <Projects projects={others} detail={detail} open={(x) => run(() => router.push(homeHref(x)))()} />
    </Frame>
  );
}
