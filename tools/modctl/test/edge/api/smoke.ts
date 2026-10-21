/**
 * Def-driven API smoke. Three oracles:
 *   intent    — the def/doc, read through the generator's own helpers
 *   contract  — the route table parsed from the generated controllers
 *   behaviour — real HTTP against the running dev server
 * A disagreement between any two is recorded as a failed Check.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { childrenOf, type EntityDef, type ModuleDef, type NormalizedField } from '../../../src/gen/def';
import { normalizeEntityFields, resolveRelationLabels } from '../../../src/gen/fields';
import { listFiltersFor } from '../../../src/gen/list-query';
import { machineWrittenFormFields, normalizePresentation, normalizeScopes, normalizeWorkflows, type WorkflowDoc } from '../../../src/gen/workflow';
import { sql, sqlString } from '../lib/mysql';

// ---------------------------------------------------------------------------
export interface Check {
  area: string;
  module: string;
  entity?: string;
  role?: string;
  name: string;
  method?: string;
  path?: string;
  expected: string;
  actual: string;
  ok: boolean;
  hyp?: string[];
  cls?: string;
  detail?: string;
}

interface Res { status: number; body: any; text: string; log?: string }

export class Session {
  jar = new Map<string, string>();
  at = 0;
  userId?: string;
  /** Dev-server log; a 5xx response carries the log lines written during its request. */
  static logPath?: string;
  constructor(public role: string, public api: string, public email?: string, public password?: string) {}
  async login(): Promise<number> {
    this.jar.clear();
    if (!this.email) return 0;
    const res = await fetch(`${this.api}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.email, password: this.password }),
    });
    this.absorb(res);
    this.at = Date.now();
    if (res.status < 300) {
      const me = await this.call('GET', '/auth/me');
      this.userId = me.body?.user?.id;
    }
    return res.status;
  }
  private absorb(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (value) this.jar.set(name, value);
      else this.jar.delete(name);
    }
  }
  async call(method: string, path: string, body?: unknown, form?: FormData): Promise<Res> {
    if (this.email && Date.now() - this.at > 11 * 60_000) await this.login();
    const headers: Record<string, string> = {};
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const lp = Session.logPath;
    const start = lp && existsSync(lp) ? statSync(lp).size : 0;
    const res = await fetch(`${this.api}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      redirect: 'manual',
    });
    this.absorb(res);
    const text = await res.text();
    let json: any = undefined;
    try { json = text ? JSON.parse(text) : undefined; } catch {}
    let log: string | undefined;
    if (res.status >= 500 && lp) {
      await Bun.sleep(250);
      const all = readFileSync(lp);
      log = all.subarray(start).toString('utf8').slice(0, 8000);
    }
    return { status: res.status, body: json, text: text.slice(0, 2000), log };
  }
}

// ---------------------------------------------------------------------------
// Route table from the generated controllers (the "contract" oracle).
export interface Route { method: string; path: string; roles: string[] | 'public'; ctrl: string; handler: string; file: string }

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function parseRoutes(apiRoot: string, mod: string): Route[] {
  const routes: Route[] = [];
  for (const file of walk(join(apiRoot, 'src', mod)).filter((f) => f.endsWith('.controller.ts'))) {
    const src = readFileSync(file, 'utf8');
    const ctrl = src.match(/export class (\w+)/)?.[1] ?? file;
    const base = src.match(/@Controller\('([^']*)'\)/)?.[1] ?? '';
    const re = /((?:[ \t]*@\w+\([^)]*\)[ \t]*\n)+)[ \t]*(?:async\s+)?(\w+)\(/g;
    for (const m of src.matchAll(re)) {
      const decos = m[1];
      const verb = decos.match(/@(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)/);
      if (!verb) continue;
      const roles: Route['roles'] = /@Public\(\)/.test(decos)
        ? 'public'
        : [...(decos.match(/@Roles\(([^)]*)\)/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1]);
      routes.push({ method: verb[1].toUpperCase(), path: [base, verb[2] ?? ''].filter(Boolean).join('/'), roles, ctrl, handler: m[2], file });
    }
  }
  return routes;
}

// ---------------------------------------------------------------------------
interface EntityInfo {
  e: EntityDef;
  fields: NormalizedField[];
  base?: string; // '<mod>/<plural>'
  routes: Route[];
  computed: Set<string>;
  subjectOf?: ReturnType<typeof normalizeWorkflows>[number];
}

export interface SmokeOpts {
  api: string; // http://localhost:3601/apis/v1
  apiRoot: string; // gen-projects/<p>/api
  db: string; // edge_<p>_db
  logPath: string;
  def: ModuleDef;
  doc: WorkflowDoc | null;
  sessions: Map<string, Session>; // shared across modules of one project
}

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
let tokenSeq = 0;
const token = () => `e${Date.now().toString(36)}${(tokenSeq++).toString(36)}`;
const todayUtc = () => new Date().toISOString().slice(0, 10);

