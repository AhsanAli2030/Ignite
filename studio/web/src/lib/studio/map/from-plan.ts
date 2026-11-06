import type { Brief, DesignTokens, ScreensPlan, SpecModel } from 'studio-shared';
import type { MapData } from '@/components/studio/map/types';
import { buildMap, clause, lookFromTokens, pascal, recOfName, roleName, type Screen, type Seed } from './from-brief';

/**
 * The same map from the plan: a node per planned page (its id is the page's id, so the Build's page states and the
 * SPEC job's events address nodes directly), landing pages from `auth.landing`, columns from the data model, example
 * rows from the seed when it has some, the plan's look when it has one. Lanes, journey and records still come from the Brief.
 */
export function mapFromPlan(b: Brief, plan: ScreensPlan, model: Partial<SpecModel> = {}, x: { seed?: Seed; look?: DesignTokens } = {}): MapData {
  const roleOf = (name: string) => b.roles.find((r) => roleName(r.key) === name)?.key;
  const screens = plan.pages.map((p): Screen => {
    const named = recOfName(b, p.id, p.title);
    const about = b.records.find((r) => pascal(r.label) === p.entity || pascal(r.key) === p.entity)?.key;
    return {
      id: p.id, title: p.title, route: p.path, kind: p.kind, sub: clause(p.about), named, rec: about ?? named,
      roles: (p.roles ?? '').split('|').flatMap((n) => roleOf(n.trim()) ?? []),
      signIn: p.kind === 'auth',
    };
  });
  const landing = Object.fromEntries(b.roles.flatMap((r) => plan.auth.landing[roleName(r.key)] ? [[r.key, plan.auth.landing[roleName(r.key)]]] : []));
  return buildMap(b, screens, { landing, model, seed: x.seed, look: x.look && lookFromTokens(x.look) });
}
