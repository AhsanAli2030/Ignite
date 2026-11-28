/**
 * Behaviour lints: a spec can be valid, compile and run while the app it describes doesn't work. These look for the
 * shapes that give that away, read from the spec alone: a total nothing calculates, a number no form asks for, a demo
 * account that can't do its job, a rule two people can pass at the same moment.
 *
 * They are warnings, so every existing app keeps generating; `--strict-behaviour` makes them errors (Studio's builds).
 * Each message says what breaks in the running app, because a model or a person has to act on it.
 */
import type { Diagnostics } from './diagnostics';
import { serverMade, type AppModel, type EntityModel } from './model';
import type { Step } from './schema';
import { lintAccess } from './behaviour-lint-access';

/** A step list and every step list nested in it (fragments are already inlined by the model). */
function walk(steps: readonly Step[], visit: (s: Step) => void): void {
  for (const s of steps) {
    visit(s);
    if ('each' in s) walk(s.do, visit);
    else if ('if' in s) {
      walk(s.then, visit);
      walk(s.else ?? [], visit);
    } else if ('charge' in s) {
      walk(s.charge.onSuccess, visit);
      walk(s.charge.onFailure, visit);
    }
  }
}

interface Behaviour {
  /** Where it is declared, for the message. */
  where: string;
  /** How a person would name it. */
  name: string;
  /** The entity a bare `set` writes to; none for a collection procedure. */
  subject?: string;
  steps: readonly Step[];
  pre?: { notExists?: { entity: string; where: Record<string, unknown>; message: string }[] };
  roles: string[];
  input: Record<string, { type: string; required?: boolean }>;
}

/** Everything in the app that runs steps. */
function behaviours(model: AppModel): Behaviour[] {
  const out: Behaviour[] = [];
  for (const w of model.workflows) {
    for (const t of w.transitions) {
      out.push({ where: t.where, name: `${w.name}.${t.action}`, subject: w.subject, steps: t.effects, pre: t.pre, roles: t.roles, input: t.input as Behaviour['input'] });
    }
  }
  for (const p of model.procedures) {
    out.push({ where: p.where, name: p.name, subject: p.subject, steps: p.steps, pre: p.pre, roles: p.roles, input: p.input as Behaviour['input'] });
  }
  for (const e of model.entities) {
    out.push({ where: `${e.where}/hooks`, name: `${e.name} hook`, subject: e.name, steps: [...e.hooks.afterWrite, ...e.hooks.afterDelete, ...e.hooks.onCreate, ...e.hooks.onUpdate, ...e.hooks.onDelete, ...Object.values(e.hooks.onChange).flat()], roles: [], input: {} });
  }
  return out;
}

/** The fields steps write. A `set` on an alias doesn't say which entity it writes, so its fields count wherever they exist. */
function writtenFields(model: AppModel, all: Behaviour[]): { of: (entity: string, field: string) => boolean } {
  const exact = new Set<string>();
  const anywhere = new Set<string>();
  const mark = (entity: string | undefined, field: string) => (entity ? exact.add(`${entity}.${field}`) : anywhere.add(field));
  for (const b of all) {
    walk(b.steps, (s) => {
      if ('update' in s) for (const k of Object.keys(s.set)) mark(s.update, k);
      else if ('set' in s) for (const k of Object.keys(s.set)) mark(s.on && s.on !== '$row' ? undefined : b.subject, k);
      else if ('adjust' in s) mark(s.adjust, s.field);
      else if ('create' in s) for (const k of Object.keys(s.data)) mark(s.create, k);
      else if ('aggregate' in s) for (const k of Object.keys(s.aggregate.set)) mark(s.aggregate.entity, k);
    });
  }
  for (const w of model.workflows) for (const t of w.transitions) for (const f of t.requireFields) mark(w.subject, f);
  // the capabilities write through their own mappings: a field they name counts, whichever role it plays there
  const capabilities = JSON.stringify([model.checkout, model.stay, model.dispatch, model.registrations]);
  return { of: (entity, field) => exact.has(`${entity}.${field}`) || anywhere.has(field) || capabilities.includes(`"${field}"`) };
}

/** Whether a role that isn't the server can fill the field in through the app's own create or edit forms. */
function writableByPeople(e: EntityModel, field: string, model?: AppModel): boolean {
  // L15: a child list's rows are written with their parent's save
  if (model?.entities.some((p) => (p.api.create.length || p.api.update.length) && p.children?.some((c) => c.entity === e.name))) return !e.field.get(field)?.system;
  if ((e.api.create.length > 0 || e.api.update.length > 0) && e.ui.form.includes(field)) return true;
  // where a thing sits and in what order: people set it by dragging (a plan, a whiteboard, a sortable list), not in a form
  return e.api.update.length > 0 && PLACED.test(field);
}

