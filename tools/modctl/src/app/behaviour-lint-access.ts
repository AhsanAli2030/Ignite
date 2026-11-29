/**
 * Access lints: the shapes behind the permission and money faults the QA campaign of 2026-11-27 found in apps whose
 * specs passed every check (docs/superpowers/qa/2026-11-27-20-apps). Each one is a behaviour rule, so it warns by
 * default and blocks under `--strict-behaviour` (Studio's builds); each message says how to fix the spec.
 */
import type { Diagnostics } from './diagnostics';
import type { AppModel, EntityModel, FieldModel } from './model';
import type { Step } from './schema';

const json = (x: unknown) => JSON.stringify(x ?? null);
/** A role that signs in from outside the business (a customer, a guest, a student): not staff, not the chassis USER. */
const outsiders = (model: AppModel) => new Set(model.roles.filter((r) => !r.staff && !r.chassis).map((r) => r.name));

/** Every step list in the app, with who runs it and the entity it works on. */
function stepLists(model: AppModel): { where: string; name: string; steps: readonly Step[]; guarded: boolean }[] {
  const out: { where: string; name: string; steps: readonly Step[]; guarded: boolean }[] = [];
  // a move is guarded by its states; a procedure only when it refuses something (a check, an assert, a require)
  for (const w of model.workflows) for (const t of w.transitions) out.push({ where: t.where, name: `${w.name}.${t.action}`, steps: t.effects, guarded: true });
  // a procedure that makes a record with a lifecycle sets where it starts: a plain create would pick its own state
  const lifecycled = (steps: readonly Step[]) => [...created(steps)].some((n) => { const c = model.entity.get(n); return !!c?.workflow && !c.ui.public.length && !c.publicWhere; });
  for (const p of model.procedures) out.push({ where: p.where, name: p.name, steps: p.steps, guarded: !!p.when?.length || hasRules(p.pre) || refuses(p.steps) || lifecycled(p.steps) });
  return out;
}

const hasRules = (pre: unknown) => !!pre && typeof pre === 'object' && Object.values(pre).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
function refuses(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(refuses);
  if (!node || typeof node !== 'object') return false;
  return 'assert' in node || 'require' in node || 'charge' in node || Object.values(node).some(refuses);
}

/** The entities a step list creates (`{ create: "Ticket", … }`, nested steps included). */
function created(steps: readonly Step[]): Set<string> {
  const out = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const o = node as Record<string, unknown>;
    if (typeof o.create === 'string') out.add(o.create);
    Object.values(o).forEach(visit);
  };
  visit(steps);
  return out;
}

/** Whether the entity's invariants refuse a change by state for this kind of write. */
function lockedBy(e: EntityModel, kind: 'edit' | 'delete'): boolean {
  return e.invariants.some((inv) => {
    const on = inv.on ?? ['create', 'update', 'delete'];
    const applies = kind === 'edit' ? on.includes('edit') || on.includes('update') : on.includes('delete');
    return applies && /"\$?(old\.|row\.)?state"|"state"/.test(json(inv.test));
  });
}

/**
 * `unlocked-record`: a person outside the business may edit or delete a record that has a lifecycle, in any state.
 * Seen: a guest stretching a confirmed, paid stay to 27 nights; a customer deleting a ticket an agent had picked up; a
 * student rewriting work after it was reviewed; a fan moving the seat on a used ticket.
 */
function checkUnlocked(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  for (const e of model.entities) {
    if (!e.workflow || !e.states?.length) continue;
    const w = model.workflows.find((x) => x.name === e.workflow);
    const first = e.initial ?? e.states[0];
    // somebody else acts on it (staff pick up a ticket, a door scans a ticket): then its owner can't rewrite it freely.
    // Content a person keeps for themselves (a host's own listing, published by the host) is theirs to edit.
    const movedByOthers = (who: string[]) => !!w?.transitions.some((t) => t.roles.some((r) => !who.includes(r) && r !== 'ADMIN'));
    // what they publish (a listing, a profile: shown to visitors) they keep editing; what they ask of the business (a
    // booking, a ticket, an order, a submission) is fixed once someone acts on it
    const offering = e.ui.public.length > 0 || !!e.publicWhere;
    const edit = e.api.update.filter((r) => out.has(r));
    if (edit.length && !offering && movedByOthers(edit) && !lockedBy(e, 'edit')) {
      d.behaviour(`${e.where}/api/update`, 'unlocked-record', `${edit.join(', ')} can change a ${e.name} in any state, also after staff have acted on it: give it an invariant { "on": ["edit"], "test": { "$old.state": ${json(first)} }, "message": "…" } (or leave ${edit.join('|')} out of api.update and change it through moves)`);
    }
    const del = e.api.delete.filter((r) => out.has(r));
    // deleting skips the way out the lifecycle offers them (a cancel), or erases money (a paid order); withdrawing a
    // review of one's own is fine
    const exits = !!w?.transitions.some((t) => t.roles.some((r) => del.includes(r)) && (w.final ?? []).includes(t.to));
    const money = e.fields.some((f) => f.type === 'money');
    if (del.length && (exits || ((money || !offering) && movedByOthers(del))) && !lockedBy(e, 'delete')) {
      d.behaviour(`${e.where}/api/delete`, 'unlocked-record', `${del.join(', ')} can delete a ${e.name} in any state, which skips its lifecycle (a cancel move, its notifications and history): leave ${del.join('|')} out of api.delete, or give it an invariant { "on": ["delete"], "test": { "state": ${json(first)} }, "message": "…" }`);
    }
  }
}

