/** Debug: open a create dialog, fill fields, submit, and dump what blocks it. */
import { join } from 'node:path';
import { normalizeEntityFields, resolveRelationLabels, label } from '../../../src/gen/fields';
import { CHROME, GEN_PROJECTS, OUT, PLAYWRIGHT, REPO } from '../lib/env';
import { loadFixture } from '../lib/fixtures';
import { startServer, waitForHttp } from '../lib/proc';
import { record } from '../lib/ledger';
import { fill } from '../browser/smoke';

const [fixture, model, mode = 'required'] = process.argv.slice(2);
const root = join(GEN_PROJECTS, `edge-${fixture}`);
const f = await loadFixture(fixture);
const ent = f.def.entities.find((e) => e.model === model)!;
const fields = normalizeEntityFields(ent, resolveRelationLabels(f.def));
const server = startServer(['bun', '--cwd', root, 'dev'], { cwd: REPO, env: { TZ: 'America/New_York' }, logPath: join(OUT, 'debug-dev.log') });
record({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
try {
  await waitForHttp('http://localhost:3601/apis/v1/health', 300_000, (s) => s === 200);
  await waitForHttp('http://localhost:3600/login', 300_000, (s) => s < 400);
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const ctx = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3600/login', { timeout: 180_000 });
  await page.evaluate(async () => (await fetch('http://localhost:3601/apis/v1/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@codecraft.dev', password: 'admin123' }) })).status);
  const kebab = model.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  await page.goto(`http://localhost:3600/${fixture}/${kebab}`, { timeout: 180_000 });
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Add / }).first().click();
  const dlg = page.locator('[role=dialog]').last();
  await dlg.waitFor();
  const exp: Record<string, unknown> = {};
  for (const nf of fields.filter((x) => (ent.ui?.form ?? []).includes(x.name))) {
    const required = !nf.optional && nf.default === undefined;
    if (mode === 'required' && !required) continue;
    const item = dlg.locator('[data-slot=form-item]').filter({ has: page.locator('[data-slot=form-label]', { hasText: new RegExp(`^\\s*${label(nf.name)}\\s*\\*?\\s*$`) }) }).first();
    try { await fill(page, item, nf, 'dbg' + Date.now().toString(36), exp); console.log('filled', nf.name); } catch (e) { console.log('FAILED to fill', nf.name, (e as Error).message.slice(0, 120)); }
  }
  await dlg.locator('button[type=submit]').click();
  await page.waitForTimeout(2000);
  const invalid = await dlg.locator('[aria-invalid=true]').evaluateAll((els) => els.map((e) => (e as HTMLElement).id || (e as HTMLElement).getAttribute('name') || e.tagName));
  const msgs = await dlg.locator('[data-slot=form-message]').allInnerTexts();
  const items = await dlg.locator('[data-slot=form-item]').evaluateAll((els) => els.map((e) => ({ label: e.querySelector('[data-slot=form-label]')?.textContent, msg: e.querySelector('[data-slot=form-message]')?.textContent, invalid: !!e.querySelector('[aria-invalid=true]') })));
  console.log('aria-invalid:', invalid);
  console.log('messages:', msgs);
  console.log('items with problems:', items.filter((i) => i.msg || i.invalid));
  await page.screenshot({ path: join(OUT, `debug-${fixture}-${model}-${mode}.png`), fullPage: false });
  await browser.close();
} finally {
  await server.stop();
}
