/**
 * The Spec stage's contract: a deterministic skeleton of the data model and workflows, read straight
 * from the approved Brief. The schema agent and the workflows agent both start from it, so they
 * agree on model names, states and roles while they work in parallel; the viewers draw it as ghosts
 * until an agent commits the real thing.
 */
import type { Brief, BriefField } from './brief';
import type { RawEntity, RawField, RawRole, RawWorkflow } from './spec-graph';

/**
 * `admin`: the brief's administrator, which becomes the generator's built-in ADMIN. Undefined when the brief has none:
 * then ADMIN is no role of this app — nothing is built for it, no access, no chat, no demo account.
 */
export type Contract = { roles: RawRole[]; entities: RawEntity[]; machines: RawWorkflow[]; admin?: RawRole; auth?: AppAuth; signUp?: { role: string; how: string }[] };

/** The manifest's `backend.auth` (the generator's account features), as Studio writes it from the brief. */
export type AppAuth = {
  reset: boolean;
  verify?: string;
  invite: false | { by: string; roles: string };
  twoFactor: boolean | { require: string };
  magicLink: boolean;
  deleteAccount: boolean;
  admin?: string;
};

/** No sign-in: the manifest role the app opens as (`frontend.auth.auto`), or undefined when people sign in. */
export function autoRoleOf(b: Pick<Brief, 'roles' | 'access'>): string | undefined {
  return b.access?.signIn === 'none' && b.roles.length === 1 ? manifestRole(b.roles[0].key) : undefined;
}

/**
 * The account features the brief's sign-in decisions ask for, every role in manifest names, so nothing falls back
 * to the generator's built-in ADMIN. Undefined for an older brief that never decided sign-in (its app keeps plain
 * sign-in, as before).
 */
export function authOf(b: Pick<Brief, 'roles' | 'access'>): AppAuth | undefined {
  const a = b.access;
  // no sign-in: nobody signs in, so no account features at all
  if (!a?.signUp?.length || a.signIn === 'none') return undefined;
  const known = new Set(b.roles.map((r) => r.key));
  const expr = (keys: string[]) => [...new Set(keys.filter((k) => known.has(k)).map(manifestRole))].join('|');
  const self = expr(a.signUp.filter((s) => s.how === 'self').map((s) => s.role));
  // invitations reach the invited roles, and the inviters' own role when its first person exists from the start
  // ("the office invites the other office staff")
  const invited = expr([...a.signUp.filter((s) => s.how === 'invite').map((s) => s.role), ...a.signUp.filter((s) => s.how === 'created' && a.inviteBy.includes(s.role)).map((s) => s.role)]);
  const by = expr(a.inviteBy);
  const admin = expr(a.manageAccountsBy);
  const required = expr(a.requireFor);
  return {
    reset: a.reset,
    ...(a.verifyEmail && self ? { verify: self } : {}),
    invite: by && invited ? { by, roles: invited } : false,
    twoFactor: a.twoFactor === 'off' ? false : a.twoFactor === 'required' && required ? { require: required } : true,
    magicLink: a.magicLink,
    deleteAccount: a.closeAccount,
    ...(admin ? { admin } : {}),
  };
}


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
/** A brief role key naming the app's administrator: it becomes the generator's built-in ADMIN. */
export const isAdminKey = (key: string) => /^admin(istrator)?s?$/i.test(key);
/** A brief role key as a manifest role name. */
export const manifestRole = (key: string) => (isAdminKey(key) ? 'ADMIN' : roleName(key));
/** The brief's administrator as ADMIN, in the brief's words; undefined when the brief has none. */
export function adminRole(b: Pick<Brief, 'roles'>): RawRole | undefined {
  const r = b.roles.find((x) => isAdminKey(x.key));
  return r ? { name: 'ADMIN', label: r.label, staff: true, ...(r.description ? { description: r.description } : {}) } : undefined;
}
/** A spec part that already gives ADMIN something (a role expression "ADMIN" or "X|ADMIN"). */
export const mentionsAdmin = (...xs: unknown[]) =>
  xs.some((x) => x != null && /"(?:[A-Z][A-Z0-9_]*\|)*ADMIN(?:\|[A-Z][A-Z0-9_]*)*"/.test(JSON.stringify(x)));
/** Who ADMIN is in this app: the brief's administrator, else (an older app whose spec already uses it) the built-in one. */
export const adminOf = (b: Pick<Brief, 'roles'>, ...legacy: unknown[]): RawRole | undefined =>
  adminRole(b) ?? (mentionsAdmin(...legacy) ? { name: 'ADMIN', label: 'Administrator', staff: true } : undefined);
/** Who makes a move the brief names nobody for: the administrator, else the brief's staff, else every brief role. */
export function fallbackRoles(b: Pick<Brief, 'roles'>): string {
  if (adminRole(b)) return 'ADMIN';
  const staff = b.roles.filter((r) => r.staff).map((r) => manifestRole(r.key));
  return [...new Set(staff.length ? staff : b.roles.map((r) => manifestRole(r.key)))].join('|') || 'ADMIN'; // last resort: a brief with no roles
}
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
    const name = manifestRole(r.key);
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
          roles: [...new Set(m.roles.map((k) => roleOf.get(k) ?? manifestRole(k)))].join('|') || fallbackRoles(b),
        })),
      };
    });

  const admin = adminRole(b);
  const auth = authOf(b);
  const signUp = (b.access?.signUp ?? []).filter((s) => b.roles.some((r) => r.key === s.role)).map((s) => ({ role: manifestRole(s.role), how: s.how }));
  return { roles, entities, machines, ...(admin ? { admin } : {}), ...(auth ? { auth } : {}), ...(signUp.length ? { signUp } : {}) };
}
