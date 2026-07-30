/**
 * Workflow defs — the second, optional input to the generator: a state
 * machine per subject entity, authored as JSON at
 * `template/modules/<name>.workflow.json` (one file per module, holding one
 * or more workflows). See
 * docs/superpowers/specs/2026-07-30-workflow-codegen-design.md.
 *
 * Deliberately JSON (not a `.def.ts`): machine-writable by other tools, and
 * the shape carries no code — only states, transitions, roles, and the
 * natural-language guard/effect annotations the scaffold emitter turns into
 * typed `[owned]` stubs.
 *
 * Mirrors `./def.ts`'s structure: a zod strictObject meta-schema for the
 * authored shape, then cross-field checks zod can't express (graph
 * reachability, subject-vs-def coherence), throwing on the first hard error
 * with the offending path in the message. `validateWorkflows` additionally
 * RETURNS a list of warnings (dead-end states, unknown roles) — ridden back
 * on `generate()`'s existing `warned` channel rather than failing the run.
 *
 * `loadWorkflows` is the only filesystem touch; everything else is pure.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { ModuleDef } from './def';

// ---------------------------------------------------------------------------
// Shared type contract — the emitters (prisma/api/web/scaffold) consume the
// normalized `Workflow` shape; the `*Def` shapes mirror the authored JSON.
// ---------------------------------------------------------------------------

export interface WorkflowTransitionDef {
  action: string;
  /** Source state(s) — a single state or several sharing one action/target. */
  from: string | string[];
  to: string;
  /** `'|'`-joined role names, exactly the def DSL's `Access` convention
   *  (`'ADMIN|USER'`). `'public'` is rejected — a transition needs an actor
   *  for the history row's `actorId`. */
  roles: string;
  /** Natural-language guard contract — becomes a typed `[owned]` stub that
   *  vetoes the transition by throwing; runs inside the apply $transaction. */
  guard?: string;
  /** Natural-language effect contract — a typed `[owned]` stub run after the
   *  state update + history insert, still inside the $transaction. */
  effect?: string;
}

export interface WorkflowDefJson {
  /** camelCase identifier — drives every generated name (`leaveApproval` ->
   *  `leave-approval.*` files, `LeaveApprovalTransition` model, ...). */
  name: string;
  /** A model of the SAME module's def, `expose !== 'none'` — gains the
   *  generated `state` column. */
  subject: string;
  initial: string;
  states: string[];
  /** Terminal states — dead-end-warning exemption + diagram styling only;
   *  nothing stops an author adding an outgoing transition later. */
  final?: string[];
  transitions: WorkflowTransitionDef[];
}

export interface WorkflowDoc {
  workflows: WorkflowDefJson[];
}

/** A transition after normalization: `from` always an array, `roles` split. */
export interface WorkflowTransition {
  action: string;
  from: string[];
  to: string;
  roles: string[];
  guard?: string;
  effect?: string;
}

/** The shape every emitter consumes (the `NormalizedField` analogue). */
export interface Workflow {
  name: string;
  subject: string;
  initial: string;
  states: string[];
  final: string[];
  transitions: WorkflowTransition[];
}

// ---------------------------------------------------------------------------
// zod meta-schema — mirrors the authored shapes above.
// ---------------------------------------------------------------------------

const WorkflowTransitionSchema = z.strictObject({
  action: z.string().min(1),
  from: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  to: z.string().min(1),
  roles: z.string().min(1),
  guard: z.string().min(1).optional(),
  effect: z.string().min(1).optional(),
});

const WorkflowDefSchema = z.strictObject({
  name: z.string().min(1),
  subject: z.string().min(1),
  initial: z.string().min(1),
  states: z.array(z.string().min(1)).min(1),
  final: z.array(z.string().min(1)).optional(),
  transitions: z.array(WorkflowTransitionSchema).min(1),
});

export const WorkflowDocSchema = z.strictObject({
  workflows: z.array(WorkflowDefSchema).min(1),
});