/**
 * `create-bypass`: a step (a checkout, a booking procedure, a pay move) creates the record, and the same outside role
 * may also POST it straight to its collection, skipping every rule of that step. Seen: an order created PAID with no
 * payment; a free ticket for a sold seat; a review of a visit that never happened.
 */
function checkCreateBypass(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  const makers = new Map<string, string[]>();
  for (const b of stepLists(model)) if (b.guarded) for (const name of created(b.steps)) makers.set(name, [...(makers.get(name) ?? []), b.name]);
  for (const e of model.entities) {
    // a saved pairing (a wishlist item, a follow) that its own unique key already keeps single is no bypass
    if (e.unique.some((u) => u.length > 1) && !e.workflow && !e.fields.some((f) => f.type === 'money' && !f.system)) continue;
    const by = makers.get(e.name);
    const who = e.api.create.filter((r) => out.has(r));
    if (!by?.length || !who.length) continue;
    d.behaviour(`${e.where}/api/create`, 'create-bypass', `${e.name} is made by ${[...new Set(by)].join(', ')}, but ${who.join(', ')} may also create it directly, skipping that step's rules: leave ${who.join('|')} out of ${e.name}'s api.create`);
  }
}

const PRICE = /(price|rate|fee|cost|nights)$/i;
const PLAN = /^(plan|tier|subscription|membership(Level|Type)?)$/;
const AUTHOR = /^(author(Name|Role|Id)?|fromStaff|isStaff|sentBy|senderRole|staffReply|createdBy)$/;

/**
 * `customer-writes-money` (more of it): a price an outside person types on a record that points at the thing priced (a
 * booking's nightly rate beside the cottage's price), and a plan or tier a customer picks for themselves.
 */
function checkCustomerPrices(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  for (const e of model.entities) {
    const who = [...new Set([...e.api.create, ...e.api.update])].filter((r) => out.has(r));
    if (!who.length) continue;
    const priced = e.fields.filter((f) => f.type === 'relation' && !f.external && model.entity.get(f.target!)?.fields.some((g) => g.type === 'money'));
    for (const name of e.ui.form) {
      const f = e.field.get(name);
      if (!f) continue;
      if ((f.type === 'money' || f.type === 'int' || f.type === 'decimal') && PRICE.test(name) && priced.length) {
        d.behaviour(`${e.where}/ui/form`, 'customer-writes-money', `${who.join(', ')} can type ${e.name}.${name}: the price comes from ${priced.map((p) => p.target).join(' or ')}, so the server copies it (a system field set by a hook or the procedure that makes the ${e.name}), never the person who pays`);
      }
      if (f.type === 'enum' && PLAN.test(name)) {
        d.behaviour(`${e.where}/ui/form`, 'customer-writes-money', `${who.join(', ')} can pick their own ${e.name}.${name}: a plan is changed by staff or by paying for it, so make it a system field (or leave it out of the form they use)`);
      }
    }
  }
}

/** `typed-author`: a form lets a person say who wrote something (an agent writing as the customer). */
function checkTypedAuthor(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    if (!e.api.create.length && !e.api.update.length) continue;
    const typed = e.ui.form.filter((n) => AUTHOR.test(n) && !e.field.get(n)?.system);
    if (typed.length) d.behaviour(`${e.where}/ui/form`, 'typed-author', `${e.name}.${typed.join(', ')} say${typed.length === 1 ? 's' : ''} who wrote it, so a person could write as someone else: set ${typed.length === 1 ? 'it' : 'them'} on the server from "$actor" (a system field with a dynamic default or a hook)`);
  }
}

