/**
 * Shared pieces of the interaction tester (`exercise/index.ts`): the running app, a signed-in browser context per account,
 * a page that records what went wrong while it was open, and the two outputs: findings.jsonl (what is wrong) and
 * ledger.jsonl (every target: pass, fail or untested with the reason). An automated finding is a CANDIDATE until
 * reproduced by hand.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadApp, rolesOf, type AppModel } from '../../../src/app/model';
import { CONSOLE_NOISE, watchAssets } from '../page-text';

export const ROOT = resolve(import.meta.dir, '../../../../..');
export const PLAYWRIGHT = process.env.EDGE_PLAYWRIGHT ?? join(ROOT, 'studio/builder/node_modules/playwright-core/index.mjs');
export const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export type Severity = 'critical' | 'major' | 'minor' | 'cosmetic';
export interface Finding {
  pass: string; role: string; page: string; target: string; severity: Severity; category: string; what: string; steps: string; shot?: string;
}
export interface Account { label: string; email?: string; password?: string; role?: string }

export const args = process.argv.slice(2);
export const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);

export function setup(app: string) {
  const loaded = loadApp(app);
  if (!loaded.model) { console.error(loaded.diagnostics.format()); process.exit(1); }
  const model: AppModel = loaded.model;
  const fe = model.frontend;
  const web = flag('web') ?? `http://localhost:${model.webPort}`;
  const api = `${flag('api') ?? `http://localhost:${model.apiPort}`}/apis/v1`;
  const out = resolve(flag('out') ?? join(ROOT, 'studio-data/exercise', app));
  mkdirSync(join(out, 'shots'), { recursive: true });
  // the manifest's demo accounts, or one seeded person per role
  const seed = join(ROOT, 'specs', app, 'seed', 'users.json');
  const seeded: any[] = existsSync(seed) ? JSON.parse(readFileSync(seed, 'utf8')).users : [];
  const perRole = seeded.filter((u, i) => seeded.findIndex((v) => v.role === u.role) === i);
  const demo = fe.auth.demoAccounts ?? [];
  const accounts: Account[] = [
    { label: 'anonymous' },
    ...(demo.length ? demo.map((a) => ({ label: a.label, email: a.email, password: a.password })) : perRole.map((u) => ({ label: u.role, email: u.email, password: u.password }))),
  ];
  return { app, model, fe, web, api, out, accounts };
}
export type Ctx = ReturnType<typeof setup>;
export type Page_ = Ctx['fe']['pages'][number];

export function allowed(c: Ctx, page: Page_, role: string | undefined): boolean {
  const s = rolesOf(c.model, c.fe.surfaces[page.surface].access);
  if (s.length && (!role || !s.includes(role))) return false;
  const p = rolesOf(c.model, page.roles);
  return !p.length || (!!role && p.includes(role));
}

let seq = 0;
const seen = new Set<string>();
export function finding(c: Ctx, f: Finding) {
  const key = `${f.pass}|${f.role}|${f.page}|${f.target}|${f.what.replace(/\d+/g, '#').slice(0, 120)}`;
  if (seen.has(key)) return;
  seen.add(key);
  appendFileSync(join(c.out, 'findings.jsonl'), `${JSON.stringify({ app: c.app, ...f })}\n`);
  console.log(`  ✗ [${f.severity}] ${f.pass} ${f.role} ${f.page} ${f.target}: ${f.what.slice(0, 200)}`);
}
export function ledger(c: Ctx, kind: string, role: string, page: string, target: string, status: 'pass' | 'fail' | 'untested', reason = '') {
  appendFileSync(join(c.out, 'ledger.jsonl'), `${JSON.stringify({ app: c.app, kind, role, page, target, status, reason })}\n`);
}
export async function snap(c: Ctx, p: any, name: string): Promise<string> {
  const file = join('shots', `${String(++seq).padStart(4, '0')}-${name.replace(/[^a-z0-9]+/gi, '_').slice(0, 80)}.png`);
  await p.screenshot({ path: join(c.out, file) }).catch(() => undefined);
  return file;
}

/** The API through a page's own fetch, so cookies behave as for a person. */
export const call = (helper: any, method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> =>
  helper.evaluate(async ([m, u, b]: [string, string, unknown]) => {
    const r = await fetch(u, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined });
    let j: any = null;
    try { j = await r.json(); } catch { /* empty */ }
    return { status: r.status, body: j };
  }, [method, url, body]);

