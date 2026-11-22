/**
 * Generator 2: the Brief's skeleton → the workflow files (FORMAT.md §5), deterministically, on the data model
 * Generator 1 made. A lifecycle becomes a state machine (who may move it, what each move stamps, records, creates and
 * tells), a role that signs up itself a registration, an action a procedure. Browser-safe.
 */
import type { Brief, BriefInput, BriefRecord } from '../brief';
import { fallbackRoles, manifestRole, modelName } from '../contract';
import type { RawEntity, RawWorkflow } from '../spec-graph';
import { lowerFirst, pluralize, screaming, stampOf } from './schema';

const roleExpr = (keys: string[]) => [...new Set(keys.map(manifestRole))].join('|');

/** A typed value a move or an action asks for, as a workflow input field. */
function inputOf(i: BriefInput): Record<string, unknown> {
  const base = { label: i.label, ...(i.required ? { required: true } : {}) };
  const range = { ...(i.min !== undefined ? { min: i.min } : {}), ...(i.max !== undefined ? { max: i.max } : {}) };
  switch (i.type) {
    case 'longText': return { type: 'text', ...base, ...range };
    case 'number': return { type: 'int', ...base, ...range };
    case 'money': return { type: 'money', ...base, ...range };
    case 'date': return { type: 'date', ...base };
    case 'datetime': return { type: 'datetime', ...base };
    case 'boolean': return { type: 'boolean', label: i.label };
    case 'enum': return { type: 'enum', values: [...new Set((i.options ?? []).map(screaming))], ...base };
    case 'relation': return { type: 'ref', entity: modelName(i.to ?? ''), ...base };
    default: return { type: 'string', ...base, ...range };
  }
}

/**
 * A move's or an action's own steps around the row it creates: what looks things up and checks them first (the create
 * reads what they found — "the pickup day chosen, if it's open"), then the create, then whatever uses the created row
 * (`$made`). As the person describing it means it, whichever order the keys were written in.
 */
function arranged(create: Record<string, unknown> | null, does: unknown[]): unknown[] {
  if (!create) return does;
  const usesMade = (s: unknown) => /"\$made\b/.test(JSON.stringify(s));
  return [...does.filter((s) => !usesMade(s)), create, ...does.filter(usesMade)];
}

/** The alias of the last row a step list creates (`{ create, as }`): what the action gives back. */
function madeBy(steps: unknown[] | undefined): string | undefined {
  const made = (steps ?? []).filter((x): x is { create: string; as: string } => !!x && typeof x === 'object' && typeof (x as { create?: unknown }).create === 'string' && typeof (x as { as?: unknown }).as === 'string');
  return made.at(-1)?.as;
}

/** `$me` (the caller's own profile row) and `$me.<field>`, for the roles that make the move. */
function withMe(value: unknown, me: string | null): unknown {
  if (typeof value === 'string') {
    if (!me || !/^\$me(\.|$)/.test(value)) return value;
    return value === '$me' ? `${me}.id` : `${me}${value.slice(3)}`;
  }
  if (Array.isArray(value)) return value.map((x) => withMe(x, me));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withMe(v, me)]));
  return value;
}