/** Fields the placing elements write as people drag: a position on a plan or a board, a size, a turn, an order. */
const PLACED = /^(x|y|w|h|pos[XY]|position[XY]?|left|top|width|height|rotation|angle|order|sortOrder|seq(uence)?)$/;

function checkDeadFields(model: AppModel, all: Behaviour[], d: Diagnostics): void {
  const written = writtenFields(model, all);
  for (const e of model.entities) {
    // a value the server keeps (computed, a rollup) or works out on create is written: by the server
    const dead = e.fields.filter((f) => e.numbering?.field !== f.name && f.type !== 'relation' && !f.derived && !f.dynamicDefault && !written.of(e.name, f.name) && !writableByPeople(e, f.name, model));
    for (const f of dead.filter((x) => x.type === 'money' || x.type === 'int')) {
      d.behaviour(`${e.where}/fields/${f.name}`, 'dead-field', `${e.name}.${f.name} is a number nothing ever writes: no workflow, procedure, hook or form sets it, so it stays at its seeded value in the running app`);
    }
    const stamps = dead.filter((x) => (x.type === 'date' || x.type === 'datetime') && x.default === undefined).map((x) => x.name);
    if (stamps.length) d.behaviour(`${e.where}/fields`, 'dead-stamp', `${e.name} has date field${stamps.length === 1 ? '' : 's'} nothing ever writes (${stamps.join(', ')}): the moment${stamps.length === 1 ? '' : 's'} they record can never happen`);
  }
}

/** A payment figure by its name, on any entity (a host's nightly price isn't one; a booking's total is). */
const PAYMENT_FIELD = /^(sub)?total|^amount|^paid|^deposit|^refund|^balance|^fare|(Total|Amount|Paid|Deposit|Refund|Balance|Fare)(Cents)?$/;
const PAYMENT_ENTITY = /Payment|Invoice|Refund|Transaction|Charge/;

function checkCustomerMoney(model: AppModel, d: Diagnostics): void {
  const customers = new Set(model.roles.filter((r) => !r.staff && !r.chassis).map((r) => r.name));
  for (const e of model.entities) {
    const who = [...new Set([...e.api.create, ...e.api.update])].filter((r) => customers.has(r));
    if (!who.length) continue;
    for (const name of e.ui.form) {
      const f = e.field.get(name);
      if (!f || (f.type !== 'money' && f.type !== 'int')) continue;
      if (!PAYMENT_FIELD.test(name) && !(PAYMENT_ENTITY.test(e.name) && f.type === 'money')) continue;
      d.behaviour(`${e.where}/ui/form`, 'customer-writes-money', `${who.join(', ')} can type ${e.name}.${name} directly: a payment figure has to be worked out by the server (a system field set in a procedure), not entered by the person it charges`);
    }
  }
}

/** Which roles need a profile row to do their job, and where it's looked up. */
function requiredProfiles(model: AppModel, all: Behaviour[]): Map<string, { entity: string; field: string; needs: string }[]> {
  const out = new Map<string, { entity: string; field: string; needs: string }[]>();
  const add = (role: string, entity: string, field: string, needs: string) => {
    const list = out.get(role) ?? [];
    if (!list.some((x) => x.entity === entity)) list.push({ entity, field, needs });
    out.set(role, list);
  };
  for (const s of model.scopes ?? []) add(s.role, s.principal, s.userField, 'what they may see');
  for (const b of all) {
    walk(b.steps, (s) => {
      if (!('find' in s) || !s.require || !s.where) return;
      const key = Object.entries(s.where).find(([, v]) => v === '$actor.id')?.[0];
      if (key) for (const r of b.roles) add(r, s.find, key, b.name);
    });
  }
  return out;
}

function checkDemoProfiles(model: AppModel, all: Behaviour[], d: Diagnostics): void {
  const users = model.seed.users?.users ?? [];
  if (!users.length) return;
  const profiles = requiredProfiles(model, all);
  // whoever signs up in a scenario gets their row from it
  const scenarios = JSON.stringify(model.seed.scenarios ?? {});
  const seen = new Set<string>();
  for (const u of users) {
    for (const p of profiles.get(u.role) ?? []) {
      const rows = (model.seed.catalog?.[p.entity] as Record<string, unknown>[] | undefined) ?? [];
      if (rows.some((r) => r[p.field] === u.email) || scenarios.includes(u.email)) continue;
      const key = `${u.role}.${p.entity}`;
      if (seen.has(key)) continue;
      seen.add(key);
      d.behaviour(`seed/catalog.json#/${p.entity}`, 'demo-no-profile', `demo account ${u.email} (${u.role}) has no ${p.entity} row, and ${p.needs} needs one: that account can't do its job in the demo`);
    }
  }
}

type Node = Record<string, unknown>;

