/**
 * Generator 1: the Brief's skeleton → the manifest's data model (FORMAT.md §3.3), deterministically. Every judgment
 * a data architect makes is already in the skeleton (who a profile belongs to, how a row is named, what is worked out,
 * what is part of what, who may do what); this only expands it into the generator's own format, the same way every
 * time. Browser-safe: the Brief page draws its result live.
 */
import type { Brief, BriefField, BriefRecord } from '../brief';
import { adminRole, deriveContract, manifestRole, modelName } from '../contract';
import type { RawEntity, RawField, RawRole } from '../spec-graph';

export type CompiledSchema = {
  roles: RawRole[];
  admin?: RawRole;
  entities: RawEntity[];
  /** `backend.chat`, or null */
  chat: Record<string, unknown> | null;
  /** models other signed-in people are meant to see (left out of row ownership) */
  shared: string[];
};

/** A record that is the app's notifications: the platform keeps those. */
const OWN_NOTIFICATIONS = /^(notification|alert|notice)s?$/i;
export const screaming = (s: string) => s.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase() || 'OTHER';
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** IN_PROGRESS → inProgress */
export const camelOf = (s: string) => lowerFirst(s.toLowerCase().replace(/_+([a-z0-9])/g, (_, c: string) => c.toUpperCase()));
/** the generator's plural (model.ts pluralize) */
/** Two link names that are opposites of each other ("homeTeam" and "awayTeam", "pickup" and "dropoff", "sender" and "recipient"). */
const OPPOSITES: [string, string][] = [['home', 'away'], ['from', 'to'], ['sender', 'recipient'], ['sender', 'receiver'], ['pickup', 'dropoff'], ['origin', 'destination'], ['buyer', 'seller'], ['source', 'target'], ['challenger', 'opponent'], ['host', 'visitor'], ['winner', 'loser'], ['lender', 'borrower']];
function opposite(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return OPPOSITES.some(([p, q]) => [[p, q], [q, p]].some(([m, n]) => x.includes(m) && y.includes(n) && x.replace(m, '') === y.replace(n, '')));
}

export function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** The stamp a move writes on its record: `false` for none, else the field (`<state>At` unless named). */
export function stampOf(move: { to: string; stamp?: false | string }): string | null {
  if (move.stamp === false) return null;
  return move.stamp || `${camelOf(screaming(move.to))}At`;
}

const SCALAR: Partial<Record<BriefField['type'], string>> = {
  text: 'string', longText: 'text', number: 'int', money: 'money', date: 'date', datetime: 'datetime', boolean: 'boolean',
  email: 'email', phone: 'phone', url: 'url', image: 'image', richText: 'richtext', signature: 'signature', file: 'file',
  video: 'video', audio: 'audio', pdf: 'pdf', color: 'color', code: 'source', area: 'area', form: 'form', recurrence: 'recurrence',
  decimal: 'decimal', percent: 'percent', time: 'time', duration: 'duration', address: 'address', geo: 'geo', markdown: 'markdown', json: 'json',
};
/** types that take `!unique` */
const UNIQUE_OK = new Set(['string', 'int', 'date', 'datetime', 'email', 'phone', 'url']);
/** types that take a default */
const NO_DEFAULT = new Set(['image', 'file', 'signature', 'video', 'audio', 'pdf', 'geo', 'json', 'address', 'area', 'form', 'recurrence']);

const roleExpr = (keys: string[] | undefined) => [...new Set((keys ?? []).map(manifestRole))].join('|');

/** "sum:lines.amount" → { sum: "lines.amount" }; a template or an expression → { computed }. */
export function computeOf(text: string, type: BriefField['type']): RawField {
  const m = /^(sum|count|avg|min|max)\s*:\s*([A-Za-z][\w]*(?:\.[A-Za-z][\w]*)?)$/.exec(text.trim());
  if (m) return { [m[1]]: m[2] } as unknown as RawField;
  // an end from a start and a length: "shift:startsAt+durationMinutes" (minutes; or "… hours", "… days")
  const sh = /^shift\s*:\s*(\w+)\s*\+\s*(\w+)(?:\s+(minutes|hours|days))?$/.exec(text.trim());
  if (sh) return { computed: { shift: [`$row.${sh[1]}`, { [sh[3] ?? 'minutes']: `$row.${sh[2]}` }] }, type: 'datetime' } as unknown as RawField;
  const t = type === 'money' ? 'money' : type === 'number' ? 'int' : type === 'decimal' || type === 'percent' ? 'decimal' : type === 'boolean' ? 'boolean' : type === 'date' ? 'date' : type === 'datetime' ? 'datetime' : undefined;
  return { computed: text.trim(), ...(t && !text.includes('{') ? { type: t } : {}) } as unknown as RawField;
}

