/**
 * Whole-spec cross-checks that no single emitter owns: field references in
 * `ui`, write whitelists, required fields nobody can supply, public
 * projections, state reachability, and the trigger graph (no cycles).
 * Expression typing and per-step checks happen while compiling (./emit/*).
 */
import { checkCode } from './code-modules';
import { lintBehaviour } from './behaviour-lint';
import { claimsRows } from './behaviour-lint-access';
import type { Diagnostics } from './diagnostics';
import { suggest } from './diagnostics';
import { serverMade, type AppModel } from './model';
import type { Step } from './schema';

function checkFields(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    const known = (n: string) => e.field.has(n) || ['id', 'createdAt', 'updatedAt'].includes(n) || (n === 'state' && !!e.workflow);
    for (const key of ['list', 'form', 'search', 'public'] as const) {
      for (const n of e.ui[key]) {
        if (!known(n)) d.error(`${e.where}/ui/${key}`, `${e.name} has no field "${n}"${suggest(n, e.field.keys())}`);
      }
    }
    for (const n of e.ui.form) {
      const f = e.field.get(n);
      if (f?.system) d.error(`${e.where}/ui/form`, `"${n}" is a system field — it can't be in the form (write whitelist)`);
    }
    if (e.ui.dateField) {
      const f = e.field.get(e.ui.dateField);
      // every row's own timestamps place it on a day too (when it was made or last changed)
      const builtIn = e.ui.dateField === 'createdAt' || e.ui.dateField === 'updatedAt';
      if (!builtIn && (!f || (f.type !== 'date' && f.type !== 'datetime'))) d.error(`${e.where}/ui/dateField`, `"${e.ui.dateField}" must be a date/datetime field (or createdAt/updatedAt)`);
    }
    if (e.ui.publicKey) {
      const f = e.field.get(e.ui.publicKey);
      if (!f || !f.unique || f.type !== 'string') d.error(`${e.where}/ui/publicKey`, `"${e.ui.publicKey}" must be a unique string field`);
    }
    if (e.ui.public.length && e.workflow && !e.publicWhere) {
      d.error(`${e.where}/publicWhere`, `${e.name} has a workflow and public fields — add "publicWhere" (e.g. { "state": "${e.states?.[0]}" }) so drafts aren't published`);
    }
    // P14: rows are matched by a field that names one record
    if (e.import?.key) {
      const k = e.field.get(e.import.key);
      const unique = !!k?.unique || e.unique.some((u) => u.includes(e.import!.key!) && u.every((c) => c === e.import!.key || c === 'workspace'));
      if (!k || k.type !== 'string' || !unique) d.error(`${e.where}/import/key`, `${e.name}.${e.import.key} must be a unique text field (unique, or unique per workspace) to match rows by`);
    }
    if (e.import && !e.api.create.length) d.error(`${e.where}/import`, `nobody may create ${e.name} records, so nobody can import them: give it api.create`);
    // A1: in a workspace app a number may be unique per workspace (`unique: [["workspace", "number"]]`): each counts its own
    const perWorkspace = !!e.numbering && !!e.tenant && e.unique.some((u) => u.length === 2 && u.includes('workspace') && u.includes(e.numbering!.field));
    if (e.numbering && !e.field.get(e.numbering.field)?.unique && !perWorkspace) d.error(`${e.where}/numbering/field`, `"${e.numbering.field}" must be a unique string field${e.tenant ? ' (or unique per workspace: unique [["workspace", "' + e.numbering.field + '"]])' : ''}`);
    // Required fields that a create can't supply.
    if (e.api.create.length) {
      const stamped = new Set<string>();
      for (const s of e.scopes.values()) if (s.via) stamped.add(s.via);
      for (const f of e.fields) {
        if (f.optional || f.default !== undefined || f.system || serverMade(f) || e.numbering?.field === f.name) continue;
        if (!e.ui.form.includes(f.name) && !stamped.has(f.name)) {
          d.error(`${e.where}/ui/form`, `${e.name}.${f.name} is required but not in "ui.form" — creates could never supply it`);
        }
      }
      for (const f of e.fields) {
        if (f.system && !f.tenantKey && !f.optional && f.default === undefined && e.numbering?.field !== f.name && !stamped.has(f.name)) {
          d.warn(`${e.where}/system`, `${e.name}.${f.name} is system + required: the CRUD create endpoint can't set it (only steps/capabilities can)`);
        }
      }
    }
    for (const [i, u] of e.unique.entries()) for (const n of u) if (!e.field.has(n)) d.error(`${e.where}/unique/${i}`, `unknown field "${n}"`);
    // Access lists that a scoped role can use must be scoped.
    for (const op of ['list', 'detail', 'update', 'delete'] as const) {
      for (const r of e.api[op]) {
        const scope = (model.scopes ?? []).find((s) => s.role === r);
        // a shared catalogue has no owner to be scoped to: only what links to the person, or to something they own, is theirs
        const theirs = !!scope && e.fields.some((f) => f.type === 'relation' && !f.external && (f.target === scope.principal || !!model.entity.get(f.target!)?.scopes.has(r)));
        // a pool they take from (free seats, open shifts) is everyone's until one is claimed: see `scope-hides-claim`
        if (theirs && !e.scopes.has(r) && !claimsRows(model, e, r)) d.behaviour(`${e.where}/api/${op}`, 'scope-leak', op === 'list' || op === 'detail' ? `${r} has a scope but ${e.name} isn't in it — ${r} would see every ${e.name} (scope it by its link to ${scope!.principal}, with "reads": "all" when every ${r} should read every one)` : `${r} has a scope but ${e.name} isn't in it — any ${r} could ${op === 'update' ? 'change' : 'delete'} anyone's ${e.name}: scope it by its link to ${scope!.principal} ("reads": "all" keeps it readable by every ${r})`);
      }
    }
  }
}

