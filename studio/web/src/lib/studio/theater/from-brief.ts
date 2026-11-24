/**
 * The canvas as the Brief made it, for the Build view to start from at Approve (brief-to-build §7.7, one-canvas design §3.8): what
 * is done during the brief is done. `briefSpec` is the Brief's world (its skeleton compiled, with the look and the demo rows made
 * for it) and `briefShown` the Brief beside it: the Brief view draws them, and the Build view's first frame is the same world. `overBrief` is what the canvas draws once the
 * plan's run is telling it: the plan's part where the plan has told it, the Brief's until then, so a table or a workflow is never
 * gone for the moment between Approve and the plan's first events. `newOnly` keeps of the director's reveal only what the Brief did
 * not draw: the site map's pages and areas the plan brings.
 */
import type { Brief, DesignTokens } from 'studio-shared';
import { briefPages } from '@/components/studio/theater/pages';
import type { Job } from '@/lib/mock/studio/schemas';
import { demoStateOf, lookStateOf } from '@/lib/studio/brief-prep';
import { compileSkeleton } from '@/lib/studio/skeleton';
import type { SpecState } from '@/lib/studio/spec-state';

/**
 * The Brief as the canvas reads it: its look only when it was made for the Brief as it is (`lookStateOf`: not one being made again, not one for an
 * earlier version), its demo rows only when they were (`demoStateOf`). A look or rows for another Brief is not drawn as this one's.
 */
export function briefShown(b: Brief, jobs?: Job[]): Brief {
  const look = lookStateOf(b, jobs).kind === 'ready', rows = demoStateOf(b).ready;
  return look && (rows || !b.demo.seed) ? b : { ...b, look: look ? b.look : undefined, demo: rows ? b.demo : { ...b.demo, seed: undefined } };
}

/** The Brief's world: its skeleton compiled (as Approve compiles it), the look made for it as it is, its demo rows. Null without a skeleton that compiles. */
export function briefSpec(b: Brief, jobs?: Job[]): SpecState | null {
  const c = compileSkeleton(b);
  if (!c?.ok) return null;
  const shown = briefShown(b, jobs), d = shown.look?.direction, seed = shown.demo.seed;
  return {
    ...c.state,
    look: shown.look ? { design: shown.look.tokens as DesignTokens, direction: d?.summary ?? '' } : null,
    direction: d ? { summary: d.summary, fromPerson: d.fromPerson, facets: d.facets, source: d.source } : null,
    seed: seed ? { counts: seed.counts, rows: seed.rows, users: seed.people || seed.logins.length, demo: seed.logins, skipped: seed.skipped, final: true } : null,
  };
}

/**
 * The plan's picture over the Brief's: each part the plan's once its lane is done (or it has told it), the Brief's before. A change to the plan starts from the
 * plan as it was (`snapshot`): every part is the plan's from then, so what the change writes is drawn as it is written, and nothing goes back to the Brief's.
 */
export function overBrief(plan: SpecState, brief: SpecState): SpecState {
  const schema = !!plan.snapshot || plan.lanes.schema.state === 'done', flows = !!plan.snapshot || plan.lanes.workflows.state === 'done';
  return {
    ...plan,
    base: schema ? plan.base : brief.base,
    roles: plan.roles.length ? plan.roles : brief.roles,
    entities: schema ? plan.entities : brief.entities,
    order: schema ? plan.order : brief.order,
    workflows: flows ? plan.workflows : brief.workflows,
    wfOrder: flows ? plan.wfOrder : brief.wfOrder,
    schemaSettled: true,
    look: plan.look ?? brief.look,
    direction: plan.direction ?? brief.direction,
    seed: plan.seed ?? brief.seed,
  };
}

/** The director's reveal with only what is new to the Brief's world: the plan's pages and areas that are not the Brief's screens and areas. */
export function newOnly(reveal: Record<string, number>, b: Brief): Record<string, number> {
  const { pages, surfaces } = briefPages(b);
  const had = new Set([...pages.map((p) => `page:${p.id}`), ...Object.keys(surfaces).map((s) => `area:${s}`)]);
  return Object.fromEntries(Object.entries(reveal).filter(([k]) => (k.startsWith('page:') || k.startsWith('area:')) && !had.has(k)));
}