/** One brief field as a manifest field; null when it isn't a column (a stray status on a record with a lifecycle). */
export function fieldOf(f: BriefField, opts: { system?: boolean } = {}): RawField | null {
  const access = { ...(f.see?.length ? { see: roleExpr(f.see) } : {}), ...(f.edit?.length ? { edit: roleExpr(f.edit) } : {}) };
  if (f.compute) return { ...(computeOf(f.compute, f.type) as object), ...access } as RawField;
  // a value only the server sets can't be required on create: optional, or zero / no
  const required = f.required && !opts.system;
  const opt = required ? '' : '?';
  if (f.type === 'enum') {
    const values = [...new Set((f.options ?? []).map(screaming))];
    if (!values.length) return `string${opt}`;
    const def = f.default !== undefined ? screaming(String(f.default)) : opts.system && f.required ? values[0] : undefined;
    return { values, ...(def && values.includes(def) ? { default: def } : {}), ...(required || def ? {} : { optional: true }), ...access };
  }
  if (f.type === 'relation') {
    if (!f.relation) return null;
    const target = modelName(f.relation.to);
    if (f.relation.many) return { relation: target, many: true, ...(f.relation.inverse ? { inverse: f.relation.inverse } : {}), ...access } as unknown as RawField;
    const onDelete = f.onDelete ?? (f.relation.parent ? 'Cascade' : required ? 'Restrict' : 'SetNull');
    return {
      relation: target, onDelete,
      ...(required && onDelete !== 'SetNull' ? {} : { optional: true }),
      ...(f.unique ? { unique: true } : {}),
      ...(f.relation.inverse ? { inverse: f.relation.inverse } : {}),
      ...access,
    } as RawField;
  }
  let type: string;
  if (f.type === 'tags') type = 'string[]';
  else if (f.type === 'slug') return `slug<-${f.from ?? 'name'}`;
  else type = SCALAR[f.type] ?? 'string';
  let def = '';
  if (f.default !== undefined && !NO_DEFAULT.has(type) && !type.endsWith('[]')) def = `=${String(f.default)}`;
  else if (type === 'boolean') def = '=false';
  else if (opts.system && f.required && (type === 'int' || type === 'money' || type === 'decimal')) def = '=0';
  const uniq = f.unique && UNIQUE_OK.has(type) ? '!unique' : '';
  // a list is never optional; a default makes `?` unneeded
  const shorthand = type.endsWith('[]') ? type : `${type}${uniq}${def ? '' : opt}${def}`;
  return Object.keys(access).length ? ({ type: shorthand, ...access } as unknown as RawField) : shorthand;
}