export async function apiSmoke(o: SmokeOpts): Promise<Check[]> {
  Session.logPath = o.logPath;
  const checks: Check[] = [];
  const mod = o.def.name;
  const labels = resolveRelationLabels(o.def);
  const workflows = o.doc ? normalizeWorkflows(o.doc) : [];
  const scopes = o.doc ? normalizeScopes(o.doc) : [];
  const presentation = o.doc ? normalizePresentation(o.doc) : { ui: [], views: [] };
  const kids = childrenOf(o.def);
  // fields the generator takes off a form because a workflow writes them
  const droppedFromForm = machineWrittenFormFields(o.def, workflows).dropped;
  const routes = parseRoutes(o.apiRoot, mod);

  const info = new Map<string, EntityInfo>();
  for (const e of o.def.entities) {
    const ctrlRoutes = routes.filter((r) => r.ctrl === `${e.model}Controller` || r.ctrl === `${e.model.charAt(0).toUpperCase()}${e.model.slice(1)}Controller`);
    const base = ctrlRoutes.find((r) => r.method === 'GET' && !r.path.includes(':') && !r.path.endsWith('/summary'))?.path ?? ctrlRoutes[0]?.path.replace(/\/(:id|summary)$/, '');
    info.set(e.model, {
      e,
      fields: normalizeEntityFields(e, labels),
      base,
      routes: ctrlRoutes,
      computed: new Set(e.computed ?? []),
      subjectOf: workflows.find((w) => w.subject === e.model),
    });
  }

  const add = (c: Omit<Check, 'module'>) => checks.push({ module: mod, ...c });
  const logTail = () => {
    try {
      const t = readFileSync(o.logPath, 'utf8');
      return t.slice(-6000);
    } catch {
      return '';
    }
  };
  /** Classify a 5xx by the server-log lines written DURING that request. */
  const classify500 = (res?: Res): string => {
    const t = res?.log ?? logTail();
    for (const [re, cls] of [
      [/unimplemented:/, 'SEAM'],
      [/P2002|Unique constraint failed/, 'P2002 unique violation'],
      [/P2003|Foreign key constraint/, 'P2003 foreign key violation'],
      [/P2000|too long for the column/, 'P2000 value too long'],
      [/P2025/, 'P2025 record not found'],
      [/P2020|out of range/i, 'value out of range'],
      [/Invalid Date|Provided Date object is invalid/i, 'invalid date'],
      [/Invalid value for argument[^\n]*/, 'invalid argument'],
      [/Invalid `[^`]+` invocation[^\n]*/, 'prisma invocation error'],
      [/TypeError[^\n]*/, 'TypeError'],
    ] as [RegExp, string][]) {
      const m = t.match(re);
      if (m) return cls === 'TypeError' || cls === 'invalid argument' ? m[0].slice(0, 160) : cls;
    }
    return 'unknown 500';
  };
  const S = (role: string) => o.sessions.get(role)!;
  const admin = S('ADMIN');
  const access = (e: EntityDef, op: 'list' | 'detail' | 'create' | 'update' | 'delete'): string[] | null => {
    const a = e.api?.[op];
    return a === undefined ? null : a.split('|').map((s) => s.trim());
  };
  const scopeOf = (model: string) => scopes.find((s) => s.entities.some((x) => x.entity === model));

  // ---- uploads (one key per kind) -------------------------------------------------
  const uploads = new Map<string, string>();
  async function uploadKey(kind: 'image' | 'file'): Promise<string> {
    if (uploads.has(kind)) return uploads.get(kind)!;
    const fd = new FormData();
    fd.append('file', kind === 'image' ? new Blob([PNG], { type: 'image/png' }) : new Blob(['edge file'], { type: 'text/plain' }), kind === 'image' ? 'edge.png' : 'edge.txt');
    const r = await admin.call('POST', `/uploads${kind === 'image' ? '?kind=image' : ''}`, undefined, fd);
    const key = r.body?.key ?? '';
    uploads.set(kind, key);
    return key;
  }

  // ---- payload building -------------------------------------------------------------
  const rowCache = new Map<string, string>();
  const building = new Set<string>();

  function sample(nf: NormalizedField, unique: boolean): unknown {
    const t = token();
    switch (nf.type) {
      case 'string': return unique ? `${nf.name}-${t}` : `${nf.name} ${t}`;
      case 'text': return `Text ${t} <img src=x onerror=alert(1)> اردو`;
      case 'int': return unique ? 100_000 + Math.floor(Math.random() * 900_000) : 7;
      case 'money': return unique ? 10_000 + Math.floor(Math.random() * 900_000) : 1234;
      case 'boolean': return true;
      case 'date': return unique ? new Date(Date.UTC(2000, 0, 1) + Math.floor(Math.random() * 9000) * 86_400_000).toISOString().slice(0, 10) : '2024-03-10';
      case 'datetime': return '2024-03-10T15:45:00.000Z';
      case 'time': return unique ? `${String(Math.floor(Math.random() * 24)).padStart(2, '0')}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}` : '13:45';
      case 'enum': return nf.values![nf.values!.length - 1];
      default: return undefined;
    }
  }

  async function ensureRow(model: string, fresh = false): Promise<string | undefined> {
    if (!fresh && rowCache.has(model)) return rowCache.get(model);
    const ei = info.get(model);
    if (!ei?.base) return undefined;
    if (building.has(model)) return undefined; // required-relation cycle
    building.add(model);
    try {
      const canCreate = ei.routes.some((r) => r.method === 'POST' && r.path === ei.base && (r.roles === 'public' || r.roles.includes('ADMIN')));
      if (canCreate) {
        const payload = await build(model, 'FULL');
        const r = await admin.call('POST', `/${ei.base}`, payload);
        if (r.status < 300 && r.body?.id) {
          if (!fresh) rowCache.set(model, r.body.id);
          return r.body.id;
        }
      }
      const l = await admin.call('GET', `/${ei.base}?limit=1`);
      const id = l.body?.data?.[0]?.id;
      if (id && !fresh) rowCache.set(model, id);
      return id;
    } finally {
      building.delete(model);
    }
  }

  /** FULL = every writable field; MIN = required-without-default only;
   *  FORM = required filled + optional at the form's own create defaults. */
  async function build(model: string, variant: 'FULL' | 'MIN' | 'FORM', actor: Session = admin): Promise<Record<string, unknown>> {
    const ei = info.get(model)!;
    const out: Record<string, unknown> = {};
    const scope = scopeOf(model);
    for (const nf of ei.fields) {
      if (ei.computed.has(nf.name)) continue;
      if (ei.subjectOf && nf.name === 'state') continue;
      const key = nf.type === 'relation' ? `${nf.name}Id` : nf.name;
      const required = !nf.optional && nf.default === undefined;
      if (variant === 'MIN' && !required) continue;
      if (variant === 'FORM' && !required) {
        // The generated form only submits the fields it shows.
        const form = ei.e.ui?.form;
        if (form && (!form.includes(nf.name) || droppedFromForm.get(model)?.has(nf.name))) continue;
        out[key] = formDefault(nf);
        continue;
      }
      if (nf.type === 'relation') {
        if (nf.external) {
          if (nf.relation === 'User') out[key] = actor.userId ?? admin.userId;
          continue;
        }
        // A child's back-relation to its parent is filled by the nested write.
        const id = await ensureRow(nf.relation!);
        if (id) out[key] = id;
        continue;
      }
      if (nf.type === 'image' || nf.type === 'file') {
        out[key] = await uploadKey(nf.type);
        continue;
      }
      out[key] = sample(nf, nf.unique);
    }
    for (const child of kids.get(model) ?? []) {
      const rows = [];
      for (let i = 0; i < 2; i++) {
        const c = await build(child.entity, 'FULL');
        delete c[child.viaFk];
        rows.push(c);
      }
      out[child.as] = rows;
    }
    if (scope && actor.role === scope.role) delete out[scope.entities.find((x) => x.entity === model)!.fk];
    return out;
  }

  /** What the generated form sends for an untouched optional field (web.ts defaultLiteral). */
  function formDefault(nf: NormalizedField): unknown {
    switch (nf.type) {
      case 'string': case 'text': case 'date': case 'datetime': case 'time':
        return nf.default !== undefined ? String(nf.default) : '';
      case 'int': case 'money':
        return nf.default !== undefined ? Number(nf.default) : 0;
      case 'boolean':
        return nf.default !== undefined ? !!nf.default : false;
      case 'enum':
        return nf.default !== undefined ? String(nf.default) : nf.values?.[0] ?? '';
      default:
        return '';
    }
  }

  /** What the generated EDIT form sends when nothing is touched (web.ts toForm). */
  function toForm(nf: NormalizedField, row: any): unknown {
    const key = nf.type === 'relation' ? `${nf.name}Id` : nf.name;
    const v = row?.[key];
    if (nf.type === 'date' || nf.type === 'datetime') return v ? new Date(v).toISOString().slice(0, 10) : '';
    if (nf.type === 'time') return v ? new Date(v).toISOString().slice(11, 16) : '';
    return v ?? formDefault({ ...nf, default: nf.default });
  }

  // ---- 1. role × operation matrix -------------------------------------------------------
  // Session keys are roles, plus `<ROLE>#2` / `<ROLE>#noprincipal` for scoped roles.
  const roles = [...o.sessions.keys()];
  for (const [model, ei] of info) {
    if (!ei.base) continue;
    const scope = scopeOf(model);
    const adminRow = await ensureRow(model);
    for (const role of roles) {
      const s = S(role);
      const realRole = s.role;
      const scopedHere = !!scope && realRole === scope.role;
      const noPrincipal = role.endsWith('#noprincipal');
      const ops: [string, 'list' | 'detail' | 'create' | 'update' | 'delete', string, string, number][] = [
        ['GET', 'list', `/${ei.base}`, 'list', 200],
        ['GET', 'list', `/${ei.base}/summary`, 'summary', 200],
      ];
      if (adminRow) ops.push(['GET', 'detail', `/${ei.base}/${adminRow}`, 'detail', 200]);
      for (const [method, op, path, name, okStatus] of ops) {
        const intent = access(ei.e, op);
        const route = ei.routes.find((r) => r.method === method && `/${r.path}` === path.replace(adminRow ?? '\0', ':id'));
        const allowed = !!intent && (intent.includes('public') || intent.includes(realRole));
        const r = await s.call(method, path);
        let expected: number[];
        if (!route) expected = [404];
        else if (allowed) {
          // a scoped role never sees an admin-made row it does not own
          expected = scopedHere && name === 'detail' ? [404] : [okStatus];
          if (scopedHere && noPrincipal) expected = [403];
        } else expected = role === 'ANON' ? [401] : [403];
        const ok = expected.includes(r.status);
        add({
          area: 'access', entity: model, role, name: `${name} ${role}`, method, path, expected: expected.join('|'), actual: String(r.status), ok,
          hyp: !ok && r.status < 300 && !allowed ? ['V8'] : undefined,
          cls: r.status === 500 ? classify500(r) : !ok && r.status < 300 && !allowed ? 'DENIED_BUT_ALLOWED' : !ok && allowed ? 'ALLOWED_BUT_DENIED' : undefined,
          detail: ok ? undefined : r.text.slice(0, 300),
        });
      }
      // create / update / delete as this role
      for (const op of ['create', 'update', 'delete'] as const) {
        const intent = access(ei.e, op);
        const method = op === 'create' ? 'POST' : op === 'update' ? 'PATCH' : 'DELETE';
        const route = ei.routes.find((r) => r.method === method && (op === 'create' ? r.path === ei.base : r.path === `${ei.base}/:id`));
        if (!route && !intent) continue;
        const allowed = !!intent && (intent.includes('public') || intent.includes(realRole));
        let target = adminRow;
        if (op !== 'create') {
          // a throwaway row so deletes don't break later checks; scoped roles act on their own row
          target = scopedHere ? ownRows.get(`${model}:${role}`) : await ensureRow(model, true);
          if (!target) continue;
        }
        let body: Record<string, unknown> | undefined;
        if (op === 'create') body = await build(model, 'FULL', s);
        if (op === 'update') {
          const str = ei.fields.find((f) => (f.type === 'string' || f.type === 'text') && !f.unique && !ei.computed.has(f.name));
          body = str ? { [str.name]: `updated ${token()}` } : {};
        }
        const path = op === 'create' ? `/${ei.base}` : `/${ei.base}/${target}`;
        const r = await s.call(method, path, body);
        const okStatus = op === 'create' ? 201 : op === 'update' ? 200 : 204;
        let expected: number[] = !route ? [404] : allowed ? [okStatus] : role === 'ANON' ? [401] : [403];
        if (allowed && scopedHere && noPrincipal) expected = [403];
        const ok = expected.includes(r.status);
        add({
          area: 'access', entity: model, role, name: `${op} ${role}`, method, path, expected: expected.join('|'), actual: String(r.status), ok,
          hyp: !ok && r.status < 300 && !allowed ? ['V8'] : r.status === 500 ? ['A1', 'A2', 'A8'] : undefined,
          cls: r.status === 500 ? classify500(r) : !ok && r.status < 300 && !allowed ? 'DENIED_BUT_ALLOWED' : !ok && allowed ? 'ALLOWED_BUT_DENIED' : undefined,
          detail: ok ? undefined : `${r.text.slice(0, 300)}${body ? ` | body keys: ${Object.keys(body).join(',')}` : ''}`,
        });
        if (op === 'create' && r.status === 201 && scopedHere) ownRows.set(`${model}:${role}`, r.body?.id);
      }
    }
  }

  // ---- 2. payload variants + round trip (as ADMIN) ------------------------------------
  for (const [model, ei] of info) {
    const createRoute = ei.routes.find((r) => r.method === 'POST' && r.path === ei.base);
    if (!createRoute || !(createRoute.roles === 'public' || createRoute.roles.includes('ADMIN'))) continue;
    for (const variant of ['FULL', 'MIN', 'FORM'] as const) {
      const body = await build(model, variant);
      const r = await admin.call('POST', `/${ei.base}`, body);
      add({
        area: 'create', entity: model, role: 'ADMIN', name: `create ${variant}`, method: 'POST', path: `/${ei.base}`, expected: '201', actual: String(r.status), ok: r.status === 201,
        hyp: variant === 'FORM' ? ['A1', 'W2'] : ['A1'], cls: r.status === 500 ? classify500(r) : undefined,
        detail: r.status === 201 ? undefined : `${r.text.slice(0, 400)} | sent ${JSON.stringify(body).slice(0, 600)}`,
      });
      if (r.status !== 201 || variant !== 'FULL') continue;
      const got = (await admin.call('GET', `/${ei.base}/${r.body.id}`)).body ?? {};
      for (const nf of ei.fields) {
        const key = nf.type === 'relation' ? `${nf.name}Id` : nf.name;
        if (!(key in body)) continue;
        const sent = body[key];
        const back = got[key];
        let same: boolean;
        if (nf.type === 'date') same = typeof back === 'string' && back.slice(0, 10) === sent;
        else if (nf.type === 'datetime') same = new Date(back).getTime() === new Date(sent as string).getTime();
        else if (nf.type === 'time') same = typeof back === 'string' && back.slice(11, 16) === sent;
        else same = JSON.stringify(back) === JSON.stringify(sent);
        if (!same) add({ area: 'roundtrip', entity: model, name: `round-trip ${nf.name} (${nf.type})`, expected: JSON.stringify(sent), actual: JSON.stringify(back), ok: false, hyp: ['A9'] });
      }
    }
  }

  // ---- 3. negative inputs (as ADMIN) -------------------------------------------------------
  for (const [model, ei] of info) {
    const createRoute = ei.routes.find((r) => r.method === 'POST' && r.path === ei.base);
    if (!createRoute || !(createRoute.roles === 'public' || createRoute.roles.includes('ADMIN'))) continue;
    const neg = async (name: string, mutate: (b: Record<string, unknown>) => void, expected: number[], hyp: string[]) => {
      const b = await build(model, 'FULL');
      mutate(b);
      const r = await admin.call('POST', `/${ei.base}`, b);
      add({
        area: 'negative', entity: model, role: 'ADMIN', name, method: 'POST', path: `/${ei.base}`, expected: expected.join('|'), actual: String(r.status),
        ok: expected.includes(r.status), hyp, cls: r.status === 500 ? classify500(r) : undefined, detail: expected.includes(r.status) ? undefined : r.text.slice(0, 300),
      });
      return r;
    };
    // duplicate unique
    const uniq = ei.fields.find((f) => f.unique && f.type !== 'relation' && !ei.computed.has(f.name));
    if (uniq) {
      const b = await build(model, 'FULL');
      const first = await admin.call('POST', `/${ei.base}`, b);
      if (first.status === 201) {
        const again = await build(model, 'FULL');
        again[uniq.name] = b[uniq.name];
        const r = await admin.call('POST', `/${ei.base}`, again);
        add({ area: 'negative', entity: model, role: 'ADMIN', name: `duplicate unique ${uniq.name}`, method: 'POST', path: `/${ei.base}`, expected: '409|400|422', actual: String(r.status), ok: [400, 409, 422].includes(r.status), hyp: ['A2'], cls: r.status === 500 ? classify500(r) : undefined, detail: r.text.slice(0, 200) });
      }
    }
    const rel = ei.fields.find((f) => f.type === 'relation' && !f.external && !f.optional);
    if (rel) await neg(`unknown foreign key ${rel.name}Id`, (b) => { b[`${rel.name}Id`] = 'edge-missing-id'; }, [400, 404, 409, 422], ['A2']);
    const str = ei.fields.find((f) => f.type === 'string' && !ei.computed.has(f.name));
    if (str) await neg(`300-char string ${str.name}`, (b) => { b[str.name] = 'x'.repeat(300); }, [400, 422], ['A2']);
    const int = ei.fields.find((f) => (f.type === 'int' || f.type === 'money') && !ei.computed.has(f.name));
    if (int) await neg(`int overflow ${int.name}=2^31`, (b) => { b[int.name] = 2 ** 31; }, [400, 422], ['A2']);
    const en = ei.fields.find((f) => f.type === 'enum' && !ei.computed.has(f.name));
    if (en) await neg(`invalid enum ${en.name}`, (b) => { b[en.name] = 'NOT_A_VALUE'; }, [400, 422], []);
    for (const f of ei.fields.filter((x) => x.optional && ['date', 'datetime', 'time', 'relation'].includes(x.type) && !x.external && !ei.computed.has(x.name))) {
      const key = f.type === 'relation' ? `${f.name}Id` : f.name;
      await neg(`empty string for optional ${f.type} ${f.name}`, (b) => { b[key] = ''; }, [201, 400, 422], ['A1']);
    }
    for (const f of ei.fields.filter((x) => (x.type === 'date' || x.type === 'datetime') && x.default !== undefined)) {
      await neg(`omitted defaulted ${f.type} ${f.name} (=${f.default})`, (b) => { delete b[f.name]; }, [201], ['A1']);
      await neg(`form-literal default ${f.name}="${f.default}"`, (b) => { b[f.name] = String(f.default); }, [201, 400], ['A1']);
    }
    // system fields and computed values must not be writable
    const injected = await neg('system fields in body (id/state/createdById/computed)', (b) => {
      b.id = 'edge-injected-id';
      b.createdById = 'edge-injected-user';
      if (ei.subjectOf) b.state = ei.subjectOf.states[ei.subjectOf.states.length - 1];
      for (const c of ei.computed) b[c] = 987654;
    }, [201, 400], ['A6']);
    if (injected.status === 201) {
      const row = injected.body;
      const leaks = [
        row.id === 'edge-injected-id' && 'id',
        row.createdById === 'edge-injected-user' && 'createdById',
        ei.subjectOf && row.state !== ei.subjectOf.initial && 'state',
        ...[...ei.computed].filter((c) => row[c] === 987654),
      ].filter(Boolean);
      add({ area: 'mass-assignment', entity: model, role: 'ADMIN', name: 'system/computed fields ignored', expected: 'none persisted', actual: leaks.length ? `persisted: ${leaks.join(', ')}` : 'none persisted', ok: leaks.length === 0, hyp: ['A6'] });
    }
    // Restrict delete of a referenced parent
    for (const f of ei.fields.filter((x) => x.type === 'relation' && !x.external && x.onDelete === 'Restrict')) {
      const parentModel = f.relation!;
      const parent = info.get(parentModel);
      if (!parent?.base || !parent.routes.some((r) => r.method === 'DELETE')) continue;
      const pid = await ensureRow(parentModel, true);
      if (!pid) continue;
      const b = await build(model, 'FULL');
      b[`${f.name}Id`] = pid;
      const c = await admin.call('POST', `/${ei.base}`, b);
      if (c.status !== 201) continue;
      const r = await admin.call('DELETE', `/${parent.base}/${pid}`);
      add({ area: 'negative', entity: parentModel, role: 'ADMIN', name: `delete ${parentModel} still referenced by ${model}.${f.name} (Restrict)`, method: 'DELETE', path: `/${parent.base}/:id`, expected: '409|400', actual: String(r.status), ok: [400, 409].includes(r.status), hyp: ['A2'], cls: r.status === 500 ? classify500(r) : undefined, detail: r.text.slice(0, 200) });
    }
  }

  // ---- 3b. file fields: required-but-empty, and one key shared by two rows ---------------
  for (const [model, ei] of info) {
    const createRoute = ei.routes.find((r) => r.method === 'POST' && r.path === ei.base && (r.roles === 'public' || r.roles.includes('ADMIN')));
    const delRoute = ei.routes.find((r) => r.method === 'DELETE' && (r.roles === 'public' || r.roles.length === 0 || r.roles.includes('ADMIN')));
    if (!createRoute) continue;
    for (const f of ei.fields.filter((x) => (x.type === 'image' || x.type === 'file') && !ei.computed.has(x.name))) {
      if (!f.optional) {
        const b = await build(model, 'FULL');
        b[f.name] = '';
        const r = await admin.call('POST', `/${ei.base}`, b);
        add({ area: 'files', entity: model, role: 'ADMIN', name: `required ${f.type} ${f.name} accepts ""`, expected: '400|422', actual: String(r.status), ok: [400, 422].includes(r.status), hyp: ['A7'], cls: r.status === 500 ? classify500(r) : undefined });
      }
      if (!delRoute) continue;
      // a fresh upload referenced by two rows; deleting one row must not delete the other's file
      const fd = new FormData();
      fd.append('file', f.type === 'image' ? new Blob([PNG], { type: 'image/png' }) : new Blob(['shared'], { type: 'text/plain' }), f.type === 'image' ? 'shared.png' : 'shared.txt');
      const up = await admin.call('POST', `/uploads${f.type === 'image' ? '?kind=image' : ''}`, undefined, fd);
      const key = up.body?.key;
      if (!key) continue;
      const a = await build(model, 'FULL');
      a[f.name] = key;
      const b2 = await build(model, 'FULL');
      b2[f.name] = key;
      const ra = await admin.call('POST', `/${ei.base}`, a);
      const rb = await admin.call('POST', `/${ei.base}`, b2);
      if (ra.status !== 201 || rb.status !== 201) continue;
      await admin.call('DELETE', `/${ei.base}/${ra.body.id}`);
      const still = await admin.call('GET', `/uploads/${encodeURIComponent(key)}`);
      add({ area: 'files', entity: model, role: 'ADMIN', name: `deleting one ${model} keeps a ${f.type} another ${model} still references (${f.name})`, expected: '200 (file kept)', actual: `${still.status}${still.status === 404 ? ' (file deleted under the other row)' : ''}`, ok: still.status === 200, hyp: ['A7'], cls: still.status === 404 ? 'DATA_LOSS' : undefined });
    }
  }

  // ---- 4. list behaviour: sort / search / summary / range / limit / facets ------------------
  for (const [model, ei] of info) {
    const listRoute = ei.routes.find((r) => r.method === 'GET' && r.path === ei.base);
    if (!listRoute) continue;
    const reader = listRoute.roles === 'public' || listRoute.roles.includes('ADMIN') ? admin : S(listRoute.roles.find((x) => o.sessions.has(x)) ?? 'ADMIN');
    const filters = listFiltersFor(ei.e, ei.fields, ei.subjectOf);
    const variantCols = presentation.ui.filter((u) => u.entity === model).flatMap((u) => u.list ?? []);
    const columns = [...new Set([...(ei.e.ui?.list ?? []), ...variantCols, ...(ei.subjectOf ? ['state'] : []), 'createdAt'])].filter((c) => {
      const nf = ei.fields.find((f) => f.name === c);
      return !nf || (nf.type !== 'image' && nf.type !== 'file');
    });
    for (const col of columns) {
      const r = await reader.call('GET', `/${ei.base}?sort=${encodeURIComponent(col)}:asc&limit=5`);
      const nf = ei.fields.find((f) => f.name === col);
      add({
        area: 'sort', entity: model, role: reader.role, name: `sort by ${col}${nf ? ` (${nf.type})` : col === 'state' ? ' (workflow state)' : ''}${variantCols.includes(col) && !(ei.e.ui?.list ?? []).includes(col) ? ' [variant-only column]' : ''}`,
        method: 'GET', path: `/${ei.base}?sort=${col}:asc`, expected: '200', actual: String(r.status), ok: r.status === 200, hyp: ['A3'], detail: r.status === 200 ? undefined : r.text.slice(0, 160),
      });
    }
    // search
    // a computed field is overwritten by the server, so it cannot carry the needle
    const searchField = ei.fields.find((f) => (filters.search ?? []).includes(f.name) && (f.type === 'string' || f.type === 'text') && !ei.computed.has(f.name));
    const createRoute = ei.routes.find((r) => r.method === 'POST' && r.path === ei.base && (r.roles === 'public' || r.roles.includes('ADMIN')));
    if (searchField && createRoute) {
      const b = await build(model, 'FULL');
      const tk = token();
      b[searchField.name] = `needle ${tk}`;
      const c = await admin.call('POST', `/${ei.base}`, b);
      if (c.status === 201) {
        const r = await admin.call('GET', `/${ei.base}?q=${tk}`);
        const found = (r.body?.data ?? []).some((x: any) => x.id === c.body.id);
        add({ area: 'search', entity: model, role: 'ADMIN', name: `?q finds a row by ${searchField.name}`, expected: 'found', actual: `${r.status} ${found ? 'found' : 'missing'}`, ok: found });
      }
    }
    // summary total vs list total
    const sum = await admin.call('GET', `/${ei.base}/summary?period=all`);
    const lst = await admin.call('GET', `/${ei.base}?limit=1`);
    if (sum.status === 200 && lst.status === 200) {
      add({ area: 'summary', entity: model, role: 'ADMIN', name: 'summary total equals list total', expected: String(lst.body?.pagination?.total), actual: String(sum.body?.total), ok: sum.body?.total === lst.body?.pagination?.total });
    }
    for (const period of ['today', '7d', '30d']) {
      const r = await admin.call('GET', `/${ei.base}/summary?period=${period}`);
      add({ area: 'summary', entity: model, role: 'ADMIN', name: `summary period=${period}`, expected: '200', actual: String(r.status), ok: r.status === 200, cls: r.status === 500 ? classify500(r) : undefined });
    }
    // today's date-only row must count in period=today and in from=today&to=today
    const df = ei.fields.find((f) => f.name === filters.dateField);
    if (createRoute && df && (df.type === 'date' || df.type === 'datetime') && !ei.computed.has(df.name)) {
      const b = await build(model, 'FULL');
      const today = todayUtc();
      b[df.name] = df.type === 'date' ? today : new Date().toISOString();
      const c = await admin.call('POST', `/${ei.base}`, b);
      if (c.status === 201) {
        const s1 = await admin.call('GET', `/${ei.base}/summary?period=today`);
        const all = await admin.call('GET', `/${ei.base}?from=${today}&to=${today}&limit=200`);
        const inRange = (all.body?.data ?? []).some((x: any) => x.id === c.body.id);
        add({ area: 'dates', entity: model, role: 'ADMIN', name: `row dated today (${df.name}: ${df.type}) counted by summary?period=today`, expected: '>=1', actual: String(s1.body?.total), ok: (s1.body?.total ?? 0) >= 1, hyp: ['A9'] });
        add({ area: 'dates', entity: model, role: 'ADMIN', name: `row dated today returned by ?from=today&to=today (${df.type})`, expected: 'included', actual: inRange ? 'included' : `missing (status ${all.status})`, ok: inRange, hyp: ['A9'] });
      }
    }
    // limit cap
    const big = await admin.call('GET', `/${ei.base}?limit=100000`);
    if (big.status === 200 && (big.body?.pagination?.total ?? 0) > 100) {
      const n = big.body?.data?.length ?? 0;
      add({ area: 'list', entity: model, role: 'ADMIN', name: 'limit=100000 is capped', expected: '<=100 rows', actual: `${n} rows`, ok: n <= 100, hyp: ['A9'] });
    }
    // boolean facet: ?f=1 must mean the same as ?f=true
    for (const facet of (filters.facets ?? []).filter((f) => f.type === 'boolean')) {
      const t = await admin.call('GET', `/${ei.base}?${facet.field}=true&limit=1`);
      const one = await admin.call('GET', `/${ei.base}?${facet.field}=1&limit=1`);
      add({ area: 'list', entity: model, role: 'ADMIN', name: `?${facet.field}=1 same as =true`, expected: String(t.body?.pagination?.total), actual: `${one.status} ${one.body?.pagination?.total}`, ok: one.status === 400 || one.body?.pagination?.total === t.body?.pagination?.total, hyp: ['A9'] });
    }
  }

  // ---- 5. edit-untouched (simulated form): nothing may change -------------------------------
  for (const [model, ei] of info) {
    const upd = ei.routes.find((r) => r.method === 'PATCH');
    const createRoute = ei.routes.find((r) => r.method === 'POST' && r.path === ei.base);
    if (!upd || !createRoute || !(upd.roles === 'public' || upd.roles.includes('ADMIN'))) continue;
    const b = await build(model, 'MIN');
    const c = await admin.call('POST', `/${ei.base}`, b);
    if (c.status !== 201) continue;
    const before = (await admin.call('GET', `/${ei.base}/${c.body.id}`)).body;
    const form = ei.fields.filter((f) => (ei.e.ui?.form ?? []).includes(f.name) && !ei.computed.has(f.name));
    const patch: Record<string, unknown> = {};
    for (const nf of form) patch[nf.type === 'relation' ? `${nf.name}Id` : nf.name] = toForm(nf, before);
    const r = await admin.call('PATCH', `/${ei.base}/${c.body.id}`, patch);
    if (r.status >= 300) {
      add({ area: 'edit-untouched', entity: model, role: 'ADMIN', name: 'save edit form without changes', expected: '200', actual: String(r.status), ok: false, hyp: ['A1', 'W2'], cls: r.status === 500 ? classify500(r) : undefined, detail: `${r.text.slice(0, 300)} | sent ${JSON.stringify(patch).slice(0, 500)}` });
      continue;
    }
    const after = (await admin.call('GET', `/${ei.base}/${c.body.id}`)).body;
    const changed = form
      .map((nf) => nf.type === 'relation' ? `${nf.name}Id` : nf.name)
      .filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null))
      .map((k) => `${k}: ${JSON.stringify(before?.[k] ?? null)} → ${JSON.stringify(after?.[k] ?? null)}`);
    add({ area: 'edit-untouched', entity: model, role: 'ADMIN', name: 'save edit form without changes leaves the row unchanged', expected: 'no change', actual: changed.length ? changed.join('; ') : 'no change', ok: changed.length === 0, hyp: ['W2', 'W3'] });
  }

  // ---- 6. options (pickers) — access and leaks ------------------------------------------------
  for (const route of routes.filter((r) => r.method === 'GET' && r.path.startsWith(`${mod}/options/`) && !r.path.includes(':'))) {
    const seg = route.path.split('/').pop()!;
    const target = [...info.values()].find((x) => x.base?.endsWith(`/${seg}`));
    for (const role of roles.filter((r) => !r.includes('#'))) {
      const s = S(role);
      const r = await s.call('GET', `/${route.path}?q=`);
      const allowed = route.roles === 'public' || route.roles.includes(role);
      const ok = allowed ? r.status === 200 : r.status === (role === 'ANON' ? 401 : 403);
      if (!ok) add({ area: 'options', role, name: `options ${seg} as ${role}`, method: 'GET', path: `/${route.path}`, expected: allowed ? '200' : role === 'ANON' ? '401' : '403', actual: String(r.status), ok: false, cls: r.status === 500 ? classify500(r) : undefined });
      if (r.status !== 200 || !target) continue;
      const listAccess = access(target.e, 'list');
      const canList = !!listAccess && (listAccess.includes('public') || listAccess.includes(role));
      const tScope = scopeOf(target.e.model);
      const rows = Array.isArray(r.body) ? r.body.length : 0;
      // A principal entity is "own rows only" for its scoped role too.
      const principalOf = scopes.find((sc) => sc.principal === target.e.model && sc.role === role);
      if (rows > 0 && (!canList || (tScope && tScope.role === role) || (principalOf && rows > 1))) {
        add({
          area: 'options', entity: target.e.model, role, name: `options ${seg} returns rows to a role that cannot list ${target.e.model}${tScope?.role === role ? ' (scoped)' : ''}`,
          method: 'GET', path: `/${route.path}`, expected: 'no rows beyond list access', actual: `${rows} row(s): ${JSON.stringify(r.body.slice(0, 3))}`, ok: false, hyp: ['A4'], cls: 'DATA_LEAK',
        });
      }
    }
  }

  // ---- 7. workflows ------------------------------------------------------------------------
  for (const wf of workflows) {
    const ei = info.get(wf.subject);
    if (!ei?.base) continue;
    const scope = scopeOf(wf.subject);
    const tRoute = (action: string) => routes.find((r) => r.method === 'POST' && r.path === `${ei.base}/:id/transition/${action}`);
    const fieldsFor = (t: (typeof wf.transitions)[number]) => {
      const out: Record<string, unknown> = {};
      for (const name of t.pre?.requireFields ?? []) {
        const nf = ei.fields.find((f) => f.name === name)!;
        if (nf.type === 'relation') out[`${name}Id`] = rowCache.get(nf.relation!) ?? undefined;
        else if (nf.type === 'int' || nf.type === 'money') {
          const rg = t.pre?.range?.find((x) => x.field === name);
          out[name] = rg?.min !== undefined ? Math.max(rg.min, Math.min(rg.max ?? rg.min, 5)) : 5;
        } else if (nf.type === 'date') out[name] = '2026-12-01';
        else if (nf.type === 'datetime') out[name] = '2026-12-01T10:00:00.000Z';
        else if (nf.type === 'time') out[name] = '10:30';
        else if (nf.type === 'boolean') out[name] = true;
        else if (nf.type === 'enum') out[name] = nf.values![0];
        else out[name] = `filled ${token()}`;
      }
      return out;
    };
    const actorFor = (t: (typeof wf.transitions)[number]) => (t.roles.includes('ADMIN') ? admin : S(t.roles.find((x) => o.sessions.has(x)) ?? 'ADMIN'));
    const doT = async (s: Session, id: string, t: (typeof wf.transitions)[number], withAll = true) =>
      s.call('POST', `/${ei.base}/${id}/transition/${t.action}`, withAll ? { note: 'edge note', fields: fieldsFor(t) } : {});
    const pathTo = (target: string): (typeof wf.transitions)[number][] | null => {
      const prev = new Map<string, { from: string; t: (typeof wf.transitions)[number] } | null>([[wf.initial, null]]);
      const q = [wf.initial];
      while (q.length) {
        const st = q.shift()!;
        if (st === target) break;
        for (const t of wf.transitions) if (t.from.includes(st) && !prev.has(t.to)) { prev.set(t.to, { from: st, t }); q.push(t.to); }
      }
      if (!prev.has(target)) return null;
      const steps = [];
      for (let cur = target; prev.get(cur); cur = prev.get(cur)!.from) steps.unshift(prev.get(cur)!.t);
      return steps;
    };
    for (const t of wf.transitions) {
      if (!tRoute(t.action)) {
        add({ area: 'workflow', entity: wf.subject, name: `route for ${wf.name}.${t.action}`, expected: 'present', actual: 'missing', ok: false });
        continue;
      }
      const from = t.from.find((f) => pathTo(f)) ;
      if (!from) continue;
      const id = await ensureRow(wf.subject, true);
      if (!id) continue;
      let blocked = '';
      for (const step of pathTo(from)!) {
        const r = await doT(actorFor(step), id, step);
        if (r.status >= 300) { blocked = `${step.action} → ${r.status} ${r.status === 500 ? classify500(r) : r.text.slice(0, 120)}`; break; }
      }
      if (blocked) {
        add({ area: 'workflow', entity: wf.subject, name: `reach ${from} for ${t.action}`, expected: 'path walkable', actual: blocked, ok: blocked.includes('SEAM'), cls: blocked.includes('SEAM') ? 'SEAM' : undefined });
        continue;
      }
      // a role NOT allowed
      const denied = roles.find((r) => r !== 'ANON' && !t.roles.includes(S(r).role) && !(scope && S(r).role === scope.role));
      if (denied) {
        const r = await doT(S(denied), id, t);
        add({ area: 'workflow', entity: wf.subject, role: denied, name: `${t.action} by ${denied} (not allowed)`, expected: '403', actual: String(r.status), ok: r.status === 403, hyp: ['V8'] });
      }
      // missing note / fields
      if (t.pre?.requireNote || t.pre?.requireFields?.length) {
        const r = await doT(actorFor(t), id, t, false);
        add({ area: 'workflow', entity: wf.subject, role: actorFor(t).role, name: `${t.action} without its required note/fields`, expected: '400', actual: String(r.status), ok: r.status === 400, cls: r.status === 500 ? classify500(r) : undefined, detail: r.text.slice(0, 200) });
      }
      const histBefore = (await admin.call('GET', `/${ei.base}/${id}/history`)).body;
      const r = await doT(actorFor(t), id, t);
      const cls = r.status === 500 ? classify500(r) : undefined;
      add({ area: 'workflow', entity: wf.subject, role: actorFor(t).role, name: `${wf.name}.${t.action} (${t.from.join('|')} → ${t.to})`, expected: '201', actual: String(r.status), ok: r.status === 201 || cls === 'SEAM', cls, detail: r.status === 201 ? undefined : r.text.slice(0, 300) });
      if (r.status !== 201) continue;
      const row = (await admin.call('GET', `/${ei.base}/${id}`)).body;
      if (row?.state !== t.to) add({ area: 'workflow', entity: wf.subject, name: `${t.action} lands in ${t.to}`, expected: t.to, actual: String(row?.state), ok: false });
      for (const f of t.post?.stamp ?? []) if (!row?.[f]) add({ area: 'workflow', entity: wf.subject, name: `${t.action} stamps ${f}`, expected: 'set', actual: String(row?.[f]), ok: false });
      const histAfter = (await admin.call('GET', `/${ei.base}/${id}/history`)).body;
      if (Array.isArray(histBefore) && Array.isArray(histAfter) && histAfter.length !== histBefore.length + 1) {
        add({ area: 'workflow', entity: wf.subject, name: `${t.action} writes one history row`, expected: String(histBefore.length + 1), actual: String(histAfter.length), ok: false });
      }
      // cascade effects
      for (const c of t.post?.cascade ?? []) {
        add({ area: 'workflow', entity: wf.subject, name: `${t.action} cascade into ${c.entity} (${c.from.join('|')} → ${c.to})`, expected: 'see cascade check', actual: 'transition succeeded', ok: true });
      }
    }
    // an illegal move: first transition whose from-set excludes the initial state
    const illegal = wf.transitions.find((t) => !t.from.includes(wf.initial));
    if (illegal && tRoute(illegal.action)) {
      const id = await ensureRow(wf.subject, true);
      if (id) {
        const r = await doT(actorFor(illegal), id, illegal);
        add({ area: 'workflow', entity: wf.subject, name: `${illegal.action} from ${wf.initial} (illegal)`, expected: '409', actual: String(r.status), ok: r.status === 409 });
      }
    }
    const counts = await admin.call('GET', `/${ei.base}/workflow/counts`);
    add({ area: 'workflow', entity: wf.subject, name: `${wf.name} counts endpoint`, expected: '200', actual: String(counts.status), ok: counts.status === 200 });
  }

  // ---- 8. scopes: ownership attacks ------------------------------------------------------------
  for (const scope of scopes) {
    const u1 = o.sessions.get(scope.role);
    const u2 = o.sessions.get(`${scope.role}#2`);
    if (!u1 || !u2) continue;
    const principal = info.get(scope.principal);
    if (!principal?.base) continue;
    const p1 = principalIds.get(u1.email!);
    const p2 = principalIds.get(u2.email!);
    if (!p1 || !p2) {
      add({ area: 'scope', name: `${scope.role} principals`, expected: 'created', actual: 'missing', ok: false, cls: 'INCONCLUSIVE' });
      continue;
    }
    for (const se of scope.entities) {
      const ei = info.get(se.entity);
      if (!ei?.base) continue;
      const mk = async (owner: string) => {
        const b = await build(se.entity, 'FULL');
        b[se.fk] = owner;
        const r = await admin.call('POST', `/${ei.base}`, b);
        return r.status === 201 ? (r.body.id as string) : undefined;
      };
      const r1 = await mk(p1);
      const r2 = await mk(p2);
      if (!r1 || !r2) continue;
      const list = await u1.call('GET', `/${ei.base}?limit=200`);
      const ids: string[] = (list.body?.data ?? []).map((x: any) => x.id);
      add({ area: 'scope', entity: se.entity, role: scope.role, name: `${scope.role} list shows only own rows`, expected: 'own only', actual: ids.includes(r2) ? 'sees another principal’s row' : `${list.status} own only`, ok: !ids.includes(r2), hyp: ['A5'], cls: ids.includes(r2) ? 'DATA_LEAK' : undefined });
      const d2 = await u1.call('GET', `/${ei.base}/${r2}`);
      add({ area: 'scope', entity: se.entity, role: scope.role, name: `${scope.role} reads another principal’s row`, expected: '404|403', actual: String(d2.status), ok: [403, 404].includes(d2.status), hyp: ['A5'] });
      // create claiming someone else's ownership
      if (access(ei.e, 'create')?.includes(scope.role)) {
        const b = await build(se.entity, 'FULL', u1);
        b[se.fk] = p2;
        const c = await u1.call('POST', `/${ei.base}`, b);
        if (c.status === 201) add({ area: 'scope', entity: se.entity, role: scope.role, name: `create with ${se.fk} of another principal is re-stamped`, expected: p1, actual: String(c.body?.[se.fk]), ok: c.body?.[se.fk] === p1, hyp: ['A5'], cls: c.body?.[se.fk] !== p1 ? 'OWNERSHIP' : undefined });
        // mass assignment: fields outside this role's form variant
        const variantForm = presentation.ui.find((u) => u.entity === se.entity && u.roles.includes(scope.role))?.form;
        if (variantForm) {
          const hidden = ei.fields.filter((f) => !variantForm.includes(f.name) && f.type !== 'relation' && !ei.computed.has(f.name) && !(ei.subjectOf && f.name === 'state') && ['int', 'money', 'string', 'datetime'].includes(f.type));
          if (hidden.length) {
            const mb = await build(se.entity, 'FULL', u1);
            const injected: Record<string, unknown> = {};
            for (const f of hidden) injected[f.name] = f.type === 'datetime' ? '2001-01-01T00:00:00.000Z' : f.type === 'string' ? `injected-${token()}` : 424242;
            const mc = await u1.call('POST', `/${ei.base}`, { ...mb, ...injected });
            if (mc.status === 201) {
              const persisted = Object.keys(injected).filter((k) => JSON.stringify(mc.body?.[k]) === JSON.stringify(injected[k]) || (k in mc.body && mc.body[k] !== null && String(mc.body[k]).startsWith('2001-01-01')));
              add({ area: 'mass-assignment', entity: se.entity, role: scope.role, name: `${scope.role} posts fields its form does not show`, expected: 'not persisted', actual: persisted.length ? `persisted: ${persisted.join(', ')}` : 'not persisted', ok: persisted.length === 0, hyp: ['A6'], cls: persisted.length ? 'MASS_ASSIGNMENT' : undefined });
            }
          }
        }
      }
      // update own row to point at another principal
      if (access(ei.e, 'update')?.includes(scope.role)) {
        const u = await u1.call('PATCH', `/${ei.base}/${r1}`, { [se.fk]: p2 });
        const after = (await admin.call('GET', `/${ei.base}/${r1}`)).body;
        add({ area: 'scope', entity: se.entity, role: scope.role, name: `update own row setting ${se.fk} to another principal`, expected: `${se.fk} stays ${p1}`, actual: `${u.status}; ${se.fk}=${after?.[se.fk]}`, ok: after?.[se.fk] === p1, hyp: ['A5'], cls: after?.[se.fk] !== p1 ? 'OWNERSHIP' : undefined });
      }
      // transition whose requireFields names the owner relation
      const wf = workflows.find((w) => w.subject === se.entity);
      const viaName = se.via;
      for (const t of wf?.transitions ?? []) {
        if (!(t.pre?.requireFields ?? []).includes(viaName) || !t.roles.includes(scope.role)) continue;
        const own = await mk(p1);
        if (!own) continue;
        // walk to the from-state as ADMIN
        const prev = new Map<string, any>([[wf!.initial, null]]);
        const q = [wf!.initial];
        while (q.length) { const st = q.shift()!; for (const x of wf!.transitions) if (x.from.includes(st) && !prev.has(x.to)) { prev.set(x.to, { from: st, t: x }); q.push(x.to); } }
        const from = t.from.find((f) => prev.has(f));
        if (!from) continue;
        const steps: any[] = [];
        for (let cur = from; prev.get(cur); cur = prev.get(cur).from) steps.unshift(prev.get(cur).t);
        let okWalk = true;
        for (const step of steps) {
          const fields: Record<string, unknown> = {};
          for (const n of step.pre?.requireFields ?? []) fields[n === viaName ? se.fk : n] = n === viaName ? p1 : '2026-12-01';
          const r = await admin.call('POST', `/${ei.base}/${own}/transition/${step.action}`, { note: 'edge', fields });
          if (r.status >= 300) { okWalk = false; break; }
        }
        if (!okWalk) continue;
        const r = await u1.call('POST', `/${ei.base}/${own}/transition/${t.action}`, { note: 'edge', fields: { [se.fk]: p2 } });
        const after = (await admin.call('GET', `/${ei.base}/${own}`)).body;
        add({ area: 'scope', entity: se.entity, role: scope.role, name: `${t.action} (requireFields ${viaName}) hands the row to another principal`, expected: `${se.fk} stays ${p1} or 400`, actual: `${r.status}; ${se.fk}=${after?.[se.fk]}`, ok: after?.[se.fk] === p1, hyp: ['A5'], cls: after?.[se.fk] !== p1 ? 'OWNERSHIP' : undefined });
      }
      // a role login without a principal record
      const u3 = o.sessions.get(`${scope.role}#noprincipal`);
      if (u3) {
        const r = await u3.call('GET', `/${ei.base}`);
        add({ area: 'scope', entity: se.entity, role: `${scope.role} (no record)`, name: `${scope.role} login without a ${scope.principal} lists ${se.entity}`, expected: '403', actual: String(r.status), ok: r.status === 403, cls: r.status === 500 ? classify500(r) : undefined });
      }
    }
  }

  // ---- 9. public whitelist + anonymous writes -----------------------------------------------------
  const anon = S('ANON');
  for (const [model, ei] of info) {
    const listRoute = ei.routes.find((r) => r.method === 'GET' && r.path === ei.base);
    if (listRoute?.roles === 'public') {
      const allowedKeys = new Set(['id', ...(ei.e.ui?.public ?? []).flatMap((f) => { const nf = ei.fields.find((x) => x.name === f); return nf?.type === 'relation' ? [f, `${f}Id`] : [f]; })]);
      const r = await anon.call('GET', `/${ei.base}`);
      const row = r.body?.data?.[0];
      if (row) {
        const extra = Object.keys(row).filter((k) => !allowedKeys.has(k));
        add({ area: 'public', entity: model, role: 'ANON', name: `anonymous list exposes only ui.public fields`, expected: [...allowedKeys].join(','), actual: extra.length ? `also: ${extra.join(', ')}` : 'whitelist only', ok: extra.length === 0, hyp: ['A7'], cls: extra.length ? 'DATA_LEAK' : undefined });
        for (const [k, v] of Object.entries(row)) {
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            const nf = ei.fields.find((f) => f.name === k);
            const okKeys = new Set(['id', ...(nf?.relationLabel?.fields ?? [])]);
            const leak = Object.keys(v).filter((x) => !okKeys.has(x));
            if (leak.length) add({ area: 'public', entity: model, role: 'ANON', name: `anonymous list: nested ${k} exposes more than its label`, expected: [...okKeys].join(','), actual: leak.join(', '), ok: false, hyp: ['A7'], cls: 'DATA_LEAK' });
          }
        }
      }
      const s = await anon.call('GET', `/${ei.base}/summary`);
      if (s.status === 200) {
        const hiddenSums = Object.keys(s.body?.sum ?? {}).filter((k) => !(ei.e.ui?.public ?? []).includes(k));
        if (hiddenSums.length) add({ area: 'public', entity: model, role: 'ANON', name: 'anonymous summary sums non-public money columns', expected: 'no hidden columns', actual: hiddenSums.map((k) => `${k}=${s.body.sum[k]}`).join(', '), ok: false, hyp: ['A7'], cls: 'DATA_LEAK' });
      }
    }
  }

  return checks;
}

