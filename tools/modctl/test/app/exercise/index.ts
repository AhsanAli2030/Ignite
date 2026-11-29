/**
 * Interaction tester: uses a RUNNING generated app the way a person would, as every demo account.
 *
 *   bun test/app/exercise/index.ts <app> [--web=URL --api=URL --out=DIR --pass=render,controls,forms,states,auth,actions --as=email|anonymous --only=page-id,…]
 *
 * Passes (run in this order; the last two change data, so snapshot the database first):
 *   render    every page at 1440, 768 and 390: errors, broken images, sideways scroll, unnamed controls, bad text, dead links, element inventory
 *   states    slow API (is anything shown while loading?), failing API (is it said?), missing record, reload and back
 *   auth      wrong password, empty sign-in, protected page after sign-out
 *   controls  every button, tab and toggle outside a form: does anything happen?
 *   forms     every form (on the page or in a dialog a button opens): empty, invalid, valid, hostile text, double submit
 *   actions   every workflow action button: confirm, fill, check the API answer and that the page changes
 *   elements  every kit element on every page, used as itself (typed into, pressed, dragged): errors, a write that is
 *             not kept as sent, a change lost on reload, an interactive element that does nothing (elements.ts)
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAD_TEXT } from '../page-text';
import { allowed, args, call, CHROME, context, finding, flag, ledger, PLAYWRIGHT, readBack, resolveUrl, settle, setup, snap, watched, type Account, type Ctx, type Req } from './core';
import { elements } from './elements';
import { AUDIT, CONTROLS, DESTRUCTIVE, ERRORS_SHOWN, FIELDS, FINGERPRINT, valueFor, type Mode } from './probes';

const app = args.find((a) => !a.startsWith('--'));
if (!app) { console.error('usage: bun test/app/exercise/index.ts <app> [flags]'); process.exit(2); }
const c: Ctx = setup(app);
const PASSES = (flag('pass') ?? 'render,states,auth,controls,forms,actions').split(',');
const AS = flag('as');
const ONLY = flag('only')?.split(',');
const pages = c.fe.pages.filter((p) => !ONLY || ONLY.includes(p.id));
const accounts = c.accounts.filter((a) => !AS || AS === (a.email ?? 'anonymous'));
const inventory: Record<string, Record<string, { count: number; visible: number }>> = {};

type Session = { ctx: any; helper: any };
type Target = { id: string; url: string };

async function targets(s: Session, acct: Account): Promise<Target[]> {
  const out: Target[] = [];
  for (const page of pages) {
    if (!allowed(c, page, acct.role)) continue;
    const url = await resolveUrl(c, s.helper, page).catch(() => undefined);
    if (url) out.push({ id: page.id, url });
    else ledger(c, 'page', acct.label, page.id, page.path, 'untested', 'no sample record this account can read for the route');
  }
  return out;
}

async function open(s: Session, url: string) {
  const w = await watched(c, s.ctx);
  await w.p.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  const settled = await settle(w.p);
  return { ...w, settled };
}

const apiProblems = (reqs: Req[], anon: boolean) => reqs.filter((r) => r.status >= 400 && !(anon && /^\/auth\/(me|refresh)$/.test(r.path)));
const say = (r: Req) => `${r.method} ${r.path} → ${r.status} ${r.body ?? ''}`.slice(0, 300);

/* ───────── render ───────── */
async function render(browser: any, acct: Account) {
  for (const width of [1440, 768, 390]) {
    const s = await context(c, browser, acct, { width });
    if (!s) return;
    const checkedLinks = new Set<string>();
    for (const t of await targets(s, acct)) {
      const where = `${width}px`;
      const o = await open(s, t.url).catch((e) => { finding(c, { pass: 'render', role: acct.label, page: t.id, target: where, severity: 'critical', category: 'navigation', what: `page would not open: ${e.message.split('\n')[0]}`, steps: `open ${t.url}` }); return null; });
      if (!o) continue;
      let bad = 0;
      const add = async (severity: any, category: string, what: string, target = where) => { bad++; finding(c, { pass: 'render', role: acct.label, page: t.id, target, severity, category, what, steps: `sign in as ${acct.label}, open ${t.url.replace(c.web, '')} at ${width}px`, shot: await snap(c, o.p, `${t.id}-${width}-${category}`) }); };
      if (!o.settled) await add('major', 'stuck-loading', 'still showing a spinner after 12s');
      for (const e of o.errors) await add('major', 'console-error', e);
      for (const r of apiProblems(o.reqs, !acct.email)) await add(r.status >= 500 ? 'critical' : 'major', 'api-error', say(r), r.path);
      const text: string = await o.p.locator('body').innerText().catch(() => '');
      for (const [re, name] of BAD_TEXT) { const h = re.exec(text); if (h) await add('major', 'bad-text', `shows "${name}": …${text.slice(Math.max(0, h.index - 60), h.index + 40).replace(/\s+/g, ' ')}`, name); }
      for (const state of ['denied', 'error', 'not-found']) {
        const n = await o.p.locator(`[data-query="${state}"]`).count();
        if (n) await add(state === 'not-found' ? 'minor' : 'major', 'block-failed', `${n} block(s) show "${state}"`, state);
      }
      const a = await o.p.evaluate(AUDIT);
      if (width === 1440) for (const [el, n] of Object.entries(a.els as Record<string, { count: number; visible: number }>)) {
        inventory[el] ??= {};
        const cur = (inventory[el][t.id] ??= { count: 0, visible: 0 });
        cur.count = Math.max(cur.count, n.count); cur.visible = Math.max(cur.visible, n.visible);
      }
      if (a.brokenCount) await add('major', 'broken-image', `${a.brokenCount} broken image(s): ${a.brokenImages.slice(0, 3).join(', ')}`);
      if (a.emptySrc) await add('minor', 'broken-image', `${a.emptySrc} <img> with an empty src`, `${where} empty-src`);
      if (a.overflow > 2) await add(width === 390 ? 'major' : 'minor', 'layout-overflow', `page scrolls sideways by ${a.overflow}px; ${a.culprits.join(' ')}`);
      if (a.textLength < 20) await add('major', 'blank-page', `main area has almost no text (${a.textLength} characters)`);
      if (width === 1440) {
        if (a.unnamedCount) await add('minor', 'accessibility', `${a.unnamedCount} button/link(s) with no accessible name, e.g. ${a.unnamed[0]}`, 'unnamed');
        if (a.unlabelledCount) await add('minor', 'accessibility', `${a.unlabelledCount} field(s) with no label, e.g. ${a.unlabelled[0]}`, 'unlabelled');
        if (a.duplicateIds.length) await add('cosmetic', 'accessibility', `duplicate ids: ${a.duplicateIds.join(', ')}`, 'duplicate-id');
        const hrefs: string[] = await o.p.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((x) => x.getAttribute('href')!));
        for (const h of hrefs) {
          if (h === '#' || h === '') { await add('minor', 'dead-link', `a link with href "${h}"`, 'empty-href'); continue; }
          if (!h.startsWith('/') || checkedLinks.has(h)) continue;
          checkedLinks.add(h);
          const status = await o.p.evaluate(async (u: string) => (await fetch(u, { redirect: 'follow' })).status, h).catch(() => 0);
          if (status >= 400) await add('major', 'dead-link', `link ${h} answers ${status}`, h);
        }
        await snap(c, o.p, `page-${acct.label}-${t.id}`);
      }
      ledger(c, 'page', acct.label, t.id, where, bad ? 'fail' : 'pass');
      await o.p.close();
    }
    await s.ctx.close();
  }
}

