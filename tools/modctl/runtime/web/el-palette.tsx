'use client';

/**
 * Kit element `commandPalette` (P10, V10): ⌘K (Ctrl+K) from anywhere on the page, or its button: go to a page of the
 * menus the person may see, open a record found by searching every entity they may read (in a workspace app, only this
 * workspace's), or do one of a few things (switch light and dark, sign out). The last records opened come first.
 * `dialog` is a centred palette; `spotlight` sits high and wide, with larger results. The button looks like a search
 * box and says its shortcut.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { FileText, History, LogOut, Moon, Search, SunMoon } from 'lucide-react';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from '@/components/ui/command';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { records } from './api';
import { part, type ElBase } from './el-kit';
import { pathFor, SPEC } from './spec';
import { t } from './text';
import { Icon, useRoles } from './ui';

interface Found {
  entity: string;
  id: string;
  label: string;
  sub?: string;
}

const RECENT = `cc-recent:${SPEC.app.name}`;

function recent(): Found[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as Found[];
  } catch {
    return [];
  }
}

function remember(f: Found) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([f, ...recent().filter((x) => !(x.entity === f.entity && x.id === f.id))].slice(0, 6)));
  } catch {
    // a private window keeps nothing: fine
  }
}

const hrefOf = (f: { entity: string; id: string }) => SPEC.recordPages?.[f.entity]?.replace('[id]', encodeURIComponent(f.id));

export interface CommandPaletteProps extends ElBase {
  /** the button's words (default "Search…") */
  placeholder?: string;
}

/** The palettes on the page, in the order they mounted. */
const MOUNTED: symbol[] = [];

export function ElCommandPalette({ variant = 'dialog', studio, parts, className, placeholder }: CommandPaletteProps) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [found, setFound] = React.useState<Found[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [mac, setMac] = React.useState(true);
  const router = useRouter();
  const roles = useRoles();
  const { resolvedTheme, setTheme } = useTheme();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  React.useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  // ⌘K / Ctrl+K opens one palette: the first on the page (a page that also places one doesn't open two)
  React.useEffect(() => {
    const me = Symbol('palette');
    MOUNTED.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (MOUNTED[0] !== me) return;
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      MOUNTED.splice(MOUNTED.indexOf(me), 1);
    };
  }, []);
  React.useEffect(() => {
    if (!open || q.trim().length < 2) return setFound([]);
    let gone = false;
    setBusy(true);
    const timer = setTimeout(() => {
      records
        .search(q.trim(), 5)
        .then((r) => !gone && setFound(r.data.filter((x) => hrefOf(x))))
        .catch(() => !gone && setFound([]))
        .finally(() => !gone && setBusy(false));
    }, 160);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [q, open]);

  // the pages of every menu this person may see, once each
  const pages = React.useMemo(() => {
    const seen = new Set<string>();
    const out: { label: string; href: string; icon?: string; section: string }[] = [];
    for (const sections of Object.values(SPEC.menus ?? {})) {
      for (const s of sections) {
        if (s.roles?.length && !s.roles.some((r) => roles.includes(r))) continue;
        for (const i of s.items) {
          if (i.roles?.length && !i.roles.some((r) => roles.includes(r))) continue;
          const href = i.href ?? (i.page ? pathFor(i.page) : '');
          if (!href || seen.has(href)) continue;
          seen.add(href);
          out.push({ label: i.label, href, icon: i.icon, section: s.label });
        }
      }
    }
    return out;
  }, [roles]);
  const go = (href: string) => {
    setOpen(false);
    setQ('');
    router.push(href);
  };
  const openRecord = (f: Found) => {
    const href = hrefOf(f);
    if (!href) return;
    remember(f);
    go(href);
  };
  const byEntity = found.reduce<Record<string, Found[]>>((m, f) => ((m[f.entity] ??= []).push(f), m), {});
  const recents = open && !q ? recent().filter((f) => hrefOf(f)) : [];
  const spot = variant === 'spotlight';
  const key = mac ? '⌘K' : 'Ctrl K';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
        {...part('commandPalette', 'trigger', parts, cn('inline-flex h-9 w-full min-w-[12rem] max-w-sm items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm text-muted-foreground outline-none transition hover:border-ring/60 focus-visible:ring-2 focus-visible:ring-ring', className))} data-studio={studio}
      >
        <Search className="h-4 w-4" aria-hidden />
        <span className="flex-1 text-left">{placeholder ?? t('el.palette.search')}</span>
        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium">{key}</kbd>
      </button>
      <CommandDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQ('');
        }}
        title={t('el.palette.title')}
        description={t('el.palette.lead')}
        className={cn(spot ? 'top-[12%] max-w-2xl translate-y-0 sm:max-w-2xl' : 'sm:max-w-lg')}
      >
        <CommandInput value={q} onValueChange={setQ} placeholder={t('el.palette.placeholder')} />
        <CommandList {...part('commandPalette', 'list', parts, cn(spot ? 'max-h-[60vh]' : 'max-h-[50vh]'))}>
          <CommandEmpty>{busy ? t('el.palette.searching') : t('el.palette.nothing')}</CommandEmpty>
          {recents.length > 0 && (
            <CommandGroup heading={t('el.palette.recent')}>
              {recents.map((f) => (
                <CommandItem key={`r-${f.entity}-${f.id}`} value={`recent ${f.entity} ${f.id}`} onSelect={() => openRecord(f)}>
                  <History aria-hidden /> <span className="truncate">{f.label}</span>
                  <CommandShortcut>{SPEC.labels.entities[f.entity]?.name ?? f.entity}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {Object.entries(byEntity).map(([entity, list]) => (
            <CommandGroup key={entity} heading={SPEC.labels.entities[entity]?.plural ?? entity}>
              {list.map((f) => (
                <CommandItem key={`${entity}-${f.id}`} value={`${entity} ${f.id} ${f.label}`} onSelect={() => openRecord(f)} {...part('commandPalette', 'result', parts)}>
                  <FileText aria-hidden /> <span className="truncate">{f.label}</span>
                  {f.sub && <CommandShortcut>{SPEC.labels.states?.[SPEC.entities[entity]?.workflow ?? '']?.[f.sub]?.text ?? f.sub}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {(!q || pages.some((p) => p.label.toLowerCase().includes(q.toLowerCase()))) && (
            <CommandGroup heading={t('el.palette.pages')}>
              {pages
                .filter((p) => !q || p.label.toLowerCase().includes(q.toLowerCase()))
                .map((p) => (
                  <CommandItem key={p.href} value={`page ${p.href} ${p.label}`} onSelect={() => go(p.href)}>
                    <Icon name={p.icon} fallback={FileText} /> <span>{p.label}</span>
                    <CommandShortcut>{p.section}</CommandShortcut>
                  </CommandItem>
                ))}
            </CommandGroup>
          )}
          <CommandSeparator />
          <CommandGroup heading={t('el.palette.do')}>
            <CommandItem value="do theme" onSelect={() => (setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'), setOpen(false))}>
              {resolvedTheme === 'dark' ? <SunMoon aria-hidden /> : <Moon aria-hidden />} {t('el.palette.theme')}
            </CommandItem>
            {signedIn && (
              <CommandItem
                value="do sign out"
                onSelect={async () => {
                  setOpen(false);
                  await authService.logout();
                  logout();
                  router.replace(pathFor(SPEC.auth.signInPage));
                }}
              >
                <LogOut aria-hidden /> {t('el.palette.signOut')}
              </CommandItem>
            )}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
