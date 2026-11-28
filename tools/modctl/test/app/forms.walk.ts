/**
 * Forms walk — every form and wizard that makes something, filled in and sent through the real screens, as each demo
 * account that may open its page, against the RUNNING app. What the crawl can't see: a page that loads but can't be used
 * (a booking stuck on its first step, a button that does nothing, a save the server refuses).
 *
 *   bun test/app/forms.walk.ts <app> [--web=URL] [--api=URL] [--only=page-id,…] [--out=file.json] [--headed] [--dry] [--login=email:password …]
 *
 * `--dry`: nothing is saved. A form's request is stopped on its way to the server and the form counts as walked once it
 * gets there (Studio's check after a build, on the person's own demo data); the server's own refusals are then not seen.
 *
 * A form counts as walked when sending it reaches the API with a 2xx (or the page moves on). It fails when it has no
 * way forward (no submit button), when pressing it does nothing three times running, or when the server answers 5xx.
 * A 4xx with a message is a warning: the walk's made-up answers (a name, a date tomorrow, the first choice of every
 * list) may not satisfy the business's rules. Pages that need a record id (edit forms) are left out: the walk only makes.
 * The walk makes real records in the app's database: run it against a throwaway copy or a demo.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadApp, rolesOf, type AppModel } from '../../src/app/model';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const args = process.argv.slice(2);
const app = args.find((a) => !a.startsWith('--'));
if (!app) {
  console.error('usage: bun test/app/forms.walk.ts <app> [--web=URL] [--api=URL] [--only=ids] [--out=file.json]');
  process.exit(2);
}
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const loaded = loadApp(app);
if (!loaded.model) {
  console.error(loaded.diagnostics.format());
  process.exit(1);
}
const model: AppModel = loaded.model;
const fe = model.frontend;
const WEB = flag('web') ?? `http://localhost:${model.webPort}`;
const API = `${flag('api') ?? `http://localhost:${model.apiPort}`}/apis/v1`;
const ONLY = flag('only')?.split(',');
const OUT = flag('out');
const DRY = args.includes('--dry');

type Result = { who: string; page: string; form: number; kind: string; ok: boolean; level: 'ok' | 'warn' | 'error'; steps: number; what: string };
const results: Result[] = [];
/** --dry: the requests stopped on their way to the server */
const dryHits: { url: string; at: number }[] = [];

function allowed(page: (typeof fe.pages)[number], role: string | undefined): boolean {
  const surface = fe.surfaces[page.surface];
  const surfaceRoles = rolesOf(model, surface.access);
  if (surfaceRoles.length && (!role || !surfaceRoles.includes(role))) return false;
  const pageRoles = rolesOf(model, page.roles);
  return !pageRoles.length || (!!role && pageRoles.includes(role));
}

/**
 * Who walks: the manifest's demo accounts, else the spec's seeded users (seed/users.json, as Studio writes them), one per
 * role (the first of each), plus any `--login=email:password`.
 */
function accounts(): { label: string; email: string; password: string }[] {
  const extra = args.filter((a) => a.startsWith('--login=')).map((a) => { const [email, password] = a.slice(8).split(':'); return { label: email, email, password }; });
  const demo = (fe.auth.demoAccounts ?? []).map((a) => ({ label: a.label, email: a.email, password: a.password }));
  if (demo.length) return [...demo, ...extra];
  const file = join(import.meta.dir, '..', '..', '..', '..', 'specs', app!, 'seed', 'users.json');
  let users: { email: string; password: string; role?: string; roles?: string[] }[] = [];
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    users = Array.isArray(raw) ? raw : (raw.users ?? []);
  } catch { /* none */ }
  const seen = new Set<string>();
  const one = users.filter((u) => { const r = u.role ?? u.roles?.[0] ?? ''; if (seen.has(r)) return false; seen.add(r); return true; });
  return [...one.map((u) => ({ label: u.role ?? u.email, email: u.email, password: u.password })), ...extra];
}

