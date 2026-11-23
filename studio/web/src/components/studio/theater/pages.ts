/**
 * The site map's pages as the canvas reads them, without React: a page of a plan still being written (`asPage`), who it is
 * for, its title in words, the pages the build writes straight from the plan, where a page's card is (planned, mapping,
 * writing, ready …), and the Brief's screens as pages before there is a plan (`briefPages`: one area per role, the public
 * site apart). Moved here from the parked site map view (spec/sitemap-view.tsx) so the canvas compiles without it.
 */
import { manifestRole, type Brief, type ScreenPage, type ScreensPlan } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';

export const human = (s: string) => s.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Who a page is for, in the brief's own words ("Shop owner"): its roles, else its area's, else nothing yet (a draft). */
export const roleWords = (r: string, labels: Record<string, string>) => r.split('|').map((x) => { const k = x.replace(/^@/, ''); return labels[k] ?? human(k.toLowerCase()); }).join(', ');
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

/** Who a page's writer is, in words: "Writer 3", "From the plan", "Simplified", a fixer (never the model it runs on). */
export function byWords(by?: string): string | null {
  if (!by) return null;
  const n = /^w(\d+)$/.exec(by)?.[1];
  if (n) return `Writer ${n}`;
  if (/^r\d+$/.test(by)) return 'A fresh writer';
  if (by === 'recipe') return 'From the plan';
  if (by === 'fallback') return 'Simplified';
  if (by === 'fixer' || by === 'Sonnet' || by === 'Opus') return 'Fixer';
  return null;
}

export type CardState = { label: string; tone: 'quiet' | 'work' | 'warn' | 'bad' | 'ok'; spin?: boolean };
/** A page a stopped build was at work on (the Build view marks it so): what was written of it stays, nothing is at work on it. */
export const STOPPED = 'stopped' as unknown as BuildPage['state'];

export function cardState(p: ScreenPage, b: (BuildPage & { by?: string }) | undefined, drafting: boolean, plan: ScreensPlan | null, mapping: boolean): CardState {
  if (b?.state === STOPPED) return { label: 'Stopped', tone: 'quiet' };
  if (b?.state === 'ready') return { label: b.by === 'fallback' ? 'Simplified' : byWords(b.by) === 'From the plan' ? 'Ready · from the plan' : 'Ready', tone: b.by === 'fallback' ? 'warn' : 'ok' };
  if (b?.state === 'failed') return { label: 'Needs work', tone: 'bad' };
  if (b?.state === 'fixing') return { label: `Fixing${b.errors ? ` ${b.errors}` : ''}`, tone: 'warn', spin: true };
  if (b?.state === 'checking') return { label: 'Checking', tone: 'work', spin: true };
  if (b?.state === 'writing' || drafting) return { label: `Writing${byWords(b?.by) ? ` · ${byWords(b?.by)}` : ''}`, tone: 'work', spin: true };
  if (p.map) return { label: 'Mapped', tone: 'quiet' };
  if (routine(p, plan)) return { label: 'From the plan', tone: 'quiet' };
  return mapping ? { label: 'Mapping', tone: 'work', spin: true } : { label: 'Planned', tone: 'quiet' };
}

/** A Brief screen's kind as a page's. */
const PAGE_KIND: Record<Brief['screens'][number]['kind'], ScreenPage['kind']> = { dashboard: 'dashboard', list: 'list', record: 'record', board: 'list', calendar: 'list', form: 'form', public: 'content' };
const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();

/**
 * The Brief's screens as the site map's pages, before there is a plan (one-canvas design §3.10): an area per role, in the
 * Brief's order, holding the screens that role sees first in its list; a public screen goes to the public site. Each page
 * keeps every role it is for, so its card shows them all. The areas read as the plan's would (`access` a role, or public), and a page's
 * id is its screen's key as a plan writes ids (`myDay` is `my-day`), so a screen the plan keeps keeps its card at Approve.
 */
export function briefPages(b: Pick<Brief, 'roles' | 'screens'>): { pages: ScreenPage[]; surfaces: ScreensPlan['surfaces'] } {
  const pages: ScreenPage[] = [];
  const surfaces: ScreensPlan['surfaces'] = {};
  const order = b.roles.map((r) => r.key);
  for (const s of b.screens) {
    const first = order.find((k) => s.roles.includes(k)) ?? s.roles[0];
    const surface = s.kind === 'public' || !first ? 'public' : first;
    surfaces[surface] ??= surface === 'public'
      ? { layout: 'storefront', access: 'public', basePath: '/', home: kebab(s.key) }
      : { layout: 'account', access: manifestRole(surface), basePath: `/${kebab(surface)}`, home: kebab(s.key) };
    pages.push({ id: kebab(s.key), surface, path: `${surfaces[surface].basePath.replace(/\/$/, '')}/${kebab(s.key)}`, title: s.title, kind: PAGE_KIND[s.kind] ?? 'content', about: s.purpose, ...(s.roles.length ? { roles: s.roles.map(manifestRole).join('|') } : {}) });
  }
  // the areas in the Brief's order of roles, the public site first (as a plan puts its entry)
  const rank = (k: string) => (k === 'public' ? -1 : order.indexOf(k));
  return { pages: pages.sort((x, y) => rank(x.surface) - rank(y.surface)), surfaces };
}
