'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Command, useCommandState } from 'cmdk';
import { toast } from '@/components/kiln/toast';
import { Icon } from '@/components/kiln/icon';
import { Kbds } from '@/components/kiln/kbd';
import { useApproveBrief, useApproveSpec, useJobAction, useJobs, useProjects } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import { useDetail } from '@/lib/studio/detail';
import { homeHref, statusWords, viewLocks, VIEWS, type View } from '@/lib/studio/views';
import { useWorkspace } from './workspace-frame';

const OPEN: Record<View, string> = { brief: 'Open the brief', plan: 'Open the plan', build: 'Open the build', app: 'Open the app' };
const ICON: Record<View, string> = { brief: 'file-text', plan: 'flow-arrow', build: 'wrench', app: 'app-window' };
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

/**
 * ⌘K (Kiln CommandMenu over cmdk): views, approve and stop when there is something to approve or stop, point at something while the
 * composer is on, Simple/Technical, the theme, swap sides, other projects. Opens and closes with no motion; Esc closes and gives focus back.
 */
export function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <Menu onClose={onClose} />;
}

function Menu({ onClose }: { onClose: () => void }) {
  const { project: p, slug, setView, toggleSwap, startPointing } = useWorkspace();
  const [detail, setDetail] = useDetail();
  const { resolvedTheme, setTheme } = useTheme();
  const { data: projects } = useProjects();
  const { data: jobs } = useJobs(slug);
  const approveBrief = useApproveBrief(slug);
  const approveSpec = useApproveSpec(slug);
  const jobAction = useJobAction(slug);
  const router = useRouter();
  const [q, setQ] = useState('');
  const [opener] = useState(() => document.activeElement);   // read before the input takes focus
  const close = () => {
    onClose();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };
  /** The menu closes (and unmounts) as it runs, and a mutation's per-call callbacks do not run once its component is gone: the follow-ups ride on the promise. */
  const run = (f: () => unknown) => () => { close(); void f(); };
  const locks = p ? viewLocks(p) : {};
  const running = jobs?.find((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
  const fail = (what: string, gone?: string) => (e: Error) => toast.error(actionFailed(e, what, gone));
  const actions = [
    p?.status === 'DRAFTING' && p.briefReady && (
      <Row key="ab" icon="check-circle" label="Approve the brief" end={<Kbds keys={['⌘', '↵']} />} onSelect={run(() => approveBrief.mutateAsync().then(() => setView('plan'), fail('The brief wasn’t approved.')))} />
    ),
    p?.status === 'SPEC_READY' && (
      <Row key="ap" icon="check-circle" label="Approve the plan and build" end={<Kbds keys={['⌘', '↵']} />} onSelect={run(() => approveSpec.mutateAsync().then(() => setView('build'), fail('The plan wasn’t approved.')))} />
    ),
    running && <Row key="stop" icon="stop" label="Stop" end={<Kbds keys={['Esc']} />} onSelect={run(() => jobAction.mutateAsync({ id: running.id, action: 'cancel' }).catch(fail('Studio couldn’t stop.', running.kind === 'CHANGE' ? 'This change isn’t here any more.' : 'This run isn’t here any more.')))} />,
    startPointing && <Row key="point" icon="cursor-click" label="Point at something" end={<Kbds keys={['.']} />} onSelect={run(startPointing)} />,
    p?.preview && <Row key="tab" icon="arrow-square-out" label="Open in a new tab" onSelect={run(() => window.open(p.preview!.webUrl, '_blank', 'noopener'))} />,
    <Row key="detail" icon="eye" label={detail === 'technical' ? 'Switch to Simple' : 'Switch to Technical'} end={<Kbds keys={['⇧', '⌘', 'T']} />} onSelect={run(() => setDetail(detail === 'technical' ? 'simple' : 'technical'))} />,
    <Row key="theme" icon={resolvedTheme === 'light' ? 'moon' : 'sun'} label={resolvedTheme === 'light' ? 'Use the dark theme' : 'Use the light theme'} onSelect={run(() => setTheme(resolvedTheme === 'light' ? 'dark' : 'light'))} />,
    <Row key="swap" icon="arrows-left-right" label="Swap sides" end={<Kbds keys={['⌘', '\\']} />} onSelect={run(toggleSwap)} />,
  ].filter(Boolean);
  const others = (projects ?? []).filter((x) => x.slug !== slug && x.status !== 'ARCHIVED');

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
          <Command.Group heading={<div className="k-cmdk__group">Actions</div>}>{actions}</Command.Group>
          <Command.Group heading={<div className="k-cmdk__group">Views</div>}>
            {VIEWS.map((v) => (
              <Row key={v} icon={ICON[v]} label={p?.kind === 'SITE' && v === 'app' ? 'Open the site' : OPEN[v]} disabled={locks[v]} onSelect={run(() => setView(v))} />
            ))}
          </Command.Group>
          {others.length > 0 && (
            <Command.Group heading={<div className="k-cmdk__group">Projects</div>}>
              {others.map((x) => (
                <Row key={x.slug} icon={<span className={DOT[statusWords(x, detail).tone]} aria-hidden="true" />} label={x.name} end={statusWords(x, detail).label} onSelect={run(() => router.push(homeHref(x)))} />
              ))}
            </Command.Group>
          )}
          <Empty q={q} />
        </Command.List>
      </Command>
    </>
  );
}
