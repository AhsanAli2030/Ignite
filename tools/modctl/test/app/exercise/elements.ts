/**
 * The `elements` pass of the interaction tester: every kit element on every page, used as itself.
 *
 * For each element (`[data-el]`) found on a page, a fresh copy of the page is opened and the element is worked the way a
 * person would: its fields typed into, its buttons pressed (a dialog that opens is filled and sent), its cards, rows,
 * handles or canvas dragged, a choice picked. Then:
 *   - console errors, page exceptions, failed assets and API answers of 400+ while it was used;
 *   - every successful write is read back from the API and compared field by field (core.readBack);
 *   - when a write succeeded, the page is reloaded: if the element shows what it showed BEFORE it was used, the change
 *     was lost (it never reached the database, or the page reads a stale copy);
 *   - an element the catalog says is interactive (it has a `run`/`input` prop, is a form field or binds a record) that
 *     has nothing to press, or changes nothing and sends nothing when pressed, is a dead element.
 * One ledger row per element per page (`kind: "element"`), so `elements-ledger.ts` can say for all 123 elements:
 * pass, fail (with findings) or untested (and why).
 */
import { WIDGETS } from '../../../src/app/views/widgets';
import { allowed, context, finding, ledger, readBack, recordUrl, resolveUrl, settle, snap, watched, type Account, type Ctx, type Page_ } from './core';
import { DESTRUCTIVE, valueFor } from './probes';

const SPEC = WIDGETS as Record<string, any>;
/** A few elements mark their root with a shorter name than their catalog key. */
export const ALIAS: Record<string, string> = { price: 'priceSummary', reviews: 'reviewSummary', search: 'searchBar' };
const catalogName = (el: string) => ALIAS[el] ?? el;
/** Chrome and layout elements repeat on every page: use each once per account. */
const CHROME = /^(siteHeader|siteFooter|headerBar|sideBar|brand|navLinks|accountMenu|mobileNav|footer\w*|pageHeader|tabBar|themeToggle|bell|notificationBell|commandPalette|breadcrumbs|languageSwitch|workspaceSwitcher)$/;
/** Elements worked by dragging (pointer), with the part to pick up. */
const DRAG: Record<string, string> = {
  board: '[data-part="card"]', sortableList: '[data-part="item"], [data-part="handle"]', gantt: '[data-part="bar"]',
  schedule: '[data-part="event"], [data-part="item"]', plan: '[data-part="item"], [data-part="table"], [data-part="seat"]',
  whiteboard: '[data-part="sticky"], [data-part="note"], [data-part="item"]', tree: '[data-part="node"], [data-part="item"], [data-part="row"]',
  availabilityGrid: '[data-part="cell"], [data-part="slot"]', imageCompare: '[data-part="handle"], [role="slider"]',
  sketch: 'canvas', signaturePad: 'canvas', range: '[role="slider"]', whiteboardCanvas: 'canvas',
};
const MAX_PER_PAGE = 30;
const MAX_BUTTONS = 5;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==', 'base64');

/** The catalog says a person uses it (not only reads it). */
export function interactive(el: string): boolean {
  const w = SPEC[el];
  if (!w) return false;
  if (w.form || w.binds || DRAG[el]) return true;
  return Object.values(w.props ?? {}).some((p: any) => ['run', 'input'].includes(p?.kind?.k));
}

/** Roots of each element on the page: one per element name (the first visible one), stamped data-exr. */
const ROOTS = () => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const out: { el: string; i: number; count: number; inForm: boolean }[] = [];
  const by = new Map<string, number>();
  let i = 0;
  for (const e of Array.from(document.querySelectorAll('[data-el]'))) {
    const el = e.getAttribute('data-el')!;
    // a root: the element's outermost node (its parent is not part of the same element)
    if (e.parentElement?.closest(`[data-el="${el}"]`)) continue;
    by.set(el, (by.get(el) ?? 0) + 1);
    if (out.some((o) => o.el === el) || !vis(e)) continue;
    e.setAttribute('data-exr', String(i));
    out.push({ el, i: i++, count: 0, inForm: !!e.closest('form') });
  }
  for (const o of out) o.count = by.get(o.el) ?? 1;
  return out;
};

