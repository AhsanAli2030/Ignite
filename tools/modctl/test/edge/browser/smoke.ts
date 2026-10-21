/**
 * Browser smoke over a generated module — Playwright driving the installed
 * Chrome (headless, America/New_York so date bugs west of UTC show up).
 * Every interaction is located through what the generator emits: FormItem /
 * FormLabel data-slots, "Add <noun>" header buttons, "Open menu" row menus.
 * A step whose element can't be found is INCONCLUSIVE, never a bug.
 */
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ModuleDef, NormalizedField } from '../../../src/gen/def';
import { label, normalizeEntityFields, resolveRelationLabels } from '../../../src/gen/fields';
import { listFiltersFor } from '../../../src/gen/list-query';
import { normalizePresentation, normalizeWorkflows, type WorkflowDoc } from '../../../src/gen/workflow';
import type { Check, Session } from '../api/smoke';
import { CHROME, PLAYWRIGHT } from '../lib/env';

export interface BrowserOpts {
  web: string; // http://localhost:3600
  api: string; // http://localhost:3601/apis/v1
  webRoot: string; // gen-projects/<p>/web
  def: ModuleDef;
  doc: WorkflowDoc | null;
  logins: { key: string; role: string; email: string; password: string }[];
  shots: string;
  sessions: Map<string, Session>;
  /** model → '<mod>/<plural>' from the generated controllers. */
  apiBases: Map<string, string>;
  light?: boolean; // catalog mode: visit + sort + open/cancel dialogs only
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>window.__edgeXss=1</script></svg>');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pages(webRoot: string, mod: string): string[] {
  const dir = join(webRoot, 'src', 'app', '(app)', mod);
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n === 'page.tsx') out.push(`/${mod}/${relative(dir, d)}`.replace(/\/$/, ''));
    }
  };
  if (existsSync(dir)) walk(dir);
  return out.sort();
}

