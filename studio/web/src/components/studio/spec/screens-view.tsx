'use client';

/**
 * The Spec page's Screens tab: every page the screens agent planned, area by area, with what each one is for,
 * and the way each person gets around (menus, and where each role lands after signing in). Live while the
 * agent writes its plan: the pages appear one by one as each is complete. Approving the spec approves them,
 * and the build writes every page in this list, several at once.
 */
import { useMemo } from 'react';
import type { ScreenPage, ScreensPlan } from 'studio-shared';
import { Dots, Eyebrow } from '@/components/studio/primitives';
import { cn } from '@/lib/utils';

const human = (s?: string) => (s ?? '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const roleWords = (r?: string) => (r ? r.split('|').map((x) => human(x.replace(/^@/, '').toLowerCase())).join(', ') : '');
const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
/** A title as people read it: a record page's template ("Order {$page.order.number}") without its placeholders. */
const plainTitle = (p: ScreenPage) => p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || human(p.entity ?? p.id);

/**
 * A page of a plan still being written comes as the agent typed it, before any check: only what has the shape
 * of a page is drawn (an id, an area, a path and a title), and roles typed as a list read as one expression.
 */
function asPage(v: unknown): ScreenPage | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  const [id, surface, path, title] = [text(p.id), text(p.surface), text(p.path), text(p.title)];
  if (!id || !surface || !path || !title) return null;
  const roles = Array.isArray(p.roles) ? p.roles.filter((x) => typeof x === 'string').join('|') : text(p.roles);
  // the page's site map, once its mapper set it (checked on the server: kept as it came)
  const map = p.map && typeof p.map === 'object' && Array.isArray((p.map as { sections?: unknown }).sections) ? (p.map as ScreenPage['map']) : undefined;
  return { id, surface, path, title, ...(roles ? { roles } : {}), kind: (text(p.kind) ?? 'content') as ScreenPage['kind'], ...(text(p.entity) ? { entity: text(p.entity) } : {}), about: text(p.about) ?? '', ...(p.custom === true ? { custom: true } : {}), ...(map ? { map } : {}) };
}

/** A page's sections, as its mapper decided them: what each shows and lets people do. */
function MapList({ page }: { page: ScreenPage }) {
  const sections = page.map?.sections ?? [];
  if (!sections.length) return null;
  return (
    <ol className="mt-2 space-y-1 border-t border-border pt-2">
      {sections.map((s, i) => (
        <li key={s.id} className="text-[0.75rem] leading-snug">
          <span className="studio-num mr-1.5 text-faint">{i + 1}</span>
          <span className="text-foreground/90">{s.title}</span>
          {s.shows ? <span className="text-muted-foreground"> · {s.shows.entity}{s.shows.fields.length ? ` (${s.shows.fields.slice(0, 4).join(', ')}${s.shows.fields.length > 4 ? '…' : ''})` : ''}</span> : null}
          {s.actions?.length ? <span className="text-primary"> · {s.actions.length} action{s.actions.length === 1 ? '' : 's'}</span> : null}
        </li>
      ))}
    </ol>
  );
}

const KIND: Record<string, string> = {
  home: 'Home', list: 'List', record: 'Record', dashboard: 'Dashboard', form: 'Form', auth: 'Sign-in', content: 'Page', inbox: 'Inbox', settings: 'Settings',
};

/** An area's name as people say it: the public site, the customer area, the staff console. */
function areaName(key: string, s?: ScreensPlan['surfaces'][string]): string {
  if (s?.access === 'public') return 'Public site';
  return s?.layout === 'console' ? `${human(key)} console` : `${human(key)} area`;
}