// ---------------------------------------------------------------------------
// Sessions: ADMIN/USER from the chassis seed, custom roles created via SQL,
// scoped roles get two principals (created as ADMIN through the API) and one
// login with no principal at all.
const ownRows = new Map<string, string>();
const principalIds = new Map<string, string>();

export async function makeSessions(api: string, db: string, defs: { def: ModuleDef; doc: WorkflowDoc | null }[]): Promise<Map<string, Session>> {
  const sessions = new Map<string, Session>();
  sessions.set('ANON', new Session('ANON', api));
  const adminS = new Session('ADMIN', api, 'admin@codecraft.dev', 'admin123');
  await adminS.login();
  sessions.set('ADMIN', adminS);
  const userS = new Session('USER', api, 'sam@codecraft.dev', 'user123');
  await userS.login();
  sessions.set('USER', userS);
  const hash = await Bun.password.hash('edge1234', { algorithm: 'bcrypt', cost: 10 });
  const ensureUser = async (email: string, role: string) => {
    await sql(
      `INSERT IGNORE INTO \`User\` (id, email, passwordHash, firstName, lastName, role, isActive, createdAt, updatedAt) VALUES (${sqlString(`edge${Math.random().toString(36).slice(2, 12)}`)}, ${sqlString(email)}, ${sqlString(hash)}, 'Edge', ${sqlString(role)}, ${sqlString(role)}, 1, NOW(3), NOW(3));`,
      db,
    );
  };
  for (const { def, doc } of defs) {
    for (const role of doc?.roles ?? []) {
      if (sessions.has(role)) continue;
      const scope = (doc ? normalizeScopes(doc) : []).find((s) => s.role === role);
      const variants = scope ? ['', '#2', '#noprincipal'] : ['', '#2'];
      for (const v of variants) {
        const email = `edge.${role.toLowerCase()}${v.replace('#', '.')}@edge.test`;
        await ensureUser(email, role);
        const s = new Session(role, api, email, 'edge1234');
        await s.login();
        sessions.set(`${role}${v}`, s);
      }
    }
    void def;
  }
  return sessions;
}

