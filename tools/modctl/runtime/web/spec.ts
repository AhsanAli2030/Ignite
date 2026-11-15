import { SPEC } from '@/app-gen/spec';
import type { EntitySpec, FlowSpec, PageCtx, PageLink, PageSpec, ProcedureSpec, WorkflowSpec } from './types';

export { SPEC };

export function entity(name: string): EntitySpec {
  const e = SPEC.entities[name];
  if (!e) throw new Error(`appkit: unknown entity ${name}`);
  return e;
}

/** The entity of a record a page loaded (`load.<alias>`). */
export function recordEntity(ctx: PageCtx, alias: string): EntitySpec | undefined {
  const load = SPEC.pages[ctx.pageId]?.load?.[alias];
  const name = load?.entity ?? load?.principal;
  return name ? SPEC.entities[name] : undefined;
}

/** The child entity behind an include / inverse relation (`Product.variants` → ProductVariant). */
export function childEntity(parent: EntitySpec | undefined, include: string): EntitySpec | undefined {
  return parent ? SPEC.entities[SPEC.includes[parent.name]?.[include] ?? ''] : undefined;
}

/** Display label of a related row embedded in a record (`row.brand` → its label fields). */
export function relatedLabel(e: EntitySpec | undefined, field: string, obj: any): string {
  if (!obj || typeof obj !== 'object') return '';
  const target = e?.fields[field]?.target;
  const fields = target ? SPEC.entities[target]?.labelFields : undefined;
  const text = (fields ?? []).map((f) => obj[f]).filter((v) => v !== null && v !== undefined && v !== '').join(' ');
  return text || String(obj.name ?? obj.title ?? '');
}

export function workflowOf(entityName: string): WorkflowSpec | undefined {
  const name = SPEC.entities[entityName]?.workflow;
  return name ? SPEC.workflows[name] : undefined;
}

export function proceduresFor(entityName: string): ProcedureSpec[] {
  return Object.values(SPEC.procedures).filter((p) => p.entity === entityName);
}

export function hasAny(userRoles: readonly string[], allowed: readonly string[] | undefined): boolean {
  if (!allowed || allowed.length === 0) return true;
  return userRoles.some((r) => allowed.includes(r));
}

/** Build a URL for a page id, filling `[param]` segments. */
/** A link's value as it goes in a URL: a related record (`$c.lesson`, the lesson itself) stands for its id, never "[object Object]". */
const urlValue = (x: unknown): string => {
  const v = x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Date) ? (x as { id?: unknown; slug?: unknown }).id ?? '' : x;
  return v instanceof Date ? v.toISOString() : String(v ?? '');
};

export function pathFor(pageId: string, params: Record<string, unknown> = {}, query?: Record<string, unknown>): string {
  // V16: the automatic console has no page of its own in the spec
  if (pageId === '@console') return '/console';
  const page = SPEC.pages[pageId] ?? SPEC.flows[pageId];
  if (!page) return '/';
  let path = page.path.replace(/\[([a-zA-Z0-9]+)\]/g, (_, k: string) => encodeURIComponent(urlValue(params[k])));
  // a value that isn't there (an unset search param, say) is left out, never written as "undefined"
  const given = Object.entries(query ?? {}).filter(([, x]) => x !== undefined && x !== null && x !== '');
  if (given.length) path += `?${new URLSearchParams(given.map(([k, x]) => [k, urlValue(x)])).toString()}`;
  return path;
}

/** Resolve a PageLink against a row (and/or a context object for `$…` paths). */
export function linkFor(link: PageLink | undefined, row: Record<string, any> | null | undefined, ctx: Record<string, any> = {}): string | undefined {
  if (!link) return undefined;
  const page = SPEC.pages[link.page] ?? SPEC.flows[link.page];
  if (!page) return undefined;
  const names = [...page.path.matchAll(/\[([a-zA-Z0-9]+)\]/g)].map((m) => m[1]);
  const params: Record<string, string> = {};
  for (const name of names) {
    const src = link.param?.[name] ?? (name in (ctx.params ?? {}) && !row ? `$params.${name}` : name);
    const value = src.startsWith('$') ? readPath({ ...ctx, row }, src.slice(1)) : row?.[src];
    const text = value === undefined || value === null ? '' : urlValue(value);
    if (text === '') return undefined;
    params[name] = text;
  }
  return pathFor(link.page, params);
}

export function readPath(obj: any, path: string): any {
  let cur = obj;
  for (const seg of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[seg];
  }
  return cur;
}

/** The home page of the public storefront surface (else `/`): where "Go home" and the 404 page lead. */
export function publicHome(): string {
  const s = Object.values(SPEC.surfaces).find((x) => x.access === 'public' && x.layout === 'storefront');
  return s ? pathFor(s.home) : '/';
}

/** Where a signed-in user with these roles lands. */
export function landingFor(roles: readonly string[]): string {
  for (const rule of SPEC.auth.landing) {
    if (rule.roles.length === 0 || roles.some((r) => rule.roles.includes(r))) return pathFor(rule.page);
  }
  return '/';
}

export function roleLabel(role: string): string {
  return SPEC.roles.find((r) => r.name === role)?.label ?? role;
}

export const apiPrefix = `/${SPEC.app.name}`;

const ROUTES: { re: RegExp; id: string; flow: boolean }[] = [
  ...Object.values(SPEC.pages).map((p) => ({ id: p.id, flow: false, path: p.path })),
  ...Object.values(SPEC.flows).map((f) => ({ id: f.id, flow: true, path: f.path })),
]
  // static segments first, so /checkout/thank-you/[id] never shadows a static route
  .sort((a, b) => (a.path.match(/\[/g)?.length ?? 0) - (b.path.match(/\[/g)?.length ?? 0))
  .map((r) => ({ id: r.id, flow: r.flow, re: new RegExp(`^${r.path.replace(/\[[^\]]+\]/g, '[^/]+').replace(/\/$/, '')}/?$`) }));

/** The page (or flow) a URL path renders — lets layouts react to the page's `layout`. */
export function pageForPath(pathname: string): { page?: PageSpec; flow?: FlowSpec } {
  const hit = ROUTES.find((r) => r.re.test(pathname));
  if (!hit) return {};
  return hit.flow ? { flow: SPEC.flows[hit.id] } : { page: SPEC.pages[hit.id] };
}