/** What a person could see change inside one element. */
const LOOK = (root: Element) => {
  const attrs = Array.from(root.querySelectorAll('[aria-expanded],[aria-selected],[aria-pressed],[aria-checked],[data-state],[aria-current],[aria-valuenow]'))
    .map((e) => ['aria-expanded', 'aria-selected', 'aria-pressed', 'aria-checked', 'data-state', 'aria-current', 'aria-valuenow'].map((a) => e.getAttribute(a) ?? '').join(',')).join(';');
  const values = Array.from(root.querySelectorAll<HTMLInputElement>('input,select,textarea')).map((e) => `${e.value}${e.checked}`).join(';');
  const styles = Array.from(root.querySelectorAll<HTMLElement>('[style]')).map((e) => e.getAttribute('style')).join(';');
  const canvas = Array.from(root.querySelectorAll('canvas')).map((c) => { try { return (c as HTMLCanvasElement).toDataURL().length; } catch { return 0; } }).join(',');
  return { text: (root as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), rest: `${attrs}|${values}|${styles}|${canvas}|${root.querySelectorAll('*').length}` };
};

/** Things to press inside one element, stamped data-exb. */
const BUTTONS = (root: Element) => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  let i = 0;
  const sel = 'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="option"], [role="menuitem"], [role="gridcell"] button, summary';
  // the element may itself be the control (a date field's trigger)
  return [...(root.matches(sel) ? [root as HTMLElement] : []), ...Array.from(root.querySelectorAll<HTMLElement>(sel))]
    .filter((e) => vis(e) && !(e as HTMLButtonElement).disabled && e.getAttribute('aria-disabled') !== 'true')
    .map((e) => { e.setAttribute('data-exb', String(i)); return { i: i++, label: (e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 50), submit: e.getAttribute('type') === 'submit' }; });
};

/** Fields inside one element that are not part of an outer form, stamped data-exi. */
const INPUTS = (root: Element) => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  let i = 0;
  const sel = 'input:not([type=hidden]), textarea, select, [contenteditable="true"]';
  return [...(root.matches(sel) ? [root as HTMLInputElement] : []), ...Array.from(root.querySelectorAll<HTMLInputElement>(sel))]
    .filter((e) => (e.type === 'file' || vis(e)) && !e.disabled && !e.readOnly)
    .map((e) => { e.setAttribute('data-exi', String(i)); return { i: i++, tag: e.tagName.toLowerCase(), type: (e.getAttribute('type') ?? '').toLowerCase(), label: (e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('name') || '').slice(0, 50), editable: e.getAttribute('contenteditable') === 'true' }; });
};

type Fill = (p: any, formIndex: number, mode: 'valid') => Promise<string[]>;

export async function elements(c: Ctx, pages: Page_[], browser: any, acct: Account, fill?: Fill) {
  const s = await context(c, browser, acct);
  if (!s) return;
  const used = new Map<string, number>(); // element → pages it was worked on (at most 2 per account)
  for (const page of pages) {
    if (!allowed(c, page, acct.role)) continue;
    if (acct.email && page.id === c.fe.auth.signInPage) continue;
    const url = await resolveUrl(c, s.helper, page).catch(() => undefined);
    if (!url) continue;
    const first = await watched(c, s.ctx);
    await first.p.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 }).catch(() => undefined);
    await settle(first.p);
    await first.p.locator('main [data-el]').first().waitFor({ state: 'visible', timeout: 20_000 }).catch(() => undefined);
    await first.p.waitForTimeout(500);
    const roots: any[] = await first.p.evaluate(ROOTS).catch(() => []);
    await first.p.close();
    let n = 0;
    for (const r of roots) {
      const el: string = r.el;
      if (!SPEC[catalogName(el)]) continue; // a part name of a page-level block, not a catalog element
      const times = used.get(el) ?? 0;
      if (times >= (CHROME.test(el) ? 1 : 2)) { ledger(c, 'element', acct.label, page.id, catalogName(el), 'pass', 'seen again; worked on earlier pages'); continue; }
      if (++n > MAX_PER_PAGE) { ledger(c, 'element', acct.label, page.id, catalogName(el), 'untested', `over the ${MAX_PER_PAGE} elements per page limit`); continue; }
      used.set(el, times + 1);
      await work(c, s, acct, page, url, el, fill).catch((e) => ledger(c, 'element', acct.label, page.id, catalogName(el), 'untested', `the tester stopped: ${(e as Error).message.split('\n')[0].slice(0, 160)}`));
    }
  }
  await s.ctx.close();
}

