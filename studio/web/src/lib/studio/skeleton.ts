/**
 * The Brief's data model and workflows compiled right here, by the same two generators Approve runs (studio-shared
 * skeleton/): what Approve will have ready, as a Spec page's picture. Used by the Brief's skeleton section, the
 * interview's build card and the Build theater.
 */
import { baseTables, checkSkeleton, compileSchema, compileWorkflows, workflowKey, type Brief, type RawEntity, type RawRole, type RawWorkflow } from 'studio-shared';
import { emptySpec, type SpecState } from './spec-state';

export type CompiledSkeleton =
  | { ok: true; state: SpecState; roles: RawRole[]; entities: RawEntity[]; workflows: RawWorkflow[]; admin: boolean }
  | { ok: false; issues: string[] };

/** Null for a Brief without a skeleton; its problems when the skeleton doesn't check; else the compiled model. */
export function compileSkeleton(b: Brief): CompiledSkeleton | null {
  if (b.skeleton !== 1) return null;
  try {
    const problems = checkSkeleton(b);
    if (problems.length) return { ok: false, issues: problems.map((i) => `${i.where}: ${i.message}`) };
    const schema = compileSchema(b);
    const workflows = Object.values(compileWorkflows(b, schema.entities));
    const s = emptySpec();
    s.base = baseTables(schema.roles.map((r) => r.name), !!schema.admin, true);
    s.roles = schema.roles;
    s.chat = !!schema.chat;
    for (const e of schema.entities) { s.entities[e.model] = e; s.order.push(e.model); }
    for (const w of workflows) { const k = workflowKey(w); s.workflows[k] = w; s.wfOrder.push(k); }
    s.schemaSettled = true;
    s.lanes.schema = { state: 'done', text: `${schema.entities.length} tables` };
    s.lanes.workflows = { state: 'done', text: `${workflows.length} workflows` };
    return { ok: true, state: s, roles: schema.roles, entities: schema.entities, workflows, admin: !!schema.admin };
  } catch (e) {
    // a Brief half-way through an edit can trip the generators: say so instead of breaking the page
    return { ok: false, issues: [e instanceof Error ? e.message : 'The data model could not be compiled.'] };
  }
}
