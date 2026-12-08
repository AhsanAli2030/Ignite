/**
 * The browser proof: an app's main journeys, played through its real screens. The action a case takes is done the way a
 * person does it: the page that offers it is opened, its form filled in or its button pressed. What the screens promise is
 * then checked against the API. Requests are sent to a throwaway API instead of the app's own, so nothing lands in its demo.
 *
 * Generated pages carry stable hooks (`data-cc-action`, `data-cc-record`, `data-cc-input`, `data-cc-pick`, `data-cc-upload`), so one player
 * works on every design.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DoStep } from './acceptance';
import type { Res } from './client';
import type { AppModel } from './model';

interface Offer {
  action: string;
  page: string;
  path: string;
  kind: 'form' | 'wizard' | 'button';
  roles?: string[];
}

export interface BrowserProof {
  web: string;
  appApi: string;
  testApi: string;
  browser: any;
  contexts: Map<string, any>;
  offers: Offer[];
  model: AppModel;
  close: () => Promise<void>;
}

export async function startBrowserProof(model: AppModel, root: string, o: { web: string; testApi: string; headed?: boolean }): Promise<BrowserProof> {
  const map = join(root, 'web', 'src', 'app-gen', 'proof-map.json');
  if (!existsSync(map)) throw new Error('this project has no proof map: regenerate it with app:gen');
  const { chromium } = await import(process.env.EDGE_PLAYWRIGHT ?? 'playwright-core');
  // STUDIO_CHROME (a build sandbox's Chromium, a server's Chrome) when set, as the other checks; else the installed Chrome
  const browser = await chromium.launch({ ...(process.env.STUDIO_CHROME ? { executablePath: process.env.STUDIO_CHROME } : { channel: 'chrome' }), headless: !o.headed });
  const appApi = `http://localhost:${model.apiPort}/apis/v1`;
  return { web: o.web.replace(/\/$/, ''), appApi, testApi: o.testApi, browser, contexts: new Map(), offers: JSON.parse(readFileSync(map, 'utf8').replace(/^\/\/.*$/gm, '')), model, close: () => browser.close() };
}

/** The signed-in browser of one person, whose calls go to the throwaway API. */
async function contextFor(p: BrowserProof, email: string, password: string): Promise<any> {
  const had = p.contexts.get(email);
  if (had) return had;
  const ctx = await p.browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: { latitude: 51.5, longitude: -0.12 }, permissions: ['geolocation'] });
  await ctx.route(`${p.appApi}/**`, (route: any) => route.continue({ url: route.request().url().replace(p.appApi, p.testApi) }));
  const page = await ctx.newPage();
  await page.goto(`${p.web}/`, { waitUntil: 'domcontentloaded' });
  const res = await page.evaluate(
    async ([api, e, pw]: string[]) => (await fetch(`${api}/auth/login`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: pw }) })).status,
    [p.appApi, email, password],
  );
  if (res >= 300) throw new Error(`could not sign ${email} in (${res})`);
  await page.close();
  p.contexts.set(email, ctx);
  return ctx;
}

/** What the page says went wrong, and a picture of it, so a failure can be read without replaying it. */
async function stuck(page: any, what: string): Promise<string> {
  const said: string[] = await page.locator('[role="alert"], [aria-invalid="true"] ~ p, [data-sonner-toast]').allInnerTexts().catch(() => []);
  const dir = join(tmpdir(), 'cc-proof');
  mkdirSync(dir, { recursive: true });
  const shot = join(dir, `${what.replace(/[^A-Za-z0-9]+/g, '-')}-${Date.now().toString(36)}.png`);
  await page.screenshot({ path: shot, fullPage: true }).catch(() => undefined);
  const text = [...new Set(said.map((x) => x.trim()).filter(Boolean))].join(' · ').slice(0, 300);
  return `${text ? ` The page says: ${text}.` : ''} At ${new URL(page.url()).pathname}, picture: ${shot}`;
}

const ACTION_RESPONSE = /\/(transition\/[A-Za-z0-9_-]+|actions\/[a-z0-9-]+)$/;

async function submitted(page: any, go: () => Promise<void>): Promise<Res> {
  const wait = page.waitForResponse((r: any) => r.request().method() === 'POST' && ACTION_RESPONSE.test(new URL(r.url()).pathname), { timeout: 25_000 });
  await go();
  const r = await wait;
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* no body */
  }
  return { status: r.status(), body };
}