function checkWorkflows(model: AppModel, d: Diagnostics): void {
  for (const wf of model.workflows) {
    const reach = new Set([wf.initial]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of wf.transitions) {
        if (t.from.some((s) => reach.has(s)) && !reach.has(t.to)) {
          reach.add(t.to);
          grew = true;
        }
      }
    }
    for (const s of wf.states) if (!reach.has(s)) d.error(`${wf.file}#/states`, `"${s}" can't be reached from "${wf.initial}"`);
    for (const s of wf.final) {
      if (wf.transitions.some((t) => t.from.includes(s))) d.warn(`${wf.file}#/final`, `final state "${s}" has outgoing transitions`);
    }
    for (const s of wf.states) {
      if (!wf.final.includes(s) && !wf.transitions.some((t) => t.from.includes(s))) d.warn(`${wf.file}#/states`, `"${s}" is a dead end — mark it final?`);
    }
    for (const t of wf.transitions) {
      if (!t.http && !t.system) d.error(t.where, 'a transition needs at least one role (or "system")');
      if (t.roles.includes('USER')) d.warn(`${t.where}/roles`, 'USER is the chassis default role — did you mean a spec role?');
    }
  }
  for (const p of model.procedures) {
    if (p.subject && !model.entity.has(p.subject)) d.error(`${p.where}/subject`, `unknown entity "${p.subject}"${suggest(p.subject, model.entity.keys())}`);
    if (!p.roles.length) d.error(`${p.where}/roles`, 'a procedure needs at least one role');
  }
}

/** Trigger graph: workflow.action → workflow.action edges from `transition` steps; no cycles. */
function checkTriggers(model: AppModel, d: Diagnostics): void {
  const edges = new Map<string, Set<string>>();
  const edgeWhere = new Map<string, string>(); // "a→b" → where the triggering steps are declared
  const collect = (from: string, steps: Step[], defaultWf?: string, where = 'workflows') => {
    for (const s of steps) {
      if ('transition' in s) {
        const to = `${s.transition.workflow ?? defaultWf}.${s.transition.action}`;
        if (!edges.has(from)) edges.set(from, new Set());
        edges.get(from)!.add(to);
        if (!edgeWhere.has(`${from}→${to}`)) edgeWhere.set(`${from}→${to}`, where);
      } else if ('each' in s) collect(from, s.do, defaultWf, where);
      else if ('if' in s) {
        collect(from, s.then, defaultWf, where);
        collect(from, s.else ?? [], defaultWf, where);
      } else if ('charge' in s) {
        collect(from, s.charge.onSuccess, defaultWf, where);
        collect(from, s.charge.onFailure, defaultWf, where);
      }
    }
  };
  for (const wf of model.workflows) for (const t of wf.transitions) collect(`${wf.name}.${t.action}`, t.effects, wf.name, `${t.where}/effects`);
  for (const p of model.procedures) {
    const e = p.subject ? model.entity.get(p.subject) : undefined;
    collect(`procedure:${p.name}`, p.steps, e?.workflow, `${p.where}/steps`);
  }
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (n: string): void => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) {
      // Reported where the cycle closes: the effect that fires back into the loop.
      const closing = edgeWhere.get(`${stack[stack.length - 1]}→${n}`) ?? 'workflows';
      d.error(closing, `trigger cycle: ${[...stack.slice(stack.indexOf(n)), n].join(' → ')}`);
      return;
    }
    state.set(n, 1);
    stack.push(n);
    for (const m of edges.get(n) ?? []) visit(m);
    stack.pop();
    state.set(n, 2);
  };
  for (const n of edges.keys()) visit(n);
}

export function validateApp(model: AppModel, d: Diagnostics): void {
  checkFields(model, d);
  checkWorkflows(model, d);
  checkTriggers(model, d);
  lintBehaviour(model, d);
  checkCode(model, d);
}