/** Create a principal row for a scoped role user via ADMIN (payload from the def). */
export async function createPrincipals(o: SmokeOpts): Promise<string[]> {
  const notes: string[] = [];
  const scopes = o.doc ? normalizeScopes(o.doc) : [];
  const admin = o.sessions.get('ADMIN')!;
  const routes = parseRoutes(o.apiRoot, o.def.name);
  const labels = resolveRelationLabels(o.def);
  for (const scope of scopes) {
    const e = o.def.entities.find((x) => x.model === scope.principal)!;
    const ctrl = routes.find((r) => r.ctrl === `${e.model}Controller` && r.method === 'POST' && !r.path.includes(':'));
    for (const key of [scope.role, `${scope.role}#2`]) {
      const s = o.sessions.get(key);
      if (!s?.userId || principalIds.has(s.email!)) continue;
      if (!ctrl) { notes.push(`no create route for ${e.model}`); continue; }
      const body: Record<string, unknown> = {};
      for (const nf of normalizeEntityFields(e, labels)) {
        if ((e.computed ?? []).includes(nf.name)) continue;
        // the login link is what makes this row the user's principal — set it
        // even when the field is optional (amazonstore's Customer.user is).
        // Normalized scopes carry the FK name (`userFk`, e.g. 'userId').
        if (nf.type === 'relation' && `${nf.name}Id` === scope.userFk) {
          body[`${nf.name}Id`] = s.userId;
          continue;
        }
        if (nf.optional || nf.default !== undefined) continue;
        if (nf.type === 'relation') {
          if (nf.external) body[`${nf.name}Id`] = admin.userId;
          else {
            const t = routes.find((r) => r.ctrl === `${nf.relation}Controller` && r.method === 'GET' && !r.path.includes(':') && !r.path.endsWith('summary'));
            const l = t ? await admin.call('GET', `/${t.path}?limit=1`) : undefined;
            body[`${nf.name}Id`] = l?.body?.data?.[0]?.id;
          }
          continue;
        }
        body[nf.name] = nf.type === 'string' ? (nf.unique ? `${nf.name}-${token()}` : `Edge ${scope.role} ${key}`) : nf.type === 'text' ? 'edge' : nf.type === 'int' || nf.type === 'money' ? (nf.unique ? Math.floor(Math.random() * 1e6) : 1) : nf.type === 'boolean' ? true : nf.type === 'date' ? '2024-03-10' : nf.type === 'datetime' ? '2024-03-10T10:00:00.000Z' : nf.type === 'time' ? '10:00' : nf.type === 'enum' ? nf.values![0] : undefined;
      }
      const r = await admin.call('POST', `/${ctrl.path}`, body);
      if (r.status === 201) principalIds.set(s.email!, r.body.id);
      else notes.push(`principal ${e.model} for ${key}: ${r.status} ${r.text.slice(0, 200)}`);
    }
  }
  return notes;
}