/** The roles that may see, add, change and remove a record's rows when the skeleton doesn't say. */
function accessOf(b: Brief, r: BriefRecord): Record<string, string> {
  const staff = b.roles.filter((x) => x.staff).map((x) => x.key);
  const allStaff = staff.length ? staff : b.roles.map((x) => x.key);
  const lc = b.lifecycles.find((l) => l.record === r.key);
  const touches = [
    ...b.screens.filter((s) => s.key.toLowerCase().includes(r.key.toLowerCase())).flatMap((s) => s.roles),
    ...(lc?.moves.flatMap((m) => m.roles) ?? []),
    ...b.actions.filter((a) => a.record === r.key || a.creates?.record === r.key).flatMap((a) => a.roles),
    ...(r.ownedBy ? [r.ownedBy] : []),
    ...(r.profileOf ? [r.profileOf] : []),
  ];
  // a record that points at a profile is seen by the person on it (a booking by its walker)
  for (const f of r.fields) {
    const to = f.relation && !f.relation.many ? b.records.find((x) => x.key === f.relation!.to) : undefined;
    if (to?.profileOf) touches.push(to.profileOf);
  }
  // a role sees what its own records point at (an owner's booking → the walker) and what its actions ask it to pick
  for (const o of b.records) {
    if (!o.ownedBy && !o.profileOf) continue;
    if (o.fields.some((f) => f.relation?.to === r.key)) touches.push((o.ownedBy ?? o.profileOf)!);
  }
  for (const x of [...b.actions, ...b.lifecycles.flatMap((l) => l.moves)]) {
    if ((x.input ?? []).some((i) => i.type === 'relation' && i.to === r.key)) touches.push(...x.roles);
  }
  // someone outside the team keeps the rows that can't be without their own profile (a customer's dogs, their reviews):
  // they add, change and remove them, and their row ownership keeps those rows theirs alone
  const own = r.fields
    .filter((f) => f.required && f.relation && !f.relation.many)
    .map((f) => b.records.find((x) => x.key === f.relation!.to)?.profileOf)
    .filter((k): k is string => !!k && !b.roles.find((x) => x.key === k)?.staff);
  const a = r.access ?? {};
  const see = a.see ?? [...allStaff, ...touches];
  // a profile is made by its sign-up; anything else by its owner, else by the staff
  const create = a.create ?? (r.profileOf ? allStaff.filter((k) => k !== r.profileOf) : [...(r.ownedBy ? [r.ownedBy, ...(adminRole(b) ? b.roles.filter((x) => manifestRole(x.key) === 'ADMIN').map((x) => x.key) : [])] : allStaff), ...own]);
  const edit = a.edit ?? [...create, ...(r.profileOf ? [r.profileOf] : [])];
  // a record somebody else moves on (staff pick up a ticket, confirm a booking, ship an order) is left by its lifecycle's
  // own way out (a cancel), never deleted by the person outside the team: that skipped the move, its notices and its
  // history, and erased paid orders (QA 2026-11-27)
  const isStaff = (k: string) => !!b.roles.find((x) => x.key === k)?.staff;
  const movedByOthers = (k: string) => !!lc?.moves.some((m) => m.roles.some((x) => x !== k));
  const del = a.delete ?? create.filter((k) => isStaff(k) || !movedByOthers(k));
  const out: Record<string, string> = {};
  const put = (k: string, keys: string[]) => { const e = roleExpr(keys.filter((x) => b.roles.some((y) => y.key === x))); if (e) out[k] = e; };
  put('list', see);
  put('detail', see);
  put('create', create);
  put('update', edit);
  put('delete', del);
  return out;
}

/** The fields a row is shown by: its own name, else the first text field. */
/** Records whose number is how people name them: an invoice is "INV-00012", a collection slot is never "SLT-00009". */
const NAMED_BY_NUMBER = /invoice|order|payment|receipt|report|quote|estimate|ticket|claim|refund|purchase|payout|statement|contract|bill|requisition/i;
/** A record's own moment: when a slot, session or visit happens (not a stamp a move writes, as paidAt is). */
const OWN_TIME = /^(starts?(?:At|On)?|begins?(?:At|On)?|date|day|when|time|scheduled(?:For|At|On)?|visit(?:Date|On|At)?|held(?:At|On)|slot(?:At|Time)?|session(?:At|Date)?)$/i;

function labelOf(r: BriefRecord, fields: Record<string, RawField>): string[] | undefined {
  for (const pair of [['firstName', 'lastName']]) if (pair.every((k) => k in fields)) return pair;
  for (const k of ['name', 'fullName', 'displayName', 'title']) if (k in fields) return [k];
  // a numbered record that is a moment, not a document, reads as its time: lists, pickers and references show
  // "Fri 4 Dec, 12:30" where they showed "SLT-00009" (2026-11-27, a food truck's customers)
  if (r.ref && !NAMED_BY_NUMBER.test(r.key)) {
    const when = r.fields.find((f) => (f.type === 'datetime' || f.type === 'date') && !f.system && (f.required || f.unique) && OWN_TIME.test(f.key) && f.key in fields);
    if (when) return [when.key];
  }
  for (const k of ['code', 'reference', 'number']) if (k in fields) return [k];
  if (typeof r.ref === 'string' && r.ref in fields) return [r.ref];
  if (r.ref && typeof r.ref === 'object') return ['reference'];
  return undefined;
}