/** The roots of what makes something on a page: a record's form or wizard, an action's form or wizard, the kit's form block. */
const ROOTS = ':is(form, div)[data-cc-create], :is(form, div)[data-cc-action], form[data-form-layout]';

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: !args.includes('--headed') });
  try {
    for (const acct of accounts()) await walkAs(browser, acct);
  } finally {
    await browser.close();
  }
  const bad = results.filter((r) => r.level === 'error');
  const warn = results.filter((r) => r.level === 'warn');
  for (const r of results) console.log(`${r.level === 'ok' ? '✓' : r.level === 'warn' ? '!' : '✗'} ${r.who.padEnd(30)} ${r.page}#${r.form} (${r.kind}, ${r.steps} step${r.steps === 1 ? '' : 's'}) ${r.what}`);
  console.log(`\n${results.length} forms walked: ${results.length - bad.length - warn.length} sent, ${warn.length} refused by the server, ${bad.length} broken`);
  if (OUT) {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify({ app, walked: results.length, sent: results.length - bad.length - warn.length, refused: warn.length, broken: bad.length, results }, null, 2)}\n`);
  }
  process.exit(bad.length ? 1 : 0);
}

async function walkAs(browser: any, acct: { label: string; email: string; password: string }) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, timezoneId: 'America/New_York' });
  const page = await ctx.newPage();
  if (DRY) {
    await page.route('**/apis/v1/**', (route: any) => {
      const r = route.request();
      if (['POST', 'PATCH', 'PUT'].includes(r.method()) && !r.url().includes('/auth/')) {
        dryHits.push({ url: r.url(), at: Date.now() });
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
  }
  await page.goto(`${WEB}${fe.pages.find((p) => p.id === fe.auth.signInPage)?.path ?? '/'}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const call = (method: string, url: string, body?: unknown) =>
    page.evaluate(
      async ([m, u, b]: [string, string, unknown]) => {
        const r = await fetch(u, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined });
        let j: any = null;
        try { j = await r.json(); } catch { /* empty */ }
        return { status: r.status, body: j };
      },
      [method, url, body],
    );
  const login = await call('POST', `${API}/auth/login`, { email: acct.email, password: acct.password });
  if (login.status >= 300) {
    results.push({ who: acct.email, page: '(login)', form: 0, kind: '-', ok: false, level: 'error', steps: 0, what: `login failed: ${login.status}` });
    await ctx.close();
    return;
  }
  const role = (await call('GET', `${API}/auth/me`)).body?.user?.roles?.[0];
  for (const p of fe.pages) {
    if (ONLY && !ONLY.includes(p.id)) continue;
    if (p.path.includes('[') || !allowed(p, role)) continue;
    await page.goto(`${WEB}${p.path}`, { waitUntil: 'networkidle', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(600);
    const count = await page.locator(ROOTS).count();
    for (let i = 0; i < count; i++) {
      if (i) {
        await page.goto(`${WEB}${p.path}`, { waitUntil: 'networkidle', timeout: 60_000 }).catch(() => {});
        await page.waitForTimeout(600);
      }
      const root = page.locator(ROOTS).nth(i);
      if (!(await root.isVisible().catch(() => false))) continue;
      // a search or sign-in form is not something that makes a record
      if ((await root.getAttribute('role')) === 'search') continue;
      results.push({ who: acct.email, page: p.id, form: i, ...(await walk(page, root)) });
    }
  }
  await ctx.close();
}

const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000);
  return { date: d.toISOString().slice(0, 10), datetime: `${d.toISOString().slice(0, 10)}T10:00` };
};

/** Fill every empty visible control inside `root` with a plausible answer. */
async function fill(page: any, root: any) {
  const t = tomorrow();
  const inputs = root.locator('input:visible:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([readonly]):not([disabled])');
  for (let i = 0, n = await inputs.count(); i < n; i++) {
    const el = inputs.nth(i);
    if ((await el.inputValue().catch(() => 'x')) !== '') continue;
    const type = (await el.getAttribute('type')) ?? 'text';
    const name = `${(await el.getAttribute('name')) ?? ''} ${(await el.getAttribute('id')) ?? ''}`.toLowerCase();
    const v = type === 'email' || /email/.test(name) ? `walk${Date.now() % 100000}@example.com`
      : type === 'number' ? '2'
      : type === 'date' ? t.date
      : type === 'datetime-local' ? t.datetime
      : type === 'time' ? '10:00'
      : type === 'tel' || /phone/.test(name) ? '+447700900123'
      : type === 'url' ? 'https://example.com'
      : /price|amount|cost|fee/.test(name) ? '25'
      : `Walk test ${Math.random().toString(36).slice(2, 7)}`;
    await el.fill(v).catch(() => {});
    // a tags input takes its words with Enter
    if (/press enter/i.test((await el.getAttribute('placeholder')) ?? '')) await el.press('Enter').catch(() => {});
  }
  const areas = root.locator('textarea:visible');
  for (let i = 0, n = await areas.count(); i < n; i++) if ((await areas.nth(i).inputValue().catch(() => 'x')) === '') await areas.nth(i).fill('Walk test note').catch(() => {});
  const selects = root.locator('select:visible');
  for (let i = 0, n = await selects.count(); i < n; i++) {
    const s = selects.nth(i);
    if ((await s.inputValue().catch(() => 'x')) !== '') continue;
    const values: string[] = await s.locator('option').evaluateAll((os: HTMLOptionElement[]) => os.map((o) => o.value).filter(Boolean));
    if (values[0]) await s.selectOption(values[0]).catch(() => {});
  }
  // the kit's pickers (comboboxes): the first choice, when nothing is chosen yet
  const combos = root.locator('[role=combobox]:visible');
  for (let i = 0, n = await combos.count(); i < n; i++) {
    const c = combos.nth(i);
    const said = ((await c.textContent().catch(() => '')) ?? '').trim();
    if (said && !/^(choose|select|pick)\b/i.test(said)) continue;
    await c.click().catch(() => {});
    await page.waitForTimeout(300);
    await page.getByRole('option').first().click({ timeout: 2000 }).catch(() => page.keyboard.press('Escape'));
  }
  // one choice in each group of radios, chips or slots that has none
  const radios = root.locator('[role=radiogroup]:visible');
  for (let i = 0, n = await radios.count(); i < n; i++) {
    const g = radios.nth(i);
    if (await g.locator('[role=radio][aria-checked=true], input[type=radio]:checked').count()) continue;
    await g.locator('[role=radio]:not([aria-disabled=true]), input[type=radio]:not([disabled])').first().click({ timeout: 2000 }).catch(() => {});
  }
  // choice buttons (a service, a stylist, a time slot) drawn as aria-pressed toggles: the first one, if none is pressed
  const toggles = root.locator('button[aria-pressed]:visible');
  if ((await toggles.count()) && !(await root.locator('button[aria-pressed=true]:visible').count())) await toggles.first().click().catch(() => {});
}