/**
 * `money-literal`: money is stored in minor units (pence, cents). A fixed amount written as pounds lands 100 times too
 * small: a £75 delivery fee stored as 75 (£0.75); labour as hours × 65 instead of × 6500.
 */
function checkMoneyLiterals(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    for (const f of e.fields) {
      if (f.type === 'money' && typeof f.default === 'number' && f.default > 0 && f.default < 100) {
        d.behaviour(`${e.where}/fields/${f.name}`, 'money-literal', `${e.name}.${f.name} defaults to ${f.default}, which is ${(f.default / 100).toFixed(2)} in money (amounts are in minor units): write ${f.default * 100} for ${f.default}.00`);
      }
      if (f.type !== 'money' || f.derived?.kind !== 'computed') continue;
      const nonMoney = new Set(e.fields.filter((g) => g.type === 'int' || g.type === 'decimal').map((g) => `$row.${g.name}`));
      const visit = (node: unknown): void => {
        if (Array.isArray(node)) return node.forEach(visit);
        if (!node || typeof node !== 'object') return;
        const mul = (node as { mul?: unknown[] }).mul;
        if (Array.isArray(mul) && mul.length === 2) {
          const [a, b] = mul;
          const lit = typeof a === 'number' ? a : typeof b === 'number' ? b : undefined;
          const other = typeof a === 'number' ? b : a;
          if (lit !== undefined && lit > 0 && lit < 100 && Number.isInteger(lit) && typeof other === 'string' && nonMoney.has(other)) {
            d.behaviour(`${e.where}/fields/${f.name}/computed`, 'money-literal', `${e.name}.${f.name} multiplies ${other.slice(5)} by ${lit}: money is in minor units, so that is ${(lit / 100).toFixed(2)} each; write ${lit * 100} for ${lit}.00`);
          }
        }
        Object.values(node as object).forEach(visit);
      };
      // written as infix text ("($row.hoursWorked * 65)"): the same products, read from the text
      const expr = f.derived.expr as unknown;
      if (typeof expr === 'string') {
        for (const m of expr.matchAll(/(\$row\.\w+)\s*\*\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*\*\s*(\$row\.\w+)/g)) visit({ mul: [m[1] ?? m[4], Number(m[2] ?? m[3])] });
      } else visit(expr);
    }
  }
}

/**
 * `chat-no-staff`: a record chat whose staff list leaves out the staff who handle the record. Members chat, but the
 * agent or owner who opens it gets "Conversation not found" (a helpdesk, a shop's order chat).
 */
function checkChatStaff(model: AppModel, d: Diagnostics): void {
  for (const rule of model.chat?.records ?? []) {
    const e = model.entity.get(rule.entity);
    if (!e) continue;
    const readers = model.roles.filter((r) => r.staff && !r.chassis && (e.api.detail.includes(r.name) || e.api.list.includes(r.name))).map((r) => r.name);
    const left = readers.filter((r) => !rule.staff.includes(r));
    if (left.length) d.behaviour(rule.where, 'chat-no-staff', `${left.join(', ')} can open a ${e.name} but not its chat (only members${rule.staff.length ? ` and ${rule.staff.join(', ')}` : ''} can): add "staff": ${json([...rule.staff, ...left].join('|'))} to this chat record`);
    const blind = rule.staff.filter((r) => r !== 'ADMIN' && !e.api.detail.includes(r) && !e.api.list.includes(r));
    if (blind.length) d.behaviour(rule.where, 'chat-no-staff', `${blind.join(', ')} ${blind.length === 1 ? 'is' : 'are'} chat staff of ${e.name} but may not read it, so never join its chats: give ${blind.join('|')} api.detail on ${e.name}`);
  }
}

const DRAFTISH = /^(DRAFT|UNPUBLISHED|HIDDEN|PRIVATE|ARCHIVED)$/;

/** `draft-visible`: outside people can read records still in draft (lessons, articles, products) as staff write them. */
function checkDrafts(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  for (const e of model.entities) {
    const states = [...(e.states ?? []), ...e.fields.filter((f) => f.type === 'enum' && /^(status|state|visibility)$/.test(f.name)).flatMap((f) => f.values ?? [])];
    const drafts = states.filter((s) => DRAFTISH.test(s));
    if (!drafts.length) continue;
    const who = [...new Set([...e.api.list, ...e.api.detail])].filter((r) => out.has(r) && !e.rows.has(r) && !e.scopes.has(r));
    if (who.length) d.behaviour(`${e.where}/api/list`, 'draft-visible', `${who.join(', ')} can read every ${e.name}, also those in ${drafts.join('/')}: add "rows": { ${json(who.join('|'))}: { "state": "…" } } with the published state`);
  }
}