export async function browserSmoke(o: BrowserOpts): Promise<Check[]> {
  const { chromium } = await import(PLAYWRIGHT);
  const checks: Check[] = [];
  const mod = o.def.name;
  const add = (c: Omit<Check, 'module' | 'area'> & { area?: string }) => checks.push({ module: mod, area: c.area ?? 'browser', ...c } as Check);
  mkdirSync(o.shots, { recursive: true });
  const labels = resolveRelationLabels(o.def);
  const workflows = o.doc ? normalizeWorkflows(o.doc) : [];
  const presentation = o.doc ? normalizePresentation(o.doc) : { ui: [], views: [] };
  const routes = pages(o.webRoot, mod);
  const kebab = (m: string) => m.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();
  const entityByRoute = new Map(o.def.entities.map((e) => [`/${mod}/${kebab(e.model)}`, e]));
  const admin = o.sessions.get('ADMIN')!;

  // In a multi-module project only this module's roles mean anything here:
  // another module's role sees an empty sidebar and a 403 on every list.
  const defText = JSON.stringify([o.def, o.doc]);
  const logins = o.logins.filter((l) => l.role === 'ADMIN' || new RegExp(`(^|[^A-Za-z0-9_])${esc(l.role)}([^A-Za-z0-9_]|$)`).test(defText));
  // A route check that outlives its budget is a harness failure (renderer hang,
  // Chrome gone): record it and start a fresh session instead of waiting forever.
  const budget = o.light ? 150_000 : 600_000;
  let epoch = 0;
  const outerAdd = add;

  // Chrome occasionally fails to come up (seen once under load); try again before giving up.
  const launch = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await chromium.launch({ executablePath: CHROME, headless: true, timeout: 90_000 });
      } catch (e) {
        if (attempt >= 3) throw e;
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  };
  let browser = await launch();
  try {
    for (const login of logins) {
      const errors: string[] = [];
      const bad: string[] = [];
      let ctx: any;
      let page: any;
      let currentRoute = '';
      const issuedOn = new WeakMap<object, string>();
      const open = async (): Promise<boolean> => {
        if (!browser.isConnected()) browser = await launch();
        ctx = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 1440, height: 1000 } });
        page = await ctx.newPage();
        // Log in from inside the page (Playwright's request context mis-parses
        // set-cookie under bun) — the browser stores the httpOnly cookies itself.
        await page.goto(`${o.web}/login`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
        const loginStatus: number = await page.evaluate(
          async ([api, email, password]: string[]) => (await fetch(`${api}/auth/login`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).status,
          [o.api, login.email, login.password],
        );
        if (loginStatus >= 300) {
          add({ role: login.key, name: `login ${login.email}`, expected: '201', actual: String(loginStatus), ok: false, cls: 'INCONCLUSIVE' });
          await ctx.close();
          return false;
        }
        // "Failed to load resource" console lines carry no URL — the response
        // listener below records the URL instead (seeded fake file keys excluded).
        page.on('console', (m: any) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
        page.on('pageerror', (e: Error) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
        // a late response to the previous page (a sort click) belongs to that page
        page.on('request', (q: any) => issuedOn.set(q, currentRoute));
        page.on('response', (r: any) => {
          if (issuedOn.get(r.request()) !== currentRoute) return;
          const u: string = r.url();
          if (r.status() < 400 || u.endsWith('/auth/refresh') || u.includes('/auth/me') || /\/api\/files\/seed-/.test(u)) return;
          if (u.includes('/apis/v1/') || u.startsWith(o.web)) bad.push(`${r.status()} ${r.request().method()} ${u.replace(o.api, '').replace(o.web, '')}`);
        });
        return true;
      };
      // A dead Chrome can still look connected: on a timeout start a new one and try once more.
      const openFresh = async (what: string): Promise<boolean> => {
        try {
          return await within(open(), 90_000, what);
        } catch {
          await within(browser.close(), 15_000, 'close browser').catch(() => {});
          browser = await launch();
          return within(open(), 90_000, `${what}, with a new Chrome`);
        }
      };
      const opened = await openFresh(`login ${login.key}`).catch((e) => {
        add({ role: login.key, area: 'harness', name: `login ${login.email}`, expected: 'session', actual: (e as Error).message.slice(0, 200), ok: false, cls: 'HARNESS_ERROR' });
        return false;
      });
      if (!opened) continue;

      // A non-admin visits what it can click: this module's links in its sidebar.
      let visit = routes;
      if (login.role !== 'ADMIN' && routes.length) {
        const hrefs: string[] = await within(
          (async () => {
            await page.goto(`${o.web}${routes[0]}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
            await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
            return page.evaluate((m: string) => [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).pathname).filter((p) => p.startsWith(`/${m}/`)), mod);
          })(),
          90_000,
          'read sidebar',
        ).catch(() => []);
        visit = routes.filter((r) => hrefs.includes(r));
        console.log(`    ${login.key}: ${visit.length} of ${routes.length} ${mod} routes in the sidebar`);
      }

      // ---- every route -------------------------------------------------------------
      const checkRoute = async (route: string, page: any, my: number) => {
        // a check abandoned after its budget must not report into the next one
        const add = (c: Parameters<typeof outerAdd>[0]) => { if (my === epoch) outerAdd(c); };
        currentRoute = route;
        errors.length = 0;
        bad.length = 0;
        let nav = 0;
        const onNav = (f: any) => { if (f === page.mainFrame()) nav++; };
        page.on('framenavigated', onNav);
        try {
          await page.goto(`${o.web}${route}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
          await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
          await page.waitForTimeout(1200);
        } catch (e) {
          add({ role: login.key, name: `open ${route}`, path: route, expected: 'loads', actual: (e as Error).message.slice(0, 200), ok: false });
          page.off('framenavigated', onNav);
          return;
        }
        page.off('framenavigated', onNav);
        const text = await page.innerText('body').catch(() => '');
        // The dev portal always exists (it hosts the "N" indicator) — an error is
        // only real when its shadow root reports one.
        const portalText: string = await page.evaluate(() => (document.querySelector('nextjs-portal') as any)?.shadowRoot?.textContent ?? '').catch(() => '');
        const overlay = /Unhandled Runtime Error|Runtime Error|Build Error|Console Error|\b\d+\s+Issues?\b/.test(portalText) ? 1 : 0;
        const shot = join(o.shots, `${login.key.replace(/\W/g, '_')}${route.replace(/\//g, '_')}.png`);
        await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
        const symptoms = [
          overlay > 0 && 'Next.js error overlay',
          /\bNaN\b/.test(text) && 'NaN on page',
          /Invalid Date/.test(text) && 'Invalid Date on page',
          /\[object Object\]/.test(text) && '[object Object] on page',
          /Application error|Unhandled Runtime Error/.test(text) && 'application error',
          nav > 5 && `redirect loop (${nav} navigations)`,
          page.url().includes('/login') && 'bounced to /login',
          ...errors.slice(0, 3),
          ...bad.slice(0, 3).map((b) => `API ${b}`),
        ].filter(Boolean) as string[];
        add({ role: login.key, name: `render ${route}`, path: route, expected: 'clean', actual: symptoms.length ? symptoms.join(' | ') : 'clean', ok: symptoms.length === 0, detail: shot });

        const ent = entityByRoute.get(route);
        if (!ent || page.url().includes('/login')) return;
        const fields = normalizeEntityFields(ent, labels);
        const wf = workflows.find((w) => w.subject === ent.model);

        // ---- facet filters (W1) ---------------------------------------------------------
        const filters = listFiltersFor(ent, fields, wf);
        if ((filters.facets?.length ?? 0) > 0 || wf) {
          const want = [...(filters.facets ?? []).map((f) => label(f.field)), ...(wf ? ['State'] : [])];
          const found: string[] = [];
          for (const w of want) {
            const n = await page.locator('button:not(thead button)').filter({ hasText: new RegExp(`^\\s*${esc(w)}\\s*$`) }).count();
            if (n > 0) found.push(w);
          }
          add({ role: login.key, name: `facet filters on ${route} (${want.join(', ')})`, path: route, expected: 'filter controls present', actual: found.length ? `present: ${found.join(', ')}` : 'none rendered', ok: found.length > 0, hyp: ['W1'] });
        }

        // ---- sortable headers (A3) ---------------------------------------------------------
        const headers = page.locator('thead button');
        const hc = Math.min(await headers.count(), 25);
        for (let i = 0; i < hc; i++) {
          const h = headers.nth(i);
          const name = (await h.innerText().catch(() => '')).trim();
          if (!name) continue;
          const respP = page.waitForResponse((r: any) => r.url().includes('sort='), { timeout: 8000 }).catch(() => null);
          await h.click({ timeout: 5000 }).catch(() => {});
          const resp = await respP;
          await page.waitForTimeout(400);
          if (!resp) continue;
          const st = resp.status();
          const noResults = await page.getByText('No results', { exact: false }).count();
          add({ role: login.key, name: `sort header "${name}" on ${route}`, path: resp.url().replace(o.api, ''), expected: '200 and rows shown', actual: `${st}${noResults ? ' + "No results"' : ''}`, ok: st === 200 && !noResults, hyp: ['A3', 'W9'] });
        }

        if (login.role !== 'ADMIN' || o.light) {
          // light: open and cancel the create dialog
          const addBtn = page.getByRole('button', { name: /^Add / }).first();
          if (o.light && (await addBtn.count())) {
            await addBtn.click().catch(() => {});
            const dlg = page.locator('[role=dialog]');
            const opened = await dlg.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
            add({ role: login.key, name: `open create dialog on ${route}`, path: route, expected: 'dialog opens', actual: opened ? 'opens' : 'no dialog', ok: opened });
            await page.keyboard.press('Escape').catch(() => {});
          }
          return;
        }

        // ---- create through the real form (required-only, then full) ---------------------
        const variantForm = presentation.ui.find((u) => u.entity === ent.model && u.roles.includes(login.role))?.form;
        const formFields = (variantForm ?? ent.ui?.form ?? []).map((n) => fields.find((f) => f.name === n)).filter((f): f is NormalizedField => !!f);
        const base = `/${mod}/`;
        for (const mode of ['required', 'full'] as const) {
          const addBtn = page.getByRole('button', { name: /^Add / }).first();
          if (!(await addBtn.count())) break;
          await addBtn.click().catch(() => {});
          const dlg = page.locator('[role=dialog]').last();
          if (!(await dlg.waitFor({ timeout: 10_000 }).then(() => true).catch(() => false))) {
            add({ role: login.key, name: `create dialog on ${route}`, expected: 'opens', actual: 'no dialog', ok: false, cls: 'INCONCLUSIVE' });
            break;
          }
          const tk = `ui${Date.now().toString(36)}`;
          const expectations: Record<string, unknown> = {};
          const unfilled: string[] = [];
          for (const nf of formFields) {
            const required = !nf.optional && nf.default === undefined;
            if (mode === 'required' && !required) continue;
            const item = dlg.locator('[data-slot=form-item]').filter({ has: page.locator('[data-slot=form-label]', { hasText: new RegExp(`^\\s*${esc(label(nf.name))}\\s*\\*?\\s*$`) }) }).first();
            if (!(await item.count())) { unfilled.push(nf.name); continue; }
            try {
              await fill(page, item, nf, tk, expectations);
            } catch (e) {
              unfilled.push(`${nf.name} (${(e as Error).message.slice(0, 60)})`);
            }
          }
          for (const [k, shows] of Object.entries(expectations).filter(([k]) => k.endsWith('__typedShows'))) {
            const field = k.replace('__typedShows', '');
            add({ role: login.key, area: 'browser-data', name: `type "12.34" key by key into money field ${field} on ${route}`, expected: '12.34', actual: String(shows), ok: String(shows).replace(/[^\d.]/g, '') === '12.34', hyp: ['W6'], cls: String(shows).replace(/[^\d.]/g, '') === '12.34' ? undefined : 'INPUT_MANGLED' });
          }
          const postP = page.waitForResponse((r: any) => r.request().method() === 'POST' && r.url().includes(`/apis/v1${base}`) && !r.url().includes('/transition/'), { timeout: 12_000 }).catch(() => null);
          await dlg.locator('button[type=submit]').click().catch(() => {});
          const post = await postP;
          if (!post) {
            const msgs = (await dlg.locator('[data-slot=form-message]').allInnerTexts().catch(() => [])).filter(Boolean);
            add({ role: login.key, name: `create via form (${mode} fields) on ${route}`, path: route, expected: 'POST sent', actual: msgs.length ? `blocked by validation: ${msgs.join('; ').slice(0, 300)}` : 'nothing sent and no message shown', ok: false, cls: msgs.length ? 'FORM_VALIDATION' : 'SILENT_SUBMIT_BLOCK', hyp: ['W4', 'W6'], detail: unfilled.length ? `could not fill: ${unfilled.join(', ')}` : undefined });
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(300);
            continue;
          }
          const status = post.status();
          await page.waitForTimeout(600);
          const stillOpen = await dlg.isVisible().catch(() => false);
          const toast = (await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])).join(' | ');
          let body: any = null;
          try { body = await post.json(); } catch {}
          const sent = post.request().postDataJSON?.() ?? null;
          add({
            role: login.key, name: `create via form (${mode} fields) on ${route}`, method: 'POST', path: post.url().replace(o.api, ''), expected: '201', actual: `${status}${status >= 300 ? ` (dialog ${stillOpen ? 'kept open' : 'CLOSED — input lost'}; toast: ${toast.slice(0, 80)})` : ''}`,
            ok: status === 201, hyp: status >= 300 ? ['A1', 'W5'] : undefined, cls: status >= 300 && !stillOpen ? 'FAILED_SAVE_LOSES_INPUT' : undefined,
            detail: status >= 300 ? `sent ${JSON.stringify(sent).slice(0, 700)} → ${JSON.stringify(body).slice(0, 300)}` : undefined,
          });
          if (status === 201 && body?.id) {
            // what reached the database vs what the user typed
            const row = (await admin.call('GET', `/${post.url().split('/apis/v1/')[1].split('?')[0]}/${body.id}`)).body ?? {};
            for (const [k, want] of Object.entries(expectations)) {
              if (k.includes('__')) continue; // typing observations are reported separately
              const got = row[k];
              let same = JSON.stringify(got) === JSON.stringify(want);
              if (typeof want === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(want)) same = typeof got === 'string' && got.slice(0, 10) === want;
              if (typeof want === 'string' && /^\d{2}:\d{2}$/.test(want)) same = typeof got === 'string' && got.slice(11, 16) === want;
              if (!same) add({ role: login.key, area: 'browser-data', name: `typed ${k} on ${route}`, expected: JSON.stringify(want), actual: JSON.stringify(got), ok: false, hyp: k.toLowerCase().includes('cents') ? ['W6'] : ['W3'] });
            }
          }
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(300);
        }

        // ---- edit, change nothing, save (W2/W3) --------------------------------------------
        const apiBase = o.apiBases.get(ent.model);
        const rowsBefore = apiBase ? (await admin.call('GET', `/${apiBase}?limit=10`)).body?.data ?? [] : [];
        const menu = page.locator('button', { has: page.locator('span.sr-only', { hasText: 'Open menu' }) }).first();
        if (rowsBefore.length && (await menu.count())) {
          // the first visible row: find its id via the API listing in the same default order
          await menu.click().catch(() => {});
          const editItem = page.getByRole('menuitem', { name: /^Edit/ }).first();
          if (await editItem.count()) {
            await editItem.click().catch(() => {});
            const dlg = page.locator('[role=dialog]').last();
            if (await dlg.waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
              const patchP = page.waitForResponse((r: any) => r.request().method() === 'PATCH', { timeout: 10_000 }).catch(() => null);
              await dlg.locator('button[type=submit]').click().catch(() => {});
              const patch = await patchP;
              if (!patch) {
                const msgs = (await dlg.locator('[data-slot=form-message]').allInnerTexts().catch(() => [])).filter(Boolean);
                add({ role: login.key, name: `edit + save unchanged on ${route}`, path: route, expected: 'PATCH sent', actual: msgs.length ? `blocked: ${msgs.join('; ').slice(0, 200)}` : 'nothing sent, no message', ok: false, cls: msgs.length ? 'FORM_VALIDATION' : 'SILENT_SUBMIT_BLOCK', hyp: ['W2', 'W4'] });
              } else {
                const id = patch.url().split('/').pop()!.split('?')[0];
                const apiBase = patch.url().split('/apis/v1/')[1].split('?')[0].replace(/\/[^/]+$/, '');
                const before = rowsBefore.find((r: any) => r.id === id);
                const after = (await admin.call('GET', `/${apiBase}/${id}`)).body;
                const keys = formFields.map((f) => (f.type === 'relation' ? `${f.name}Id` : f.name));
                const changed = before
                  ? keys.filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after?.[k] ?? null)).map((k) => `${k}: ${JSON.stringify(before[k] ?? null)} → ${JSON.stringify(after?.[k] ?? null)}`)
                  : [];
                add({ role: login.key, area: 'browser-data', name: `edit + save unchanged on ${route}`, path: patch.url().replace(o.api, ''), expected: '200, row unchanged', actual: `${patch.status()}${changed.length ? `; changed ${changed.join('; ')}` : before ? '; unchanged' : '; (row not in first API page, diff skipped)'}`, ok: patch.status() === 200 && changed.length === 0, hyp: ['W2', 'W3', 'A1'], cls: changed.length ? 'DATA_CORRUPTION' : undefined });
              }
              await page.keyboard.press('Escape').catch(() => {});
            }
          } else await page.keyboard.press('Escape').catch(() => {});
        }

        // ---- a workflow transition through its dialog (W4) -----------------------------------
        // Find (via the API) a row sitting in the from-state of a note-only
        // transition, narrow the table to it with the search box, then drive the dialog.
        const noteOnlyT = wf?.transitions.find((t) => t.pre?.requireNote && !(t.pre?.requireFields?.length));
        const titleField = fields.find((f) => (f.type === 'string' || f.type === 'text') && (ent.ui?.list ?? []).includes(f.name));
        if (wf && noteOnlyT && apiBase && titleField) {
          const target = (await admin.call('GET', `/${apiBase}?state=${noteOnlyT.from.join(',')}&limit=1`)).body?.data?.[0];
          if (target) {
            await page.getByPlaceholder(/^Search/).first().fill(String(target[titleField.name])).catch(() => {});
            await page.waitForTimeout(1500);
          }
          const wfMenus = page.locator('button', { has: page.locator('span.sr-only', { hasText: 'Open workflow menu' }) });
          const n = target ? Math.min(await wfMenus.count(), 3) : 0;
          let tried = false;
          for (let i = 0; i < n && !tried; i++) {
            await wfMenus.nth(i).click().catch(() => {});
            const items = page.getByRole('menuitem');
            const names = (await items.allInnerTexts().catch(() => [])).map((s) => s.trim());
            const noteOnly = names.some((nm) => nm.toLowerCase().startsWith(label(noteOnlyT.action).toLowerCase())) ? noteOnlyT : undefined;
            if (!noteOnly) { await page.keyboard.press('Escape').catch(() => {}); continue; }
            tried = true;
            await items.filter({ hasText: new RegExp(`^\\s*${esc(label(noteOnly.action))}`, 'i') }).first().click().catch(() => {});
            const dlg = page.locator('[role=dialog]').last();
            if (!(await dlg.waitFor({ timeout: 8000 }).then(() => true).catch(() => false))) {
              add({ role: login.key, name: `${noteOnly.action} dialog on ${route}`, expected: 'opens', actual: 'no dialog', ok: false, cls: 'INCONCLUSIVE' });
              break;
            }
            await dlg.locator('textarea').first().fill('edge transition note').catch(() => {});
            const tP = page.waitForResponse((r: any) => r.url().includes(`/transition/${noteOnly.action}`), { timeout: 10_000 }).catch(() => null);
            await dlg.locator('button[type=submit]').click().catch(() => {});
            const tr = await tP;
            if (!tr) {
              const msgs = (await dlg.locator('[data-slot=form-message], [aria-invalid=true]').allInnerTexts().catch(() => [])).filter(Boolean);
              add({ role: login.key, name: `${noteOnly.action} with a note via its dialog on ${route}`, path: route, expected: 'POST sent', actual: msgs.length ? `blocked: ${msgs.join('; ').slice(0, 200)}` : 'nothing sent, no message', ok: false, cls: 'SILENT_SUBMIT_BLOCK', hyp: ['W4'] });
            } else add({ role: login.key, name: `${noteOnly.action} with a note via its dialog on ${route}`, path: tr.url().replace(o.api, ''), expected: '201', actual: String(tr.status()), ok: tr.status() === 201 });
            await page.keyboard.press('Escape').catch(() => {});
          }
        }
      };
      for (const route of visit) {
        const run = checkRoute(route, page, epoch);
        run.catch(() => {});
        try {
          await within(run, budget, `checking ${route}`);
        } catch (e) {
          epoch++;
          add({ role: login.key, area: 'harness', name: `check ${route}`, path: route, expected: 'completes', actual: `${(e as Error).message.slice(0, 200)}; browser connected: ${browser.isConnected()}`, ok: false, cls: 'HARNESS_ERROR' });
          // Chrome may be gone while Playwright still reports it connected
          // (seen under bun): never reuse it after a timeout.
          await within(ctx.close(), 15_000, 'close context').catch(() => {});
          await within(browser.close(), 15_000, 'close browser').catch(() => {});
          browser = await launch().catch(() => browser);
          if (!(await within(open(), 90_000, 'log in again').catch(() => false))) break;
        }
      }
      await within(ctx.close(), 15_000, 'close context').catch(() => {});
    }
  } finally {
    await within(browser.close(), 30_000, 'close browser').catch(() => {});
  }
  return checks;
}