/** What a date or time box accepts: the case's moment as that box writes it, in the person's own time zone. */
function inputValue(type: string, v: unknown): string {
  const d = typeof v === 'string' ? new Date(v) : undefined;
  if (!d || Number.isNaN(d.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(String(v))) return String(v);
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  if (type === 'datetime-local') return `${day}T${p(d.getHours())}:${p(d.getMinutes())}`;
  if (type === 'date') return day;
  if (type === 'time') return `${p(d.getHours())}:${p(d.getMinutes())}`;
  return String(v);
}

/** The smallest real image, for a form that asks for a photo. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/** Fills whatever the current step of a form shows, from the values the case gave. */
async function fill(page: any, root: any, values: Record<string, unknown>): Promise<void> {
  for (const pick of await root.locator('[data-cc-pick]').all()) {
    const [lat, lng] = String(await pick.getAttribute('data-cc-pick')).split(',');
    if (values[lat] === undefined) continue;
    await pick.evaluate((el: Element, d: { lat: number; lng: number }) => el.dispatchEvent(new CustomEvent('cc-set', { detail: d })), { lat: values[lat], lng: values[lng] });
    await page.waitForTimeout(250);
  }
  for (const [name, v] of Object.entries(values)) {
    if (v === undefined || v === null || typeof v === 'object') continue;
    const option = root.locator(`[data-cc-input="${name}"][data-cc-value="${v}"]`);
    if (await option.count()) {
      await option.first().click();
      continue;
    }
    const upload = root.locator(`[data-cc-upload="${name}"] input[type="file"]`);
    if (await upload.count()) {
      await upload.first().setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
      // once it's sent, the form holds its link and the box becomes a preview
      await upload.first().waitFor({ state: 'detached', timeout: 15_000 });
      continue;
    }
    const field = root.locator(`[name="${name}"]`);
    if (!(await field.count())) continue;
    const [tag, type] = await field.first().evaluate((el: HTMLInputElement) => [el.tagName, el.type]);
    if (type === 'radio' || type === 'checkbox') await root.locator(`[name="${name}"][value="${v}"]`).first().check({ force: true });
    else if (tag === 'SELECT') await field.first().selectOption(String(v));
    else await field.first().fill(inputValue(type, v));
  }
}

/** What a page is still fetching (a form's choices come from the API), so a field isn't looked for before it exists. */
const settled = (page: any): Promise<void> => page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => undefined);

/**
 * Element waits that already ran out once: the same person, on the same page, waiting for the same thing. The page was
 * compiled and loaded the first time, so the next case that waits for it is given 8 s, not 25 s; it still runs, and
 * passes if the element shows (most journeys share their first steps, and a missing button used to cost every one of
 * them the full wait).
 */
const missing = new WeakMap<object, Set<string>>(); // per signed-in person (one browser context each)
const FIRST_WAIT = 25_000;
const AGAIN_WAIT = 8_000;
async function shown(page: any, locator: any, what: string): Promise<void> {
  const ctx = page.context() as object;
  const seen = missing.get(ctx) ?? new Set<string>();
  missing.set(ctx, seen);
  const key = `${new URL(page.url()).pathname}|${what}`;
  try {
    await locator.waitFor({ timeout: seen.has(key) ? AGAIN_WAIT : FIRST_WAIT });
  } catch (e) {
    seen.add(key);
    throw e;
  }
}

/** The form for this action: this record's, when a page lists several. */
async function formFor(page: any, action: string, to: string | undefined): Promise<any> {
  const css = `[data-cc-action="${action}"]`;
  await shown(page, page.locator(css).first(), css);
  if (!to || !(await page.locator(`${css}[data-cc-record]`).count())) return page.locator(css).first();
  const mine = page.locator(`${css}[data-cc-record="${to}"]`).first();
  await shown(page, mine, `${css}[data-cc-record="${to}"]`);
  return mine;
}

/** A dialog an action opens (a note, a confirmation, its inputs). */
async function answerDialog(page: any, values: Record<string, unknown>): Promise<void> {
  const dialog = page.locator('[role="dialog"], [role="alertdialog"]').last();
  if (!(await dialog.isVisible().catch(() => false))) return;
  await fill(page, dialog, values);
  const note = dialog.locator('textarea');
  if ((await note.count()) && !(await note.first().inputValue())) await note.first().fill(String(values.note ?? 'Test'));
  // the button that runs it, not the corner cross, which comes last in the page
  const submit = dialog.locator('button[type="submit"]');
  await ((await submit.count()) ? submit.last() : dialog.locator('button:not([aria-label])').last()).click();
}