/**
 * `staff-picks-user`: a staff form asks for a sign-in account (a required link to a user) that staff can't list, so
 * the picker is empty and the record can never be added (a helpdesk's customers, a salon's clients).
 */
function checkUserPickers(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    const pickers: FieldModel[] = e.fields.filter((f) => f.type === 'relation' && f.external && !f.optional && e.ui.form.includes(f.name) && !f.system && !f.dynamicDefault);
    const who = e.api.create.filter((r) => r !== 'ADMIN' && model.roles.find((x) => x.name === r)?.staff);
    if (!pickers.length || !who.length) continue;
    d.behaviour(`${e.where}/ui/form`, 'staff-picks-user', `${who.join(', ')} add a ${e.name} by choosing its sign-in account (${pickers.map((f) => f.name).join(', ')}), which they can't list: the people sign up or are invited and get their ${e.name} then; make ${pickers.map((f) => f.name).join(', ')} optional on this form or leave it out`);
  }
}

const START = /^(starts?At|startDate|startsOn|start|checkIn|checkInOn|pickupAt|from(Date)?)$/;
const END = /^(ends?At|endDate|endsOn|end|checkOut|checkOutOn|returnAt|to(Date)?|until)$/;

/**
 * `time-order`: a booking someone outside the business makes can end before it starts, or start in the past (a stay
 * from 5 to 1 January 2020; an appointment moved into last year). Seen in a salon and a holiday-stays app.
 */
function checkTimeOrder(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  for (const e of model.entities) {
    if (!e.workflow) continue;
    const who = [...new Set([...e.api.create, ...e.api.update])].filter((r) => out.has(r));
    if (!who.length) continue;
    const timed = (f: FieldModel) => (f.type === 'datetime' || f.type === 'date') && !f.derived && !f.system;
    const start = e.fields.find((f) => timed(f) && START.test(f.name));
    if (!start) continue;
    const end = e.fields.find((f) => timed(f) && END.test(f.name));
    const tests = json(e.invariants.map((i) => i.test));
    if (end && !(tests.includes(`$row.${end.name}`) && tests.includes(`$row.${start.name}`))) {
      d.behaviour(`${e.where}/invariants`, 'time-order', `a ${e.name} can end before it starts: add the invariant { "test": { "$row.${end.name}": { "gt": "$row.${start.name}" } }, "message": "It has to end after it starts." }`);
    }
    if (!/"\$now"/.test(json(e.invariants.filter((i) => json(i.test).includes(`$row.${start.name}`)).map((i) => i.test)))) {
      d.behaviour(`${e.where}/invariants`, 'time-order', `${who.join(', ')} can make a ${e.name} that starts in the past: add the invariant { "on": ["create"], "test": { "$row.${start.name}": { "gte": "$now" } }, "message": "Pick a time that hasn't passed." }`);
    }
  }
}

/**
 * `quiz-not-scored` on the data model (before any page exists): an attempt that keeps answers to a built form beside a
 * score the server never works out. The student sends the answers; the score stays empty or is whatever they send.
 */
function checkQuizScore(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    const answers = e.fields.find((f) => /^answers?$/.test(f.name) && f.type === 'json');
    const score = e.fields.find((f) => /^(score|points|result|mark)$/.test(f.name));
    if (!answers || !score || score.derived?.kind === 'computed') continue;
    const link = e.fields.find((f) => f.type === 'relation' && !f.external && model.entity.get(f.target!)?.fields.some((g) => g.kind === 'form'));
    if (!link) continue;
    const form = model.entity.get(link.target!)!.fields.find((g) => g.kind === 'form')!;
    d.behaviour(`${e.where}/fields/${score.name}`, 'quiz-not-scored', `${e.name}.${score.name} is never worked out, so the quiz can't score itself: make it "${score.name}": { "type": "int", "computed": { "score": ["$row.${link.name}.${form.name}", "$row.${answers.name}"] } }`);
  }
}

/**
 * `scope-hides-claim`: a role is scoped to a record by the very link its own first move fills in (a fan's `heldBy` on a
 * seat they hold). Rows start with that link empty, so the role sees none of them and can never make the move.
 * Seen: a ticketing app whose fans found no free seat to hold.
 */
