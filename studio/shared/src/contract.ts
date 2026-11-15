/**
 * The Spec stage's contract: a deterministic skeleton of the data model and workflows, read straight
 * from the approved Brief. The schema agent and the workflows agent both start from it, so they
 * agree on model names, states and roles while they work in parallel; the viewers draw it as ghosts
 * until an agent commits the real thing.
 */
import type { Brief, BriefField } from './brief';
import type { RawEntity, RawField, RawRole, RawWorkflow } from './spec-graph';

export type Contract = { roles: RawRole[]; entities: RawEntity[]; machines: RawWorkflow[] };

const CHASSIS = new Set(['ADMIN', 'USER']);
const RESERVED = new Set(['User', 'RefreshToken', 'Notification', 'AppSequence', 'WorkflowEvent', 'Role', 'Option', 'AppAttachment', 'ChatConversation', 'ChatMember', 'ChatMessage', 'ChatReaction']);
/** A brief record that is the app's notifications: the platform keeps those (the bell reads them), so it isn't a table. */
const OWN_NOTIFICATIONS = /^(notification|alert|notice)s?$/i;

/** frontDesk → FRONT_DESK */
export const roleName = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9_]/g, '_').toUpperCase();
/** treatmentNote → TreatmentNote; a name the generator reserves gets a suffix (User → UserProfile). */
export const modelName = (key: string) => {
  const p = key.replace(/[^A-Za-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase());
  return RESERVED.has(p) || /^App[A-Z]/.test(p) ? `${p}Profile` : p;
};
const screaming = (s: string) => s.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase() || 'OTHER';

function field(f: BriefField): RawField | null {
  const opt = f.required ? '' : '?';
  switch (f.type) {
    case 'longText': return `text${opt}`;
    case 'number': return `int${opt}`;
    case 'money': return `money${opt}`;
    case 'date': return `date${opt}`;
    case 'datetime': return `datetime${opt}`;
    case 'boolean': return 'boolean=false';
    case 'enum': return f.options?.length ? { values: [...new Set(f.options.map(screaming))], ...(f.required ? {} : { optional: true }) } : `string${opt}`;
    case 'relation': return f.relation && !f.relation.many ? { relation: modelName(f.relation.to), onDelete: f.required ? 'Restrict' : 'SetNull', ...(f.required ? {} : { optional: true }) } : null;
    // the richer kinds keep what they are, so forms draw their control (a pad, an editor, a player) and not a text box
    case 'email': return `email${opt}`;
    case 'phone': return `phone${opt}`;
    case 'url': return `url${opt}`;
    case 'image': return `image${opt}`;
    case 'richText': return `richtext${opt}`;
    case 'signature': return `signature${opt}`;
    case 'file': return `file${opt}`;
    case 'video': return `video${opt}`;
    case 'audio': return `audio${opt}`;
    case 'pdf': return `pdf${opt}`;
    case 'color': return `color${opt}`;
    case 'tags': return 'string[]';
    case 'code': return `source${opt}`;
    case 'area': return `area${opt}`;
    case 'form': return `form${opt}`;
    case 'recurrence': return `recurrence${opt}`;
    default: return `string${opt}`; // text
  }
}

export function deriveContract(b: Brief): Contract {
  const roleOf = new Map<string, string>(); // brief role key → manifest role name
  const roles: RawRole[] = [];
  for (const r of b.roles) {
    const name = /^admin(istrator)?s?$/i.test(r.key) ? 'ADMIN' : roleName(r.key);
    roleOf.set(r.key, name);
    if (!CHASSIS.has(name) && !roles.some((x) => x.name === name)) roles.push({ name, label: r.label, staff: r.staff, ...(r.description ? { description: r.description } : {}) });
  }
  const withLifecycle = new Set(b.lifecycles.map((l) => l.record));

  const entities: RawEntity[] = b.records.filter((r) => !OWN_NOTIFICATIONS.test(r.key)).map((r) => {
    const fields: Record<string, RawField> = {};
    for (const f of r.fields) {
      // a record with a lifecycle gets its `state` column from the workflow, not a status field
      if (withLifecycle.has(r.key) && /^(status|state)$/i.test(f.key)) continue;
      const v = field(f);
      if (v) fields[f.key] = v;
    }
    return { model: modelName(r.key), fields };
  });

  const machines: RawWorkflow[] = b.lifecycles
    .filter((l) => l.states.length >= 2)
    .map((l) => {
      const states = l.states.map((s) => screaming(s.key));
      return {
        kind: 'stateMachine',
        name: `${l.record}Flow`,
        subject: modelName(l.record),
        initial: states[0],
        states,
        final: l.states.filter((s) => s.final).map((s) => screaming(s.key)),
        transitions: l.moves.map((m) => ({
          action: m.key,
          label: m.label,
          from: m.from.map(screaming),
          to: screaming(m.to),
          roles: [...new Set(m.roles.map((k) => roleOf.get(k) ?? roleName(k)))].join('|') || 'ADMIN',
        })),
      };
    });

  return { roles, entities, machines };
}