// ---------------------------------------------------------------------------
// loadWorkflows — reads the JSON next to the def; null when absent.
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/gen
const REPO = join(HERE, '..', '..', '..', '..');
const TEMPLATE_MODULES = join(REPO, 'template', 'modules');

/** `template/modules/<name>.workflow.json`, parsed but not yet validated —
 *  `null` when the module has no workflow file (the common case). Throws,
 *  naming the path, on unreadable/invalid JSON. */
export function loadWorkflows(name: string): WorkflowDoc | null {
  const path = join(TEMPLATE_MODULES, `${name}.workflow.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as WorkflowDoc;
  } catch (err) {
    throw new Error(`template/modules/${name}.workflow.json is not valid JSON: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// validateWorkflows — structural parse + cross-field/graph checks.
// ---------------------------------------------------------------------------

function formatZodError(error: z.ZodError): string {
  const [first, ...rest] = error.issues;
  const path = first?.path?.length ? first.path.join('.') : '(root)';
  const more = rest.length ? ` (+${rest.length} more issue${rest.length === 1 ? '' : 's'})` : '';
  return `workflow doc invalid at ${path}: ${first?.message ?? error.message}${more}`;
}

/** Workflow + action names become file/class/const names. */
const IDENT_RE = /^[a-z][A-Za-z0-9]*$/;
/** States become Prisma enum members (convention: SCREAMING_SNAKE). */
const STATE_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

/** The chassis `Role` enum's members (apps/api/prisma/schema/auth.prisma).
 *  Open-world like the def DSL's `Access` — an unknown role only WARNS,
 *  because the guard tests `roles.includes(user.role)` and a typo'd role
 *  silently never matches rather than erroring. */
const KNOWN_ROLES = ['ADMIN', 'USER'];

function normalizeTransition(t: WorkflowTransitionDef): WorkflowTransition {
  const out: WorkflowTransition = {
    action: t.action,
    from: Array.isArray(t.from) ? t.from : [t.from],
    to: t.to,
    roles: t.roles
      .split('|')
      .map((r) => r.trim())
      .filter(Boolean),
  };
  if (t.guard !== undefined) out.guard = t.guard;
  if (t.effect !== undefined) out.effect = t.effect;
  return out;
}

export function normalizeWorkflows(doc: WorkflowDoc): Workflow[] {
  return doc.workflows.map((wf) => ({
    name: wf.name,
    subject: wf.subject,
    initial: wf.initial,
    states: wf.states,
    final: wf.final ?? [],
    transitions: wf.transitions.map(normalizeTransition),
  }));
}

/** camelCase -> PascalCase, same rules as `./fields.ts`'s `pascalCase`
 *  (duplicated — small helper, per-file convention). */
function pascal(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * `WorkflowDocSchema.parse` (structural) plus everything the schema can't
 * express: identifier shapes, uniqueness, state-reference coherence, the
 * subject's coherence with `def`, and BFS reachability from `initial`.
 *
 * Throws `Error` naming the offending path on the first hard failure; RETURNS
 * the (possibly empty) list of warnings. Pure — never writes anything.
 */
export function validateWorkflows(def: ModuleDef, doc: WorkflowDoc): string[] {
  try {
    WorkflowDocSchema.parse(doc);
  } catch (err) {
    if (err instanceof z.ZodError) throw new Error(formatZodError(err));
    throw err;
  }

  const warnings: string[] = [];
  const modelNames = new Set(def.entities.map((e) => e.model));
  const wfNames = new Set<string>();
  const subjects = new Set<string>();

  doc.workflows.forEach((wf, wfIndex) => {
    const wfPath = `workflows[${wfIndex}]`;

    if (!IDENT_RE.test(wf.name)) {
      throw new Error(`${wfPath}.name: "${wf.name}" must be a camelCase identifier (${IDENT_RE})`);
    }
    if (wfNames.has(wf.name)) throw new Error(`${wfPath}.name: duplicate workflow name "${wf.name}"`);
    wfNames.add(wf.name);

    // subject coherence with the def
    const entity = def.entities.find((e) => e.model === wf.subject);
    if (!entity) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" is not a model of this def ` +
          `(known models: ${[...modelNames].join(', ')})`,
      );
    }
    if (entity.expose === 'none') {
      throw new Error(`${wfPath}.subject: "${wf.subject}" is expose:'none' — a workflow subject needs endpoints`);
    }
    if (Object.keys(entity.fields).includes('state')) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" already authors a "state" field — the workflow owns that column ` +
          `(remove the authored field, or rename it)`,
      );
    }
    if (subjects.has(wf.subject)) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" already drives another workflow — one workflow per subject ` +
          `(the state column name is fixed to "state"; a stateField key would be the upgrade path)`,
      );
    }
    subjects.add(wf.subject);

    const transitionModel = `${pascal(wf.name)}Transition`;
    if (modelNames.has(transitionModel)) {
      throw new Error(
        `${wfPath}.name: generated history model "${transitionModel}" collides with a def model — rename the workflow`,
      );
    }

    // states
    const states = new Set<string>();
    wf.states.forEach((s, i) => {
      if (!STATE_RE.test(s)) {
        throw new Error(`${wfPath}.states[${i}]: "${s}" is not a Prisma-enum-legal identifier (${STATE_RE})`);
      }
      if (states.has(s)) throw new Error(`${wfPath}.states[${i}]: duplicate state "${s}"`);
      states.add(s);
    });
    if (!states.has(wf.initial)) {
      throw new Error(`${wfPath}.initial: "${wf.initial}" is not one of states`);
    }
    (wf.final ?? []).forEach((s, i) => {
      if (!states.has(s)) throw new Error(`${wfPath}.final[${i}]: "${s}" is not one of states`);
    });

    // transitions
    const actions = new Set<string>();
    wf.transitions.forEach((t, ti) => {
      const tPath = `${wfPath}.transitions[${ti}]`;
      if (!IDENT_RE.test(t.action)) {
        throw new Error(`${tPath}.action: "${t.action}" must be a camelCase identifier (${IDENT_RE})`);
      }
      if (actions.has(t.action)) throw new Error(`${tPath}.action: duplicate action "${t.action}"`);
      actions.add(t.action);

      const from = Array.isArray(t.from) ? t.from : [t.from];
      from.forEach((s, fi) => {
        if (!states.has(s)) throw new Error(`${tPath}.from[${fi}]: "${s}" is not one of states`);
      });
      if (!states.has(t.to)) throw new Error(`${tPath}.to: "${t.to}" is not one of states`);

      const roles = t.roles
        .split('|')
        .map((r) => r.trim())
        .filter(Boolean);
      if (roles.length === 0) throw new Error(`${tPath}.roles: no role names in "${t.roles}"`);
      roles.forEach((r) => {
        if (r === 'public') {
          throw new Error(`${tPath}.roles: 'public' is not allowed — a transition needs an actor for actorId`);
        }
        if (!KNOWN_ROLES.includes(r)) {
          warnings.push(
            `${wf.name}: transition "${t.action}" names role "${r}" outside the chassis Role enum ` +
              `(${KNOWN_ROLES.join(', ')}) — it will never match until that role exists`,
          );
        }
      });
    });

    // graph: BFS from initial; unreachable state = error, dead-end non-final = warning
    const outgoing = new Map<string, string[]>();
    for (const s of states) outgoing.set(s, []);
    for (const t of wf.transitions) {
      const from = Array.isArray(t.from) ? t.from : [t.from];
      for (const s of from) outgoing.get(s)!.push(t.to);
    }
    const reachable = new Set<string>([wf.initial]);
    const queue = [wf.initial];
    while (queue.length > 0) {
      const s = queue.shift()!;
      for (const next of outgoing.get(s)!) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const s of wf.states) {
      if (!reachable.has(s)) {
        throw new Error(`${wfPath}.states: state "${s}" is unreachable from initial "${wf.initial}"`);
      }
    }
    const finals = new Set(wf.final ?? []);
    for (const s of wf.states) {
      if (outgoing.get(s)!.length === 0 && !finals.has(s)) {
        warnings.push(`${wf.name}: state ${s} has no outgoing transitions and is not final`);
      }
    }
  });

  return warnings;
}
