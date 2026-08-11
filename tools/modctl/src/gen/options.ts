/**
 * The relation-picker OPTION CONTRACT — which models a module's forms pick
 * from, at which route, showing which label, readable by which roles.
 *
 * This lives outside both emitters for the same reason `list-query.ts` does:
 * the route is a contract between `emit/api.ts` (which mounts it) and
 * `emit/web.ts` (which fetches it). Derived twice, the two drift into a picker
 * calling a route nobody serves — which is precisely the bug this file ends.
 *
 * Why a dedicated route rather than the target's own list route (what the
 * generator used to do):
 *  - A target may be `expose:'none'` — no controller at all, so the picker 404s.
 *  - A target may be EXTERNAL, living in another module's schema — this module
 *    never mounts its CRUD, so the picker 404s. (It is still in the same Prisma
 *    client, so this route can serve it.)
 *  - A list route returns whole rows; a picker needs `{ value, label }`, and
 *    handing it every column is a leak the narrow `select` here closes.
 *  - A list route's page is a page. This route takes `?q=` so the picker can
 *    reach past the first screenful, and `?ids=` so an edit form can always
 *    resolve the row it already holds.
 */
import type { Access, ModuleDef, NormalizedField } from './def';
import { childrenOf } from './def';
import { labelFieldsOf, normalizeEntityFields, resolveRelationLabels } from './fields';
import type { Workflow } from './workflow';
import { transitionFormFields } from './workflow';

/** Local copies, per the per-file convention — this file OWNS the route
 *  segment, so no emitter re-derives it and no copy can disagree. */
function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

function kebabCase(pascal: string): string {
  return pascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

export interface OptionTarget {
  /** Target model, e.g. `Reviewer`. */
  model: string;
  /** Prisma delegate, hook stem and api-client var stem, e.g. `reviewer`. */
  varName: string;
  /** Route segment under `<module>/options/`, e.g. `reviewers`. */
  segment: string;
  /** Display column(s), joined with a space — `resolveRelationLabels`' answer. */
  labelFields: string[];
  /** Who may read this option list: the union of the write access of every form
   *  that picks from it. A picker nobody can reach is a picker nobody needs, and
   *  one guarded tighter than its form is a form that cannot be filled. */
  access: Access;
  /** An authored module's own options endpoint (`external.optionsPath`). When
   *  set, this module mounts NOTHING for the target and the client calls that
   *  path verbatim — the author has said whose data this is. */
  optionsPath?: string;
}

/** The route this target is served at — the single spelling of it. */
export function optionsRoute(def: ModuleDef, target: OptionTarget): string {
  return target.optionsPath ?? `/${def.name}/options/${target.segment}`;
}

/** The targets this module mounts a route for — everything but the ones an
 *  author pointed elsewhere. */
export function mountedOptionTargets(def: ModuleDef, workflows: Workflow[] = []): OptionTarget[] {
  return optionTargetsFor(def, workflows).filter((t) => t.optionsPath === undefined);
}

/** Merge a form's write access into a target's. `public` absorbs everything:
 *  a public form's picker must be reachable without a session. */
function widen(current: Access | undefined, add: Access): Access {
  if (current === 'public' || add === 'public') return 'public';
  const roles = new Set([...(current ?? '').split('|'), ...add.split('|')].map((r) => r.trim()).filter(Boolean));
  return [...roles].sort().join('|');
}

/**
 * Every model a form in this module picks from.
 *
 * Sources are the forms that actually render: an exposed entity's own
 * `ui.form`, every declared CHILD's row fields — a child is edited inside its
 * parent's dialog, so its relation controls need options even when the child
 * itself is `expose:'none'` — and every workflow TRANSITION form, whose fields
 * come from `pre.requireFields` and may name a relation the record editor never
 * shows (uber's `accept` picks a driver). A child's reader access is its
 * parent's write access; a transition's is that transition's own roles.
 */
export function optionTargetsFor(def: ModuleDef, workflows: Workflow[] = []): OptionTarget[] {
  const labels = resolveRelationLabels(def);
  const byModel = new Map(def.entities.map((e) => [e.model, e]));
  const seen = new Map<string, OptionTarget>();

  const add = (nf: NormalizedField, access: Access) => {
    if (nf.type !== 'relation' || !nf.relation) return;
    const existing = seen.get(nf.relation);
    seen.set(nf.relation, {
      model: nf.relation,
      varName: lowerFirst(nf.relation),
      segment: pluralize(kebabCase(nf.relation)),
      labelFields: labelFieldsOf(nf),
      access: widen(existing?.access, access),
      optionsPath: nf.external?.optionsPath ?? existing?.optionsPath,
    });
  };

  /** The access a form on this entity is written with — create and update
   *  both, since the same dialog serves both. */
  const writeAccess = (model: string): Access | undefined => {
    const entity = byModel.get(model);
    if (!entity) return undefined;
    const writes = [entity.api?.create, entity.api?.update].filter((a): a is Access => a !== undefined);
    return writes.length > 0 ? writes.reduce<Access>((acc, a) => widen(acc, a), '') : undefined;
  };

  const kids = childrenOf(def);
  for (const entity of def.entities) {
    if (entity.expose === 'none') continue;
    const access = writeAccess(entity.model);
    // No write route means no form, and no form means no picker.
    if (access === undefined) continue;

    const formNames = new Set(entity.ui?.form ?? []);
    for (const nf of normalizeEntityFields(entity, labels)) {
      if (formNames.has(nf.name)) add(nf, access);
    }

    // The child rows rendered inside this same dialog.
    for (const child of kids.get(entity.model) ?? []) {
      const childEntity = byModel.get(child.entity);
      if (!childEntity) continue;
      const childForm = new Set(childEntity.ui?.form ?? []);
      for (const nf of normalizeEntityFields(childEntity, labels)) {
        // The parent supplies the back-reference; the row never picks it.
        if (nf.name !== child.via && childForm.has(nf.name)) add(nf, access);
      }
    }
  }

  for (const wf of workflows) {
    const subject = byModel.get(wf.subject);
    if (!subject) continue;
    const subjectFields = normalizeEntityFields(subject, labels);
    for (const t of wf.transitions) {
      for (const nf of transitionFormFields(t, subjectFields)) add(nf, t.roles.join('|'));
    }
  }

  return [...seen.values()].sort((a, b) => a.model.localeCompare(b.model));
}