export function ScreensView({ screens, draft, live, working }: {
  screens: ScreensPlan | null; draft: ScreenPage[] | null; live: boolean; working: boolean;
}) {
  // while the agent writes, its draft is newer than the last plan it set
  const pages = useMemo(() => ((working && draft?.length ? draft : screens?.pages) ?? []).map(asPage).filter((p): p is ScreenPage => !!p), [working, draft, screens]);
  const surfaces = screens?.surfaces ?? {};
  const areas = useMemo(() => {
    const out = new Map<string, ScreenPage[]>();
    for (const p of pages) out.set(p.surface, [...(out.get(p.surface) ?? []), p]);
    return [...out];
  }, [pages]);
  const title = (id: string) => { const p = pages.find((x) => x.id === id); return p ? plainTitle(p) : human(id); };

  if (!pages.length) {
    return working ? (
      <section className="space-y-4 rounded-lg border border-dashed border-border-strong p-6" aria-label="Planning the screens">
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><Dots className="text-primary" /> The screens agent is planning every page and the way around them…</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="relative h-24 overflow-hidden rounded-lg border border-dashed border-border bg-card">
              <div className="build-shimmer absolute inset-0" style={{ animationDelay: `${i * 260}ms` }} aria-hidden />
            </li>
          ))}
        </ul>
      </section>
    ) : (
      <p className="rounded-lg border border-dashed border-border-strong px-5 py-10 text-center text-sm leading-relaxed text-muted-foreground">
        {live ? 'The screens are planned once the data model and workflows are written.' : 'This spec has no screens plan yet: the build plans the pages first, then writes them.'}
      </p>
    );
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-7">
        {areas.map(([surface, list]) => (
          <section key={surface} aria-label={areaName(surface, surfaces[surface])} className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <Eyebrow>{areaName(surface, surfaces[surface])} <span className="text-faint">· {list.length}</span></Eyebrow>
              {surfaces[surface] && <span className="studio-num text-[0.6875rem] text-faint">{surfaces[surface].basePath} · {surfaces[surface].access === 'public' ? 'everyone' : roleWords(surfaces[surface].access)}</span>}
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {list.map((p, i) => (
                <li key={p.id} className="spec-node-in rounded-lg border border-border bg-card px-3.5 py-3" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-[0.9375rem] text-foreground">{plainTitle(p)}</span>
                    <span className={cn('shrink-0 rounded-full border px-1.5 py-px text-[0.625rem]', p.kind === 'dashboard' ? 'border-primary/40 text-primary' : 'border-border text-muted-foreground')}>{KIND[p.kind] ?? p.kind}</span>
                  </div>
                  <div className="studio-num mt-0.5 truncate text-[0.6875rem] text-faint">{p.path}{p.roles ? ` · ${roleWords(p.roles)}` : ''}</div>
                  {p.about && <p className="mt-1.5 line-clamp-2 text-meta leading-snug text-muted-foreground">{p.about}</p>}
                  <MapList page={p} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {working && <p className="flex items-center gap-2.5 text-meta text-muted-foreground"><Dots className="text-primary" /> Still planning…</p>}
      </div>

      {screens && (
        <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start" aria-label="Getting around">
          {!!Object.keys(screens.auth?.landing ?? {}).length && (
            <section className="space-y-2">
              <Eyebrow>After signing in</Eyebrow>
              <ul className="divide-y divide-border border-y border-border text-[0.8125rem]">
                {Object.entries(screens.auth.landing).map(([role, page]) => (
                  <li key={role} className="flex justify-between gap-3 py-1.5"><span className="text-muted-foreground">{role === '*' ? 'Anyone else' : roleWords(role)}</span><span className="truncate text-foreground">{title(page)}</span></li>
                ))}
              </ul>
            </section>
          )}
          {Object.entries(screens.menus ?? {}).map(([menu, sections]) => (
            <section key={menu} className="space-y-2">
              <Eyebrow>{human(menu)} menu</Eyebrow>
              {sections.map((sec, si) => (
                <div key={`${menu}-${si}`} className="space-y-1">
                  <div className="text-[0.6875rem] uppercase tracking-wide text-faint">{sec.label}{sec.roles ? ` · ${roleWords(sec.roles)}` : ''}</div>
                  <ul className="space-y-0.5 text-[0.8125rem]">
                    {sec.items.map((it, ii) => (
                      <li key={`${it.label}-${ii}`} className="flex items-center justify-between gap-2">
                        <span className="truncate text-foreground/85">{it.label}</span>
                        {it.badge ? <span className="shrink-0 rounded-full bg-primary/10 px-1.5 text-[0.625rem] text-primary">count</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </aside>
      )}
    </div>
  );
}