/* ───────── states ───────── */
async function states(browser: any, acct: Account) {
  const s = await context(c, browser, acct);
  if (!s) return;
  const data = (u: URL) => u.href.startsWith(c.api) && !/\/auth\//.test(u.pathname);
  for (const t of await targets(s, acct)) {
    const steps = (x: string) => `as ${acct.label}, open ${t.url.replace(c.web, '')} ${x}`;
    if (acct.email && t.id === c.fe.auth.signInPage) continue; // it redirects a signed-in person
    const MAIN = () => (((document.querySelector('main') as HTMLElement) ?? document.body).innerText ?? '').replace(/\s+/g, ' ').trim();
    const usual = await open(s, t.url);
    const normal: string = await usual.p.evaluate(MAIN);
    const landed: string = usual.p.url().split('?')[0];
    await usual.p.close();
    // loading
    let w = await watched(c, s.ctx);
    let delayed = 0;
    await w.p.route(data, async (r: any) => { delayed++; await new Promise((f) => setTimeout(f, 5000)); await r.continue().catch(() => undefined); });
    await w.p.goto(t.url, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await w.p.waitForTimeout(2200);
    if (delayed) {
      const shown = await w.p.evaluate(() => ({ busy: document.querySelectorAll('.animate-spin, .animate-pulse, [aria-busy="true"], [data-slot="skeleton"]').length, text: document.body.innerText.trim().length, main: ((document.querySelector('main') as HTMLElement) ?? document.body).innerText.trim() }));
      const lying = /\b(no \w+ yet|nothing (here|yet)|not found|no results)\b/i.exec(shown.main);
      if (!shown.busy && shown.main.length < 20) { finding(c, { pass: 'states', role: acct.label, page: t.id, target: 'loading', severity: 'minor', category: 'ui-state-loading', what: 'while data loads the page shows no spinner, skeleton or text', steps: steps('with the API delayed 5s'), shot: await snap(c, w.p, `${t.id}-loading`) }); ledger(c, 'state', acct.label, t.id, 'loading', 'fail'); }
      else if (lying && !shown.busy) { finding(c, { pass: 'states', role: acct.label, page: t.id, target: 'loading-empty', severity: 'minor', category: 'ui-state-loading', what: `says "${lying[0]}" before the data has arrived`, steps: steps('with the API delayed 5s'), shot: await snap(c, w.p, `${t.id}-loading-empty`) }); ledger(c, 'state', acct.label, t.id, 'loading', 'fail'); }
      else ledger(c, 'state', acct.label, t.id, 'loading', 'pass');
    } else ledger(c, 'state', acct.label, t.id, 'loading', 'untested', 'page asks the API for nothing');
    await w.p.close();
    // failing API
    if (delayed) {
      w = await watched(c, s.ctx);
      await w.p.route(data, (r: any) => r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': c.web, 'access-control-allow-credentials': 'true' }, body: '{"statusCode":500,"message":"Internal server error"}' }));
      await w.p.goto(t.url, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await w.p.waitForTimeout(9000); // the query client retries before it gives up
      const r = await w.p.evaluate(() => ({ text: document.body.innerText, spin: document.querySelectorAll('.animate-spin').length, err: document.querySelectorAll('[data-query="error"], [role="alert"], [data-sonner-toast]').length }));
      const says = r.err > 0 || /went wrong|couldn.t|could not|failed|try again|error|unavailable/i.test(r.text);
      const crashed = /Application error|Unhandled Runtime Error|client-side exception/i.test(r.text) || w.errors.some((e) => e.startsWith('exception'));
      const same = (await w.p.evaluate(MAIN)) === normal; // nothing on the page depended on what failed
      if (crashed || (!same && (!says || r.spin))) {
        finding(c, { pass: 'states', role: acct.label, page: t.id, target: 'api-error', severity: crashed ? 'critical' : 'major', category: 'ui-state-error', what: crashed ? `page crashes when the API fails: ${w.errors[0] ?? ''}` : r.spin ? 'spins for ever when the API fails' : 'the API fails and the page says nothing (it looks empty or complete)', steps: steps('with every data request answering 500'), shot: await snap(c, w.p, `${t.id}-api500`) });
        ledger(c, 'state', acct.label, t.id, 'api-error', 'fail');
      } else ledger(c, 'state', acct.label, t.id, 'api-error', 'pass');
      await w.p.close();
    }
    // missing record
    if (/\[\w+\]/.test(c.fe.pages.find((p) => p.id === t.id)!.path)) {
      const url = `${c.web}${c.fe.pages.find((p) => p.id === t.id)!.path.replace(/\[\w+\]/g, '999999999')}`;
      const o = await open(s, url);
      const text: string = await o.p.locator('body').innerText();
      const ok = o.settled && /not found|doesn.t exist|no longer|couldn.t find|nothing here|404/i.test(text) && !o.errors.some((e) => e.startsWith('exception'));
      if (!ok) finding(c, { pass: 'states', role: acct.label, page: t.id, target: 'missing-record', severity: 'major', category: 'ui-state-not-found', what: `a record that doesn't exist is not reported as missing${o.settled ? '' : ' (spins for ever)'}`, steps: `open ${url.replace(c.web, '')}`, shot: await snap(c, o.p, `${t.id}-missing`) });
      ledger(c, 'state', acct.label, t.id, 'missing-record', ok ? 'pass' : 'fail');
      await o.p.close();
    }
    // reload
    const o = await open(s, t.url);
    const before = (await o.p.locator('body').innerText()).length;
    await o.p.reload();
    await settle(o.p);
    const after = (await o.p.locator('body').innerText()).length;
    const lost = o.p.url().split('?')[0] !== landed || after < before * 0.5;
    if (lost) finding(c, { pass: 'states', role: acct.label, page: t.id, target: 'reload', severity: 'major', category: 'ui-state-reload', what: `after reload the page differs (now ${o.p.url().replace(c.web, '')}, ${before}→${after} characters)`, steps: steps('and reload'), shot: await snap(c, o.p, `${t.id}-reload`) });
    ledger(c, 'state', acct.label, t.id, 'reload', lost ? 'fail' : 'pass');
    await o.p.close();
  }
  await s.ctx.close();
}

/* ───────── auth ───────── */
async function auth(browser: any, acct: Account) {
  if (!acct.email) {
    const page = c.fe.pages.find((p) => p.id === c.fe.auth.signInPage);
    if (!page) return ledger(c, 'auth', acct.label, '-', 'sign-in', 'untested', 'no sign-in page in the manifest');
    const s = (await context(c, browser, acct))!;
    for (const [name, email, pw] of [['wrong-password', c.accounts[1]?.email ?? 'a@b.co', 'definitely-wrong-1'], ['empty', '', '']]) {
      const o = await open(s, `${c.web}${page.path}`);
      const form = o.p.locator('form').first();
      if (!(await form.count())) { ledger(c, 'auth', acct.label, page.id, name, 'untested', 'no form on the sign-in page'); await o.p.close(); continue; }
      await form.locator('input[type=email], input[name=email], input').first().fill(email).catch(() => undefined);
      await form.locator('input[type=password]').first().fill(pw).catch(() => undefined);
      await form.locator('button[type=submit], button').last().click().catch(() => undefined);
      await o.p.waitForTimeout(2500);
      const e = await o.p.evaluate(ERRORS_SHOWN);
      const stayed = o.p.url().includes(page.path);
      const ok = stayed && e.count > 0;
      if (!ok) finding(c, { pass: 'auth', role: acct.label, page: page.id, target: name, severity: stayed ? 'major' : 'critical', category: 'auth', what: stayed ? 'sign-in is refused without telling the person why' : 'got past sign-in with bad details', steps: `submit the sign-in form: ${name}`, shot: await snap(c, o.p, `signin-${name}`) });
      ledger(c, 'auth', acct.label, page.id, name, ok ? 'pass' : 'fail');
      await o.p.close();
    }
    return s.ctx.close();
  }
  const s = await context(c, browser, acct);
  if (!s) return;
  const mine = (await targets(s, acct)).find((t) => { const p = c.fe.pages.find((x) => x.id === t.id)!; return !allowed(c, p, undefined); });
  if (!mine) { ledger(c, 'auth', acct.label, '-', 'after-sign-out', 'untested', 'no protected page'); return s.ctx.close(); }
  await call(s.helper, 'POST', `${c.api}/auth/logout`);
  const o = await open(s, mine.url);
  const text: string = await o.p.locator('body').innerText();
  const ok = o.p.url().split('?')[0] !== mine.url.split('?')[0] || /sign in|log in/i.test(text);
  if (!ok) finding(c, { pass: 'auth', role: acct.label, page: mine.id, target: 'after-sign-out', severity: 'critical', category: 'auth', what: 'a protected page still shows after signing out', steps: `sign out, then open ${mine.url.replace(c.web, '')}`, shot: await snap(c, o.p, 'after-signout') });
  ledger(c, 'auth', acct.label, mine.id, 'after-sign-out', ok ? 'pass' : 'fail');
  await s.ctx.close();
}

/* ───────── controls ───────── */
const MAX_CONTROLS = 40;
async function controls(browser: any, acct: Account) {
  const s = await context(c, browser, acct);
  if (!s) return;
  const done = new Set<string>();
  for (const t of await targets(s, acct)) {
    let o = await open(s, t.url);
    const list: any[] = await o.p.evaluate(CONTROLS);
    // one of each kind per element: a calendar's 31 day buttons are one kind
    const kinds = new Map<string, any>();
    for (const x of list) { const k = `${x.el}|${x.part}|${x.label.replace(/\d+/g, '#')}`; if (!kinds.has(k)) kinds.set(k, x); }
    let n = 0;
    for (const [kind, x] of kinds) {
      const name = `${x.el || 'page'}:${x.part || ''} "${x.label}"`;
      // chrome repeats on every page: press it once per account
      if (done.has(kind) && /header|sideBar|footer|accountMenu|mobileNav|tabBar|bell|themeToggle|navLinks|commandPalette/i.test(x.el)) continue;
      done.add(kind);
      if (x.disabled) { ledger(c, 'control', acct.label, t.id, name, 'untested', 'disabled in this state'); continue; }
      if (DESTRUCTIVE.test(x.label)) { ledger(c, 'control', acct.label, t.id, name, 'untested', 'destructive: covered by the actions pass or by hand'); continue; }
      if (++n > MAX_CONTROLS) { ledger(c, 'control', acct.label, t.id, name, 'untested', `over the ${MAX_CONTROLS} per page limit`); continue; }
      await o.p.close();
      o = await open(s, t.url);
      await o.p.evaluate(CONTROLS);
      const loc = o.p.locator(`[data-ex="${x.i}"]`);
      if (!(await loc.count())) { ledger(c, 'control', acct.label, t.id, name, 'untested', 'not found again after reload'); continue; }
      o.errors.length = 0; o.reqs.length = 0;
      let popup = false;
      for (const ev of ['download', 'filechooser', 'popup', 'dialog']) o.p.once(ev, (d: any) => { popup = true; if (ev === 'dialog') d.dismiss(); });
      await loc.focus().catch(() => undefined);
      const before: string = await o.p.evaluate(FINGERPRINT);
      const acts = o.activity();
      try { await loc.click({ timeout: 4000 }); } catch (e) {
        finding(c, { pass: 'controls', role: acct.label, page: t.id, target: name, severity: 'major', category: 'unclickable', what: `cannot be clicked: ${(e as Error).message.split('\n').find((l) => /intercepts|not visible|outside|not stable/.test(l))?.trim() ?? 'timed out'}`, steps: `open ${t.url.replace(c.web, '')}, click ${name}`, shot: await snap(c, o.p, `${t.id}-unclickable`) });
        ledger(c, 'control', acct.label, t.id, name, 'fail'); continue;
      }
      await o.p.waitForTimeout(900);
      const after: string = await o.p.evaluate(FINGERPRINT).catch(() => 'navigated');
      let bad = false;
      const add = async (severity: any, category: string, what: string) => { bad = true; finding(c, { pass: 'controls', role: acct.label, page: t.id, target: name, severity, category, what, steps: `as ${acct.label}, open ${t.url.replace(c.web, '')}, click ${name}`, shot: await snap(c, o.p, `${t.id}-control`) }); };
      for (const e of o.errors) await add('major', 'console-error', e);
      for (const r of apiProblems(o.reqs, !acct.email)) await add(r.status >= 500 ? 'critical' : 'major', 'api-error', say(r));
      if (before === after && o.activity() === acts && !popup && !x.selected) await add('major', 'dead-control', 'clicking it changes nothing: no content, request, address, focus, download or dialog');
      const dialog = o.p.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').first();
      if (await dialog.count()) {
        const a = await o.p.evaluate(AUDIT);
        if (a.overflow > 2) await add('minor', 'layout-overflow', `opening it makes the page scroll sideways by ${a.overflow}px`);
        await o.p.keyboard.press('Escape');
        await o.p.waitForTimeout(500);
        if (await o.p.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count()) await add('minor', 'keyboard', 'Escape does not close what it opened');
      }
      ledger(c, 'control', acct.label, t.id, name, bad ? 'fail' : 'pass');
    }
    await o.p.close();
  }
  await s.ctx.close();
}

/* ───────── forms ───────── */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==', 'base64');

async function fill(p: any, formIndex: number, mode: Mode): Promise<string[]> {
  const notes: string[] = [];
  const fields: any[] = await p.evaluate(FIELDS, formIndex);
  const radios = new Set<string>();
  for (const f of fields) {
    const loc = p.locator(`[data-exf="${f.i}"]`);
    if (f.disabled || !(await loc.count())) continue;
    try {
      if (f.type === 'file') await loc.setInputFiles(mode === 'invalid' ? { name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ not really') } : { name: 'photo.png', mimeType: 'image/png', buffer: PNG });
      else if (f.tag === 'select') { const v = await loc.locator('option').evaluateAll((os: HTMLOptionElement[]) => os.map((o) => o.value).filter(Boolean)); if (v.length) await loc.selectOption(v[0]); }
      else if (f.choice) { if (!radios.has(f.key)) { radios.add(f.key); await loc.click({ timeout: 2000 }); } }
      else if (f.role === 'combobox') { await loc.click({ timeout: 2000 }); await p.waitForTimeout(400); const opt = p.locator('[role="option"]:visible').first(); if (await opt.count()) await opt.click(); else { await p.keyboard.press('Escape'); if (f.tag === 'input') await loc.fill(valueFor(f.type, f.label, mode)); else notes.push(`"${f.label}" offers no options`); } }
      else if (f.type === 'checkbox' || f.role === 'checkbox' || f.role === 'switch') { if (mode !== 'invalid') await loc.click({ timeout: 2000 }); }
      else if (f.type === 'radio' || f.role === 'radiogroup') { const r = f.role === 'radiogroup' ? loc.locator('[role="radio"], input[type=radio]').first() : loc; if (!radios.has(f.label)) { radios.add(f.label); await r.click({ timeout: 2000 }); } }
      else if (f.tag === 'canvas') { const b = await loc.boundingBox(); if (b && mode !== 'invalid') { await p.mouse.move(b.x + 20, b.y + b.height / 2); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + 20 + i * 12, b.y + b.height / 2 + (i % 2 ? 14 : -14)); await p.mouse.up(); } }
      else if (f.editable) { await loc.click({ timeout: 2000 }); await p.keyboard.insertText(valueFor('text', f.label, mode)); }
      else if (f.tag === 'input' || f.tag === 'textarea') await loc.fill(valueFor(f.type, f.label, mode), { timeout: 2000 });
    } catch (e) {
      const m = (e as Error).message.split('\n')[0];
      if (!(mode === 'invalid' && /Cannot type text|Malformed value/.test(m))) notes.push(`could not fill "${f.label}" (${f.type || f.tag}): ${m.slice(0, 90)}`);
    }
  }
  return notes;
}

const writes = (reqs: Req[]) => reqs.filter((r) => r.method !== 'GET' && r.method !== 'OPTIONS' && !r.path.startsWith('/auth/'));
const submitOf = (form: any) => form.locator('button[type="submit"], button:not([type])').last();
const FORMS = () => Array.from(document.querySelectorAll('form')).map((f, i) => {
  const r = f.getBoundingClientRect();
  const hook = Array.from(f.attributes).find((a) => a.name.startsWith('data-cc-'));
  return { i, visible: r.width > 1 && r.height > 1, name: `${hook ? `${hook.name.slice(8)} ${hook.value}` : 'form'} [${Array.from(f.querySelectorAll('button')).map((b) => b.innerText.trim()).filter(Boolean).pop() ?? ''}]`, fields: f.querySelectorAll('input:not([type=hidden]),textarea,select,[role="combobox"],[data-cc-input],canvas').length, required: f.querySelectorAll('[required],[aria-required="true"]').length };
});
const OPENER = /\b(new|add|create|edit|book|request|report|invite|log|record|upload|reply|write|apply|pledge|submit|raise|assign|import)\b/i;

async function forms(browser: any, acct: Account) {
  const s = await context(c, browser, acct);
  if (!s) return;
  const done = new Set<string>();
  for (const t of await targets(s, acct)) {
    if (t.id === c.fe.auth.signInPage) continue;
    const first = await open(s, t.url);
    const inline = ((await first.p.evaluate(FORMS)) as any[]).filter((f) => f.visible && f.fields);
    const openers = ((await first.p.evaluate(CONTROLS)) as any[]).filter((x) => !x.disabled && OPENER.test(x.label) && !DESTRUCTIVE.test(x.label)).filter((x, i, all) => all.findIndex((y) => y.label === x.label) === i).slice(0, 6);
    await first.p.close();
    const cases: { opener?: any; form: any }[] = inline.map((form) => ({ form }));
    for (const x of openers) {
      const o = await open(s, t.url);
      await o.p.evaluate(CONTROLS);
      await o.p.locator(`[data-ex="${x.i}"]`).click({ timeout: 4000 }).catch(() => undefined);
      await o.p.waitForTimeout(900);
      const opened = ((await o.p.evaluate(FORMS)) as any[]).find((f) => f.visible && f.fields && !inline.some((g) => g.name === f.name));
      if (opened) cases.push({ opener: x, form: opened });
      await o.p.close();
    }
    for (const k of cases) {
      const name = `${k.opener ? `"${k.opener.label}" → ` : ''}${k.form.name}`;
      if (done.has(name) && /search|newsletter|subscribe/i.test(name)) continue;
      done.add(name);
      for (const mode of ['empty', 'invalid', 'valid', 'hostile'] as const) {
        const o = await open(s, t.url);
        if (k.opener) { await o.p.evaluate(CONTROLS); await o.p.locator(`[data-ex="${k.opener.i}"]`).click({ timeout: 4000 }).catch(() => undefined); await o.p.waitForTimeout(900); }
        const now = ((await o.p.evaluate(FORMS)) as any[]).find((f) => f.name === k.form.name);
        const form = now ? o.p.locator('form').nth(now.i) : null;
        if (!form || !(await submitOf(form).count())) { ledger(c, 'form', acct.label, t.id, `${name} (${mode})`, 'untested', form ? 'no submit button' : 'form not found again'); await o.p.close(); continue; }
        // "submit it empty" means nothing for a search box or a form that opens already filled in
        const prefilled: boolean = await form.evaluate((f: HTMLFormElement) => Array.from(f.querySelectorAll<HTMLInputElement>('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea')).some((i) => !!i.value));
        if (mode === 'empty' && (prefilled || /search|filter/i.test(name))) { ledger(c, 'form', acct.label, t.id, `${name} (${mode})`, 'untested', prefilled ? 'opens already filled in' : 'search form'); await o.p.close(); continue; }
        const notes = mode === 'empty' ? [] : await fill(o.p, now.i, mode);
        await o.p.waitForTimeout(500);
        o.errors.length = 0; o.reqs.length = 0;
        let bad = false;
        const add = async (severity: any, category: string, what: string) => { bad = true; finding(c, { pass: 'forms', role: acct.label, page: t.id, target: `${name} (${mode})`, severity, category, what, steps: `as ${acct.label}, open ${t.url.replace(c.web, '')}${k.opener ? `, press "${k.opener.label}"` : ''}, ${mode === 'empty' ? 'submit with nothing filled' : `fill with ${mode} data`} and submit "${k.form.name}"`, shot: await snap(c, o.p, `${t.id}-form-${mode}`) }); };
        for (const n of notes) if (/offers no options/.test(n)) await add('major', 'form-no-options', n);
        const button = submitOf(form);
        if (await button.isDisabled().catch(() => false)) {
          if (mode === 'valid') await add('major', 'form-cannot-submit', `submit stays disabled after filling every field. ${notes.join('; ')}`);
          ledger(c, 'form', acct.label, t.id, `${name} (${mode})`, bad ? 'fail' : 'pass', 'submit disabled'); await o.p.close(); continue;
        }
        const url0 = o.p.url();
        const shown0 = await o.p.evaluate(ERRORS_SHOWN);
        const MAINTEXT = () => ((document.querySelector('main') as HTMLElement) ?? document.body).innerText.replace(/\s+/g, ' ').trim();
        const text0: string = await o.p.evaluate(MAINTEXT);
        // hostile and valid submit twice quickly: one write only
        await button.click({ timeout: 4000, clickCount: 1 }).catch(() => undefined);
        if (mode === 'valid') await button.click({ timeout: 300, force: true }).catch(() => undefined);
        await o.p.waitForTimeout(3000);
        const w = writes(o.reqs);
        const ok2xx = w.filter((r) => r.status < 300);
        const shown = await o.p.evaluate(ERRORS_SHOWN).catch(() => ({ count: 0, text: '' }));
        // the browser's own bubble isn't in the page: it shows as focus on the field it refuses
        const bubble: boolean = await o.p.evaluate(() => !!document.activeElement?.matches('input:invalid, textarea:invalid, select:invalid')).catch(() => false);
        const said = bubble || shown.count > shown0.count || (await o.p.locator('[data-sonner-toast]').count()) > 0;
        // the form replaced by an answer in place ("Check your inbox", "Saved") is an answer too
        const text1: string = await o.p.evaluate(MAINTEXT).catch(() => text0);
        const moved = o.p.url() !== url0 || !(await form.count().catch(() => 0)) || (text1 !== text0 && Math.abs(text1.length - text0.length) > 20);
        for (const e of o.errors) await add('major', 'console-error', e);
        for (const r of o.reqs.filter((x) => x.status >= 500)) await add('critical', 'form-server-error', say(r));
        if (mode === 'empty') {
          if (ok2xx.length && k.form.required) await add('major', 'form-validation', `accepted with nothing filled: ${say(ok2xx[0])} sent ${ok2xx[0].sent ?? ''}`);
          else if (!said && !moved && !w.length) await add('major', 'form-feedback', 'submitting it empty does nothing and says nothing');
          else if (ok2xx.length) await add('minor', 'form-validation', `an empty form is saved: ${say(ok2xx[0])}`);
        }
        if (mode === 'invalid') {
          if (ok2xx.length) await add('major', 'form-validation', `invalid data accepted (past dates, negative numbers, bad email, 5,000-character text or .exe file): ${ok2xx[0].path} sent ${ok2xx[0].sent ?? ''}`);
          else if (!said && !moved) await add('major', 'form-feedback', `invalid data is not explained: ${w.map(say).join(' ') || 'no request, no message'}`);
        }
        if (mode === 'valid' || mode === 'hostile') {
          if (ok2xx.length > 1 && mode === 'valid' && new Set(ok2xx.map((r) => `${r.method} ${r.path} ${r.sent}`)).size < ok2xx.length) await add('major', 'form-double-submit', `a double click sends it twice: ${ok2xx[0].method} ${ok2xx[0].path} ×${ok2xx.length}`);
          if (!w.length && !moved && !said) await add('major', 'form-feedback', `submitting does nothing and says nothing. ${notes.join('; ')} ${shown.text}`);
          else if (mode === 'hostile' && (said || shown.count > shown0.count)) { /* refused and said why: right */ }
          else if (w.length && !ok2xx.length) await add(said ? 'minor' : 'major', 'form-rejected', `refused: ${say(w[0])}; the page says "${shown.text}"; sent ${w[0].sent ?? ''}`);
          else if (mode === 'valid' && /password is not right|wrong password|incorrect password/i.test(shown.text)) { /* the tester doesn't know the current password */ }
          else if (!w.length && shown.count > shown0.count) await add('minor', 'form-rejected', `blocked in the page: "${shown.text}" ${notes.join('; ')}`);
          else if (ok2xx.length && !said && !moved) await add('minor', 'form-feedback', `saved (${ok2xx[0].path}) with no message and no move`);
          if (mode === 'hostile' && (await o.p.evaluate(() => (window as any).__xss))) await add('critical', 'security-xss', 'typed HTML runs as script');
        }
        let kept = '';
        if ((mode === 'valid' || mode === 'hostile') && ok2xx.length) {
          const rb = await readBack(c, s.helper, o.reqs);
          for (const x of rb.wrong) await add('major', 'saved-wrong', `what was saved is not what was entered: ${x}`);
          kept = rb.checked ? `read back ${rb.checked}${rb.wrong.length ? `, ${rb.wrong.length} wrong` : ' ok'}` : rb.unread.length ? `not readable back: ${rb.unread[0]}` : '';
        }
        ledger(c, 'form', acct.label, t.id, `${name} (${mode})`, bad ? 'fail' : 'pass', [ok2xx.length ? `saved ${ok2xx[0].path}` : '', kept, ...notes].filter(Boolean).join('; '));
        await o.p.close();
      }
    }
  }
  await s.ctx.close();
}

/* ───────── actions ───────── */
async function actions(browser: any, acct: Account) {
  if (!acct.email) return;
  const s = await context(c, browser, acct);
  if (!s) return;
  const done = new Set<string>();
  for (const t of await targets(s, acct)) {
    const first = await open(s, t.url);
    const keys: string[] = await first.p.locator('[data-cc-action]:visible').evaluateAll((es: Element[]) => Array.from(new Set(es.map((e) => e.getAttribute('data-cc-action')!))));
    await first.p.close();
    for (const key of keys) {
      if (done.has(key)) continue;
      const o = await open(s, t.url);
      const btn = o.p.locator(`[data-cc-action="${key}"]:visible:not([disabled])`).first();
      if (!(await btn.count())) { ledger(c, 'action', acct.label, t.id, key, 'untested', 'disabled for every record shown'); await o.p.close(); continue; }
      done.add(key);
      o.errors.length = 0; o.reqs.length = 0;
      const url0 = o.p.url();
      const before: string = await o.p.evaluate(FINGERPRINT);
      let bad = false;
      const add = async (severity: any, category: string, what: string) => { bad = true; finding(c, { pass: 'actions', role: acct.label, page: t.id, target: key, severity, category, what, steps: `as ${acct.label}, open ${t.url.replace(c.web, '')}, press the "${key}" action and confirm`, shot: await snap(c, o.p, `${t.id}-action`) }); };
      await btn.click({ timeout: 4000 }).catch((e: Error) => add('major', 'unclickable', e.message.split('\n')[0]));
      await o.p.waitForTimeout(1200);
      const dialog = o.p.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').first();
      if (await dialog.count()) {
        const idx: number = await o.p.evaluate(() => Array.from(document.querySelectorAll('form')).findIndex((f) => f.closest('[role="dialog"],[role="alertdialog"]')));
        if (idx >= 0) await fill(o.p, idx, 'valid');
        else for (const f of await dialog.locator('textarea, input:not([type=hidden])').all()) await f.fill('Tested by the exerciser').catch(() => undefined);
        await o.p.waitForTimeout(300);
        await dialog.locator('button:not([disabled])').filter({ hasNotText: /^(cancel|close|back|keep|no)\b/i }).last().click({ timeout: 4000 }).catch(() => undefined);
      }
      await o.p.waitForTimeout(3000);
      const w = writes(o.reqs);
      const after: string = await o.p.evaluate(FINGERPRINT).catch(() => 'navigated');
      for (const e of o.errors) await add('major', 'console-error', e);
      for (const r of o.reqs.filter((x) => x.status >= 400)) await add(r.status >= 500 ? 'critical' : 'major', 'action-rejected', `the button is offered but the API answers ${say(r)}`);
      const rb = await readBack(c, s.helper, o.reqs);
      for (const x of rb.wrong) await add('major', 'saved-wrong', `the action's result is not what is kept: ${x}`);
      if (!w.length && o.p.url() === url0 && before === after) await add('major', 'dead-control', 'the action button does nothing');
      else if (w.some((r) => r.status < 300) && before === after) await add('major', 'stale-ui', 'the action succeeds but the page does not change');
      ledger(c, 'action', acct.label, t.id, key, bad ? 'fail' : 'pass', w.map((r) => `${r.method} ${r.path} ${r.status}`).join('; '));
      await o.p.close();
    }
  }
  await s.ctx.close();
}

const RUN: Record<string, (b: any, a: Account) => Promise<unknown>> = { render, states, auth, controls, forms, actions, elements: (b, a) => elements(c, pages, b, a, fill) };
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  for (const pass of PASSES) {
    for (const acct of accounts) {
      const t0 = Date.now();
      try { await RUN[pass](browser, acct); }
      catch (e) { ledger(c, pass, acct.label, '*', '*', 'untested', `the tester stopped: ${(e as Error).message.split('\n')[0]}`); console.log(`  ! ${pass} ${acct.label} stopped: ${(e as Error).message.split('\n')[0]}`); }
      console.log(`${pass} ${acct.label} done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    if (pass === 'render') writeFileSync(join(c.out, 'elements.json'), JSON.stringify(inventory, null, 1));
  }
} finally {
  await browser.close();
}
process.exit(0);