export function compileWorkflows(b: Brief, entities: RawEntity[]): Record<string, RawWorkflow> {
  const out: Record<string, RawWorkflow> = {};
  const recordOf = (key: string) => b.records.find((r) => r.key === key);
  const entityOf = (key: string) => entities.find((e) => e.model === modelName(key));
  /** the caller's profile path, when every role making the move has one (`$actor.walkerProfile`) */
  const meOf = (roles: string[]): string | null => {
    const profiles = [...new Set(roles.map((k) => b.records.find((r) => r.profileOf === k)).filter(Boolean).map((r) => modelName(r!.key)))];
    return profiles.length === 1 ? `$actor.${lowerFirst(profiles[0])}` : null;
  };
  /** the person on a record's relation, as a User id path */
  const personOf = (r: BriefRecord, field: string): string | null => {
    if (field === 'user' && r.profileOf) return '$row.user';
    if (field === 'createdBy') return '$row.createdById';
    const f = r.fields.find((x) => x.key === field);
    if (!f?.relation || f.relation.many) return null;
    const to = recordOf(f.relation.to);
    return to?.profileOf ? `$row.${field}.user` : null;
  };
  /** "only the walker on it", with the roles that aren't on any of those relations (the office) let through */
  const onlyByPre = (r: BriefRecord, onlyBy: string | string[] | undefined, roles: string[]) => {
    if (!onlyBy) return [];
    const fields = Array.isArray(onlyBy) ? onlyBy : [onlyBy];
    const tests = fields.map((f) => personOf(r, f)).filter((p): p is string => !!p).map((p) => ({ [p]: '$actor.id' }));
    if (!tests.length) return [];
    const bound = new Set(fields.map((f) => (f === 'user' ? r.profileOf : recordOf(r.fields.find((x) => x.key === f)?.relation?.to ?? '')?.profileOf)).filter(Boolean) as string[]);
    const free = [...new Set(roles.filter((k) => !bound.has(k)).map(manifestRole))];
    const any = [...tests, ...(free.length ? [{ '$actor.role': { in: free } }] : [])];
    const who = fields.map((f) => r.fields.find((x) => x.key === f)?.label?.toLowerCase() ?? f).join(' or ');
    return [{ test: any.length === 1 ? any[0] : { any }, message: `Only the ${who} on this ${r.label.toLowerCase()} can do this.` }];
  };
  /** "lines": the record's child list must have a row before the move (pre.exists on the child, by its link) */
  const needsPre = (r: BriefRecord, needs: string[] | undefined) =>
    (needs ?? []).flatMap((list) => {
      for (const c of b.records) for (const f of c.fields) {
        if (f.relation?.to === r.key && !f.relation.many && (f.relation.inverse ?? lowerFirst(pluralize(modelName(c.key)))) === list) {
          return [{ entity: modelName(c.key), where: { [f.key]: '$row.id' }, message: `Add ${c.label.toLowerCase()}s first.` }];
        }
      }
      return [];
    });
  const notifyOf = (r: BriefRecord | undefined, targets: string[] | undefined, title: string, on = '$row') => {
    if (!targets?.length) return [];
    const to: unknown[] = [];
    const roles: string[] = [];
    for (const t of targets) {
      if (b.roles.some((x) => x.key === t)) roles.push(manifestRole(t));
      else if (r) { const p = personOf(r, t); if (p) to.push(p.replace(/^\$row/, on)); }
    }
    if (roles.length) to.push({ roles: [...new Set(roles)] });
    if (!to.length) return [];
    const kind = r ? lowerFirst(pluralize(modelName(r.key))) : undefined;
    return [{ notify: { to: to.length === 1 ? to[0] : to, title, ...(kind ? { kind } : {}) } }];
  };
  /** `{ref}` in a title is the record's reference (its number, or the field that names it) */
  const refOf = (r: BriefRecord) => (r.ref && typeof r.ref === 'object' ? 'reference' : typeof r.ref === 'string' ? r.ref : entityOf(r.key)?.label?.[0]);
  const withRef = (r: BriefRecord | undefined, text: string) => (r && refOf(r) ? text.split('{ref}').join(`{${refOf(r)}}`) : text);
  const titleOf = (r: BriefRecord, say: string | undefined, what: string) => {
    if (say) return withRef(r, say);
    const label = entityOf(r.key)?.label?.[0];
    return `${r.label}${label ? ` {${label}}` : ''}: ${what}`;
  };

  /* state machines */
  for (const l of b.lifecycles) {
    if (l.states.length < 2) continue;
    const r = recordOf(l.record);
    if (!r) continue;
    const states = l.states.map((s) => screaming(s.key));
    const stateLabel = new Map(l.states.map((s) => [screaming(s.key), s.label]));
    const transitions = l.moves.map((m) => {
      const timed = !!m.after;
      const roles = timed ? 'system' : roleExpr(m.roles) || fallbackRoles(b);
      const to = screaming(m.to);
      const where = timed ? [] : onlyByPre(r, m.onlyBy, m.roles);
      const exists = timed ? [] : needsPre(r, m.needs);
      const pre = {
        ...(m.needsNote ? { requireNote: m.guard?.trim() && m.guard.length < 80 ? m.guard : true } : {}),
        ...(m.requires?.length ? { requireFields: m.requires } : {}),
        ...(where.length ? { where } : {}),
        ...(exists.length ? { exists } : {}),
        ...((m.pre as Record<string, unknown> | undefined) ?? {}),
      };
      const me = meOf(m.roles);
      const stamp = stampOf(m);
      const set = { ...(stamp ? { [stamp]: '$now' } : {}), ...(m.needsNote ? { stateNote: '$note' } : {}) };
      const effects = [
        ...(Object.keys(set).length ? [{ set }] : []),
        ...arranged(m.creates ? { create: modelName(m.creates.record), data: withMe(m.creates.data, me), as: 'made' } : null, (m.does ?? []).map((s) => withMe(s, me))),
        ...notifyOf(r, m.notify, titleOf(r, m.say, stateLabel.get(to) ?? m.label)),
      ];
      return {
        action: m.key,
        label: m.label,
        from: m.from.map(screaming),
        to,
        roles,
        ...(m.input?.length ? { input: Object.fromEntries(m.input.map((i) => [i.key, inputOf(i)])) } : {}),
        ...(Object.keys(pre).length ? { pre } : {}),
        ...(effects.length ? { effects } : {}),
        ...(timed ? { timeout: { after: m.after, since: m.since ?? 'createdAt' } } : {}),
        ...(m.confirm || m.danger ? { ui: { ...(m.confirm ? { confirm: m.confirm } : {}), ...(m.danger ? { danger: true } : {}) } } : {}),
      };
    });
    const procedures = b.actions.filter((a) => a.record === l.record).map((a) => procedureOf(a));
    out[`${l.record}Flow`] = {
      kind: 'stateMachine',
      name: `${l.record}Flow`,
      label: `${r.label} lifecycle`,
      subject: modelName(l.record),
      initial: states[0],
      states,
      final: l.states.filter((s) => s.final).map((s) => screaming(s.key)),
      transitions,
      ...(procedures.length ? { procedures } : {}),
    } as RawWorkflow;
  }

  /* procedures: an action on a record without a lifecycle, or a form of its own */
  function procedureOf(a: Brief['actions'][number]) {
    const r = a.record ? recordOf(a.record) : undefined;
    const me = meOf(a.roles);
    const where = r ? onlyByPre(r, a.onlyBy, a.roles) : [];
    const exists = r ? needsPre(r, a.needs) : [];
    const pre = { ...(where.length ? { where } : {}), ...(exists.length ? { exists } : {}), ...((a.pre as Record<string, unknown> | undefined) ?? {}) };
    const made = a.creates ? recordOf(a.creates.record) : undefined;
    const steps = [
      ...arranged(a.creates ? { create: modelName(a.creates.record), data: withMe(a.creates.data, me), as: 'made' } : null, (a.does ?? []).map((s) => withMe(s, me))),
      ...notifyOf(r ?? made, a.notify, withRef(r, a.say ?? a.label), r ? '$row' : '$made'),
    ];
    return {
      name: a.key,
      label: a.label,
      ...(r ? { subject: modelName(r.key) } : {}),
      roles: roleExpr(a.roles),
      ...(r && a.when?.length && b.lifecycles.some((l) => l.record === r.key) ? { when: a.when.map(screaming) } : {}),
      ...(a.input?.length ? { input: Object.fromEntries(a.input.map((i) => [i.key, inputOf(i)])) } : {}),
      ...(Object.keys(pre).length ? { pre } : {}),
      steps: steps.length ? steps : [{ assert: { '$actor.id': { isNull: false } }, message: 'Sign in first.' }],
      ...(a.creates ? { returns: { id: '$made.id' } } : madeBy(a.does) ? { returns: { id: `$${madeBy(a.does)}.id` } } : {}),
      ...(a.done ? { ui: { successToast: a.done } } : {}),
    };
  }
  const loose = b.actions.filter((a) => !a.record || !b.lifecycles.some((l) => l.record === a.record && l.states.length >= 2));
  if (loose.length) out.procedures = { kind: 'procedures', procedures: loose.map(procedureOf) } as unknown as RawWorkflow;

  /* registrations: one per role that signs up itself and has a profile */
  const selfRoles = (b.access?.signIn === 'none' ? [] : b.access?.signUp ?? []).filter((s) => s.how === 'self').map((s) => s.role);
  let first = true;
  for (const role of selfRoles) {
    const r = b.records.find((x) => x.profileOf === role);
    const e = r ? entityOf(r.key) : undefined;
    if (!r || !e) continue;
    const email = Object.entries(e.fields).find(([, f]) => typeof f === 'string' && f.startsWith('email'))?.[0];
    if (!email) continue;
    const fields: Record<string, { required?: boolean; max?: number; user?: 'firstName' | 'lastName' }> = {};
    for (const f of r.fields) {
      if (f.key === email || f.system || f.compute || f.type === 'relation' || ['image', 'file', 'pdf', 'video', 'audio', 'signature', 'area', 'form', 'geo', 'json', 'address', 'recurrence', 'tags', 'richText', 'slug'].includes(f.type)) continue;
      const nameField = f.key === 'firstName' ? 'firstName' : f.key === 'lastName' ? 'lastName' : /^(fullName|displayName|name)$/.test(f.key) && !r.fields.some((x) => x.key === 'firstName') ? 'firstName' : undefined;
      if (!f.required && !nameField && f.type !== 'phone') continue;
      fields[f.key] = { ...(f.required ? { required: true } : {}), ...(f.type === 'text' ? { max: 120 } : {}), ...(nameField ? { user: nameField } : {}) };
    }
    const name = `${role}Signup`;
    out[name] = {
      kind: 'registration', name, ...(first ? { default: true } : {}), role: manifestRole(role), principal: e.model, userField: 'user', email,
      password: { minLength: 8 }, fields,
    } as RawWorkflow;
    first = false;
  }
  // a move another workflow fires (a booking's cancel refunds its payment) runs as "system": it has to allow it
  const fired: { workflow: string; action: string }[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const t = (node as { transition?: { workflow?: unknown; action?: unknown } }).transition;
    if (t && typeof t.workflow === 'string' && typeof t.action === 'string') fired.push({ workflow: t.workflow, action: t.action });
    Object.values(node).forEach(visit);
  };
  visit(Object.values(out));
  for (const f of fired) {
    const t = out[f.workflow]?.transitions?.find((x) => x.action === f.action);
    if (t && !t.roles.split('|').includes('system')) t.roles = `${t.roles}|system`;
  }
  return out;
}