/**
 * The move by which `role` claims a row of `e` out of its first state, setting a link to themselves (`{ "set": { "heldBy":
 * "$actor.fanProfile.id" } }`); `via` narrows it to that link. Such rows are a pool open to the role until claimed.
 */
export function claimsRows(model: AppModel, e: EntityModel, role: string, via?: string): { action: string } | undefined {
  const w = e.workflow ? model.workflows.find((x) => x.name === e.workflow) : undefined;
  if (!w) return undefined;
  const first = e.initial ?? e.states?.[0];
  const sets = (t: (typeof w.transitions)[number]) =>
    t.effects.some((st) => {
      const set = (st as { set?: Record<string, unknown> }).set;
      if (!set || typeof set !== 'object') return false;
      return Object.entries(set).some(([k, v]) => (!via || k === via) && e.field.get(k)?.type === 'relation' && /^\$actor\b/.test(String(v ?? '')));
    });
  return w.transitions.find((t) => (!first || t.from.includes(first)) && t.roles.includes(role) && sets(t));
}

function checkClaimScope(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    for (const [role, s] of e.scopes) {
      if (!s.via || s.through) continue;
      const claim = claimsRows(model, e, role, s.via);
      if (claim) d.behaviour(`${e.where}/scope`, 'scope-hides-claim', `${role} only sees the ${e.plural} whose ${s.via} is them, but ${s.via} is empty until their "${claim.action}" move sets it, so they never see one to ${claim.action}: take ${e.name} out of ${role}'s scope (a "rows" filter on the open state keeps the others' claimed rows out of their lists)`);
    }
  }
}

/** Who a record can belong to on the customer side: the role's own word (CLIENT → Client, ClientCompany) or a customer word. */
const CUSTOMER = ['customer', 'patient', 'guest', 'member', 'tenant', 'household', 'family', 'student', 'parent', 'buyer', 'client'];

/**
 * `unscoped-party-records`: an outside role (a client, a patient) lists or opens records that belong to one party —
 * the entity points at a Client, Patient, Guest … (or its parent does: a task's project's client) — with no scope that
 * limits them to their own. Every client then reads every client's projects and acts on them (QA 2026-11-29: a client
 * opened and approved another client's phase).
 */
function checkUnscopedPartyRecords(model: AppModel, d: Diagnostics): void {
  const out = outsiders(model);
  const words = (role: string) => [...role.toLowerCase().split('_').filter((w) => w.length > 2), ...CUSTOMER];
  const isParty = (name: string, role: string) => words(role).some((w) => name.toLowerCase().startsWith(w));
  const partyOf = (e: EntityModel, role: string, depth = 0): string | undefined => {
    for (const f of e.fields) {
      if (f.type !== 'relation' || f.external || f.many) continue;
      const t = model.entity.get(f.target!);
      if (!t || t.name === e.name) continue;
      if (isParty(t.name, role)) return `${f.name} → ${t.name}`;
      if (depth < 1) { const up = partyOf(t, role, depth + 1); if (up) return `${f.name} → ${up}`; }
    }
    return undefined;
  };
  for (const e of model.entities) {
    if (e.ui.public.length || e.publicWhere) continue;
    const who = [...new Set([...e.api.list, ...e.api.detail])].filter((r) => out.has(r) && !e.scopes.has(r) && !isParty(e.name, r));
    if (!who.length) continue;
    const party = who.map((r) => partyOf(e, r)).find(Boolean);
    if (!party) continue;
    d.behaviour(`${e.where}/api/list`, 'unscoped-party-records', `${who.join(', ')} can read every ${e.name}, though each belongs to one party (${party}): every ${who.join('/')} sees and acts on everyone's. Give ${e.name} a scope for ${who.join('|')} through ${party.split(' → ')[0]} (their own ${party.split(' → ').pop()}), or leave ${who.join('|')} out of its api.list and api.detail`);
  }
}

export function lintAccess(model: AppModel, d: Diagnostics): void {
  checkUnscopedPartyRecords(model, d);
  checkClaimScope(model, d);
  checkQuizScore(model, d);
  checkTimeOrder(model, d);
  checkUnlocked(model, d);
  checkCreateBypass(model, d);
  checkCustomerPrices(model, d);
  checkTypedAuthor(model, d);
  checkMoneyLiterals(model, d);
  checkChatStaff(model, d);
  checkDrafts(model, d);
  checkUserPickers(model, d);
}
