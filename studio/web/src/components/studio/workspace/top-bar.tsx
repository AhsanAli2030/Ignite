'use client';

/**
 * The workspace's one slim row: where you are (back to the project, its name and stages, its versions), the preview's
 * controls in the middle (device, reload, the page — an address bar that follows the app), and on the right whether
 * the preview follows Studio while it works, the demo sign-ins, opening the app in a tab, and the chat.
 */
import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowLeft, ArrowUpRight, ChevronDown, Globe, History, KeyRound, Monitor, PanelRightClose, PanelRightOpen, Power, RotateCw, Smartphone, Tablet, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/studio/preview/copy';
import type { Device } from '@/components/studio/preview/device-frame';
import { StatusMark, ago } from '@/components/studio/primitives';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { useUndoChange } from '@/lib/studio/api';
import { useNoun } from './noun';
import { cn } from '@/lib/utils';

export type AppPage = { id: string; title: string; path: string; surface: string | null; param: boolean };

const human = (s?: string | null) => (s ?? 'app').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const STAGES = [
  { key: '', label: 'Interview' },
  { key: 'brief', label: 'Brief' },
  { key: 'spec', label: 'Spec' },
  { key: 'build', label: 'Build' },
  { key: 'usage', label: 'Usage' },
];

function IconButton({ label, onClick, children, active, disabled }: { label: string; onClick?: () => void; children: React.ReactNode; active?: boolean; disabled?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={active} className={cn('grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40', active && 'bg-muted text-foreground')}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** A link that looks like an IconButton (back to the project; the app in its own tab). */
function IconLink({ label, href, external, children }: { label: string; href: string; external?: boolean; children: React.ReactNode }) {
  const cls = 'grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {external ? <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={cls}>{children}</a> : <Link href={href} aria-label={label} className={cls}>{children}</Link>}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Passed builds and every change that reached the app, newest first; any change can be put back. */
function Versions({ slug, jobs }: { slug: string; jobs: Job[] }) {
  const noun = useNoun();
  const undo = useUndoChange(slug);
  const [confirm, setConfirm] = useState<string | null>(null);
  const busy = jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
  const undone = new Set(jobs.filter((c) => c.kind === 'CHANGE' && c.ref && c.status === 'PASSED').map((c) => c.ref));
  const rows = jobs
    .filter((j) => j.status === 'PASSED' && (j.kind === 'BUILD' || (j.kind === 'CHANGE' && !j.needsSpec && !j.unchanged && !j.ref)))
    .sort((a, b) => b.number - a.number);
  const latest = rows.find((j) => j.kind === 'CHANGE');
  const restore = async (id: string) => {
    if (confirm !== id) return setConfirm(id);
    setConfirm(null);
    try {
      await undo.mutateAsync(id);
      toast.success(`Putting the ${noun} back — follow it in the chat.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It couldn’t be put back');
    }
  };
  return (
    <Popover onOpenChange={() => setConfirm(null)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Versions" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><History className="size-4" /></button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Versions</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="border-b border-border px-3.5 py-2.5 text-[0.8125rem] font-medium">Versions</div>
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {rows.map((j) => (
            <li key={j.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
              <span className={cn('mt-1 size-1.5 shrink-0 rounded-full', j.kind === 'BUILD' ? 'bg-foreground/50' : undone.has(j.id) ? 'bg-border-strong' : 'bg-success')} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className={cn('truncate text-[0.8125rem]', undone.has(j.id) ? 'text-muted-foreground line-through' : 'text-foreground')}>
                  {j.kind === 'BUILD' ? `Build #${j.number}` : j.title ?? j.prompt?.split('\n')[0] ?? `Change #${j.number}`}
                </p>
                <p className="text-[0.6875rem] text-faint">{j.kind === 'BUILD' ? `The ${noun} as built` : undone.has(j.id) ? 'Undone' : 'Change'} · {ago(j.endedAt)}</p>
              </div>
              {j.kind === 'CHANGE' && !undone.has(j.id) && (
                <button type="button" disabled={busy || undo.isPending} onClick={() => restore(j.id)} className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[0.6875rem] disabled:opacity-40', confirm === j.id ? 'bg-danger-soft text-danger' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                  <Undo2 className="size-3" /> {confirm === j.id ? 'Sure?' : j.id === latest?.id ? 'Undo' : 'Restore before'}
                </button>
              )}
            </li>
          ))}
          {!rows.length && <li className="px-3.5 py-3 text-[0.8125rem] text-muted-foreground">No versions yet.</li>}
        </ul>
        <p className="border-t border-border px-3.5 py-2 text-[0.6875rem] leading-relaxed text-faint">“Restore before” puts the {noun} back to how it was before that change — later changes go with it.</p>
      </PopoverContent>
    </Popover>
  );
}

function SignIns({ logins }: { logins: NonNullable<Project['preview']>['logins'] }) {
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Demo sign-ins" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><KeyRound className="size-4" /></button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Demo sign-ins</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-80 space-y-2.5">
        <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">Demo people, one per role. Sign in as any of them in the preview — your Studio session isn’t affected.</p>
        <ul className="space-y-2">
          {logins.map((l) => (
            <li key={l.email} className="rounded-lg border border-border bg-background/60 px-3 py-2">
              <div className="text-[0.75rem] font-medium text-foreground">{l.label}</div>
              <div className="mt-1 flex items-center justify-between gap-2"><span className="studio-num truncate text-[0.75rem] text-muted-foreground">{l.email}</span><CopyButton value={l.email} label={`Copy ${l.email}`} /></div>
              <div className="flex items-center justify-between gap-2"><span className="studio-num text-[0.75rem] text-muted-foreground">{l.password}</span><CopyButton value={l.password} label="Copy the password" /></div>
            </li>
          ))}
          {!logins.length && <li className="text-[0.8125rem] text-muted-foreground">This app has no seeded accounts.</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function WorkspaceTopBar({
  slug, project, jobs, pages, here, onGo, device, onDevice, onReload, follow, onFollow, chatOpen, onChat, onWake, waking, view, onView, extra,
}: {
  /** A website's own controls (its Inbox), in place of the demo sign-ins an app has. */
  extra?: React.ReactNode;
  slug: string; project: Project; jobs: Job[]; pages: AppPage[];
  /** The page open in the preview (path and query, as the app says). */
  here: string;
  onGo: (path: string) => void;
  device: Device; onDevice: (d: Device) => void; onReload: () => void;
  follow: boolean; onFollow: (on: boolean) => void;
  chatOpen: boolean; onChat: () => void;
  onWake: () => void; waking: boolean;
  /** Small screens show one pane at a time. */
  view: 'chat' | 'preview' | null; onView: (v: 'chat' | 'preview') => void;
}) {
  const groups = (() => {
    const out = new Map<string, AppPage[]>();
    for (const pg of pages) out.set(pg.surface ?? 'app', [...(out.get(pg.surface ?? 'app') ?? []), pg]);
    return [...out];
  })();
  const bare = here.split(/[?#]/)[0] || '/';
  const current = pages.find((p) => p.path === bare);
  const webUrl = project.preview?.webUrl ?? '';
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-background px-2 sm:gap-1.5 sm:px-3">
      <IconLink label="Back to the project" href={`/p/${slug}`}><ArrowLeft className="size-4" /></IconLink>
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex h-8 max-w-56 min-w-0 items-center gap-1.5 rounded-md px-2 text-[0.875rem] font-medium hover:bg-muted">
          <span className="truncate">{project.name}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel className="flex items-center justify-between font-normal"><span className="text-muted-foreground">Project</span><StatusMark status={project.status} /></DropdownMenuLabel>
          <DropdownMenuSeparator />
          {STAGES.map((s) => (
            <DropdownMenuItem key={s.key} asChild><Link href={`/p/${slug}${s.key ? `/${s.key}` : ''}`}>{s.key === 'spec' && project.kind === 'SITE' ? 'Plan' : s.label}</Link></DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild><Link href="/">All projects</Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Versions slug={slug} jobs={jobs} />

      {view && (
        <div role="tablist" aria-label="Show" className="ml-auto flex rounded-lg bg-muted p-0.5 text-[0.75rem] lg:hidden">
          {(['preview', 'chat'] as const).map((v) => (
            <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => onView(v)} className={cn('h-7 rounded-md px-2.5 capitalize', view === v ? 'bg-card text-foreground shadow-[var(--shadow-sm)]' : 'text-muted-foreground')}>{v}</button>
          ))}
        </div>
      )}

      <div className={cn('mx-auto hidden min-w-0 items-center gap-1 md:flex', view === 'chat' && 'md:hidden lg:flex')}>
        <div role="group" aria-label="Device" className="flex items-center">
          {([['desktop', 'Desktop', Monitor], ['tablet', 'Tablet', Tablet], ['phone', 'Phone', Smartphone]] as const).map(([k, label, Icon]) => (
            <IconButton key={k} label={label} active={device === k} onClick={() => onDevice(k)}><Icon className="size-4" /></IconButton>
          ))}
        </div>
        <IconButton label="Reload" onClick={onReload}><RotateCw className="size-3.5" /></IconButton>
        <Select value={current?.path ?? ''} onValueChange={onGo}>
          <SelectTrigger aria-label="Page" className="h-8 w-[min(26rem,38vw)] min-w-44 rounded-full border-border-strong bg-card pl-3 text-[0.8125rem]">
            <span className="flex min-w-0 items-center gap-2">
              <Globe className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate text-foreground">{current?.title ?? (pages.length ? 'This page' : 'Home')}</span>
              <span className="studio-num truncate text-[0.75rem] text-faint">{here}</span>
            </span>
          </SelectTrigger>
          <SelectContent position="popper" align="center" sideOffset={6} className="max-h-[min(28rem,70vh)] min-w-[var(--radix-select-trigger-width)]">
            {groups.map(([surface, list]) => (
              <SelectGroup key={surface}>
                <SelectLabel>{human(surface)}</SelectLabel>
                {list.map((pg) => (
                  <SelectItem key={pg.id} value={pg.path} disabled={pg.param}>
                    {pg.title}<span className="studio-num ml-2 text-[0.6875rem] text-faint">{pg.param ? 'open one from a list' : pg.path}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <IconLink label="Open in a new tab" href={`${webUrl}${here}`} external><ArrowUpRight className="size-4" /></IconLink>
      </div>

      <div className={cn('flex items-center gap-1', !view && 'ml-auto md:ml-0')}>
        {!project.preview?.awake && (
          <button type="button" onClick={onWake} disabled={waking} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-2.5 text-[0.8125rem] hover:bg-muted disabled:opacity-50">
            <Power className="size-3.5" /> {waking ? 'Waking…' : 'Wake'}
          </button>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <label className="hidden h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[0.8125rem] text-muted-foreground hover:bg-muted sm:inline-flex">
              <Switch checked={follow} onCheckedChange={onFollow} aria-label="Follow Studio" className="scale-90" />
              Follow
            </label>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-60">While Studio works, the preview opens each page it changes and shows the change as it lands.</TooltipContent>
        </Tooltip>
        {project.kind === 'SITE' ? extra : <SignIns logins={project.preview?.logins ?? []} />}
        <span className="hidden lg:contents">
          <IconButton label={chatOpen ? 'Hide the chat' : 'Show the chat'} onClick={onChat}>{chatOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}</IconButton>
        </span>
      </div>
    </header>
  );
}