export async function context(c: Ctx, browser: any, acct: Account, opts: { width?: number; dark?: boolean } = {}) {
  const width = opts.width ?? 1360;
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, ...(width < 500 ? { isMobile: true, hasTouch: true } : {}), colorScheme: opts.dark ? 'dark' : 'light', timezoneId: (c.model as any).timezone ?? flag('tz') ?? 'Europe/London' });
  const helper = await ctx.newPage();
  await helper.goto(`${c.web}${c.fe.pages.find((p) => p.id === c.fe.auth.signInPage)?.path ?? '/'}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  if (acct.email) {
    const r = await call(helper, 'POST', `${c.api}/auth/login`, { email: acct.email, password: acct.password });
    if (r.status >= 300) {
      finding(c, { pass: 'auth', role: acct.label, page: '(sign in)', target: acct.email, severity: 'critical', category: 'auth', what: `demo account cannot sign in (${r.status})`, steps: 'sign in with the demo account' });
      await ctx.close();
      return null;
    }
    acct.role = (await call(helper, 'GET', `${c.api}/auth/me`)).body?.user?.roles?.[0];
    // in a workspace app the role that opens the app's pages is the person's role in their workspace
    if ((c.model as any).tenancy) {
      const ws = await call(helper, 'GET', `${c.api}/workspaces/current`).catch(() => ({ status: 0, body: null }));
      if (ws.status < 300 && ws.body?.role) acct.role = ws.body.role;
    }
  }
  return { ctx, helper };
}

export async function settle(p: any): Promise<boolean> {
  await p.waitForLoadState('load', { timeout: 90_000 }).catch(() => undefined);
  await p.waitForTimeout(500);
  const end = Date.now() + 12_000;
  let quiet = 0;
  while (Date.now() < end) {
    quiet = (await p.locator('.animate-spin:visible, [data-slot="skeleton"]:visible, .animate-pulse.rounded-xl:visible, .animate-pulse.rounded-md:visible').count().catch(() => 0)) === 0 ? quiet + 1 : 0;
    if (quiet >= 3) return true;
    await p.waitForTimeout(250);
  }
  return false;
}

export interface Req { method: string; path: string; status: number; body?: string; sent?: string; resp?: any }
/** A new page that records console errors, exceptions and API answers while it lives. */
export async function watched(c: Ctx, ctx: any) {
  const p = await ctx.newPage();
  const errors: string[] = [];
  const reqs: Req[] = [];
  let activity = 0;
  p.on('request', () => activity++);
  p.on('console', (m: any) => { if (m.type() === 'error' && !CONSOLE_NOISE.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); });
  p.on('pageerror', (e: Error) => errors.push(`exception: ${e.message.slice(0, 300)}`));
  watchAssets(p, c.web, c.api, (what) => errors.push(`asset: ${what}`));
  p.on('response', async (r: any) => {
    const u: string = r.url();
    if (!u.startsWith(c.api)) return;
    const q: Req = { method: r.request().method(), path: u.slice(c.api.length).split('?')[0], status: r.status(), sent: r.request().postData()?.slice(0, 500) };
    reqs.push(q);
    if (q.status >= 400) q.body = (await r.text().catch(() => '')).slice(0, 400);
    else if (q.method !== 'GET' && q.method !== 'OPTIONS') { try { q.resp = JSON.parse(await r.text()); } catch { /* not JSON */ } }
  });
  return { p, errors, reqs, activity: () => activity };
}

/** Fill `[param]` segments from a real record the account can read. */
export async function resolveUrl(c: Ctx, helper: any, page: Page_): Promise<string | undefined> {
  let path = page.path;
  for (const m of page.path.matchAll(/\[(\w+)\]/g)) {
    const bind = Object.values(page.load ?? {}).find((l: any) => l.by && Object.values(l.by).includes(`$param.${m[1]}`)) as any;
    if (!bind?.entity) return undefined;
    const key = Object.entries(bind.by).find(([, v]) => v === `$param.${m[1]}`)![0];
    const e = c.model.entity.get(bind.entity)!;
    const base = bind.source === 'public' ? `${c.api}/${c.model.name}/shop/${e.path}` : `${c.api}/${c.model.name}/${e.path}`;
    const r = await call(helper, 'GET', `${base}?limit=1`);
    const row = r.body?.data?.[0];
    if (row?.[key] == null) return undefined;
    path = path.replace(`[${m[1]}]`, encodeURIComponent(String(row[key])));
  }
  return `${c.web}${path}`;
}

/* ───────── read-back: is what was sent what was saved? ───────── */

const SKIP_KEY = /password|confirm|token|captcha|secret|^_|honeypot|website_url/i;
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Compare one sent value with what the server keeps: '' when they agree, otherwise why not. */
export function differs(sent: unknown, stored: unknown): string {
  if (sent === undefined || stored === undefined) return '';
  if (sent === null || sent === '') return stored === null || stored === '' || stored === undefined ? '' : `sent empty, kept ${JSON.stringify(stored).slice(0, 60)}`;
  if (typeof sent === 'object' && !Array.isArray(sent)) return ''; // nested writes are checked by their own record
  if (Array.isArray(sent)) {
    if (!Array.isArray(stored)) return '';
    const flat = (a: unknown[]) => JSON.stringify(a.map((x: any) => (x && typeof x === 'object' ? x.id ?? x.value ?? JSON.stringify(x) : x)).map(String).sort());
    if (sent.some((x) => x && typeof x === 'object')) return '';
    return flat(sent) === flat(stored as unknown[]) ? '' : `sent ${JSON.stringify(sent).slice(0, 80)}, kept ${JSON.stringify(stored).slice(0, 80)}`;
  }
  if (stored && typeof stored === 'object') { const id = (stored as any).id ?? (stored as any).value; return id === undefined || String(id) === String(sent) ? '' : `sent ${sent}, kept ${id}`; }
  if (typeof sent === 'string' && DATE.test(sent) && typeof stored === 'string' && DATE.test(stored)) {
    if (sent.length === 10) return stored.slice(0, 10) === sent ? '' : `sent the day ${sent}, kept ${stored} (a different day)`;
    const a = Date.parse(/Z|[+-]\d{2}:?\d{2}$/.test(sent) ? sent : `${sent}Z`), b = Date.parse(stored);
    // a local time without a zone is read in the business's zone: only the minute must survive
    return Math.abs(a - b) < 60_000 || Math.abs(Date.parse(sent) - b) < 60_000 || (Math.abs(a - b) % 3_600_000 < 60_000 && Math.abs(a - b) <= 14 * 3_600_000) ? '' : `sent ${sent}, kept ${stored}`;
  }
  const n1 = Number(sent), n2 = Number(stored);
  if (typeof sent !== 'boolean' && sent !== '' && stored !== '' && !Number.isNaN(n1) && !Number.isNaN(n2) && (typeof sent === 'number' || typeof stored === 'number' || /^-?\d+(\.\d+)?$/.test(String(sent)))) return Math.abs(n1 - n2) < 1e-6 || Math.abs(n1 * 100 - n2) < 1e-6 || Math.abs(n1 - n2 * 100) < 1e-6 ? '' : `sent ${sent}, kept ${stored}`;
  if (typeof sent === 'boolean' || typeof stored === 'boolean') return String(sent) === String(stored) ? '' : `sent ${sent}, kept ${stored}`;
  const t1 = String(sent).trim().replace(/\s+/g, ' '), t2 = String(stored).trim().replace(/\s+/g, ' ');
  if (t1 === t2) return '';
  // rich text and sanitised text keep the words: strip tags and compare the words
  const words = (x: string) => x.replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' ').replace(/\s+/g, ' ').trim();
  return words(t1) === words(t2) || words(t2).includes(words(t1)) ? '' : `sent "${t1.slice(0, 60)}", kept "${t2.slice(0, 60)}"`;
}

/** The record URL for a write path: the entity base it starts with plus the id (from the path or the answer). */
export function recordUrl(c: Ctx, path: string, resp: any): string | undefined {
  const bases = [...c.model.entity.values()].map((e: any) => `/${c.model.name}/${e.path}`).sort((a, b) => b.length - a.length);
  const base = bases.find((b) => path === b || path.startsWith(`${b}/`));
  if (!base) return undefined;
  const rest = path.slice(base.length).split('/').filter(Boolean);
  const id = rest[0] && !['actions', 'transition', 'move', 'options', 'bulk', 'import'].includes(rest[0]) ? rest[0] : resp?.id ?? resp?.data?.id;
  return id == null ? undefined : `${c.api}${base}/${id}`;
}

export interface Readback { checked: number; wrong: string[]; unread: string[] }
/** For every successful write: read the record back and compare each sent field (and the answer's state) with what is kept. */
export async function readBack(c: Ctx, helper: any, reqs: Req[]): Promise<Readback> {
  const out: Readback = { checked: 0, wrong: [], unread: [] };
  // several saves of one record in a row (a colour picked three times): only the last one is what must be kept
  const lastFor = new Map<string, Req>();
  for (const r of reqs) {
    if (r.method === 'GET' || r.method === 'OPTIONS' || r.method === 'DELETE' || r.status >= 300 || r.path.startsWith('/auth/')) continue;
    const url = recordUrl(c, r.path, r.resp);
    if (url) lastFor.set(url, r);
  }
  for (const r of lastFor.values()) {
    const url = recordUrl(c, r.path, r.resp)!;
    const got = await call(helper, 'GET', url).catch(() => ({ status: 0, body: null }));
    if (got.status >= 300 || !got.body) { out.unread.push(`${r.method} ${r.path}: reading it back answers ${got.status}`); continue; }
    const kept = got.body.data && !Array.isArray(got.body.data) && got.body.data.id ? got.body.data : got.body;
    out.checked++;
    let sent: any = null;
    try { sent = r.sent ? JSON.parse(r.sent) : null; } catch { /* a form post or cut off at 500 characters */ }
    const fields: [string, unknown][] = sent && typeof sent === 'object' && !Array.isArray(sent) ? Object.entries(sent) : [];
    for (const [k, v] of fields) {
      if (SKIP_KEY.test(k)) continue;
      const stored = k in kept ? kept[k] : k.endsWith('Id') && kept[k.slice(0, -2)] && typeof kept[k.slice(0, -2)] === 'object' ? kept[k.slice(0, -2)].id : undefined;
      const d = differs(v, stored);
      if (d) out.wrong.push(`${r.method} ${r.path} field "${k}": ${d}`);
    }
    // the answer said the record is now in a state: is it kept?
    if (r.resp && typeof r.resp === 'object' && r.resp.state && kept.state && r.resp.state !== kept.state) out.wrong.push(`${r.method} ${r.path}: answered state ${r.resp.state}, kept ${kept.state}`);
  }
  return out;
}
