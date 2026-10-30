'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Check, ChevronsUpDown, LogOut, Moon, Plus, Settings2, Sun } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MOCK, useProjects } from '@/lib/studio/api';
import { useAuthStore } from '@/lib/stores';
import { authService } from '@/lib/services/auth.service';
import { StatusMark } from '../primitives';

/** The wordmark: the name in the serif, with the accent full stop. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`studio-display text-[1.375rem] leading-none tracking-[-0.02em] ${className}`}>
      Studio<span className="text-primary">.</span>
    </span>
  );
}

function ProjectSwitcher() {
  const { slug } = useParams<{ slug?: string }>();
  const { data } = useProjects();
  const router = useRouter();
  const current = data?.find((p) => p.slug === slug);
  if (!slug) return null;
  const active = (data ?? []).filter((p) => p.status !== 'ARCHIVED');
  return (
    <>
      <span aria-hidden className="text-border-strong">/</span>
      <DropdownMenu>
        <DropdownMenuTrigger className="group -mx-1.5 flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[0.9375rem] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate">{current?.name ?? '…'}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-faint group-hover:text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuLabel className="studio-eyebrow">Projects</DropdownMenuLabel>
          {active.map((p) => (
            <DropdownMenuItem key={p.slug} onSelect={() => router.push(`/p/${p.slug}`)} className="flex items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ background: p.accent }} />
                <span className="truncate">{p.name}</span>
              </span>
              {p.slug === slug ? <Check className="size-3.5 text-primary" /> : <StatusMark status={p.status} label="" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => router.push('/?new=1')} className="gap-2 py-2">
            <Plus className="size-3.5" /> New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={dark ? 'Use the light theme' : 'Use the dark theme'}
    >
      <Sun className="hidden size-4 dark:block" />
      <Moon className="size-4 dark:hidden" />
    </button>
  );
}

function Account() {
  const { user, logout, hasRole } = useAuthStore();
  const router = useRouter();
  const initials = user ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}` : '·';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="grid size-8 place-items-center rounded-full border border-border-strong bg-card text-[0.6875rem] font-medium tracking-wide hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account">
        {initials}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-2">
          <div className="text-sm">{user?.fullName}</div>
          <div className="text-meta text-muted-foreground">{user?.email}</div>
        </div>
        <DropdownMenuSeparator />
        {hasRole('ADMIN') && (
          <DropdownMenuItem onSelect={() => router.push('/settings')} className="gap-2">
            <Settings2 className="size-3.5" /> Settings
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          className="gap-2"
          onSelect={async () => {
            await authService.logout();
            logout();
            router.replace('/login');
          }}
        >
          <LogOut className="size-3.5" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopBar() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-[6px] supports-[backdrop-filter]:bg-background/85">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-8">
        <Link href="/" className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Studio — all projects">
          <Wordmark />
        </Link>
        <div className="flex min-w-0 items-center gap-2">
          <ProjectSwitcher />
        </div>
        <div className="ml-auto flex items-center gap-1">
          {MOCK && (
            <span className="studio-eyebrow mr-3 hidden rounded-[4px] border border-border-strong px-2 py-1 md:inline" title="Builds are replayed recordings; only Tidemark has a real generated app">
              Prototype · simulated builds
            </span>
          )}
          <ThemeSwitch />
          <div className="ml-1"><Account /></div>
        </div>
      </div>
    </header>
  );
}
