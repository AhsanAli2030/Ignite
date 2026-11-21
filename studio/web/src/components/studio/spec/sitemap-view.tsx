'use client';

/**
 * The app's site map, drawn like the website Plan's: each area with its menu, and a card per page — its title and
 * address, then what it is made of. A page's card shows the best there is of it: the page itself once it is built
 * (its screenshot), the writer's sketch while it is being written, its sections once its mapper has mapped them (what
 * each section shows, the moves people make there), or a quiet skeleton of its kind until then. In a one-run Build the
 * cards change while you watch: mapped, written by writer 3, checked, ready.
 */
import { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, Check } from 'lucide-react';
import type { DesignTokens, PageMapSection, ScreenPage, ScreensPlan } from 'studio-shared';
import { Dots, Eyebrow } from '@/components/studio/primitives';
import type { PageDrafts } from '@/components/studio/build/build-stage';
import type { BuildPage } from '@/components/studio/build/build-state';
import { PageSketch } from '@/components/studio/build/page-sketch';
import { apiUrl } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

export const human = (s: string) => s.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Who a page is for, in the brief's own words ("Shop owner"): its roles, else its area's, else nothing yet (a draft). */
export const roleWords = (r: string, labels: Record<string, string>) => r.split('|').map((x) => { const k = x.replace(/^@/, ''); return labels[k] ?? human(k.toLowerCase()); }).join(', ');
export function whoSees(p: ScreenPage, area: ScreensPlan['surfaces'][string] | undefined, labels: Record<string, string>): string | null {
  if (p.roles) return roleWords(p.roles, labels);
  if (!area) return null;
  return area.access === 'public' ? 'Everyone' : roleWords(area.access, labels);
}
export const plainTitle = (p: { title: string; id: string }) => p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || human(p.id);
export const KIND: Record<string, string> = { home: 'Home', list: 'List', record: 'Record', dashboard: 'Dashboard', form: 'Form', auth: 'Sign-in', content: 'Page', inbox: 'Inbox', messages: 'Messages', settings: 'Settings' };

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
/** A page of a plan still being written, as far as it has the shape of one (an id, an area, an address, a title). */
export function asPage(v: unknown): ScreenPage | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  const [id, surface, path, title] = [text(p.id), text(p.surface), text(p.path), text(p.title)];
  if (!id || !surface || !path || !title) return null;
  const roles = Array.isArray(p.roles) ? p.roles.filter((x) => typeof x === 'string').join('|') : text(p.roles);
  const map = p.map && typeof p.map === 'object' && Array.isArray((p.map as { sections?: unknown }).sections) ? (p.map as ScreenPage['map']) : undefined;
  return {
    id, surface, path, title, ...(roles ? { roles } : {}), kind: (text(p.kind) ?? 'content') as ScreenPage['kind'], ...(text(p.entity) ? { entity: text(p.entity) } : {}),
    about: text(p.about) ?? '', ...(p.custom === true ? { custom: true } : {}), ...(map ? { map } : {}),
  };
}

/** A page the build writes straight from the plan (no writer, so no map): its inbox, conversations, settings, a staff console's plain lists, records and forms. */
export function routine(p: ScreenPage, plan: ScreensPlan | null): boolean {
  if (p.custom) return false;
  if (p.kind === 'inbox' || p.kind === 'messages' || p.kind === 'settings') return true;
  const area = plan?.surfaces[p.surface];
  return !!area && area.layout === 'console' && !!p.entity && area.home !== p.id && ['list', 'record', 'form'].includes(p.kind);
}

/* ---------- a section, drawn small ---------- */

export function Bar({ w = 'flex-1', strong }: { w?: string; strong?: boolean }) {
  return <span className={cn('block h-1 rounded-full', w, strong ? 'bg-muted-foreground/45' : 'bg-muted-foreground/20')} />;
}