async function walk(page: any, root: any): Promise<Omit<Result, 'who' | 'page' | 'form'>> {
  const kind = (await root.evaluate((e: Element) => e.tagName.toLowerCase())) === 'div' ? 'wizard' : 'form';
  const sent: { status: number; url: string; text: string }[] = [];
  const onResponse = async (r: any) => {
    const req = r.request();
    if (!['POST', 'PATCH', 'PUT'].includes(req.method()) || !r.url().includes('/apis/v1/') || r.url().includes('/auth/')) return;
    let text = '';
    try { text = (await r.text()).slice(0, 200); } catch { /* gone */ }
    sent.push({ status: r.status(), url: r.url(), text });
  };
  page.on('response', onResponse);
  const dryFrom = dryHits.length;
  const reached = () => dryHits.length > dryFrom;
  // the page moving on means a new address, not a wizard's own step in its query (?step=…)
  const path = () => new URL(page.url()).pathname;
  const start = path();
  let steps = 0;
  let still = 0;
  try {
    for (let i = 0; i < 10; i++) {
      await fill(page, root);
      const before = await root.innerText().catch(() => '');
      const submit = root.locator('[type=submit]:visible').last();
      if (!(await submit.count())) {
        if (sent.length || reached() || path() !== start) break;
        return { kind, ok: false, level: 'error', steps, what: `no way forward on step ${steps + 1}: no submit button` };
      }
      await submit.click({ timeout: 5000 }).catch(() => {});
      steps++;
      await page.waitForTimeout(1200);
      if (sent.some((s) => s.status < 300) || reached() || path() !== start) break;
      if (sent.some((s) => s.status >= 500)) break;
      if (sent.some((s) => s.status >= 400)) break;
      const after = await root.innerText().catch(() => '');
      // nothing moved: the same step and no request; a step with a field still empty says so (role=alert)
      if (after === before) {
        if (++still >= 3) {
          const alert = ((await root.locator('[role=alert]:visible').first().textContent().catch(() => '')) ?? '').trim();
          return { kind, ok: false, level: alert ? 'warn' : 'error', steps, what: alert ? `stays on step ${steps}: "${alert.slice(0, 120)}"` : `pressing ${(await submit.textContent().catch(() => ''))?.trim() || 'submit'} does nothing` };
        }
      } else still = 0;
      if (!(await root.isVisible().catch(() => false))) break;
    }
  } finally {
    page.off('response', onResponse);
  }
  if (reached()) return { kind, ok: true, level: 'ok', steps, what: `reached the server after ${steps} step${steps === 1 ? '' : 's'} (dry: not saved)` };
  const ok = sent.find((s) => s.status < 300);
  if (ok || (path() !== start && !sent.length)) return { kind, ok: true, level: 'ok', steps, what: ok ? `sent (${ok.status})` : `moved on to ${path()}` };
  const err = sent.find((s) => s.status >= 500);
  if (err) return { kind, ok: false, level: 'error', steps, what: `server error ${err.status}: ${err.text}` };
  const refused = sent.find((s) => s.status >= 400);
  if (refused) return { kind, ok: false, level: 'warn', steps, what: `refused ${refused.status}: ${refused.text}` };
  return { kind, ok: false, level: 'error', steps, what: `${steps} step${steps === 1 ? '' : 's'} walked, nothing was sent` };
}

await main();
