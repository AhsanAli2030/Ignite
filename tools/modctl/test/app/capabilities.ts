/**
 * The capability scoreboard (Q1 in the any-app plan): one probe per gap ID. Each static probe copies
 * `specs/booking` into a temp folder, applies a small change (a new field type, a step, an element …), and
 * plans it in-process. A probe expects one of:
 *
 *   accept    the spec plans with no errors (and `check`, when given, finds the feature in the output)
 *   refuse    an integration we don't build yet: the spec is refused, and the message names the seam
 *   control   must always pass (the harness itself)
 *
 * Runtime probes (`kind: 'runtime'`) are listed so every gap ID has a row; they run against the capprobe app
 * once it exists (`--runtime`, Wave 1+), and are proven meanwhile by the proof apps' acceptance cases.
 *
 *   bun test/app/capabilities.ts                 the table; fails if a probe that passed before fails now
 *   bun test/app/capabilities.ts --wave=2        …and fails if any static probe of waves ≤ 2 isn't green
 *   bun test/app/capabilities.ts --update        record newly passing probes (the ratchet only goes up)
 *   bun test/app/capabilities.ts --only=D1,D11   just those probes (prefix match: --only=K. runs every element)
 *   bun test/app/capabilities.ts --json          machine-readable
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { planApp, type AppPlan } from '../../src/app/pipeline';
import { APP_PIN_MARK, reconcileIdentities } from '../../src/codemod/prisma';

type Expect = 'accept' | 'refuse' | 'control';
interface Probe {
  id: string;
  title: string;
  wave: number;
  expect: Expect;
  kind?: 'static' | 'runtime';
  apply?: (s: Spec) => void;
  /** accept only: a reason it isn't really there, or null */
  check?: (p: AppPlan) => string | null;
  /** refuse only: the refusal has to say this (the seam we built instead) */
  seam?: RegExp;
}

const BASE = join(import.meta.dir, '..', '..', '..', '..', 'specs', 'booking');
const GOLDEN = join(import.meta.dir, 'golden', 'capabilities.json');
/** What `bun run app:test capprobe --fresh --out=<this>` wrote: the runtime probes' evidence. */
const EVIDENCE = join(import.meta.dir, '.out', 'capprobe', 'app-test.json');

/**
 * The capprobe cases (test/app/capprobe.api.ts) that prove each runtime gap. A runtime probe is green when every case
 * named for it passed in the last recorded run.
 */
const PROVEN_BY: Record<string, string[]> = {
  S1: ['CP-S1a', 'CP-S1b'],
  S2: ['CP-S2a', 'CP-S2b'],
  S3: ['CP-A4', 'CP-P3'],
  S4: ['CP-S4'],
  S5: ['CP-D4'],
  S8: ['CP-P11'],
  S14: ['CP-S14'],
  S21: ['CP-S21'],
  A10: ['CP-A10'],
  P15: ['CP-P15'],
  P26: ['CP-D3', 'CP-D7'],
  // Wave 3: static probes listed here must also have passed at runtime
  P1: ['CP-P1'],
  P2: ['CP-P2'],
  T1: ['CP-T1'],
  T2: ['CP-T1'],
  T7: ['CP-T7'],
  L1: ['CP-L1'],
  L4: ['CP-L1'],
  L5: ['CP-L1'],
  L6: ['CP-L1'],
  L7: ['CP-L1'],
  L8: ['CP-L8'],
  L11: ['CP-L1'],
  L12: ['CP-L1'],
  L16: ['CP-L8'],
  P28: ['CP-L1'],
};
const args = process.argv.slice(2);
const UPDATE = args.includes('--update');
const JSON_OUT = args.includes('--json');
const WAVE = Number(args.find((a) => a.startsWith('--wave='))?.slice(7) ?? NaN);
const ONLY = args.find((a) => a.startsWith('--only='))?.slice(7).split(',').filter(Boolean);

/** A writable copy of the booking spec. */
class Spec {
  m: any;
  constructor(readonly dir: string) {
    this.m = JSON.parse(readFileSync(join(dir, 'booking.manifest.json'), 'utf8'));
  }
  ent(name: string): any {
    const e = this.m.backend.entities.find((x: any) => x.model === name);
    if (!e) throw new Error(`probe: no entity ${name}`);
    return e;
  }
  entity(e: any): any {
    this.m.backend.entities.push(e);
    return e;
  }
  wf(name: string): any {
    return JSON.parse(readFileSync(join(this.dir, 'workflows', `${name}.workflow.json`), 'utf8'));
  }
  setWf(name: string, obj: unknown): void {
    writeFileSync(join(this.dir, 'workflows', `${name}.workflow.json`), JSON.stringify(obj, null, 1));
  }
  /** a view page on the patient's `me` surface holding these nodes */
  page(nodes: unknown[], id = 'probe', path = '/me/probe', surface = 'me'): void {
    this.m.frontend.pages.push({ id, surface, path, title: 'Probe', view: nodes });
  }
  /** a staff console page */
  console(nodes: unknown[], id = 'probe-admin'): void {
    this.page(nodes, id, '/admin/probe', 'admin');
  }
  file(rel: string, text: string): void {
    mkdirSync(dirname(join(this.dir, rel)), { recursive: true });
    writeFileSync(join(this.dir, rel), text);
  }
  /** Clinic ← Patient.clinic, the second hop several probes need */
  clinic(): void {
    if (this.m.backend.entities.some((e: any) => e.model === 'Clinic')) return;
    this.m.backend.entities.unshift({ model: 'Clinic', label: ['name'], fields: { name: 'string' }, api: { list: '@STAFF', detail: '@STAFF' } });
    this.ent('Patient').fields.clinic = { relation: 'Clinic', onDelete: 'Cascade', inverse: 'patients', optional: true };
  }
  /** Note on an appointment: internal staff notes and customer-visible ones */
  note(): void {
    if (this.m.backend.entities.some((e: any) => e.model === 'Note')) return;
    this.entity({
      model: 'Note',
      label: ['body'],
      fields: { appointment: { relation: 'Appointment', onDelete: 'Cascade', inverse: 'notes' }, body: 'text', internal: 'boolean=false' },
      api: { list: 'PATIENT|@STAFF', detail: 'PATIENT|@STAFF', create: '@STAFF' },
      ui: { list: ['body', 'internal'], form: ['appointment', 'body', 'internal'] },
    });
    this.m.backend.scopes[0].entities.push({ entity: 'Note', through: 'appointment' });
  }
  /** a procedure file the logic probes add steps to */
  procedure(p: Record<string, unknown>): void {
    const name = 'probeprocs';
    const file = join(this.dir, 'workflows', `${name}.workflow.json`);
    const wf = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { kind: 'procedures', procedures: [] };
    wf.procedures.push(p);
    this.setWf(name, wf);
  }
  save(): void {
    writeFileSync(join(this.dir, 'booking.manifest.json'), JSON.stringify(this.m, null, 1));
  }
}

