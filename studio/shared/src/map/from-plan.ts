import type { Brief } from '../brief';
import type { DesignTokens } from '../events';
import type { ScreensPlan } from '../screens';
import type { SpecModel } from '../spec-graph';
import type { MapData, RecordRow } from './types';
import { roleName } from '../contract';
import { buildMap, clause, kebab, lookFromTokens, pascal, recOfName, type Screen, type Seed } from './from-brief';

/** The Brief's screen a plan's page was made for: the one with its id, else its title (a real plan names its pages afresh: "My repairs" is `my-repairs`, not the screen's `my-repairs-list`). */
export const screenOf = (b: Brief, page: { id: string; title: string }) => b.screens.find((s) => kebab(s.key) === page.id) ?? b.screens.find((s) => s.title === page.title);

/**
 * The same map from the plan: a node per planned page (its id is the page's id, so the Build's page states and the
 * SPEC job's events address nodes directly), landing pages from `auth.landing`, columns from the data model, example
 * rows from the seed when it has some, the plan's look when it has one. Lanes, journey and records still come from the Brief; a page
 * is in the lane of the roles it sets, else of its area's (`surfaces[page.surface].access`: the real plan sets `roles` only to narrow it).
 */
export function mapFromPlan(b: Brief, plan: ScreensPlan, model: Partial<SpecModel> = {}, x: { seed?: Seed; look?: DesignTokens } = {}): MapData {
  /** A role expression (FORMAT "Role expressions"): `@STAFF` is every staff role; any other `@GROUP` is declared in `backend.groups`, which neither the plan nor the model carries, so it names no lane. */
  const rolesOf = (expr: string) => expr.split('|').flatMap((t) => {
    const n = t.trim();
    return n === '@STAFF' ? b.roles.filter((r) => r.staff).map((r) => r.key) : n.startsWith('@') ? [] : b.roles.filter((r) => roleName(r.key) === n).map((r) => r.key);
  });
  const screens = plan.pages.map((p): Screen => {
    const named = recOfName(b, p.id, p.title);
    const screen = screenOf(b, p);
    const about = b.records.find((r) => pascal(r.label) === p.entity || pascal(r.key) === p.entity)?.key;
    return {
      id: p.id, title: p.title, route: p.path, kind: p.kind, iconKind: screen?.kind, sub: clause(p.about), named, rec: about ?? named,
      roles: rolesOf(p.roles || plan.surfaces[p.surface]?.access || ''),
      signIn: p.kind === 'auth',
    };
  });
  const landing = Object.fromEntries(b.roles.flatMap((r) => plan.auth.landing[roleName(r.key)] ? [[r.key, plan.auth.landing[roleName(r.key)]]] : []));
  return buildMap(b, screens, { landing, model, seed: x.seed, look: x.look && lookFromTokens(x.look) });
}

/** A record with no example rows yet (they come with the seed) lists its details instead, so what it keeps still fills in. */
export const withDetails = (d: MapData): MapData =>
  ({ ...d, records: d.records.map((r) => (r.rows.length ? r : { ...r, details: true, rows: r.cols.map(([c, t]): RecordRow => ['', c.replace(/_/g, ' '), t]) })) });
