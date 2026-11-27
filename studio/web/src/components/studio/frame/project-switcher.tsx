'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/kiln/icon';
import { toast } from '@/components/kiln/toast';
import { useArchiveProject, useProjects } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import { useDetail } from '@/lib/studio/detail';
import { homeHref, statusWords } from '@/lib/studio/views';
import { cn } from '@/lib/utils';
import { useWorkspace } from './workspace-frame';

const DOT = { heat: 'k-switcher__dot--live', ok: '', danger: 'k-switcher__dot--draft', muted: 'k-switcher__dot--draft' } as const;

/**
 * Kiln ProjectSwitcher, from the project's name in the top bar: find another project, or this one's Usage and Archive.
 * Focus stays in the search; ↓ ↑ move the cursor (it starts on the current project), ↵ picks, Esc closes.
 */
export function ProjectSwitcher({ slug }: { slug: string }) {
  const { project, setSheet } = useWorkspace();
  const [open, setOpen] = useState(false);
  // (the list is read again only while the switcher is open: it is mounted on every project page)
  const { data } = useProjects({ live: open });
  const [detail] = useDetail();
  const router = useRouter();
  const archive = useArchiveProject(slug);
  const [instant, setInstant] = useState(false);
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(0);
  const anchor = useRef<HTMLDivElement>(null);
  const trig = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const archived = project?.status === 'ARCHIVED';
  const projects = (data ?? []).filter((p) => p.status !== 'ARCHIVED' || p.slug === slug);
  const shown = projects.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const actions = [
    { icon: 'chart-bar', label: 'Usage', run: () => setSheet('usage') },
    {
      icon: 'archive', label: archived ? 'Unarchive' : 'Archive',
      run: () => archive.mutate(!archived, { onSuccess: () => toast({ text: archived ? 'Unarchived' : 'Archived' }), onError: (e) => toast.error(actionFailed(e, archived ? 'Studio couldn’t unarchive this project.' : 'Studio couldn’t archive this project.')) }),
    },
    { icon: 'plus', label: 'New project', run: () => router.push('/?new=1') },
  ];
  const rows = [...shown.map((p) => () => router.push(homeHref(p))), ...actions.map((a) => a.run)];

  const close = (kbd: boolean, back = kbd) => {
    setInstant(kbd);
    setOpen(false);
    if (back) trig.current?.focus();
  };
  const show = (kbd: boolean) => {
    setQ('');
    setCur(Math.max(0, projects.findIndex((p) => p.slug === slug)));
    setInstant(kbd);
    setOpen(true);
  };
  const pick = (i: number) => { close(false); rows[i]?.(); };
  const search = (v: string) => {
    setQ(v);
    const n = projects.filter((p) => p.name.toLowerCase().includes(v.trim().toLowerCase())).length;
    setCur(n ? 0 : n + actions.length - 1);   // no match: the cursor rests on New project, so ↵ starts one
  };

  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) { setInstant(false); setOpen(false); } };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = rows.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur((c) => (c + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCur((c) => (c - 1 + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(cur); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(true, false);
  };

  const option = (i: number) => ({ id: `k-sw-${i}`, role: 'option', 'aria-selected': cur === i, onMouseMove: () => setCur(i), onClick: () => pick(i) });
  const action = (j: number) => {
    const a = actions[j];
    return <div className="k-menu__item" {...option(shown.length + j)}><Icon name={a.icon} /><span className="k-menu__label">{a.label}</span></div>;
  };

  return (
    <div className="k-switcher-anchor" ref={anchor}>
      <button ref={trig} type="button" className="k-topbar__crumb" aria-haspopup="dialog" aria-expanded={open} aria-label={project?.name ? undefined : 'Switch project'} onClick={(e) => (open ? close(e.detail === 0) : show(e.detail === 0))}>
        <span className="k-topbar__name" data-trunc>{project?.name ?? ''}</span>
        <Icon name="caret-down" size="sm" />
      </button>
      <div
        className="k-menu k-switcher"
        role="dialog"
        aria-label="Switch project"
        data-open={open ? '' : undefined}
        data-instant={instant ? '' : undefined}
        data-empty={q.trim() && !shown.length ? '' : undefined}
        onKeyDown={onKeyDown}
      >
        <div className="k-switcher__search">
          <Icon name="magnifying-glass" size="sm" />
          <input ref={input} type="text" placeholder="Find a project" aria-label="Find a project" autoComplete="off" spellCheck={false} value={q} onChange={(e) => search(e.target.value)} aria-activedescendant={open ? `k-sw-${cur}` : undefined} />
        </div>
        <div className="k-switcher__list" role="listbox" aria-label="Projects">
          {shown.map((p, i) => (
            <div key={p.slug} className="k-switcher__row" aria-current={p.slug === slug ? 'true' : undefined} {...option(i)}>
              <span className={cn('k-switcher__dot', DOT[statusWords(p, detail).tone])} />
              <span className="k-switcher__name" data-trunc>{p.name}</span>
              <span className="k-switcher__status">{statusWords(p, detail).label}</span>
              <Icon name="check" className="k-switcher__check" />
            </div>
          ))}
        </div>
        <div className="k-switcher__empty" role="status" data-trunc>No project called “<b>{q.trim()}</b>”</div>
        <div className="k-menu__sep" role="separator" />
        <div className="k-menu__section" role="presentation" data-trunc>{project?.name}</div>
        {action(0)}
        {action(1)}
        <div className="k-menu__sep" role="separator" />
        {action(2)}
      </div>
    </div>
  );
}