/* ---------- output checks ---------- */
const text = (p: AppPlan, path: string | RegExp): string =>
  p.files
    .filter((f) => (typeof path === 'string' ? f.path === path : path.test(f.path)))
    .map((f) => f.contents)
    .join('\n');
const prisma = (p: AppPlan) => text(p, 'api/prisma/schema/booking.prisma');
const inPrisma = (re: RegExp, what: string) => (p: AppPlan) => (re.test(prisma(p)) ? null : `${what} not in the Prisma schema`);
const inApi = (re: RegExp, what: string) => (p: AppPlan) => (re.test(text(p, /^api\/src\//)) ? null : `${what} not in the generated API`);
const inWeb = (re: RegExp, what: string) => (p: AppPlan) => (re.test(text(p, /^web\/src\/app/)) ? null : `${what} not in the generated web app`);

/* ---------- the probes ---------- */
const P: Probe[] = [];
const add = (id: string, title: string, wave: number, apply: Probe['apply'], more: Partial<Probe> = {}) =>
  P.push({ id, title, wave, expect: 'accept', kind: 'static', apply, ...more });
const runtime = (id: string, title: string, wave: number) => P.push({ id, title, wave, expect: 'accept', kind: 'runtime' });
/** a kit element placed with its simple-tier JSON on a view page */
const element = (name: string, props: Record<string, unknown>, wave: number, opts: { console?: boolean; setup?: (s: Spec) => void } = {}) =>
  add(`K.${name}`, `element ${name}`, wave, (s) => {
    opts.setup?.(s);
    (opts.console ? s.console.bind(s) : s.page.bind(s))([{ el: name, ...props }]);
  });

// controls — the harness itself
P.push({ id: 'control.booking', title: 'the booking spec, unchanged', wave: 0, expect: 'control', kind: 'static', apply: () => {} });
P.push({ id: 'control.attachments', title: 'attachments on an entity', wave: 0, expect: 'control', kind: 'static', apply: (s) => (s.ent('Appointment').attachments = { accept: ['image', 'pdf'] }) });
P.push({
  id: 'control.code',
  title: 'a pure code module',
  wave: 0,
  expect: 'control',
  kind: 'static',
  apply: (s) => {
    s.file('code/api/math.ts', 'export function double(n: number): number {\n  return n * 2;\n}\n');
    s.setWf('helpers', { kind: 'code', name: 'helpers', functions: [{ name: 'double', file: 'math', args: ['int'], returns: 'int', why: 'probe' }] });
  },
});
P.push({ id: 'control.calendar', title: 'a kit element (calendar) in a view', wave: 0, expect: 'control', kind: 'static', apply: (s) => s.page([{ el: 'calendar' }]) });

// S — safety and correctness
runtime('S1', 'rules and hooks run on every write path (steps, registration, capabilities)', 1);
runtime('S2', 'ids people send are checked against their scope', 1);
runtime('S3', 'hidden fields never reach a role that may not see them', 1);
runtime('S4', 'role notifications reach only users who may read the record', 1);
runtime('S5', '/uploads files are read through the record', 2);
add('S6', 'renamed User back-relations leave no stale pin', 1, () => {}, {
  check: () => {
    const pin = (field: string, type: string) => ({ schema: 'api/prisma/schema/auth.prisma', model: 'User', field, type, comment: APP_PIN_MARK });
    const before = 'model User {\n  id String @id\n  notes Note[] @relation("Note_owner")\n}\n';
    const after = reconcileIdentities(before, 'User', [pin('ownedNotes', 'Note[] @relation("Note_owner")')]);
    return /\bnotes\b/.test(after) ? 'the renamed inverse is still pinned' : null;
  },
});
add('S7', 'figures periods are ones the API accepts', 2, (s) => s.console([{ el: 'figures', items: [{ label: 'Visits', entity: 'Appointment', metric: 'total', period: '90d' }] }]), {
  check: (p) => (/['"]90d['"]/.test(text(p, /^api\/src\/platform\/crud\.ts$/)) ? null : 'the API still refuses period=90d, which figures offers'),
});
runtime('S8', 'chart totals come from the server, not the first 100–500 rows', 2);
add('S9', "money follows the currency's decimals", 1, (s) => {
  s.m.app.currency = 'JPY';
  s.procedure({ name: 'deposit', label: 'Deposit', roles: '@STAFF', input: { amount: { type: 'money', required: true, min: 500 } }, steps: [{ assert: { '$input.amount': { gte: 500 } }, message: 'at least ¥500' }] });
}, { check: (p) => (/¥500/.test(text(p, /deposit\.ts$/)) ? null : 'a JPY minimum of 500 is not worded as ¥500') });
add('S9b', '64-bit money for large amounts (opt-in)', 2, (s) => {
  s.m.app.money = 'int64';
  s.ent('Appointment').fields.feeCents = 'money?';
  s.ent('Appointment').api = { ...s.ent('Appointment').api, update: s.ent('Appointment').api?.update ?? '@STAFF' };
  // a form that names its fields gets the new one too
  const ui = s.ent('Appointment').ui;
  if (ui?.form) ui.form.push('feeCents');
}, {
  check: (p) => (/\bBigInt\b/.test(text(p, /booking\.prisma$/)) && /max: Number\.MAX_SAFE_INTEGER/.test(text(p, /booking\.schema\.ts$/)) ? null : 'money is not a BIGINT column, or its input still stops at 2^31'),
});
add('S10', 'included child lists are capped (and say how many there are)', 1, (s) => (s.ent('Patient').detail = { include: { appointments: ['startsAt'] } }), {
  check: (p) => {
    const meta = text(p, /booking\.meta\.ts$/);
    return /appointments: \{[^\n]*take: 100/.test(meta) && /_count: \{ select: \{ appointments: true \} \}/.test(meta) ? null : 'no cap or count on the included list';
  },
});
add('S12', 'a one-to-one inverse in detail.include compiles', 1, (s) => {
  s.entity({ model: 'Invoice', label: ['number'], fields: { appointment: { relation: 'Appointment', onDelete: 'Cascade', unique: true, inverse: 'invoice' }, number: 'string' }, api: { list: '@STAFF', detail: '@STAFF' } });
  s.ent('Appointment').detail = { include: { invoice: ['number'] } };
}, {
  check: (p) => {
    const t = text(p, /^api\/src\/booking\//);
    const i = t.indexOf('invoice: { select');
    return i < 0 ? 'the invoice include is missing' : t.slice(i, i + 400).includes('orderBy') ? 'a one-to-one include still sorts (detail read fails)' : null;
  },
});
add('S13', '$settings in a registration after step', 1, (s) => {
  s.m.backend.settings = { welcomeDays: { type: 'int', value: 7 } };
  const w = s.wf('signup');
  w.after = [{ notify: { to: '$user.id', title: 'Welcome — your first {$settings.welcomeDays} days are free' } }];
  s.setWf('signup', w);
}, { check: (p) => (/\bS\./.test(text(p, /registration\.ts$/)) && !/import[^;]*\bS\b/.test(text(p, /registration\.ts$/)) ? 'registration uses S without importing it' : null) });
runtime('S14', 'registration can set a relation field', 1);
add('S15', 'two roles sharing a profile entity get one me<Entity> route', 1, (s) => {
  s.m.backend.roles.push({ name: 'VIP', label: 'VIP', staff: false });
  s.m.backend.scopes.push({ role: 'VIP', principal: 'Patient', userField: 'user', entities: [] });
}, { check: (p) => ((text(p, /app\.controller\.ts$/).match(/@Get\("me\/patient"\)/g) ?? []).length === 1 ? null : 'the me/patient route is emitted more than once') });
add('S16', 'lists read without holding a transaction', 1, () => {}, {
  check: (p) => (/\$transaction\(\[/.test(text(p, 'api/src/platform/crud.ts')) ? 'a list still reads inside $transaction([…])' : null),
});
add('S17', 'a timer can start from createdAt', 1, (s) => {
  const w = s.wf('appointment');
  w.transitions.push({ action: 'expire', from: 'REQUESTED', to: 'CANCELLED', roles: 'system', timeout: { after: 'P2D', since: 'createdAt' } });
  s.setWf('appointment', w);
});
add('S18', "a scenario step's each-items set its own who and when", 1, (s) => {
  s.file('seed/scenarios.json', JSON.stringify({ scenarios: [{ name: 'two patients', steps: [{ do: 'register', each: [{ as: 'a@x.dev', email: 'a@x.dev', password: 'pw123456', fullName: 'A' }, { at: '-1d', email: 'b@x.dev', password: 'pw123456', fullName: 'B' }] }] }] }));
}, {
  check: (p) => {
    const steps = p.model.seed.scenarios?.scenarios[0]?.steps ?? [];
    return steps.length === 2 && steps[0].as === 'a@x.dev' && steps[1].at === '-1d' && !('as' in (steps[0].with ?? {})) ? null : `each-items did not set the step's own keys: ${JSON.stringify(steps)}`;
  },
});
runtime('S19', 'toggle shows the right state past 100 link rows', 6);
add('S20', 'code modules write through the gateway', 1, () => {}, {
  check: (p) => (/write: \{/.test(text(p, 'api/src/platform/code.ts')) && /rt\.write\.create/.test(text(p, 'api/src/platform/code.ts')) ? null : 'code modules have no gateway writes'),
});
runtime('S21', 'role changes and sign-outs take effect at once', 1);

// D — data model
add('D1', 'decimal fields', 2, (s) => (s.ent('Appointment').fields.weightKg = 'decimal?'), { check: inPrisma(/weightKg\s+Decimal\?/, 'Decimal column') });
add('D1b', 'decimal with precision', 2, (s) => (s.ent('Appointment').fields.rate = 'decimal(12,4)?'), { check: inPrisma(/@db\.Decimal\(12,\s*4\)/, 'Decimal(12,4)') });
add('D2', 'json fields', 2, (s) => (s.ent('Appointment').fields.meta = 'json?'), { check: inPrisma(/meta\s+Json\?/, 'Json column') });
add('D3', 'string lists', 2, (s) => (s.ent('Appointment').fields.labels = 'string[]'), { check: inPrisma(/labels\s+Json/, 'list column') });
add('D3b', 'multi-select enums', 2, (s) => (s.ent('Appointment').fields.days = { values: ['MON', 'TUE', 'WED'], many: true }));
add('D4', 'file and image fields', 2, (s) => Object.assign(s.ent('Appointment').fields, { scan: 'file?', photo: 'image?', photos: 'image[]' }));
add('D6', 'rich text and markdown fields', 2, (s) => Object.assign(s.ent('Appointment').fields, { body: 'richtext?', notes: 'markdown?' }), { check: inPrisma(/body\s+String\?\s+@db\.MediumText/, 'MediumText column') });
add('D7', 'email, url, phone, colour, slug, code, secret', 2, (s) =>
  Object.assign(s.ent('Patient').fields, { website: 'url?', phone: 'phone?', colour: 'color?', handle: 'slug<-fullName', joinCode: 'code(6)', pin: 'secret?' }),
);
add('D7b', 'email as a type', 2, (s) => (s.ent('Patient').fields.email = 'email!unique'));
add('D8', 'time, duration, percent', 2, (s) => Object.assign(s.ent('Appointment').fields, { opensAt: 'time?', length: 'duration?', discount: 'percent?' }));
add('D9', 'geo point', 2, (s) => (s.ent('Patient').fields.home = 'geo?'), { check: inPrisma(/homeLat\s+Float\?[\s\S]*homeLng\s+Float\?/, 'lat/lng columns') });
add('D10', 'structured address', 2, (s) => (s.ent('Patient').fields.address = 'address?'));
add('D11', 'many-to-many', 2, (s) => {
  s.clinic();
  s.ent('Appointment').fields.clinics = { relation: 'Clinic', many: true };
}, { check: inPrisma(/clinics\s+Clinic\[\]/, 'implicit many-to-many') });
add('D12', 'trees', 2, (s) =>
  s.entity({ model: 'Folder', label: ['name'], fields: { name: 'string', parent: { relation: 'Folder', optional: true, tree: true, inverse: 'children', onDelete: 'Cascade' } }, api: { list: '@STAFF', detail: '@STAFF', create: '@STAFF' } }),
);
add('D13', 'computed and rollup fields', 2, (s) => {
  s.ent('Patient').fields.visits = { count: 'appointments' };
  s.ent('Patient').fields.display = { computed: '{fullName} <{email}>' };
});
add('D14', 'defaults from expressions', 2, (s) => {
  s.ent('Appointment').fields.followUpAt = 'datetime=now+P3D';
});
add('D15', 'two state machines on one entity', 4, (s) =>
  s.setWf('payment', {
    kind: 'stateMachine', name: 'paymentFlow', subject: 'Appointment', field: 'payState', initial: 'UNPAID', states: ['UNPAID', 'PAID'], final: ['PAID'],
    transitions: [{ action: 'pay', from: 'UNPAID', to: 'PAID', roles: '@STAFF' }],
  }),
);
add('D16', 'own indexes and full-text search', 2, (s) => {
  s.ent('Appointment').indexes = [['state', 'startsAt']];
  s.ent('Appointment').search = { fulltext: ['reason'] };
}, { check: inPrisma(/@@fulltext/, '@@fulltext') });
add('D17', 'translated fields', 5, (s) => {
  s.m.app.locales = ['en-US', 'ar'];
  s.ent('Appointment').translate = ['reason'];
});
add('D18', 'multi-currency money', 7, (s) => (s.ent('Appointment').fields.fee = 'money(currency)?'));
add('D19', 'numbering per year', 2, (s) => {
  s.ent('Appointment').fields.ref = 'string!unique?';
  s.ent('Appointment').numbering = { field: 'ref', prefix: 'AP-', pad: 4, per: 'year' };
}, { check: (p) => (/per: "year"/.test(text(p, /booking\.meta\.ts$/)) ? null : 'the numbering has no yearly series') });

// A — access, tenancy, identity
add('A1', 'workspaces with member roles', 4, (s) => {
  s.entity({ model: 'Workspace', label: ['name'], tenant: false, fields: { name: 'string' }, api: { list: '@STAFF', detail: '@STAFF' } });
  s.m.backend.tenancy = { entity: 'Workspace', roles: ['OWNER', 'MANAGER', 'MEMBER', 'GUEST'] };
});
add('A2', 'ownership through several hops', 1, (s) => {
  s.entity({ model: 'Invoice', label: ['number'], fields: { appointment: { relation: 'Appointment', onDelete: 'Cascade', inverse: 'invoices' }, number: 'string' }, api: { list: 'PATIENT|@STAFF', detail: 'PATIENT|@STAFF' } });
  s.m.backend.scopes[0].entities.push({ entity: 'Invoice', via: 'appointment.patient' });
});
add('A2b', 'ownership by either of two fields', 1, (s) => {
  s.entity({
    model: 'Message', label: ['body'],
    fields: { sender: { relation: 'Patient', onDelete: 'Cascade', inverse: 'sent' }, recipient: { relation: 'Patient', onDelete: 'Cascade', inverse: 'received' }, body: 'text' },
    api: { list: 'PATIENT|@STAFF', detail: 'PATIENT|@STAFF', create: 'PATIENT' },
  });
  s.m.backend.scopes[0].entities.push({ entity: 'Message', via: ['sender', 'recipient'] });
});
add('A3', 'row filters per role', 1, (s) => {
  s.note();
  s.ent('Note').rows = { PATIENT: { internal: false } };
});
add('A4', 'field visibility per role', 1, (s) => (s.ent('Appointment').fields.costCents = { type: 'money?', see: '@STAFF', edit: 'ADMIN' }));
add('A5', 'sharing a record with people and by link', 4, (s) => (s.ent('Appointment').share = { people: 'view|edit', link: 'P30D' }));
add('A6', 'anonymous public create', 6, (s) =>
  s.entity({ model: 'Enquiry', label: ['name'], fields: { name: 'string', email: 'string', message: 'text' }, api: { list: '@STAFF', create: 'public' }, moderate: true }),
);
add('A7', 'guest players without an account', 6, (s) => {
  s.entity({ model: 'Game', label: ['joinCode'], fields: { joinCode: 'string!unique' }, api: { list: '@STAFF', detail: '@STAFF' } });
  s.entity({ model: 'Player', label: ['nickname'], fields: { user: { relation: 'User', onDelete: 'Cascade', unique: true }, nickname: 'string', game: { relation: 'Game', onDelete: 'Cascade', inverse: 'players' } } });
  s.m.backend.roles.push({ name: 'PLAYER', label: 'Player', staff: false });
  s.m.backend.guests = { role: 'PLAYER', principal: 'Player', join: 'Game.joinCode', keep: 'P1D' };
});
add('A8', 'API keys for machines', 7, (s) => {
  s.m.backend.roles.push({ name: 'DEVICE', label: 'Device', staff: false });
  s.m.backend.apiKeys = { role: 'DEVICE' };
});
runtime('A9', 'user admin: invite, role change, deactivate, view as', 4);
runtime('A10', 'rate limits, lockout, security headers', 1);
add('A11', 'custom workspace roles', 4, (s) => {
  s.entity({ model: 'Workspace', label: ['name'], tenant: false, fields: { name: 'string' }, api: { list: '@STAFF', detail: '@STAFF' } });
  s.m.backend.tenancy = { entity: 'Workspace', roles: ['OWNER', 'MEMBER'], customRoles: true };
});

// U — auth and account lifecycle
add('U1', 'forgot / reset password', 4, (s) => {
  s.m.backend.auth = true;
  s.m.frontend.pages.push({ id: 'forgot', surface: 'site', path: '/forgot', title: 'Forgot', content: [{ type: 'authForm', mode: 'forgot' }] });
  s.m.frontend.pages.push({ id: 'reset', surface: 'site', path: '/reset', title: 'Reset', content: [{ type: 'authForm', mode: 'reset' }] });
});
add('U2', 'email verification', 4, (s) => (s.m.backend.auth = { verify: true }));
add('U3', 'invitations', 4, (s) => (s.m.backend.auth = { invite: true }));
runtime('U4', 'change password, change email, edit profile', 4);
add('U5', 'two-factor sign-in', 4, (s) => (s.m.backend.auth = { twoFactor: 'optional' }));
runtime('U6', 'sessions list, sign out other devices', 4);
runtime('U7', 'delete my account, export my data', 4);
add('U8', 'magic-link sign-in', 4, (s) => (s.m.backend.auth = { magicLink: true }));
runtime('U9', 'preferences: language, time zone, theme, notifications', 4);
add('U10', 'terms and consent records', 6, (s) => (s.m.backend.auth = { terms: '2026-11' }));
runtime('U11', 'account pages in each app\'s look', 4);

// L — logic language
add('L1', 'forEach over a query, delete, upsert, stop', 3, (s) =>
  s.procedure({
    name: 'tidy', label: 'Tidy', roles: 'ADMIN',
    steps: [
      { forEach: { entity: 'Appointment', where: { state: 'CANCELLED' }, limit: 100 }, as: 'a', do: [{ delete: '$a' }] },
      { upsert: 'Patient', where: { email: 'front@example.com' }, data: { fullName: 'Front desk', user: '$actor.id' } },
      { stop: true },
    ],
  }),
);
add('L2', 'onCreate / onChange hooks with $old', 1, (s) =>
  (s.ent('Appointment').hooks = { onChange: { startsAt: [{ assert: { '$row.startsAt': { ne: '$old.startsAt' } }, message: 'moved' }] }, onCreate: [] }),
);
add('L3', 'paths of any depth', 1, (s) => {
  s.clinic();
  const w = s.wf('appointment');
  w.transitions[0].effects[1].notify.title = 'Confirmed at {$row.patient.clinic.name}';
  s.setWf('appointment', w);
});
add('L4', 'inline aggregates', 3, (s) =>
  s.procedure({
    name: 'busy', label: 'Busy?', roles: '@STAFF', subject: 'Patient',
    steps: [{ assert: { '$row.fullName': { isNull: false } }, message: 'needs a name' }],
    returns: { open: { count: '$row.appointments', where: { state: 'REQUESTED' } } },
  }),
);
add('L5', 'string functions', 3, (s) =>
  s.procedure({ name: 'shout', label: 'Shout', roles: '@STAFF', subject: 'Patient', steps: [{ set: { fullName: { upper: { trim: '$row.fullName' } } } }] }),
);
add('L6', 'decimal maths, mod, round', 3, (s) =>
  s.procedure({ name: 'half', label: 'Half', roles: '@STAFF', input: { n: { type: 'int', required: true } }, steps: [{ assert: { '$input.n': { gte: 0 } }, message: 'positive' }], returns: { rest: { mod: ['$input.n', 2] }, rounded: { round: [{ div: ['$input.n', 3] }, 1] } } }),
);
add('L7', 'date functions', 3, (s) =>
  s.procedure({
    name: 'thisMonth', label: 'This month', roles: '@STAFF', subject: 'Appointment',
    steps: [{ assert: { '$row.startsAt': { gte: { startOf: ['$now', 'month'] } } }, message: 'not this month' }],
  }),
);
add('L8', 'settings admins change at runtime', 3, (s) => (s.m.backend.settings = { maxPerDay: { type: 'int', value: 8, editable: 'ADMIN' } }));
add('L9', 'idempotent procedures and optimistic concurrency', 1, (s) => {
  s.procedure({ name: 'book', label: 'Book', roles: 'PATIENT', idempotent: true, steps: [{ assert: { '$actor.id': { isNull: false } }, message: 'signed in' }] });
  s.ent('Appointment').version = true;
});
add('L10', 'code functions with list arguments', 7, (s) => {
  s.file('code/api/stats.ts', 'export function total(ns: number[]): number {\n  return ns.reduce((a, b) => a + b, 0);\n}\n');
  s.setWf('helpers', { kind: 'code', name: 'helpers', functions: [{ name: 'total', file: 'stats', args: ['list:int'], returns: 'int', why: 'probe' }] });
});
add('L11', 'a transition from any state', 3, (s) => {
  const w = s.wf('appointment');
  w.transitions.push({ action: 'void', from: '*', to: 'CANCELLED', roles: 'ADMIN' });
  s.setWf('appointment', w);
});
add('L12', '$now in publicWhere', 3, (s) => {
  s.ent('Appointment').ui.public = ['startsAt'];
  s.ent('Appointment').publicWhere = { startsAt: { gte: '$now' } };
});
add('L13', 'duration and percent template formats', 3, (s) => {
  s.ent('Appointment').fields.length = 'duration?';
  const w = s.wf('appointment');
  w.transitions[0].effects[1].notify.title = 'Your {duration:length} visit is confirmed';
  s.setWf('appointment', w);
});
add('L14', 'duplicate detection and merge', 5, (s) => (s.ent('Patient').duplicates = { match: ['email'] }));
add('L15', 'list-of-objects procedure inputs', 4, (s) =>
  s.procedure({ name: 'bulkBook', label: 'Book several', roles: '@STAFF', input: { slots: { type: 'list', of: { startsAt: { type: 'datetime', required: true } } } }, steps: [] }),
);
add('L16', 'named reads', 3, (s) => {
  s.ent('Patient').fields.visits = { count: 'appointments' };
  s.m.backend.reads = { busiest: { entity: 'Patient', roles: '@STAFF', orderBy: { visits: 'desc' }, limit: 10 } };
});

// T — time
add('T1', 'app schedules (cron)', 3, (s) => s.setWf('digest', { kind: 'schedule', name: 'dailyDigest', every: 'day at 09:00', steps: [{ notify: { to: '@STAFF', title: 'Daily digest' } }] }));
add('T2', 'absolute-time timers and reminders', 3, (s) => {
  const w = s.wf('appointment');
  w.transitions.find((t: any) => t.action === 'finish').timeout = { at: 'startsAt', after: 'PT2H' };
  s.setWf('appointment', w);
});
add('T3', 'recurring events', 4, (s) => (s.ent('Appointment').fields.repeat = 'recurrence?'));
add('T4', 'business calendars', 7, (s) => (s.m.backend.calendars = { office: { hours: 'Mon-Fri 09:00-17:00', holidays: ['2026-12-25'] } }));
add('T5', 'hourly slots capability', 5, (s) =>
  s.setWf('slots', { kind: 'slots', name: 'visits', resource: 'Patient', booking: 'Appointment', start: 'startsAt', length: 'PT30M' }),
);
add('T6', 'calendar durations (P1W, P1M, P1Y)', 3, (s) => {
  const w = s.wf('appointment');
  w.transitions.push({ action: 'lapse', from: 'REQUESTED', to: 'CANCELLED', roles: 'system', timeout: { after: 'P1M', since: 'startsAt' } });
  s.setWf('appointment', w);
});
runtime('T7', 'per-user time zones', 3);
add('T8', 'ICS calendar files', 5, (s) => (s.ent('Appointment').ui.ics = true));
add('T9', 'race-safe no-overlap rule', 7, (s) => {
  s.ent('Appointment').fields.endsAt = 'datetime?';
  s.ent('Appointment').invariants = [{ noOverlap: { start: 'startsAt', end: 'endsAt', per: 'patient', while: ['REQUESTED', 'CONFIRMED'] }, message: 'You already have a visit then' }];
});

// P — platform services
add('P1', 'email through the Outbox', 3, (s) => {
  s.m.backend.emails = { confirmed: { subject: 'Confirmed', body: 'Your visit on {date:startsAt} is confirmed.' } };
  const w = s.wf('appointment');
  w.transitions[0].effects[1].notify.channels = ['app', 'email'];
  s.setWf('appointment', w);
});
runtime('P2', 'background jobs', 3);
add('P3', 'audit log with field diffs', 1, (s) => (s.ent('Appointment').audit = 'log'));
add('P4', 'versions with compare and restore', 5, (s) => (s.ent('Appointment').versions = 20));
add('P5', 'trash and restore', 4, (s) => (s.ent('Appointment').trash = 'P30D'), { check: inPrisma(/trashedAt\s+DateTime\?/, 'trashedAt column') });
add('P6', 'comments on any record', 4, (s) => (s.ent('Appointment').comments = true));
add('P7', 'reactions, likes, follows', 6, (s) => (s.ent('Appointment').reactions = true));
runtime('P8', '@mentions notify', 4);
add('P9', 'hashtags into many-to-many tags', 6, (s) => {
  s.entity({ model: 'Tag', label: ['name'], fields: { name: 'string!unique' }, api: { list: '@STAFF' } });
  s.ent('Appointment').fields.tags = { relation: 'Tag', many: true, fromText: 'reason' };
});
runtime('P10', 'full-text and global search', 4);
add('P11', 'reports and server aggregates', 2, (s) => (s.m.backend.reports = { perMonth: { entity: 'Appointment', by: 'startsAt:month', measures: ['count'] } }), {
  check: (p) => (/@Get\('reports\/:name'\)/.test(text(p, /app\.controller\.ts$/)) && /registry\.reports\.set\("perMonth"/.test(text(p, /\.registry\.ts$/)) ? null : 'no report route or registration'),
});
runtime('P12', 'saved views', 4);
add('P13', 'export a list', 4, (s) => s.console([{ el: 'dataTable', source: { entity: 'Appointment' }, export: true }]));
add('P14', 'import from CSV/XLSX', 4, (s) => s.console([{ el: 'importWizard', entity: 'Patient' }]));
runtime('P15', 'cursor paging, raised caps, multi-sort', 2);
add('P16', 'media library and folders', 7, (s) => s.console([{ el: 'fileManager' }]));
runtime('P17', 'notification preferences and digests', 5);
runtime('P18', 'presence', 6);
add('P19', 'collaborative documents', 8, (s) => (s.ent('Appointment').fields.body = { type: 'richtext?', collab: true }));
add('P20', 'verification codes on a public page', 5, (s) => {
  s.ent('Appointment').fields.code = 'code(8)';
  s.ent('Appointment').ui.public = ['code', 'startsAt'];
  s.ent('Appointment').ui.publicKey = 'code';
});
add('P21', 'print documents', 4, (s) => s.page([{ el: 'document', variant: 'receipt', record: '$page.appointment' }]));
runtime('P22', 'holds with expiry', 6);
runtime('P23', 'refunds, subscriptions, payouts (simulated)', 4);
add('P24', 'installable app (PWA)', 6, (s) => (s.m.frontend.pwa = true));
runtime('P25', 'server-made PDF files', 8);
runtime('P26', 'structured 400s with field paths', 2);
runtime('P27', 'bulk endpoint', 4);
runtime('P28', 'options endpoint with where', 3);

// V — view language
add('V1', 'client state, set and toggle', 2, (s) =>
  s.m.frontend.pages.push({
    id: 'probe', surface: 'me', path: '/me/probe', title: 'Probe', state: { open: false },
    view: [{ el: 'button', text: 'Toggle', action: { toggle: 'open' } }, { el: 'p', when: { '$state.open': true }, text: 'Open' }],
  }),
);
add('V2', 'create and edit forms in views', 3, (s) => s.page([{ el: 'form', create: 'Appointment' }]));
runtime('V3', 'per-field errors', 2);
runtime('V4', 'one control set for both input systems', 2);
add('V5', 'repeaters', 4, (s) => s.console([{ el: 'form', create: 'Patient', children: [{ el: 'repeater', name: 'appointments' }] }]));
add('V6', 'relation picker in a view form', 3, (s) =>
  s.console([{ el: 'form', create: 'Appointment', children: [{ el: 'field', name: 'patient' }, { el: 'field', name: 'startsAt' }, { el: 'button', text: 'Book', action: 'submit' }] }]),
);
add('V7', 'infinite lists', 6, (s) => s.page([{ el: 'each', source: { entity: 'Appointment' }, as: 'a', more: 'scroll', children: [{ el: 'p', text: '{$a.reason}' }] }]));
runtime('V8', 'optimistic actions, targeted refetch', 2);
add('V9', 'computed values in views', 3, (s) => s.page([{ el: 'p', let: { n: { add: [1, 2] } }, text: '{$n}' }]));
add('V10', 'keyboard shortcuts', 4, (s) => (s.m.frontend.pages.find((p: any) => p.id === 'desk').keys = { n: { label: 'New', do: { set: { creating: true } } } }));
runtime('V11', 'error boundaries, offline banner, skeletons', 2);
add('V12', 'record pages in a sheet', 4, (s) => (s.m.frontend.pages.find((p: any) => p.id === 'desk').presentation = 'sheet'));
add('V13', 'several UI languages', 5, (s) => (s.m.app.locales = ['en-US', 'ar']));
add('V14', 'wizard branching and drafts', 3, (s) =>
  s.page([
    {
      el: 'wizard', create: 'Appointment', draft: true, param: 'step',
      steps: [
        { id: 'when', title: 'When', fields: ['startsAt'] },
        { id: 'why', title: 'Why', fields: ['reason'], when: { '$form.startsAt': { isNull: false } } },
      ],
    },
  ]),
);
add('V15', 'conditional fields in drawn forms', 3, (s) =>
  s.page([{ el: 'form', create: 'Appointment', fields: ['startsAt', { name: 'reason', when: { '$form.startsAt': { isNull: false } } }] }]),
);
add('V16', 'automatic admin console', 4, (s) => (s.m.frontend.admin = true));
add('V17', 'icons and links from data', 6, (s) => s.page([{ el: 'each', source: { entity: 'Appointment' }, as: 'a', children: [{ el: 'icon', name: '$a.state' }] }]));
add('V18', 'accordions built from data', 6, (s) => s.page([{ el: 'accordion', source: { entity: 'Appointment' }, title: '{$it.startsAt}' }]));
add('V19', 'grouped header dropdowns', 6, (s) => (s.m.frontend.menus.admin[0].items[0].children = [{ label: 'Later', page: 'desk' }]));
add('V20', 'conditional required fields', 3, (s) => s.page([{ el: 'form', create: 'Appointment', fields: ['startsAt', { name: 'reason', requiredWhen: { '$form.startsAt': { isNull: false } } }] }]));

// K — kit elements (simple tier)
/** a console page that loads one appointment (`/admin/probe/[id]`), with fields of the richer kinds on it */
const recordPage = (nodes: unknown[]) => (s: Spec) => {
  Object.assign(s.ent('Appointment').fields, { notes: 'richtext?', summary: 'markdown?', specs: 'json?', scan: 'file?', photos: 'image[]' });
  // staff edit it in place (an element that saves needs someone who may)
  s.ent('Appointment').api = { ...s.ent('Appointment').api, update: s.ent('Appointment').api?.update ?? '@STAFF' };
  s.m.frontend.pages.push({ id: 'probe-record', surface: 'admin', path: '/admin/probe/[id]', title: 'Probe', load: { appointment: { entity: 'Appointment', by: { id: '$param.id' } } }, view: nodes });
};
add('K.richText', 'element richText', 2, recordPage([{ el: 'richText', record: '$page.appointment', field: 'notes' }]), { check: inWeb(/ElRichText/, 'the richText element') });
add('K.prose', 'element prose', 2, recordPage([{ el: 'prose', record: '$page.appointment', field: 'summary', toc: true }, { el: 'prose', value: 'Hello\n\nWorld' }]), { check: inWeb(/ElProse/, 'the prose element') });
element('codeEditor', { value: 'const a = 1;', language: 'ts' }, 5);
add('K.keyValue', 'element keyValue', 2, recordPage([{ el: 'keyValue', record: '$page.appointment', field: 'specs', variant: 'tree' }]), { check: inWeb(/ElKeyValue/, 'the keyValue element') });
element('diff', { before: 'a', after: 'b' }, 5);
element('pdfViewer', { file: 'x.pdf' }, 5);
element('mediaPlayer', { src: 'https://example.com/a.mp4' }, 5);
element('pivot', { source: { entity: 'Appointment' }, rows: 'state', measure: 'count' }, 7, { console: true });
element('tree', { source: { entity: 'Patient' } }, 5, { console: true });
element('graph', { source: { entity: 'Patient' }, parent: 'clinic' }, 8, { console: true });
element('activityLog', { record: '$page.appointment' }, 4);
element('importWizard', { entity: 'Patient' }, 4, { console: true });
element('commandPalette', {}, 4, { console: true });
element('splitView', { state: 'appointment', list: [], detail: [] }, 4, { console: true });
element('members', {}, 4, { console: true });
element('apiKeys', {}, 7, { console: true });
element('sessions', {}, 4);
element('workspaceSwitcher', {}, 4, { console: true });
element('inbox', { source: { entity: 'Appointment' } }, 4, { console: true });
element('rowActions', {}, 4, { console: true });
element('personCard', { person: '$user' }, 4);
element('jobProgress', {}, 4, { console: true });
element('comments', { record: '$page.appointment' }, 4);
element('reactions', { record: '$page.appointment' }, 6);
element('feed', { source: { entity: 'Appointment' } }, 6);
element('poll', { record: '$page.appointment' }, 6);
element('leaderboard', { source: { entity: 'Patient' }, score: 'visits' }, 6, { console: true });
element('document', { variant: 'invoice', record: '$page.appointment' }, 4);
element('qrCode', { value: 'hello' }, 5);
element('scanner', { run: { procedure: 'checkIn' } }, 6, { console: true });
element('seatMap', { source: { entity: 'Appointment' }, name: 'seats' }, 6);
element('optionGroups', { product: '$page.appointment', name: 'options' }, 7);
element('fileManager', {}, 7, { console: true });
element('formBuilder', {}, 5, { console: true });
element('formRenderer', { form: '$page.form' }, 5);
element('timeTracker', { entity: 'Appointment' }, 4);
element('tour', { steps: [{ target: 'body', text: 'Hi' }] }, 4);
element('whiteboard', { record: '$page.appointment', field: 'meta' }, 8);
element('languageSwitcher', {}, 5);
element('announcement', { text: 'Closed on Friday' }, 5);
element('breadcrumbs', {}, 5);
element('consent', {}, 6);
add('K.fileInput', 'element fileInput', 2, recordPage([{ el: 'fileInput', record: '$page.appointment', field: 'scan' }, { el: 'fileInput', record: '$page.appointment', field: 'photos', variant: 'gallery' }]), { check: inWeb(/ElFileInput/, 'the fileInput element') });
element('repeater', { name: 'appointments' }, 4);

// G — booking-only elements made generic
add('G.calendar', 'calendar slot mode over a named read', 5, (s) => s.page([{ el: 'calendar', mode: 'slot', days: { read: 'busiest' } }]));
add('G.priceSummary', 'price summary over any record', 5, (s) => s.page([{ el: 'priceSummary', record: '$page.appointment', lines: 'lines' }]));
add('G.searchBar', 'search bar segments', 5, (s) => s.page([{ el: 'searchBar', page: 'my-appointments', segments: [{ kind: 'text', param: 'q' }] }]));

// I — integrations: refused, with the seam named
P.push({ id: 'I.oauth', title: 'sign in with Google', wave: 3, expect: 'refuse', kind: 'static', seam: /integration|magic link|password/i, apply: (s) => (s.m.frontend.auth.providers = ['google']) });
P.push({
  id: 'I.fetch', title: 'network calls in a code module', wave: 0, expect: 'refuse', kind: 'static', seam: /network|fetch/i,
  apply: (s) => {
    s.file('code/api/weather.ts', 'export async function forecast(city: string): Promise<string> {\n  const r = await fetch(`https://wttr.in/${city}`);\n  return r.text();\n}\n');
    s.setWf('helpers', { kind: 'code', name: 'helpers', functions: [{ name: 'forecast', file: 'weather', args: ['string'], returns: 'string', why: 'probe' }] });
  },
});
P.push({ id: 'I.payments', title: 'a real payment provider', wave: 3, expect: 'refuse', kind: 'static', seam: /integration|simulated/i, apply: (s) => (s.m.backend.payments = { provider: 'stripe' }) });
P.push({
  id: 'I.sms', title: 'text messages as a notification channel', wave: 3, expect: 'refuse', kind: 'static', seam: /integration.*email/i,
  apply: (s) => {
    const w = s.wf('appointment');
    w.transitions[0].effects[1].notify.channels = ['app', 'sms'];
    s.setWf('appointment', w);
  },
});
P.push({
  id: 'I.http', title: 'an HTTP call from a step', wave: 3, expect: 'refuse', kind: 'static', seam: /integration.*Outbox/i,
  apply: (s) => s.procedure({ name: 'ping', label: 'Ping', roles: 'ADMIN', steps: [{ http: { url: 'https://example.com/hook' } }] }),
});
P.push({ id: 'I.webhooks', title: 'inbound third-party webhooks', wave: 3, expect: 'refuse', kind: 'static', seam: /integration|apiKeys/i, apply: (s) => (s.m.backend.webhooks = [{ path: '/hooks/stripe', procedure: 'onPayment' }]) });

/* ---------- run ---------- */
interface Result {
  id: string;
  title: string;
  wave: number;
  expect: Expect;
  kind: 'static' | 'runtime';
  status: 'pass' | 'fail' | 'runtime';
  why: string;
}

const evidence: Map<string, boolean> = (() => {
  if (!existsSync(EVIDENCE)) return new Map();
  const run = JSON.parse(readFileSync(EVIDENCE, 'utf8')) as { results: { id: string; ok: boolean }[] };
  return new Map(run.results.map((r) => [r.id, r.ok]));
})();

/** The capprobe cases named for a gap, as recorded: passed, failed, or not run yet. */
function atRuntime(base: Omit<Result, 'status' | 'why'>, cases: string[]): Result {
  const missing = cases.filter((c) => !evidence.has(c));
  if (missing.length) return { ...base, status: 'runtime', why: `no recorded run of ${missing.join(', ')} (bun run app:test capprobe --fresh --out=${EVIDENCE})` };
  const failed = cases.filter((c) => !evidence.get(c));
  return failed.length ? { ...base, status: 'fail', why: `capprobe ${failed.join(', ')} failed` } : { ...base, status: 'pass', why: `capprobe ${cases.join(', ')}` };
}

function run(p: Probe): Result {
  const base = { id: p.id, title: p.title, wave: p.wave, expect: p.expect, kind: p.kind ?? 'static' } as const;
  if (p.kind === 'runtime') {
    const cases = PROVEN_BY[p.id];
    if (!cases) return { ...base, status: 'runtime', why: 'runtime probe: proven by a proof app (not yet)' };
    return atRuntime(base, cases);
  }
  const dir = mkdtempSync(join(tmpdir(), 'cc-cap-'));
  try {
    cpSync(BASE, dir, { recursive: true });
    const s = new Spec(dir);
    p.apply?.(s);
    s.save();
    let plan: ReturnType<typeof planApp>;
    try {
      plan = planApp('booking', { specDir: dir });
    } catch (err) {
      return { ...base, status: 'fail', why: `threw: ${(err as Error).message.split('\n')[0].slice(0, 160)}` };
    }
    const errors = plan.diagnostics.errors;
    const first = errors[0] ? `${errors[0].where.replace(/^booking\.manifest\.json/, 'manifest')}: ${errors[0].message.split('\n')[0]}`.slice(0, 200) : '';
    if (p.expect === 'refuse') {
      if (!errors.length) return { ...base, status: 'fail', why: 'accepted, but it is an integration we do not build yet' };
      const said = errors.map((e) => e.message).join(' ');
      return p.seam && !p.seam.test(said) ? { ...base, status: 'fail', why: `refused without naming the seam: ${first}` } : { ...base, status: 'pass', why: first };
    }
    if (errors.length || !('files' in plan)) return { ...base, status: 'fail', why: first || 'no plan' };
    const missing = p.check?.(plan as AppPlan);
    if (missing) return { ...base, status: 'fail', why: missing };
    // accepted by the compiler; a gap with capprobe cases is green only once they ran and passed too
    return PROVEN_BY[p.id] ? atRuntime(base, PROVEN_BY[p.id]) : { ...base, status: 'pass', why: '' };
  } finally {
    // the temp folder this run made, by its own path (never a shell variable)
    if (dir.includes('cc-cap-')) rmSync(dir, { recursive: true, force: true });
  }
}

const probes = P.filter((p) => !ONLY || ONLY.some((o) => p.id === o || (o.endsWith('.') ? p.id.startsWith(o) : p.id === o)));
const results = probes.map(run);
const golden: Record<string, 'pass'> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {};
const regressed = results.filter((r) => golden[r.id] === 'pass' && r.status === 'fail');
const behind = Number.isFinite(WAVE) ? results.filter((r) => r.wave <= WAVE && r.status !== 'pass' && (r.kind === 'static' || PROVEN_BY[r.id])) : [];

if (JSON_OUT) console.log(JSON.stringify({ results, regressed: regressed.map((r) => r.id), behind: behind.map((r) => r.id) }, null, 2));
else {
  const group = (id: string) => (id.startsWith('control') ? 'control' : id.split(/[.\d]/)[0]);
  let last = '';
  for (const r of results) {
    const g = group(r.id);
    if (g !== last) console.log(`\n${g}`);
    last = g;
    const mark = r.status === 'pass' ? '✓' : r.status === 'runtime' ? '·' : golden[r.id] === 'pass' ? '✗!' : '✗';
    console.log(`  ${mark.padEnd(2)} ${r.id.padEnd(20)} w${r.wave}  ${r.title}${r.status === 'fail' ? `\n        ${r.why}` : ''}`);
  }
  const n = (s: Result['status']) => results.filter((r) => r.status === s).length;
  console.log(`\n${n('pass')} pass · ${n('fail')} open · ${n('runtime')} runtime (proven by the proof apps / capprobe)`);
  for (let w = 0; w <= 8; w++) {
    const of = results.filter((r) => r.kind === 'static' && r.wave === w);
    if (of.length) console.log(`  wave ${w}: ${of.filter((r) => r.status === 'pass').length}/${of.length} static probes green`);
  }
}

if (UPDATE) {
  const next = { ...golden };
  for (const r of results) if (r.status === 'pass') next[r.id] = 'pass';
  mkdirSync(dirname(GOLDEN), { recursive: true });
  writeFileSync(GOLDEN, `${JSON.stringify(Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
  console.log(`↻ ratchet: ${Object.keys(next).length} probes recorded as passing`);
}
if (regressed.length) console.log(`\n✗ ${regressed.length} probe(s) that passed before now fail: ${regressed.map((r) => r.id).join(', ')}`);
if (behind.length) console.log(`\n✗ wave ${WAVE}: ${behind.length} static probe(s) not green yet: ${behind.map((r) => r.id).join(', ')}`);
process.exit(regressed.length || behind.length ? 1 : 0);