export function compileSchema(b: Brief): CompiledSchema {
  const contract = deriveContract(b);
  const withLifecycle = new Map(b.lifecycles.map((l) => [l.record, l]));
  const entities: RawEntity[] = [];
  const shared: string[] = [];
  const chatRecords: { entity: string; members: string[]; staff?: string }[] = [];
  /** the rows a no-double-booking rule claims (the walker), and the stamp it writes on them */
  const claims: { model: string; field: string }[] = [];

  for (const r of b.records) {
    if (OWN_NOTIFICATIONS.test(r.key)) continue;
    const model = modelName(r.key);
    const fields: Record<string, RawField> = {};
    const system: string[] = [];
    if (r.profileOf) fields.user = { relation: 'User', onDelete: 'Cascade', unique: true };
    let numbering: RawEntity['numbering'] | undefined;
    if (r.ref && typeof r.ref === 'object') {
      fields.reference = 'string!unique';
      system.push('reference');
      numbering = { field: 'reference', prefix: r.ref.number, pad: 5, start: 1, ...(r.ref.per ? { per: r.ref.per } : {}) } as RawEntity['numbering'];
    }
    const lc = withLifecycle.get(r.key);
    // a profile its people make at sign-up: the sign-up form fills only plain values, so a file, a photo or a link it
    // can't fill waits for later, and the email it signs up with is kept on it
    const signsUp = !!r.profileOf && b.access?.signIn !== 'none' && (b.access?.signUp ?? []).some((s) => s.role === r.profileOf && s.how === 'self');
    const LATER = new Set(['image', 'file', 'pdf', 'video', 'audio', 'signature', 'area', 'form', 'geo', 'json', 'address', 'recurrence', 'richText', 'relation']);
    const signUpEmail = signsUp ? r.fields.find((f) => f.type === 'email')?.key : undefined;
    if (signsUp && !signUpEmail) fields.email = 'email!unique';
    for (const raw of r.fields) {
      const f = signsUp && raw.required && LATER.has(raw.type) ? { ...raw, required: false } : raw;
      // a record with a lifecycle gets its `state` column from the workflow, not a status field
      if (lc && /^(status|state)$/i.test(f.key)) continue;
      if (f.key === 'user' && r.profileOf) continue;
      const own = r.ref === f.key || f.key === signUpEmail ? { ...f, unique: true, required: true } : f;
      const v = fieldOf(own, { system: f.system });
      if (v === null) continue;
      fields[f.key] = v;
      if (f.system && !f.compute) system.push(f.key);
    }
    // what each move stamps, and the note a move asks for
    if (lc) {
      for (const m of lc.moves) {
        const stamp = stampOf(m);
        if (stamp && !(stamp in fields)) { fields[stamp] = 'datetime?'; system.push(stamp); }
      }
      if (lc.moves.some((m) => m.needsNote) && !('stateNote' in fields)) { fields.stateNote = 'text?'; system.push('stateNote'); }
    }
    const e: RawEntity = { model, fields };
    const label = labelOf(r, fields);
    if (label) e.label = label;
    if (system.length) e.system = [...new Set(system)];
    if (numbering) e.numbering = numbering;
    if (r.unique?.length) e.unique = r.unique;
    if (r.audit) e.audit = r.audit as boolean;
    if (r.files) e.attachments = true;
    if (r.rank) e.ui = { rank: true };
    const api = accessOf(b, r);
    if (Object.keys(api).length) e.api = api;
    // the staff who may open the record join its chat: without them a customer writes into a conversation nobody on the
    // team can open (a helpdesk's tickets, a shop's orders, QA 2026-11-27)
    const chatStaff = (api.detail ?? '').split('|').filter((k) => b.roles.some((x) => x.staff && roleExpr([x.key]) === k));
    if (r.rows && Object.keys(r.rows).length) {
      // a state named as the person wrote it ("approved") is the machine's (APPROVED)
      const states = (v: unknown): unknown => (lc && v && typeof v === 'object' && !Array.isArray(v) && 'state' in v ? { ...v, state: [(v as { state: unknown }).state].flat().map((x) => screaming(String(x))) } : v);
      e.rows = Object.fromEntries(Object.entries(r.rows).map(([k, v]) => [manifestRole(k), states(v)]));
    }
    if (r.checks?.length) e.invariants = r.checks.map((c) => ({ ...(c.on ? { on: c.on } : {}), test: c.test, message: c.message }));
    // two opposite links to the same kind of record (a match's home and away team, a delivery's pickup and drop-off) are
    // two different ones: a team can't play itself (QA 2026-11-28, a league's demo had one doing so, and nothing refused it)
    const twins = r.fields.filter((f) => f.relation && !f.relation.many && f.key in fields);
    for (const [i, a] of twins.entries()) {
      for (const z of twins.slice(i + 1)) {
        if (!a.required || !z.required || modelName(a.relation!.to) !== modelName(z.relation!.to) || !opposite(a.key, z.key)) continue;
        const said = JSON.stringify(r.checks ?? []);
        if (said.includes(`$row.${a.key}`) && said.includes(`$row.${z.key}`)) continue;
        const test = { [`$row.${a.key}`]: { ne: `$row.${z.key}` } };
        e.invariants = [...((e.invariants as unknown[]) ?? []), { test, message: `${a.label} and ${z.label} can't be the same.` }];
      }
    }
    if (r.noOverlap) {
      const o = r.noOverlap;
      const states = (o.states ?? []).map(screaming);
      // two writes at the same moment must not both pass the test: the row they share (the walker) is claimed first,
      // so the second waits for the first to finish; with no such row, the database settles the same start twice
      const by = r.fields.find((f) => f.key === o.by);
      const stampOn = by?.relation && !by.relation.many ? modelName(by.relation.to) : undefined;
      const claimField = `last${model}At`;
      if (stampOn) claims.push({ model: stampOn, field: claimField });
      const claim = stampOn ? [{ update: stampOn, where: { id: `$row.${o.by}` }, set: { [claimField]: '$now' }, require: true, message: 'That no longer exists.' }] : [];
      if (!claim.length) {
        const pair = [o.by, o.start];
        if (!(e.unique ?? []).some((u) => u.length === 2 && u.every((k) => pair.includes(k)))) e.unique = [...(e.unique ?? []), pair];
      }
      // on every write, whoever writes (a booking accepted by its workflow too), while the row is in those states
      const test = [
        ...claim,
        {
          find: model,
          where: { [o.by]: `$row.${o.by}`, id: { ne: '$row.id' }, ...(states.length && lc ? { state: states } : {}), [o.start]: { lt: `$row.${o.end}` }, [o.end]: { gt: `$row.${o.start}` } },
          require: false,
          as: 'clash',
        },
        { assert: { $clash: { isNull: true } }, message: o.message ?? 'That time is already taken.', status: 409 },
      ];
      const guarded = states.length && lc ? [{ if: { '$row.state': states }, then: test }] : test;
      e.hooks = { onCreate: guarded, onUpdate: guarded };
    }
    if (r.extra) Object.assign(e, structuredClone(r.extra));
    entities.push(e);
    if (r.shared) shared.push(model);
    if (r.chat) {
      const members = new Set<string>();
      if (r.profileOf) members.add('$row.user');
      for (const f of r.fields) {
        if (f.type !== 'relation' || !f.relation || f.relation.many) continue;
        const to = b.records.find((x) => x.key === f.relation!.to);
        if (to?.profileOf) members.add(`$row.${f.key}.user`);
      }
      if (!members.size) members.add('$row.createdById');
      chatRecords.push({ entity: model, members: [...members], ...(chatStaff.length ? { staff: chatStaff.join('|') } : {}) });
    }
  }

  for (const c of claims) {
    const e = entities.find((x) => x.model === c.model);
    if (!e || c.field in e.fields) continue;
    e.fields[c.field] = 'datetime?';
    e.system = [...new Set([...(e.system ?? []), c.field])];
  }

  let chat: Record<string, unknown> | null = null;
  if (chatRecords.length || b.chat) {
    const c = b.chat ?? {};
    const direct = c.direct === true ? [roleExpr(b.roles.map((r) => r.key))] : Array.isArray(c.direct) ? c.direct.map(([x, y]) => [manifestRole(x), manifestRole(y)]) : undefined;
    chat = {
      ...(direct?.length ? { direct } : {}),
      ...(c.groups?.length ? { groups: roleExpr(c.groups) } : {}),
      ...(chatRecords.length ? { records: chatRecords } : {}),
      ...(c.calls ? { calls: true } : {}),
    };
    if (!Object.keys(chat).length) chat = null;
  }
  return { roles: contract.roles, ...(contract.admin ? { admin: contract.admin } : {}), entities, chat, shared };
}
