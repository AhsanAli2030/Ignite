/**
 * Who owns which rows, read from the data model. Someone who signs in from outside only ever gets their own: the generated API
 * limits every list, read and action to them and stamps them as the owner of what they create (FORMAT §3.1), so a customer can't
 * see another customer's order and a booking form never asks whose booking it is. A row that hangs off something they own (an
 * order's line) is theirs through it. Staff see everything unless the brief says a record is theirs.
 *
 * In code on purpose: privacy is a rule about the model, not something to depend on an agent remembering.
 *
 *   bun studio/builder/src/ownership.ts --self-test          planted models, then every spec through the generator's check
 *   bun studio/builder/src/ownership.ts <slug> [--brief <file>] [--apply]     who would own what in an existing app (--apply writes it)
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAdminKey, modelName, roleName, type Brief } from 'studio-shared';

/** `reads: "all"`: a shared record (a community's posts): everyone of the role reads it, only its owner changes it. */
export type OwnerEntry = ({ entity: string; via: string } | { entity: string; through: string }) & { reads?: 'all' };
export type RoleScope = { role: string; principal: string; userField?: string; entities: OwnerEntry[] };

type Model = { model: string; fields: Record<string, unknown> };
type Role = { name: string; label?: string; staff: boolean };
type Flow = {
  kind?: string;
  role?: string;
  principal?: string;
  userField?: string;
  subject?: string;
  initial?: string;
  transitions?: { from?: string | string[]; roles?: string; effects?: unknown[] }[];
};
type Rel = { name: string; relation: string; optional?: boolean };
export type OwnershipInput = {
  roles: Role[];
  entities: Model[];
  workflows: Flow[];
  /** The brief's `ownedBy`: role name → model names. */
  ownedBy?: Map<string, Set<string>>;
  /** Entities whose rows other signed-in people are meant to see (a community's posts). */
  shared?: ReadonlySet<string>;
};

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const relations = (m: Model): Rel[] =>
  Object.entries(m.fields).flatMap(([name, f]) => (f && typeof f === 'object' && 'relation' in f ? [{ name, ...(f as { relation: string; optional?: boolean }) }] : []));
/** Required links before optional ones: a row is owned through the link it can't be without. */
const required = (a: Rel, b: Rel) => Number(!!a.optional) - Number(!!b.optional);

/**
 * A link the role fills in by claiming a row (a seat's `heldBy`, a shift's `takenBy`): its own move out of the first state sets
 * it. Rows start with it empty, so scoping the role by it would hide every row there is to claim (QA 2026-11-28: fans of a
 * ticketing app saw no free seats to hold).
 */
function claimedBy(m: Model, link: string, role: string, i: OwnershipInput): boolean {
  return i.workflows.some(
    (w) =>
      w.kind === 'stateMachine' &&
      w.subject === m.model &&
      (w.transitions ?? []).some((t) => {
        const from = Array.isArray(t.from) ? t.from : t.from ? [t.from] : [];
        const by = (t.roles ?? '').split('|').map((s) => s.trim());
        // set to the person making the move: `{ "set": { "heldBy": "$actor.fanProfile.id" } }`
        const sets = (t.effects ?? []).some((e) => {
          const set = e && typeof e === 'object' ? (e as { set?: Record<string, unknown> }).set : undefined;
          return !!set && typeof set === 'object' && /^\$actor\b/.test(String(set[link] ?? ''));
        });
        return (!w.initial || from.includes(w.initial)) && by.includes(role) && sets;
      }),
  );
}

/** The entity a signed-in person of this role is: the one they register as, or the one named for them with a link to the account. */
function principalOf(r: Role, i: OwnershipInput): { entity: string; userField: string } | null {
  const reg = i.workflows.find((w) => w.kind === 'registration' && w.role === r.name && w.principal);
  const names = [r.name, r.label ?? ''].filter(Boolean).flatMap((n) => [plain(n), `${plain(n)}profile`]);
  const m = reg ? i.entities.find((e) => e.model === reg.principal) : i.entities.find((e) => names.includes(plain(e.model)) && relations(e).some((x) => x.relation === 'User'));
  const userField = m && (reg?.userField ?? relations(m).find((x) => x.relation === 'User')?.name);
  return m && userField ? { entity: m.model, userField } : null;
}

/** The brief's "this record belongs to that role", in the manifest's names. */
export function ownedByOf(brief: Brief): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of brief.records) {
    if (!r.ownedBy || isAdminKey(r.ownedBy)) continue;
    const role = roleName(r.ownedBy);
    out.set(role, (out.get(role) ?? new Set()).add(modelName(r.key)));
  }
  return out;
}