/** What a mapped section holds, drawn in a line or three: a table, a form's fields, a record's facts, its buttons. */
export function SectionWire({ s, kind, accent }: { s: PageMapSection; kind: string; accent?: string }) {
  const fields = s.shows?.fields ?? [];
  const cols = Math.max(2, Math.min(4, fields.length || 3));
  const meta = [s.shows?.entity, fields.length ? `${fields.length} field${fields.length === 1 ? '' : 's'}` : '', s.actions?.length ? `${s.actions.length} action${s.actions.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  const table = !!s.shows && (kind === 'list' || fields.length > 3) && kind !== 'form';
  const form = !!s.shows && kind === 'form';
  return (
    <div className="spec-node-in rounded-[4px] border border-border/70 bg-background/50 px-1.5 py-1.5" title={s.intent}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-[0.5625rem] font-medium uppercase tracking-[0.12em] text-muted-foreground">{s.title}</span>
        {meta && <span className="shrink-0 truncate text-[0.5625rem] text-faint">{meta}</span>}
      </div>
      <div className="mt-1.5 space-y-1">
        {table && [0, 1, 2].map((r) => (
          <div key={r} className="flex gap-1">{Array.from({ length: cols }, (_, c) => <Bar key={c} strong={r === 0} />)}</div>
        ))}
        {form && [0, 1].map((r) => (
          <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>
        ))}
        {!!s.shows && !table && !form && [0, 1].map((r) => (
          <div key={r} className="flex gap-1.5"><Bar w="w-1/4" strong /><Bar w="w-1/2" /></div>
        ))}
        {!s.shows && <><Bar w="w-4/5" /><Bar w="w-3/5" /></>}
        {(!!s.actions?.length || !!s.links?.length) && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {(s.actions ?? []).slice(0, 3).map((a) => <span key={a} className="block h-2 w-8 rounded-full bg-primary/70" style={accent ? { background: accent } : undefined} title={a} />)}
            {(s.links ?? []).slice(0, 2).map((l) => <span key={l} className="inline-flex items-center gap-0.5 text-[0.5rem] text-faint"><ArrowRight className="size-2" />{human(l)}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** A page not mapped yet, drawn as its kind: a list's rows, a record's facts, a form's fields, a home's blocks. */
export function KindWire({ kind }: { kind: string }) {
  if (kind === 'list') return <div className="space-y-1.5">{[0, 1, 2, 3].map((r) => <div key={r} className="flex gap-1">{[0, 1, 2].map((c) => <Bar key={c} strong={r === 0} />)}</div>)}</div>;
  if (kind === 'form' || kind === 'settings' || kind === 'auth') return <div className="space-y-1.5">{[0, 1, 2].map((r) => <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>)}</div>;
  if (kind === 'record') return <div className="space-y-1.5"><Bar w="w-2/5" strong />{[0, 1, 2].map((r) => <div key={r} className="flex gap-1.5"><Bar w="w-1/4" /><Bar w="w-1/2" /></div>)}</div>;
  return <div className="space-y-1.5"><span className="block h-6 rounded-[3px] bg-muted-foreground/10" /><div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((c) => <span key={c} className="block h-4 rounded-[3px] border border-border" />)}</div></div>;
}

/* ---------- a page's card ---------- */

/** Who a page's writer is, in words: "Writer 3", "From the plan", "Simplified", a fixer. */
export function byWords(by?: string): string | null {
  if (!by) return null;
  const n = /^w(\d+)$/.exec(by)?.[1];
  if (n) return `Writer ${n}`;
  if (/^r\d+$/.test(by)) return 'A fresh writer';
  if (by === 'recipe') return 'From the plan';
  if (by === 'fallback') return 'Simplified';
  if (by === 'Sonnet' || by === 'Opus') return `Fixer · ${by}`;
  return null;
}

export type CardState = { label: string; tone: 'quiet' | 'work' | 'warn' | 'bad' | 'ok'; spin?: boolean };

export function cardState(p: ScreenPage, b: BuildPage | undefined, drafting: boolean, plan: ScreensPlan | null, mapping: boolean): CardState {
  if (b?.state === 'ready') return { label: b.by === 'fallback' ? 'Simplified' : byWords(b.by) === 'From the plan' ? 'Ready · from the plan' : 'Ready', tone: b.by === 'fallback' ? 'warn' : 'ok' };
  if (b?.state === 'failed') return { label: 'Needs work', tone: 'bad' };
  if (b?.state === 'fixing') return { label: `Fixing${b.errors ? ` ${b.errors}` : ''}`, tone: 'warn', spin: true };
  if (b?.state === 'checking') return { label: 'Checking', tone: 'work', spin: true };
  if (b?.state === 'writing' || drafting) return { label: `Writing${byWords(b?.by) ? ` · ${byWords(b?.by)}` : ''}`, tone: 'work', spin: true };
  if (p.map) return { label: 'Mapped', tone: 'quiet' };
  if (routine(p, plan)) return { label: 'From the plan', tone: 'quiet' };
  return mapping ? { label: 'Mapping', tone: 'work', spin: true } : { label: 'Planned', tone: 'quiet' };
}

export const TONE: Record<CardState['tone'], string> = {
  quiet: 'bg-muted text-muted-foreground',
  work: 'bg-primary/10 text-primary',
  warn: 'bg-warning-soft text-warning',
  bad: 'bg-danger/10 text-danger',
  ok: 'bg-success-soft text-success',
};

function PageCard({ p, b, draft, plan, mapping, design, lands, i, who, webUrl }: {
  p: ScreenPage; b?: BuildPage; draft?: PageDrafts[string]; plan: ScreensPlan | null; mapping: boolean; design: DesignTokens | null; lands: string[]; i: number; who: string | null; webUrl?: string | null;
}) {
  // a photographed page opens in the running app, at the address it was photographed at (a record page: one record)
  const at = b?.shotPath ?? (p.path.includes('[') ? null : p.path);
  const open = b?.shot && webUrl && at ? `${webUrl}${at}` : null;
  const writing = !!draft?.sketch.length && (!b?.state || b.state === 'planned' || b.state === 'writing');
  const state = cardState(p, b, writing, plan, mapping);
  const sketch = writing ? draft!.sketch : b?.sketch?.length && b.state !== 'planned' ? b.sketch : null;
  const sections = p.map?.sections ?? [];
  const actions = sections.reduce((n, s) => n + (s.actions?.length ?? 0), 0);
  const accent = design?.colors.primary;
  return (
    <li className="studio-rise" style={{ animationDelay: `${Math.min(i, 9) * 50}ms` }}>
      <article className={cn(
        'flex h-full flex-col rounded-lg border bg-card transition-colors duration-500',
        state.tone === 'work' ? 'border-primary/50 shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_12%,transparent)]' : state.tone === 'ok' ? 'border-success/35' : state.tone === 'bad' ? 'border-danger/40' : 'border-border',
      )}>
        <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
          <span className="studio-display min-w-0 truncate text-[1.125rem]">{plainTitle(p)}</span>
          <span className="studio-num min-w-0 truncate text-meta text-faint">{p.path}</span>
        </header>
        <div className="flex flex-1 flex-col gap-1.5 px-3 py-3">
          <div className="mb-0.5 flex flex-wrap gap-1 text-[0.625rem]">
            <span className="rounded-full border border-border px-1.5 py-px text-muted-foreground">{KIND[p.kind] ?? p.kind}</span>
            {p.entity && <span className="rounded-full border border-border px-1.5 py-px text-muted-foreground">{p.entity}</span>}
            {who && <span className="rounded-full border border-border px-1.5 py-px text-muted-foreground">{who}</span>}
            {lands.length > 0 && <span className="rounded-full bg-primary/10 px-1.5 py-px text-primary">{lands.join(', ')} land here</span>}
          </div>
          {b?.shot ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API */}
              <img src={apiUrl(b.shot)} alt={`The ${plainTitle(p)} page`} className="studio-rise aspect-[16/10] w-full rounded-md border border-border object-cover object-top" />
              {open && (
                <a href={open} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-meta text-primary hover:underline">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden />
                  Live · open <ArrowUpRight className="size-3" />
                </a>
              )}
            </>
          ) : sketch ? (
            <div className="relative overflow-hidden rounded-md border border-border">
              <PageSketch sketch={sketch} design={design} building={writing || state.spin} />
            </div>
          ) : sections.length ? (
            sections.map((s) => <SectionWire key={s.id} s={s} kind={p.kind} accent={accent} />)
          ) : (
            <div className={cn('relative overflow-hidden rounded-[4px] border border-dashed border-border px-2 py-2', state.spin && 'opacity-80')}>
              {state.spin && <div className="build-shimmer absolute inset-0" aria-hidden />}
              <KindWire kind={p.kind} />
              <p className="mt-2 line-clamp-2 text-[0.6875rem] leading-snug text-faint">{p.about}</p>
            </div>
          )}
        </div>
        <footer className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-meta text-muted-foreground">
          <span className="min-w-0 truncate">{sections.length ? `${sections.length} section${sections.length === 1 ? '' : 's'}${actions ? ` · ${actions} action${actions === 1 ? '' : 's'}` : ''}` : routine(p, plan) ? 'Built from the plan' : 'From its one line'}</span>
          <span className={cn('flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[0.625rem]', TONE[state.tone])}>
            {state.spin ? <Dots className="text-current" /> : state.tone === 'ok' ? <Check className="size-2.5" /> : null}
            {state.label}
          </span>
        </footer>
      </article>
    </li>
  );
}

/* ---------- the site map ---------- */

export function SitemapView({ screens, draft, live, working, pages, drafts, design, mapping = false, roleLabels = {}, webUrl = null }: {
  screens: ScreensPlan | null;
  /** the frame as the screens agent is writing it (live) */
  draft: ScreenPage[] | null;
  live: boolean;
  /** the frame is being planned */
  working: boolean;
  /** a one-run Build's pages: where each is, who wrote it, its sketch and screenshot */
  pages?: BuildPage[];
  /** what each writer has written of its page so far (live) */
  drafts?: PageDrafts;
  design?: DesignTokens | null;
  /** the mappers are at work */
  mapping?: boolean;
  /** the brief's names for its roles (OWNER → "Shop owner") */
  roleLabels?: Record<string, string>;
  /** the app running while it is built: a photographed page opens there */
  webUrl?: string | null;
}) {
  const all = useMemo(() => ((working && draft?.length ? draft : screens?.pages) ?? []).map(asPage).filter((p): p is ScreenPage => !!p), [working, draft, screens]);
  const surfaces = screens?.surfaces ?? {};
  const built = useMemo(() => new Map((pages ?? []).map((b) => [b.id, b])), [pages]);
  const lands = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const [role, page] of Object.entries(screens?.auth?.landing ?? {})) if (role !== '*') out.set(page, [...(out.get(page) ?? []), roleLabels[role] ?? human(role.toLowerCase())]);
    return out;
  }, [screens, roleLabels]);
  const areas = useMemo(() => {
    const out = new Map<string, ScreenPage[]>();
    for (const p of all) out.set(p.surface, [...(out.get(p.surface) ?? []), p]);
    return [...out];
  }, [all]);
  const mapped = all.filter((p) => p.map).length;
  const ready = all.filter((p) => built.get(p.id)?.state === 'ready').length;

  if (!all.length) {
    return working || live ? (
      <section className="space-y-4 rounded-lg border border-dashed border-border-strong p-6" aria-label="Planning the site map">
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><Dots className="text-primary" /> {working ? 'Planning every page, the areas and the way around them…' : 'The site map is planned once the data model is ready.'}</p>
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="relative h-44 overflow-hidden rounded-lg border border-dashed border-border bg-card">
              <div className="build-shimmer absolute inset-0" style={{ animationDelay: `${i * 260}ms` }} aria-hidden />
            </li>
          ))}
        </ul>
      </section>
    ) : (
      <p className="rounded-lg border border-dashed border-border-strong px-5 py-10 text-center text-sm leading-relaxed text-muted-foreground">This spec has no site map yet: the build plans the pages first, then writes them.</p>
    );
  }

  return (
    <div className="space-y-9">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
        <span className="studio-num text-foreground">{all.length} pages</span>
        <span>· <span className="studio-num">{mapped}</span> mapped section by section</span>
        {pages && <span>· <span className="studio-num">{ready}</span> built</span>}
        {(working || mapping) && <span className="flex items-center gap-1.5 text-primary"><Dots className="text-primary" /> {working ? 'Planning the site map' : 'Mapping pages, several at once'}</span>}
      </p>
      {areas.map(([surface, list]) => {
        const area = surfaces[surface];
        const items = area?.menu ? (screens?.menus?.[area.menu] ?? []).flatMap((g) => g.items).map((x) => x.label) : [];
        return (
          <section key={surface} aria-label={human(surface)} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <Eyebrow>{area?.access === 'public' ? 'Public site' : `${human(surface)}${area?.layout === 'console' ? ' console' : ' area'}`} <span className="text-faint">· {list.length}</span></Eyebrow>
              {area && <span className="studio-num text-[0.6875rem] text-faint">{area.basePath} · {area.access === 'public' ? 'everyone' : roleWords(area.access, roleLabels)}</span>}
            </div>
            <div className="flex items-center gap-4 overflow-hidden rounded-lg border border-border bg-card px-4 py-3">
              <Eyebrow>Menu</Eyebrow>
              <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 text-sm text-foreground/85">
                {(items.length ? items : list.slice(0, 5).map(plainTitle)).slice(0, 7).map((l, n) => <span key={`${l}-${n}`} className="truncate">{l}</span>)}
              </div>
              <span className="shrink-0 rounded-md px-2.5 py-1 text-[0.75rem]" style={{ background: design?.colors.primary ?? 'var(--primary)', color: design?.colors.primaryForeground ?? 'var(--primary-foreground)' }}>
                {area?.access === 'public' ? 'Sign in' : 'Account'}
              </span>
            </div>
            <ol className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((p, i) => <PageCard key={p.id} p={p} b={built.get(p.id)} draft={drafts?.[p.id]} plan={screens} mapping={mapping} design={design ?? null} lands={lands.get(p.id) ?? []} i={i} who={whoSees(p, area, roleLabels)} webUrl={webUrl} />)}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