export function browserDoStep(p: BrowserProof): DoStep {
  return async (s, t) => {
    // a step that must be refused: the screens rightly stop offering it, so only the API can be asked
    const expects = s.expect as number | 'refused' | undefined;
    if (expects !== undefined && (expects === 'refused' || expects < 200 || expects >= 300)) return t.r.attempt(s);
    const email = s.as ?? '';
    const known = (t.r.passwords as Map<string, string>).get(email);
    if (!known) throw new Error(`no password for ${email}`);
    const role = (await t.session(email).then((x) => x.get('/auth/me'))).body?.role as string | undefined;
    const offers = p.offers.filter((o) => o.action === s.do && (!o.roles || !role || o.roles.includes(role)));
    if (!offers.length) throw new Error(`no page offers "${s.do}" to ${role ?? 'this person'}: the screens can't do what the API can`);
    // a record's own page when there is one: it's the one that can show this record whatever else is going on
    const offer = (s.to ? offers.find((o) => /\[/.test(o.path)) : undefined) ?? offers[0];
    // choosing a record in a staff dialog is the office's setup, not the journey: it goes straight to the API
    const [wf, action] = s.do.split('.');
    const input = (action ? p.model.workflow.get(wf)?.transition.get(action)?.input : p.model.procedure.get(s.do)?.input) ?? {};
    if (offer.kind === 'button' && Object.values(input).some((i) => i.type === 'ref')) return t.r.attempt(s);
    const ctx = await contextFor(p, email, known);
    const page = await ctx.newPage();
    try {
      const path = offer.path.replace(/\[[^\]]+\]/g, s.to ?? '');
      await page.goto(`${p.web}${path}`, { waitUntil: 'domcontentloaded' });
      const values = (s.with ?? {}) as Record<string, unknown>;
      if (offer.kind === 'button') {
        const css = s.to ? `[data-cc-action="${s.do}"][data-cc-record="${s.to}"]` : `[data-cc-action="${s.do}"]`;
        const button = page.locator(css).first();
        await shown(page, button, css);
        return await submitted(page, async () => {
          await button.click();
          await page.waitForTimeout(250);
          await answerDialog(page, values);
        });
      }
      const root = await formFor(page, s.do, s.to);
      await settled(page);
      if (offer.kind === 'form') {
        await fill(page, root, values);
        return await submitted(page, () => root.locator('[type="submit"]').first().click());
      }
      // a wizard: fill each step, and the response comes when the last one runs its action
      return await submitted(page, async () => {
        for (let i = 0; i < 8; i++) {
          if (i) await page.waitForTimeout(900);
          await settled(page);
          await fill(page, root, values);
          const next = root.locator('[type="submit"]').first();
          if (!(await next.count())) return;
          await next.click();
          await page.waitForTimeout(450);
        }
      });
    } catch (err) {
      throw new Error(`${s.do} (${offer.kind} on ${offer.path}): ${(err as Error).message.split('\n')[0]}.${await stuck(page, s.do)}`);
    } finally {
      await page.close();
    }
  };
}

/** Words a page shows only when its own code broke: a programming error's text, never meant for a person. */
const CODE_ERROR = /cannot read propert|is not a function|is not defined|undefined \(reading|unexpected token|\[object Object\]/i;

/**
 * A new person signs up through a sign-up page, as they would: a fresh browser, every box filled, the button pressed. They
 * must land somewhere real (their page, or "check your inbox" when their role confirms its address first), with no
 * programming error on screen (QA 2026-11-29: a Join page said "Cannot read properties of undefined (reading 'id')").
 * Returns what went wrong, or undefined.
 */
export async function playSignUp(p: BrowserProof, offer: { path: string }, confirmsEmail: boolean): Promise<string | undefined> {
  const ctx = await p.browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route(`${p.appApi}/**`, (route: any) => route.continue({ url: route.request().url().replace(p.appApi, p.testApi) }));
  const page = await ctx.newPage();
  try {
    await page.goto(`${p.web}${offer.path}`, { waitUntil: 'domcontentloaded' });
    const form = page.locator('form:has(input[type="password"])').first();
    await shown(page, form, 'a sign-up form');
    await settled(page);
    const email = `new-${Date.now().toString(36)}@example.com`;
    for (const box of await form.locator('input:visible, textarea:visible').all()) {
      const type = (await box.getAttribute('type')) ?? 'text';
      if (['checkbox', 'radio', 'hidden', 'file', 'submit'].includes(type) || (await box.inputValue())) continue;
      const v = type === 'email' ? email : type === 'password' ? 'Proof-pass-2026' : type === 'tel' ? '+447700900123' : type === 'number' ? '1' : type === 'date' ? '2000-01-01' : 'Test Person';
      await box.fill(v);
    }
    for (const sel of await form.locator('select:visible').all()) {
      const opts = await sel.locator('option').evaluateAll((os: HTMLOptionElement[]) => os.map((o) => o.value).filter(Boolean));
      if (opts.length) await sel.selectOption(opts[0]);
    }
    for (const box of await form.locator('input[type="checkbox"]:visible[required]').all()) await box.check({ force: true });
    const from = new URL(page.url()).pathname;
    await form.locator('[type="submit"]').first().click();
    await page.waitForURL((u: URL) => u.pathname !== from, { timeout: 20_000 }).catch(() => undefined);
    await settled(page);
    const body: string = await page.locator('body').innerText();
    const broke = body.match(CODE_ERROR);
    if (broke) return `the page shows a programming error ("${broke[0]}…").${await stuck(page, 'sign-up')}`;
    const to = new URL(page.url()).pathname;
    if (to === from) return `the sign-up stayed on its page.${await stuck(page, 'sign-up')}`;
    if (confirmsEmail && to !== '/verify/sent') return `this role confirms its email first, but the sign-up went to ${to}, not the check-your-inbox page.${await stuck(page, 'sign-up')}`;
    return undefined;
  } finally {
    await ctx.close();
  }
}