export function ownershipScopes(i: OwnershipInput): RoleScope[] {
  const out: RoleScope[] = [];
  for (const r of i.roles) {
    const named = i.ownedBy?.get(r.name);
    if (r.staff && !named?.size) continue;
    // a shared record (a community's posts) is everyone's to read, but still only its author's to change or delete
    const sharedRead = (m: Model) => !r.staff && !!i.shared?.has(m.model);
    const inPlay = (m: Model) => sharedRead(m) || (!i.shared?.has(m.model) && (!r.staff || named!.has(m.model)));
    const person = principalOf(r, i);
    // with no profile of their own, rows hang straight off the account (a notebook's notes)
    const target = person?.entity ?? 'User';
    const entries: OwnerEntry[] = [];
    const bound = new Set<string>();
    const open = (m: Model) => m.model !== person?.entity && !bound.has(m.model) && inPlay(m);
    for (const m of i.entities) {
      if (!open(m)) continue;
      const links = relations(m).filter((x) => x.relation === target).sort(required);
      // a row the role claims is open to them until it's claimed: not theirs to be scoped by
      if (links.some((x) => claimedBy(m, x.name, r.name, i))) continue;
      const link = links[0];
      if (link) {
        entries.push({ entity: m.model, via: link.name, ...(sharedRead(m) ? { reads: 'all' as const } : {}) });
        bound.add(m.model);
      }
    }
    // the parts of what they own, parents first: an order's lines, a line's returns
    for (let depth = 0, grew = true; grew && depth < 3; depth++) {
      grew = false;
      for (const m of i.entities) {
        if (!open(m)) continue;
        const link = relations(m).filter((x) => bound.has(x.relation)).sort(required)[0];
        if (link) {
          const parent = entries.find((e) => e.entity === link.relation);
          entries.push({ entity: m.model, through: link.name, ...(sharedRead(m) || parent?.reads ? { reads: 'all' as const } : {}) });
          bound.add(m.model);
          grew = true;
        }
      }
    }
    if (person || entries.length) out.push({ role: r.name, principal: target, ...(person ? { userField: person.userField } : {}), entities: entries });
  }
  return out;
}

/** Scopes without the links a role claims rows by (see `claimedBy`): an edit keeps a written scope, but never that one. */
export function withoutClaims(scopes: RoleScope[], i: OwnershipInput): RoleScope[] {
  return scopes.map((s) => ({
    ...s,
    entities: s.entities.filter((e) => {
      const m = i.entities.find((x) => x.model === e.entity);
      return !('via' in e) || !m || !claimedBy(m, e.via, s.role, i);
    }),
  }));
}

const key = (e: OwnerEntry) => ('via' in e ? `via:${e.via}` : `through:${e.through}`);
function stillValid(e: OwnerEntry, s: RoleScope, entities: Model[]): boolean {
  const m = entities.find((x) => x.model === e.entity);
  if (!m) return false;
  const rels = relations(m);
  return 'via' in e ? rels.some((x) => x.name === e.via && x.relation === s.principal) : rels.some((x) => x.name === e.through);
}

/**
 * What an edit leaves in the manifest. A scope already there stands (somebody may have decided it, and an edit mustn't undo that),
 * minus what no longer exists; what it doesn't cover joins only if the change made it possible, which `before` tells: the
 * ownership the model had before the change. A new build has no scope to respect and uses `ownershipScopes` alone.
 */
export function mergeScopes(computed: RoleScope[], existing: RoleScope[] | undefined, before: RoleScope[], entities: Model[], shared: ReadonlySet<string> = new Set()): RoleScope[] {
  const out: RoleScope[] = [];
  const roles = [...new Set([...(existing ?? []).map((s) => s.role), ...computed.map((s) => s.role)])];
  for (const role of roles) {
    const was = existing?.find((s) => s.role === role);
    const now = computed.find((s) => s.role === role);
    if (!was) {
      if (now) out.push(now);
      continue;
    }
    const kept = was.entities.filter((e) => (!shared.has(e.entity) || e.reads === 'all') && stillValid(e, was, entities));
    const lost = new Set(was.entities.filter((e) => !kept.includes(e)).map((e) => e.entity));
    const have = new Set(kept.map((e) => e.entity));
    const decided = new Set((before.find((s) => s.role === role)?.entities ?? []).map((e) => e.entity));
    const fresh = (now?.entities ?? []).filter((e) => !have.has(e.entity) && (!decided.has(e.entity) || lost.has(e.entity)));
    out.push({ ...was, entities: [...kept, ...fresh] });
  }
  return out;
}