async function work(c: Ctx, s: { ctx: any; helper: any }, acct: Account, page: Page_, url: string, el: string, fill?: Fill) {
  const o = await watched(c, s.ctx);
  const p = o.p;
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await settle(p);
  // a page that renders in steps (a workspace loads first): wait for this element before looking for it
  await p.locator(`[data-el="${el}"]`).first().waitFor({ state: 'visible', timeout: 20_000 }).catch(() => undefined);
  await p.evaluate(ROOTS);
  const root = p.locator(`[data-el="${el}"][data-exr]`).first();
  if (!(await root.count())) { const shot = await snap(c, p, `${page.id}-${el}-missing`); ledger(c, 'element', acct.label, page.id, catalogName(el), 'untested', `not found again after reload (at ${p.url().replace(c.web, '')}, ${shot})`); await p.close(); return; }
  await root.scrollIntoViewIfNeeded().catch(() => undefined);
  await p.waitForTimeout(300);
  const steps: string[] = [];
  let bad = false;
  const add = async (severity: any, category: string, what: string) => {
    bad = true;
    finding(c, { pass: 'elements', role: acct.label, page: page.id, target: catalogName(el), severity, category, what, steps: `as ${acct.label}, open ${url.replace(c.web, '')}; on the ${el}: ${steps.join(', ') || 'look at it'}`, shot: await snap(c, p, `${page.id}-${el}-${category}`) });
  };
  const errors0 = [...o.errors];
  for (const e of errors0) await add('major', 'console-error', `before it is used: ${e}`);
  o.errors.length = 0; o.reqs.length = 0;
  const before = await root.evaluate(LOOK);
  const acts0 = o.activity();
  const url0 = p.url();
  const inForm: boolean = await root.evaluate((e: Element) => !!e.closest('form'));
  const wants = interactive(catalogName(el));

  // 1. drag
  if (DRAG[el]) {
    const grip = (await root.locator('[data-drag-id]').count()) ? root.locator('[data-drag-id]').first() : root.locator(DRAG[el]).first();
    const box = (await grip.count()) ? await grip.boundingBox() : await root.boundingBox();
    if (box) {
      const x = box.x + Math.min(box.width / 2, 30), y = box.y + box.height / 2;
      const rbox = (await root.boundingBox())!;
      // a board's card goes to the next column; anything else moves right and down inside the element
      let tx = Math.min(x + 160, rbox.x + rbox.width - 10), ty = Math.min(y + 70, rbox.y + rbox.height - 10);
      if (el === 'board') { const cols = root.locator('[data-part="cards"]'); if ((await cols.count()) > 1) { const b = await cols.nth(1).boundingBox(); if (b) { tx = b.x + b.width / 2; ty = b.y + Math.min(40, b.height / 2); } } }
      if (el === 'sortableList') { const items = root.locator('[data-part="item"]'); const k = await items.count(); if (k > 1) { const b = await items.nth(k - 1).boundingBox(); if (b) { tx = x; ty = b.y + b.height - 4; } } }
      await p.mouse.move(x, y); await p.mouse.down();
      for (let i = 1; i <= 12; i++) await p.mouse.move(x + ((tx - x) * i) / 12, y + ((ty - y) * i) / 12 + (el === 'sketch' || el === 'signaturePad' ? (i % 2 ? 12 : -12) : 0));
      await p.mouse.up();
      steps.push(`drag from (${Math.round(x)},${Math.round(y)}) to (${Math.round(tx)},${Math.round(ty)})`);
      await p.waitForTimeout(1500);
    }
  }
  // 2. its own fields
  const inputs: any[] = await root.evaluate(INPUTS);
  for (const f of inputs.slice(0, 6)) {
    const loc = root.locator(`[data-exi="${f.i}"]`);
    try {
      if (f.type === 'file') { await loc.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG }); steps.push('attach photo.png'); }
      else if (f.tag === 'select') { const v = await loc.locator('option').evaluateAll((os: HTMLOptionElement[]) => os.map((x) => x.value).filter(Boolean)); if (v.length) { await loc.selectOption(v[Math.min(1, v.length - 1)]); steps.push(`choose "${v[Math.min(1, v.length - 1)]}"`); } }
      else if (f.type === 'checkbox' || f.type === 'radio') { await loc.click({ timeout: 2000 }); steps.push(`tick ${f.label || f.type}`); }
      else if (f.type === 'range') { await loc.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); steps.push('slide right'); }
      else if (f.type === 'color') { await loc.fill('#336699'); steps.push('pick #336699'); }
      else if (f.editable) { await loc.click({ timeout: 2000 }); await p.keyboard.insertText(valueFor('text', f.label, 'valid')); steps.push(`type into ${f.label || 'the editor'}`); }
      else { await loc.fill(valueFor(f.type, f.label, 'valid'), { timeout: 2000 }); steps.push(`type into "${f.label || f.type || f.tag}"`); }
    } catch { /* covered by the dead-element check below */ }
  }
  if (inputs.length && !inForm) { await p.keyboard.press('Enter').catch(() => undefined); await p.waitForTimeout(1200); }
  // 3. its buttons, one of each label (a calendar's 31 days are one)
  const btns: any[] = await root.evaluate(BUTTONS).catch(() => []);
  const seen = new Set<string>();
  let pressed = 0;
  for (const b of btns) {
    const k = b.label.replace(/\d+/g, '#');
    if (seen.has(k) || DESTRUCTIVE.test(b.label) || (b.submit && !inForm)) continue;
    if (pressed >= MAX_BUTTONS) break;
    seen.add(k);
    const loc = p.locator(`[data-exb="${b.i}"]`);
    if (!(await loc.count()) || !(await loc.isVisible().catch(() => false))) continue;
    pressed++;
    steps.push(`press "${b.label || '(unnamed)'}"`);
    let popup = false;
    for (const ev of ['download', 'popup', 'dialog', 'filechooser']) p.once(ev, (d: any) => { popup = true; if (ev === 'dialog') d.dismiss().catch(() => undefined); if (ev === 'popup') d.close().catch(() => undefined); });
    await loc.click({ timeout: 3000 }).catch(() => undefined);
    await p.waitForTimeout(700);
    if (popup) steps.push('(it opened a download/window)');
    if (p.url().split('#')[0] !== url0.split('#')[0]) { steps.push(`(it went to ${p.url().replace(c.web, '')})`); break; }
    // a dialog it opened: fill and send it, then close what is left
    const dialog = p.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').first();
    if (await dialog.count()) {
      const idx: number = await p.evaluate(() => Array.from(document.querySelectorAll('form')).findIndex((f) => f.closest('[role="dialog"],[role="alertdialog"]')));
      if (idx >= 0 && fill) {
        await fill(p, idx, 'valid');
        await p.locator('form').nth(idx).locator('button[type="submit"], button:not([type])').last().click({ timeout: 3000 }).catch(() => undefined);
        steps.push('fill and send the dialog');
        await p.waitForTimeout(2000);
      }
      if (await p.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    }
    if (!(await root.count())) break;
  }
  // 4. a form field: send the form it sits in, filled
  if (inForm && fill) {
    const idx: number = await root.evaluate((e: Element) => Array.from(document.querySelectorAll('form')).indexOf(e.closest('form')!));
    if (idx >= 0) {
      // fill the other fields, then work this one again (filling may have reset it)
      await fill(p, idx, 'valid');
      await p.locator('form').nth(idx).locator('button[type="submit"], button:not([type])').last().click({ timeout: 3000 }).catch(() => undefined);
      steps.push('fill the rest of the form and send it');
      await p.waitForTimeout(3000);
    }
  }
  await p.waitForTimeout(800);
  const moved = p.url() !== url0;
  const after = moved ? null : await root.evaluate(LOOK).catch(() => null);
  const writes = o.reqs.filter((r) => r.method !== 'GET' && r.method !== 'OPTIONS' && !r.path.startsWith('/auth/'));
  const ok = writes.filter((r) => r.status < 300);
  for (const e of o.errors) await add('major', 'console-error', e);
  // a refusal the page explains (a wrong current password, a field the server rejects with a message shown) is the
  // app working: only a refusal nobody is told about, or a server error, is a finding
  const told: { count: number } = await p.evaluate(() => ({ count: document.querySelectorAll('[role="alert"], [aria-invalid="true"], [data-sonner-toast][data-type="error"], .text-destructive, [id$="-error"]').length })).catch(() => ({ count: 0 }));
  for (const r of o.reqs.filter((x) => x.status >= 400 && !(!acct.email && /^\/auth\/(me|refresh)$/.test(x.path)) && !(x.status < 500 && x.status !== 403 && x.status !== 404 && told.count > 0) && !(x.status === 401 && /^\/auth\/login$/.test(x.path)))) {
    await add(r.status >= 500 ? 'critical' : r.status === 403 || r.status === 401 ? 'major' : 'major', r.status >= 500 ? 'api-error' : 'api-refused', `${r.method} ${r.path} → ${r.status} ${r.body ?? ''}`.slice(0, 300));
  }
  const changed = moved || !after || after.text !== before.text || after.rest !== before.rest || o.activity() > acts0;
  const controls = DRAG[el] || inputs.length || pressed || inForm;
  if (wants && !controls) await add('minor', 'dead-element', 'the catalog says it is used, but it shows nothing to press, type into or drag');
  else if (wants && controls && !changed) await add('major', 'dead-element', 'using it changes nothing and sends nothing');
  // 5. read back what was written; reload and see that it stayed
  let note = writes.length ? writes.map((r) => `${r.method} ${r.path} ${r.status}`).slice(0, 4).join('; ') : changed ? 'responds' : 'display';
  if (ok.length) {
    const rb = await readBack(c, s.helper, o.reqs);
    for (const x of rb.wrong) await add('major', 'saved-wrong', `what was saved is not what was entered: ${x}`);
    note += rb.checked ? `; read back ${rb.checked}${rb.wrong.length ? ` (${rb.wrong.length} wrong)` : ' ok'}` : '';
    if (!moved && after && after.text !== before.text && ok.some((r) => recordUrl(c, r.path, r.resp))) {
      await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await settle(p);
      await p.evaluate(ROOTS).catch(() => undefined);
      const again = p.locator(`[data-el="${el}"][data-exr]`).first();
      const reloaded = (await again.count()) ? await again.evaluate(LOOK).catch(() => null) : null;
      if (reloaded && reloaded.text === before.text && after.text !== before.text && !/toast|saved|sent/i.test(after.text.slice(0, 0))) {
        steps.push('reload the page');
        await add('major', 'lost-on-reload', `the change was answered ${ok[0].status} but after a reload the ${el} shows what it showed before`);
      } else note += '; kept after reload';
    }
  }
  ledger(c, 'element', acct.label, page.id, catalogName(el), bad ? 'fail' : 'pass', note);
  await p.close();
}