function eachNode(value: unknown, visit: (n: Node) => void): void {
  if (Array.isArray(value)) {
    for (const v of value) eachNode(v, visit);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const n = value as Node;
  if (typeof n.el === 'string') visit(n);
  for (const v of Object.values(n)) eachNode(v, visit);
}

function checkDecorativeSteps(model: AppModel, d: Diagnostics): void {
  const pages = model.frontend.pages as unknown as (Node & { id: string })[];
  pages.forEach((page, i) => {
    let fixedAt: number | undefined;
    let wizard = false;
    let form = false;
    eachNode(page.view, (n) => {
      if (n.el === 'steps' && Array.isArray(n.items) && typeof n.current === 'number') fixedAt = n.current;
      if (n.el === 'wizard') wizard = true;
      if (n.el === 'form' || (n.el === 'block' && (n.block as { type?: string } | undefined)?.type === 'form')) form = true;
    });
    // beside a real form, a fixed indicator promises steps the form doesn't have; alone on a page it may just say where a flow has got to
    if (fixedAt !== undefined && form && !wizard) {
      d.behaviour(`${model.manifestFile}#/frontend/pages/${i}`, 'decorative-steps', `page "${page.id}" draws a step indicator fixed at step ${fixedAt} beside a plain form, so nothing moves it: use a wizard, or drop the indicator`);
    }
  });
}

/** The where keys of a read, as the fields a unique index would have to cover. */
function coveredByUnique(e: EntityModel | undefined, where: Record<string, unknown>): boolean {
  if (!e) return false;
  const keys = Object.keys(where).filter((k) => !k.startsWith('$') && k !== 'state' && k !== 'id');
  if (!keys.length) return false;
  if (keys.length === 1 && e.field.get(keys[0])?.unique) return true;
  return e.unique.some((u) => u.every((k) => keys.includes(k)));
}

/** "Is this slot free?": one date field before something and another after it, the shape of an overlap test. */
function comparesTimeRange(e: EntityModel | undefined, where: Record<string, unknown>): boolean {
  if (!e) return false;
  const dated = Object.entries(where).filter(([k, v]) => {
    const t = e.field.get(k)?.type;
    return (t === 'date' || t === 'datetime') && !!v && typeof v === 'object';
  });
  const before = dated.some(([, v]) => 'lt' in (v as object) || 'lte' in (v as object));
  const after = dated.some(([, v]) => 'gt' in (v as object) || 'gte' in (v as object));
  return before && after && dated.length >= 2;
}

/** Whether `$alias` is what the assert checks for being empty. */
function assertsAbsent(s: Step, alias: string): boolean {
  if (!('assert' in s)) return false;
  return Object.entries(s.assert).some(([k, v]) => (k === `$${alias}` || k === `$${alias}.id`) && !!v && typeof v === 'object' && (v as { isNull?: unknown }).isNull === true);
}

function checkCheckThenAct(model: AppModel, all: Behaviour[], d: Diagnostics): void {
  for (const b of all) {
    let claims = false;
    const flat: Step[] = [];
    walk(b.steps, (s) => {
      flat.push(s);
      // these write with the condition in the statement, so the database decides who wins
      if ('adjust' in s || 'stay' in s || ('update' in s && (s as { require?: boolean }).require)) claims = true;
    });
    if (claims) continue;
    const say = (where: string, entity: string) =>
      d.behaviour(where, 'check-then-act', `${b.name} reads ${entity} to see if something is free, then writes: two people at the same moment can both pass. Use a unique index on the rule's fields, or \`adjust\` a guarded counter`);
    // a precondition is usually a business rule, not a race; a time slot being free is the one that gets double-booked
    b.pre?.notExists?.forEach((x, i) => {
      if (comparesTimeRange(model.entity.get(x.entity), x.where) && !coveredByUnique(model.entity.get(x.entity), x.where)) say(`${b.where}/pre/notExists/${i}`, x.entity);
    });
    flat.forEach((s) => {
      if (!('find' in s) || s.require || !s.where) return;
      if (flat.some((t) => assertsAbsent(t, s.as)) && !coveredByUnique(model.entity.get(s.find), s.where)) say(b.where, s.find);
    });
  }
}

/**
 * The action's optional number inputs that feed a calculation. A form that doesn't ask for one leaves the sum working
 * with nothing, and the app quietly shows the same answer every time.
 */
export function calculationInputs(input: Record<string, { type: string; required?: boolean }>, steps: readonly Step[]): Set<string> {
  const numbers = new Set(Object.entries(input).filter(([, i]) => (i.type === 'int' || i.type === 'money') && !i.required).map(([k]) => k));
  const out = new Set<string>();
  if (!numbers.size) return out;
  const collect = (v: unknown): void => {
    if (typeof v === 'string') {
      const m = /^\$input\.([A-Za-z0-9_]+)/.exec(v);
      if (m && numbers.has(m[1])) out.add(m[1]);
    } else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  const find = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(find);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (['add', 'sub', 'mul', 'mulDiv', 'neg', 'min', 'max'].includes(k)) collect(x);
        else find(x);
      }
    }
  };
  walk(steps, (s) => find(s));
  return out;
}

