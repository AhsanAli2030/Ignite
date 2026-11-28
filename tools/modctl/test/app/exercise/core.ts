/**
 * Shared pieces of the interaction tester (`exercise/index.ts`): the running app, a signed-in browser context per account,
 * a page that records what went wrong while it was open, and the two outputs: findings.jsonl (what is wrong) and
 * ledger.jsonl (every target: pass, fail or untested with the reason). An automated finding is a CANDIDATE until
 * reproduced by hand.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadApp, rolesOf, type AppModel } from '../../../src/app/model';
import { CONSOLE_NOISE } from '../page-text';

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

export interface Req { method: string; path: string; status: number; body?: string; sent?: string }
/** A new page that records console errors, exceptions and API answers while it lives. */
export async function watched(c: Ctx, ctx: any) {
  const p = await ctx.newPage();
  const errors: string[] = [];
  const reqs: Req[] = [];
  let activity = 0;
  p.on('request', () => activity++);
  p.on('console', (m: any) => { if (m.type() === 'error' && !CONSOLE_NOISE.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); });
  p.on('pageerror', (e: Error) => errors.push(`exception: ${e.message.slice(0, 300)}`));
  p.on('response', async (r: any) => {
    const u: string = r.url();
    if (!u.startsWith(c.api)) return;
    const q: Req = { method: r.request().method(), path: u.slice(c.api.length).split('?')[0], status: r.status(), sent: r.request().postData()?.slice(0, 500) };
    reqs.push(q);
    if (q.status >= 400) q.body = (await r.text().catch(() => '')).slice(0, 400);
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