function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} exceeded ${ms / 1000}s`)), ms); });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

/** Fill one form control the way a user would; record what should land in the DB. */
export async function fill(page: any, item: any, nf: NormalizedField, tk: string, expect: Record<string, unknown>) {
  const key = nf.type === 'relation' ? `${nf.name}Id` : nf.name;
  switch (nf.type) {
    case 'string':
    case 'text': {
      const v = nf.unique ? `${nf.name}-${tk}` : `${nf.name} ${tk}`;
      await item.locator('input, textarea').first().fill(v);
      expect[key] = v;
      return;
    }
    case 'int': {
      await item.locator('input').first().fill(nf.unique ? String(Math.floor(Math.random() * 1e6)) : '7');
      return;
    }
    case 'money': {
      const input = item.locator('input').first();
      await input.click();
      await input.press('ControlOrMeta+a');
      await input.press('Backspace');
      // Type like a person (one key at a time), record what the field shows,
      // then set it in one go so the rest of the form can still be exercised.
      await input.pressSequentially('12.34', { delay: 120 });
      expect[`${key}__typedShows`] = await input.inputValue();
      await input.fill('12.34');
      if (!nf.unique) expect[key] = 1234;
      return;
    }
    case 'boolean': {
      const sw = item.locator('button[role=switch]').first();
      if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
      expect[key] = true;
      return;
    }
    case 'date': {
      const v = nf.unique ? `20${10 + Math.floor(Math.random() * 15)}-0${1 + Math.floor(Math.random() * 8)}-1${Math.floor(Math.random() * 9)}` : '2024-03-10';
      await item.locator('input').first().fill(v);
      expect[key] = v;
      return;
    }
    case 'datetime': {
      const input = item.locator('input').first();
      const type = await input.getAttribute('type');
      await input.fill(type === 'datetime-local' ? '2024-03-10T15:45' : '2024-03-10');
      // what a user in New York meant: 15:45 local = 19:45Z (EDT, March 10 2024 after 2am)
      if (type === 'datetime-local') expect[`${key}__typed`] = '2024-03-10T15:45 (America/New_York)';
      return;
    }
    case 'time': {
      const v = nf.unique ? `${String(Math.floor(Math.random() * 24)).padStart(2, '0')}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}` : '13:45';
      await item.locator('input').first().fill(v);
      expect[key] = v;
      return;
    }
    case 'enum': {
      const trigger = item.locator('button[data-slot=select-trigger], button[role=combobox]').first();
      await trigger.click();
      const want = nf.values![nf.values!.length - 1];
      const opt = page.getByRole('option').filter({ hasText: new RegExp(`^\\s*${esc(want)}\\s*$|${esc(label(want.toLowerCase()))}`, 'i') }).first();
      if (await opt.count()) await opt.click();
      else await page.getByRole('option').last().click();
      expect[key] = want;
      return;
    }
    case 'relation': {
      const trigger = item.locator('button[role=combobox]').first();
      await trigger.click();
      // Only the open popover's items — an earlier picker's list may linger in the DOM.
      const first = page.locator('[cmdk-item]:visible').first();
      await first.waitFor({ timeout: 8000 });
      await first.click();
      await page.waitForTimeout(300);
      return;
    }
    case 'image':
    case 'file': {
      await item.locator('input[type=file]').first().setInputFiles({ name: nf.type === 'image' ? 'edge.png' : 'edge.txt', mimeType: nf.type === 'image' ? 'image/png' : 'text/plain', buffer: nf.type === 'image' ? PNG : Buffer.from('edge') });
      await page.waitForTimeout(1500);
      return;
    }
  }
}

export { SVG };