/**
 * A sign-up creates the person's own row with only what it is given: the link to their login, their email, the fields it asks
 * for. A field that row can't do without and nothing fills in makes every sign-up fail, with nothing the person can fix.
 */
function checkSignupFills(model: AppModel, d: Diagnostics): void {
  for (const r of model.registrations) {
    const e = model.entity.get(r.principal);
    if (!e) continue;
    const given = new Set([r.userField, r.email, ...Object.keys(r.fields ?? {}), e.numbering?.field ?? '', 'createdAt', 'updatedAt', 'createdById', 'updatedById']);
    const fk = (name: string) => e.field.get(name)?.fk;
    for (const f of e.fields) {
      if (f.optional || f.default !== undefined || serverMade(f) || given.has(f.name) || (fk(r.userField) && f.fk === fk(r.userField))) continue;
      d.error(`${r.where}#/fields`, `${e.name}.${f.name} is required, but sign-up never fills it in, so every sign-up fails: make it optional, give it a default, or add it to the sign-up's fields`);
    }
  }
}

/**
 * The fields a row always has once it is made: what a procedure gives it when it makes one (`Booking.price`), and what
 * the entity's own save rules set on the row itself when it is written (`Loan.dueOn` from its borrowed date). A made
 * row never lacks them.
 */
export function createdWith(model: AppModel): Set<string> {
  const out = new Set<string>();
  for (const b of behaviours(model)) walk(b.steps, (s) => {
    if ('create' in s) for (const k of Object.keys(s.data)) out.add(`${s.create}.${k}`);
  });
  for (const e of model.entities) {
    for (const s of [...e.hooks.afterWrite, ...e.hooks.onCreate]) {
      if ('set' in s && !('update' in s) && (!s.on || s.on === '$row')) for (const [k, v] of Object.entries(s.set)) if (v !== null) out.add(`${e.name}.${k}`);
    }
  }
  return out;
}

/**
 * The fields a page's kit element draws from its rows (`Episode.planStart` of a gantt, `Photo.image` of a gallery,
 * `Stop.lat` of a map): demo rows always fill these, or a working element opens on "Nothing here yet". Read off every
 * element that has a `source` (or `points`, `items`): a string prop that names a field of the source's entity.
 */
export function shownByElements(model: AppModel): Set<string> {
  const out = new Set<string>();
  const fe = model.frontend as { pages?: { view?: unknown }[]; views?: Record<string, unknown> } | undefined;
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (typeof o.el === 'string' && !['each', 'div', 'section', 'use', 'form', 'p', 'h1', 'h2', 'h3', 'span', 'a', 'link', 'button'].includes(o.el)) {
      const src = [o.source, o.points, o.items, o.rows].find((x) => x && typeof x === 'object' && typeof (x as { entity?: unknown }).entity === 'string') as { entity: string } | undefined;
      const e = src ? model.entity.get(src.entity) : undefined;
      if (e) {
        const names = (v: unknown): string[] => (typeof v === 'string' ? [v.replace(/^\$\w+\./, '')] : Array.isArray(v) ? v.flatMap(names) : []);
        for (const [k, v] of Object.entries(o)) {
          if (k === 'el' || k === 'source' || k === 'variant' || k === 'class' || k === 'title') continue;
          for (const name of names(v)) if (e.field.has(name)) out.add(`${e.name}.${name}`);
        }
      }
    }
    Object.values(o).forEach(visit);
  };
  for (const p of fe?.pages ?? []) visit(p.view);
  visit(fe?.views);
  return out;
}

/** Whether anything in the app ever fills this field in: a step, a capability, or people through a form. */
export function isWritten(model: AppModel): (entity: string, field: string) => boolean {
  const all = behaviours(model);
  const written = writtenFields(model, all);
  return (entity, field) => {
    const e = model.entity.get(entity);
    return written.of(entity, field) || (!!e && writableByPeople(e, field));
  };
}

export function lintBehaviour(model: AppModel, d: Diagnostics): void {
  checkSignupFills(model, d);
  const all = behaviours(model);
  checkDeadFields(model, all, d);
  checkCustomerMoney(model, d);
  checkDemoProfiles(model, all, d);
  checkCheckThenAct(model, all, d);
  lintAccess(model, d);
  // at the Spec stage a frontend is only its look: there are no pages yet
  if (model.frontend?.pages) checkDecorativeSteps(model, d);
}