/* ---------- the command line ---------- */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function inputOf(dir: string, slug: string): { manifest: { backend: { roles: Role[]; entities: Model[]; scopes?: RoleScope[] } }; input: OwnershipInput } {
  const manifest = JSON.parse(readFileSync(path.join(dir, `${slug}.manifest.json`), 'utf8'));
  const wf = path.join(dir, 'workflows');
  const workflows = existsSync(wf) ? readdirSync(wf).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(wf, f), 'utf8')) as Flow) : [];
  return { manifest, input: { roles: manifest.backend.roles, entities: manifest.backend.entities, workflows } };
}

async function selfTest() {
  const user = { relation: 'User', onDelete: 'Cascade', unique: true };
  const rel = (to: string, optional = false) => ({ relation: to, onDelete: 'Restrict', ...(optional ? { optional } : {}) });
  const shop: OwnershipInput = {
    roles: [{ name: 'CUSTOMER', label: 'Customer', staff: false }, { name: 'MANAGER', staff: true }],
    entities: [
      { model: 'Customer', fields: { name: 'string', user } },
      { model: 'Product', fields: { name: 'string' } },
      { model: 'Order', fields: { customer: rel('Customer', true), notes: 'text?' } },
      { model: 'OrderLine', fields: { order: rel('Order'), product: rel('Product') } },
      { model: 'LineReturn', fields: { line: rel('OrderLine') } },
    ],
    workflows: [],
  };
  const cases: [string, () => boolean][] = [
    ['a customer owns their orders, even with guest checkout', () => JSON.stringify(ownershipScopes(shop)[0].entities[0]) === '{"entity":"Order","via":"customer"}'],
    ['an order\'s lines and their returns are owned through it, parents first', () => {
      const e = ownershipScopes(shop)[0].entities.map((x) => `${x.entity}:${key(x)}`);
      return e[1] === 'OrderLine:through:order' && e[2] === 'LineReturn:through:line';
    }],
    ['a shared catalogue has no owner', () => !ownershipScopes(shop)[0].entities.some((x) => x.entity === 'Product')],
    ['staff are left alone', () => ownershipScopes(shop).length === 1],
    ['a seat a fan claims stays open to every fan until it is claimed', () => {
      const s = ownershipScopes({
        roles: [{ name: 'FAN', staff: false }],
        entities: [{ model: 'FanProfile', fields: { user } }, { model: 'Seat', fields: { heldBy: rel('FanProfile', true) } }, { model: 'Ticket', fields: { owner: rel('FanProfile') } }],
        workflows: [{ kind: 'stateMachine', subject: 'Seat', initial: 'AVAILABLE', transitions: [{ from: ['AVAILABLE'], roles: 'FAN', effects: [{ set: { heldBy: '$actor.fanProfile.id' } }] }] }],
      });
      return s[0].entities.map((x) => x.entity).join() === 'Ticket';
    }],
    // QA 2026-11-28: a community's posts were left with no owner, so any resident could edit anyone's post
    ['what the brief calls shared is read by all, changed by its owner', () => JSON.stringify(ownershipScopes({ ...shop, shared: new Set(['Order']) })[0].entities.find((x) => x.entity === 'Order')) === '{"entity":"Order","via":"customer","reads":"all"}'],
    ['the parts of a shared record are shared too', () => ownershipScopes({ ...shop, shared: new Set(['Order']) })[0].entities.find((x) => x.entity === 'OrderLine')?.reads === 'all'],
    ['the registration names the principal', () => ownershipScopes({ ...shop, entities: [{ model: 'Member', fields: { login: user } }, { model: 'Post', fields: { author: rel('Member') } }], workflows: [{ kind: 'registration', role: 'CUSTOMER', principal: 'Member', userField: 'login' }] })[0].principal === 'Member'],
    ['a staff role owns what the brief says it does, on the account itself', () => {
      const s = ownershipScopes({ roles: [{ name: 'AUTHOR', staff: true }, { name: 'MANAGER', staff: true }], entities: [{ model: 'Note', fields: { author: { relation: 'User', onDelete: 'Cascade' } } }, { model: 'Attachment', fields: { note: rel('Note') } }], workflows: [], ownedBy: new Map([['AUTHOR', new Set(['Note', 'Attachment'])]]) });
      return s.length === 1 && s[0].principal === 'User' && s[0].userField === undefined && s[0].entities.length === 2;
    }],
    ['an edit keeps the scope already written, and only what the change made possible joins it', () => {
      const was: RoleScope[] = [{ role: 'CUSTOMER', principal: 'Customer', userField: 'user', entities: [{ entity: 'Order', via: 'customer' }] }];
      // OrderLine could already have been scoped and wasn't: somebody's decision. LineReturn is new.
      const old = { ...shop, entities: shop.entities.filter((e) => e.model !== 'LineReturn') };
      const m = mergeScopes(ownershipScopes(shop), was, ownershipScopes(old), shop.entities)[0].entities.map((x) => x.entity);
      return m.join() === 'Order,LineReturn';
    }],
    ['a record that gains its link to its owner later is owned from then on', () => {
      const before = { ...shop, entities: shop.entities.map((e) => (e.model === 'Order' ? { ...e, fields: { notes: 'text?' } } : e)) };
      const was = ownershipScopes(before);
      return mergeScopes(ownershipScopes(shop), was, was, shop.entities)[0].entities.some((x) => x.entity === 'Order');
    }],
  ];
  let bad = 0;
  for (const [name, test] of cases) {
    const ok = test();
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${name}`);
  }
  // every spec that exists, with its ownership worked out, through the generator's own check
  const { planApp } = await import(path.join(ROOT, 'tools/modctl/src/app/pipeline.ts'));
  const root = mkdtempSync(path.join(os.tmpdir(), 'ownership-'));
  let specs = 0;
  let scoped = 0;
  for (const slug of readdirSync(path.join(ROOT, 'specs'))) {
    const src = path.join(ROOT, 'specs', slug);
    if (!existsSync(path.join(src, `${slug}.manifest.json`))) continue;
    const dir = path.join(root, slug);
    cpSync(src, dir, { recursive: true });
    let parsed;
    try {
      parsed = inputOf(dir, slug);
    } catch {
      continue;
    }
    const { manifest, input } = parsed;
    if (manifest.backend?.scopes?.length || !manifest.backend?.entities) continue;
    const scopes = ownershipScopes(input);
    if (!scopes.length) continue;
    manifest.backend.scopes = scopes;
    delete (manifest as { frontend?: unknown }).frontend;
    writeFileSync(path.join(dir, `${slug}.manifest.json`), JSON.stringify(manifest));
    specs++;
    scoped += scopes.reduce((n, s) => n + s.entities.length, 0);
    const p = planApp(slug, { specDir: dir, scope: 'data' }) as { diagnostics: { errors: { where: string; message: string }[] } };
    const wrong = p.diagnostics.errors.filter((e) => e.where.includes('/scopes/'));
    if (wrong.length) {
      bad++;
      console.log(`BAD ${slug}: ${wrong.slice(0, 3).map((e) => `${e.where.split('#').pop()}: ${e.message}`).join(' | ')}`);
    }
  }
  rmSync(root, { recursive: true, force: true });
  console.log(bad ? `${bad} failed` : `all passed: ${scoped} owned entities over ${specs} specs`);
  process.exit(bad ? 1 : 0);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) await selfTest();
  else if (args[0]) {
    const slug = args[0];
    const dir = path.join(ROOT, 'specs', slug);
    const { manifest, input } = inputOf(dir, slug);
    const was = manifest.backend.scopes;
    // what the brief marks as somebody's: with --brief <file>
    const briefAt = args.indexOf('--brief');
    if (briefAt > -1) input.ownedBy = ownedByOf(JSON.parse(readFileSync(args[briefAt + 1], 'utf8')) as Brief);
    const scopes = mergeScopes(ownershipScopes(input), was, [], input.entities);
    for (const s of scopes) console.log(`${s.role} is ${s.principal}: ${s.entities.map((e) => ('via' in e ? `${e.entity} (${e.via})` : `${e.entity} (through ${e.through})`)).join(', ') || 'only their own profile'}`);
    if (!scopes.length) console.log('nobody signs in from outside');
    if (args.includes('--apply')) {
      manifest.backend.scopes = scopes;
      writeFileSync(path.join(dir, `${slug}.manifest.json`), `${JSON.stringify(manifest, null, 2)}\n`);
      console.log('written: run app:gen to use it');
    }
    process.exit(0);
  } else console.error('usage: ownership.ts --self-test | <slug> [--apply]');
}
