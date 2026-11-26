import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Page, type APIRequestContext } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * The full sweep: every route and every status the product shows, in dark and light, Simple and Technical, at 1440, 1280 and 1100 (and a phone), is opened
 * fresh and held to the same checks:
 *   - no console error and no uncaught exception;
 *   - no element runs past the page's width (one a scroller clips does not count), and the page does not scroll sideways;
 *   - no text under 11px, except in a miniature of somebody's page (their own type, drawn small);
 *   - every interactive element is reached by Tab, and each stop wears a visible focus;
 *   - the page loads with `prefers-reduced-motion` and says nothing.
 * At 1440 the app is shot next to the design's own screen (`out/sweep-<scene>-<theme>-<detail>.png` and `.artifact.png`) for the pass that reads the pairs.
 * One test per scene: what it finds in every combination comes out together, each with where it was found.
 */
const MOCK = '/api/mock/studio';
const SCREENS = path.join(import.meta.dirname, '..', '..', '..', 'design', 'screens');
const SIZES = [[1440, 900], [1280, 800], [1100, 760]] as const;
const THEMES = ['dark', 'light'] as const;
const DETAILS = ['simple', 'technical'] as const;
type Theme = (typeof THEMES)[number];
type Detail = (typeof DETAILS)[number];

/** Something the page shows only in the state the scene names: a selector, and the words it carries (read as text, so a selector whose element holds the words of every state, one of them shown, must name its state: `[data-state]`). */
type Marker = readonly [selector: string, text?: RegExp];
type Scene = {
  name: string;
  url: string;
  /** What the page shows once it is in the scene's state (every one, visible): `settle` fails when one never comes, so a scene never passes the checks in some other state. */
  ready: Marker[];
  /** What to put the mock in first (`_scenario` bodies). */
  post?: object[];
  /** The design's screen beside it (and, for Technical, the one that is its own when the design has one). */
  pair?: { art: string; query?: string; hash?: string; tech?: string; techQuery?: string };
  /** Console errors the page is meant to give: a place that is not there is asked for and answered 404, and the browser says so. */
  allow?: RegExp;
};
const NOT_THERE = /Failed to load resource: the server responded with a status of 404/;
const harbour = (status: string, more: object = {}): object[] => [{ slug: 'harbour', status, onePlan: true, ...more }];

const SCENES: Scene[] = [
  { name: 'home', url: '/', ready: [['.k-ptile', /Harbour Clinics/]], post: harbour('BUILDING', { finished: true }), pair: { art: 'home' } },
  { name: 'settings', url: '/settings', ready: [['.k-srow', /Turns/]], pair: { art: 'settings' } },
  { name: 'not-found', url: '/nowhere-at-all', ready: [['.s-gone', /This page isn’t here/]], allow: NOT_THERE },
  { name: 'project-missing', url: '/p/nowhere?view=brief', ready: [['.s-gone', /This project isn’t here/]], allow: NOT_THERE },
  { name: 'harbour-drafting', url: '/p/harbour?view=brief', ready: [['.s-brief-state', /more questions/], ['.k-ask__q']], post: harbour('DRAFTING'), pair: { art: 'interview-v3' } },
  { name: 'harbour-brief-ready', url: '/p/harbour?view=brief', ready: [['.s-brief-state', /Ready to approve/], ['.s-brief-approve', /Approve and build/]], post: harbour('DRAFTING', { finished: true }), pair: { art: 'brief-ready' } },
  { name: 'harbour-ready', url: '/p/harbour', ready: [['.s-bc [data-key^="page:"]'], ['.k-approval', /Brief approved/]], post: harbour('READY') },
  { name: 'harbour-planning', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="running"]']], post: harbour('SPECCING'), pair: { art: 'planning' } },
  { name: 'harbour-plan-ready', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="ready"]'], ['.k-approval', /The plan is ready/]], post: harbour('SPEC_READY', { finished: true }), pair: { art: 'plan-ready', tech: 'technical-plan' } },
  { name: 'harbour-plan-failed', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="failed"]'], ['.k-err', /didn’t pass its checks/]], post: harbour('SPEC_FAILED') },
  { name: 'harbour-building', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="running"]'], ['.s-build-rail', /Pages\s*\d+ of 8 pages/]], post: harbour('BUILDING', { at: 70 }), pair: { art: 'building', query: 'at=70', tech: 'technical-build', techQuery: 'at=70' } },
  { name: 'harbour-failed', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="failed"]'], ['.k-err', /Patients page/]], post: harbour('FAILED'), pair: { art: 'needs-help' } },
  { name: 'harbour-live', url: '/p/harbour?view=app', ready: [['.s-live-frame[data-state="live"]'], ['.k-change']], post: harbour('LIVE', { changes: true }), pair: { art: 'live' } },
  { name: 'harbour-live-brief', url: '/p/harbour?view=brief', ready: [['.s-brief-state', /approved/], ['.k-change']], post: harbour('LIVE', { changes: true }) },
  { name: 'harbour-live-build', url: '/p/harbour?view=build', ready: [['.s-build-state[data-state="done"]'], ['.s-build-rail', /Launch\s*Live/], ['.k-approval', /Planned/]], post: harbour('LIVE', { changes: true }) },
  { name: 'harbour-asleep', url: '/p/harbour?view=app', ready: [['.s-live-frame[data-state="asleep"]'], ['.s-live-sleep', /The preview is asleep/]], post: harbour('STOPPED'), pair: { art: 'asleep' } },
  { name: 'harbour-archived', url: '/p/harbour', ready: [['.s-live-frame']],   // an archived project reads as a running one: only the project menu says "Unarchive", so `put` checks the status was applied
     post: harbour('ARCHIVED') },
  { name: 'site-drafting', url: '/p/northfieldarchitecture?view=brief', ready: [['.s-brief-state', /more questions/], ['.k-ask__q']], post: [{ slug: 'northfieldarchitecture', status: 'DRAFTING' }] },
  { name: 'site-plan-ready', url: '/p/marrowgrain?view=build', ready: [['.s-build-state[data-state="ready"]'], ['.s-build-counts', /4 (pages|routes) · 12 sections · 2 forms/]], post: [{ slug: 'marrowgrain', status: 'SPEC_READY', finished: true }], pair: { art: 'site-plan' } },
  { name: 'site-building', url: '/p/lumenweddings?view=build', ready: [['.s-build-state[data-state="running"]'], ['.s-build-counts', /of 4 (pages|routes)/]], post: [{ slug: 'lumenweddings', status: 'BUILDING' }] },
  { name: 'site-live', url: '/p/ateliertejo?view=app', ready: [['.s-live-frame[data-state="live"]'], ['.s-inbox']], post: [{ slug: 'ateliertejo', status: 'LIVE' }] },
];
const SIGNED_OUT: Scene = { name: 'sign-in', url: '/login', ready: [['.s-signin-title', /Sign in to Studio/]], pair: { art: 'signin' } };

/** The theme and the detail the next load starts in (a cookie the init script below turns into what the app keeps in localStorage). */
async function install(page: Page) {
  await page.addInitScript(() => {
    const get = (k: string) => document.cookie.split('; ').find((c) => c.startsWith(`${k}=`))?.split('=')[1];
    const t = get('sw_theme'), d = get('sw_detail');
    if (t) localStorage.setItem('theme', t);
    if (d) localStorage.setItem('studio.view', d);
  });
}
const startIn = (page: Page, theme: Theme, detail: Detail) => page.context().addCookies([
  { name: 'sw_theme', value: theme, url: String(test.info().project.use.baseURL) },
  { name: 'sw_detail', value: detail, url: String(test.info().project.use.baseURL) },
]);

/**
 * The page has arrived, and in the state its scene names: fonts in, the project (a workspace's top bar names it) read, everything the scene's `ready` lists shown,
 * nothing waiting and nothing finite still moving. A wait that runs out fails here, with what it was waiting for: a page that never arrives is a finding, not a
 * page to read as it is.
 */
async function settle(page: Page, scene?: Scene, timeout = 15_000) {
  await page.evaluate(() => document.fonts.ready);
  const named = scene?.name ?? '';
  if (scene?.url.startsWith('/p/') && scene.name !== 'project-missing') {
    await expect(page.locator('.k-topbar__name'), `${named}: the top bar never named the project`).toHaveText(/\S/, { timeout });
  }
  // a phone shows one pane at a time (the thread or the panel) and draws the other not at all: there every marker is in the page, and one of them is shown
  const phone = (page.viewportSize()?.width ?? 1440) < 700, found = (scene?.ready ?? []).map(([selector, text]) => ({ selector, text, at: page.locator(selector).filter(text ? { hasText: text } : {}).first() }));
  for (const { selector, text, at } of found) {
    const lacks = `${named} is not in its state: ${selector}${text ? ` ${text}` : ''} never showed`;
    if (phone) await expect(at, lacks).toBeAttached({ timeout }); else await expect(at, lacks).toBeVisible({ timeout });
  }
  if (phone && found.length) await expect.poll(async () => { for (const f of found) if (await f.at.isVisible()) return true; return false; }, { message: `${named} shows none of what it is ready with: ${found.map((f) => f.selector).join(', ')}`, timeout }).toBe(true);
  await page.mouse.move(0, 0);
  const busy = () => page.evaluate(() => {
    // what is shown: a spinner a button keeps for its own busy state is hidden until it is used
    const shown = (e: Element) => (e as HTMLElement).checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    // (a build at work shows spinners on its canvas and in its scenes, a page being written and a scene under way: that is the work itself, not a wait for the page)
    const waiting = [...document.querySelectorAll('.s-wait, .k-spinner:not(.k-spinner--heat), [aria-busy="true"], .s-brief-loading, .s-settings-skel')].filter((e) => shown(e) && !e.closest('.s-bc, .s-build-rail')).length;
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return { waiting, moving };
  });
  await expect.poll(busy, { message: `${named}: still waiting or moving (waiting: a spinner or a loading placeholder; moving: a finite animation)`, timeout: 10_000 }).toEqual({ waiting: 0, moving: 0 });
  await page.waitForTimeout(250);
}

/** Elements, as a person would name them in a report. */
const NAME = `(el) => {
  const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
  const c = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
  return el.tagName.toLowerCase() + (c ? '.' + c : '') + (t ? ' "' + t + '"' : '');
}`;

/** Elements past the page's width, and text under 11px: read straight from the page. */
async function measure(page: Page): Promise<string[]> {
  return page.evaluate((nameSrc) => {
    const name = eval(nameSrc) as (el: Element) => string;
    const out: string[] = [];
    const doc = document.documentElement, W = doc.clientWidth;
    const shown = (el: Element) => (el as HTMLElement).checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    if (doc.scrollWidth > W + 1) out.push(`the page scrolls sideways: ${doc.scrollWidth}px in ${W}px`);
    const clips = (el: Element) => { for (let p = el.parentElement; p && p !== document.body && p !== doc; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
    // a miniature of somebody's page draws their own type small; a screen reader's words are not drawn; a canvas draws its world as small as its camera is far (the person zooms in to
    // read; the Brief canvas's notes keep their size)
    const MINI = '.k-ptile__mini, .s-sk, .s-build-raw, .s-fm-node__slot, .s-fm-av, .k-sr, [data-mini], .m-phone, .s-home-m, .theater .react-flow__node, .theater .react-flow__edgelabel-renderer, .s-bc .react-flow__viewport';
    const seen = new Set<string>();
    for (const el of document.body.querySelectorAll('*')) {
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height && (r.right > W + 1 || r.left < -1) && !clips(el) && getComputedStyle(el).position !== 'fixed') {
        const n = name(el);
        if (!seen.has('o' + n)) { seen.add('o' + n); out.push(`past the width (${Math.round(r.left)}..${Math.round(r.right)} of ${W}): ${n}`); }
      }
      const direct = [...el.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent!.trim());
      if (!direct || el.closest(MINI)) continue;
      // a type drawn under a transform is as small as it is drawn (the flow map's board zooms out down to 0.85 to fit, and writes `--fm-z` so its type is set larger by as much)
      const own = (el as HTMLElement).offsetWidth, scale = !own ? 1 : r.width / own, px = parseFloat(getComputedStyle(el).fontSize) * (scale || 1);
      if (px < 10.95 && px > 0) {
        const n = name(el);
        if (!seen.has('t' + n)) { seen.add('t' + n); out.push(`text of ${px.toFixed(1)}px: ${n}`); }
      }
    }
    return out;
  }, NAME);
}

/**
 * Every interactive element is a Tab stop, and each stop shows where it is. Styles are read with transitions off (a stop's look is what it is the moment
 * focus arrives and the moment it leaves, with nothing half-way). Run last: it moves focus about the page.
 */
async function tabbing(page: Page): Promise<string[]> {
  const problems: string[] = [];
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const total = await page.evaluate((nameSrc) => {
    const name = eval(nameSrc) as (el: Element) => string;
    const SEL = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable="true"], [role="button"], [role="link"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="option"], [role="slider"], [tabindex]';
    const list = [...document.querySelectorAll<HTMLElement>(SEL)].filter((el) => {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || el.closest('[inert], [aria-hidden="true"], .k-tip, .k-sr') || el.matches(':disabled')) return false;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const ti = el.getAttribute('tabindex');
      return ti === null || Number(ti) >= 0 || !el.matches('[tabindex]:not(a[href], button, input, select, textarea, summary, [role])');   // a bare tabindex="-1" is a place to put focus, not a control
    });
    list.forEach((el, i) => { el.dataset.sw = String(i); });
    const PROPS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderTopColor', 'borderTopWidth', 'backgroundColor', 'color', 'textDecorationLine', 'opacity', 'transform', 'filter'] as const;
    // the stop and the things that could carry its ring: its parents, its neighbours and its children
    const near = (el: Element) => { const up: Element[] = []; for (let p = el.parentElement; p && up.length < 4; p = p.parentElement) up.push(p); return [el, ...up, el.previousElementSibling, el.nextElementSibling, ...el.children].filter(Boolean) as Element[]; };
    const snap = (el: Element) => near(el).map((n) => ['', '::before', '::after'].map((ps) => { const s = getComputedStyle(n, ps || null); return PROPS.map((p) => s[p]).join('|'); }).join('|')).join('||');
    const w = window as unknown as { __sw: { names: string[]; stops: Set<number>; bad: string[]; total: number } };
    w.__sw = { names: list.map(name), stops: new Set(), bad: [], total: list.length };
    // at a stop: how it looks focused against how it looks with focus taken off it (and put back)
    (w as unknown as { __swstep: () => string | null }).__swstep = () => {
      const a = document.activeElement as HTMLElement | null, st = w.__sw;
      if (!a || a === document.body) return 'end';
      const i = a.dataset.sw;
      if (i !== undefined) st.stops.add(Number(i));
      if (a.tagName === 'IFRAME') return 'iframe';   // inside a preview the page keeps its own focus
      const on = snap(a);
      const probe = document.createElement('button');   // focus goes elsewhere, as Tab would take it, and comes back
      probe.style.cssText = 'position: fixed; left: 0; top: 0; width: 1px; height: 1px; opacity: 0';
      document.body.append(probe);
      probe.focus();
      const off = snap(a);
      probe.remove();
      a.focus();
      if (on === off) st.bad.push(`no visible focus: ${name(a)}`);
      return null;
    };
    return list.length;
  }, NAME);
  await page.evaluate(() => {   // Tab starts at the top of the page, whatever was clicked or focused before
    const start = document.createElement('span');
    start.tabIndex = -1;
    document.body.prepend(start);
    start.focus();
    start.remove();
    (document.activeElement as HTMLElement | null)?.blur();
  });
  let inFrame = 0, last = '', ends = 0;
  for (let n = 0; n < Math.min(2 * total + 60, 640); n++) {
    await page.keyboard.press('Tab');
    last = (await page.evaluate(() => (window as unknown as { __swstep: () => string | null }).__swstep())) ?? '';
    // the end of the page, once; a page that put focus part-way down (a state that focuses its own action) is walked on round to the top, until the end again or every control has been reached
    if (last === 'end' && (++ends >= 2 || (await page.evaluate(() => { const st = (window as unknown as { __sw: { stops: Set<number>; total: number } }).__sw; return st.stops.size >= st.total; })))) break;
    inFrame = last === 'iframe' ? inFrame + 1 : 0;
    if (inFrame > 40) { problems.push('Tab does not leave the preview'); break; }
  }
  const found = await page.evaluate(() => {
    const st = (window as unknown as { __sw: { names: string[]; stops: Set<number>; bad: string[] } }).__sw;
    const un: string[] = [];
    document.querySelectorAll<HTMLElement>('[data-sw]').forEach((el) => {
      const i = Number(el.dataset.sw);
      if (st.stops.has(i)) return;
      // a member of a roving group (one stop, the arrows between the others) is reached through its group's stop
      const group = el.tabIndex < 0 && el.closest('[role="radiogroup"], [role="listbox"], [role="menu"], [role="tablist"], [role="toolbar"], [role="group"], [role="grid"], [role="tree"], [role="menubar"]');
      if (group && [...group.querySelectorAll<HTMLElement>('[data-sw]')].some((m) => st.stops.has(Number(m.dataset.sw)))) return;
      un.push(`not reached by Tab: ${st.names[i]}`);
    });
    return { bad: st.bad, un };
  });
  if (last !== 'end' && last !== 'iframe') problems.push(`Tab walk did not come back to the start in ${Math.min(2 * total + 60, 640)} presses`);
  return [...problems, ...found.bad, ...found.un];
}

async function put(request: APIRequestContext, scene: Pick<Scene, 'post'>) {
  for (const body of scene.post ?? []) {
    const res = await request.post(`${MOCK}/_scenario`, { data: body });
    expect(res.ok(), `${MOCK}/_scenario ${JSON.stringify(body)}`).toBe(true);
    const want = (body as { status?: string }).status;
    if (want) expect((await res.json()).status, `${MOCK}/_scenario ${JSON.stringify(body)} was not applied`).toBe(want);
  }
}

type Combo = { theme: Theme; detail: Detail; size: readonly [number, number] };
const label = (c: Combo) => `${c.size[0]} ${c.theme} ${c.detail}`;

/** Opens the scene fresh in a combination and returns what the checks found there. */
async function sweepOne(page: Page, scene: Scene, c: Combo, errors: string[], pair: boolean, artifact: (name: string, o?: { theme?: Theme; view?: Detail; hash?: string; query?: string; as?: string }) => Promise<string>): Promise<string[]> {
  const found: string[] = [];
  await startIn(page, c.theme, c.detail);
  await page.setViewportSize({ width: c.size[0], height: c.size[1] });
  const from = errors.length;
  await page.goto(scene.url);
  await settle(page, scene).catch((e: Error) => { throw new Error(`[${label(c)}] ${e.message}`); });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', c.theme).catch(() => found.push(`the page did not come up in the ${c.theme} theme`));
  found.push(...(await measure(page)));
  if (pair && scene.pair && c.size[0] === 1440) {
    const as = `sweep-${scene.name}-${c.theme}-${c.detail}`;
    await shot(page, as);
    const tech = c.detail === 'technical' && scene.pair.tech;
    await artifact(tech ? scene.pair.tech! : scene.pair.art, { theme: c.theme, view: c.detail, query: tech ? scene.pair.techQuery : scene.pair.query, hash: scene.pair.hash, as });
  }
  found.push(...(await tabbing(page)));
  found.push(...errors.slice(from).filter((e) => !scene.allow?.test(e)).map((e) => `console error: ${e.slice(0, 200)}`));
  return found.map((f) => `[${label(c)}] ${f}`);
}

/** The scene once with `prefers-reduced-motion`: nothing says anything, and nothing fails. */
async function reduced(page: Page, scene: Scene, errors: string[]): Promise<string[]> {
  const from = errors.length;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    for (const [theme, detail, size] of [['dark', 'simple', SIZES[0]], ['light', 'technical', SIZES[2]]] as const) {
      await startIn(page, theme, detail);
      await page.setViewportSize({ width: size[0], height: size[1] });
      await page.goto(scene.url);
      await settle(page, scene).catch((e: Error) => { throw new Error(`[reduced motion, ${theme} ${detail}] ${e.message}`); });
    }
  } finally {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  return errors.slice(from).filter((e) => !scene.allow?.test(e)).map((e) => `[reduced motion] console error: ${e.slice(0, 200)}`);
}

test.beforeEach(async ({ page }) => { await install(page); });

test.describe('sweep: every scene, every combination', () => {
  test.describe.configure({ timeout: 360_000 });
  for (const scene of SCENES) {
    test(scene.name, async ({ page, request, artifact }) => {
      const errors = consoleErrors(page);
      await put(request, scene);
      const found: string[] = [];
      for (const theme of THEMES) for (const detail of DETAILS) for (const size of SIZES) found.push(...(await sweepOne(page, scene, { theme, detail, size }, errors, true, artifact)));
      found.push(...(await reduced(page, scene, errors)));
      expect(found, `${scene.name}: ${scene.url}`).toEqual([]);
    });
  }
  test.describe('signed out', () => {
    test.use({ signedIn: false });
    test(SIGNED_OUT.name, async ({ page, artifact }) => {
      const errors = consoleErrors(page);
      const found: string[] = [];
      for (const theme of THEMES) for (const detail of DETAILS) for (const size of SIZES) found.push(...(await sweepOne(page, SIGNED_OUT, { theme, detail, size }, errors, true, artifact)));
      found.push(...(await reduced(page, SIGNED_OUT, errors)));
      expect(found, SIGNED_OUT.url).toEqual([]);
    });
  });
});

test.describe('sweep: a phone, 390 wide', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.describe.configure({ timeout: 240_000 });
  const phone = async (page: Page, request: APIRequestContext, scene: Scene, artifact: Parameters<typeof sweepOne>[5]) => {
    const errors = consoleErrors(page);
    await put(request, scene);
    const found: string[] = [];
    for (const [theme, detail] of [['dark', 'simple'], ['light', 'technical']] as const) found.push(...(await sweepOne(page, scene, { theme, detail, size: [390, 844] }, errors, false, artifact)));
    expect(found, `${scene.name}: ${scene.url}`).toEqual([]);
  };
  for (const scene of SCENES) test(scene.name, async ({ page, request, artifact }) => phone(page, request, scene, artifact));
  test.describe('signed out', () => {
    test.use({ signedIn: false });
    test(SIGNED_OUT.name, async ({ page, request, artifact }) => phone(page, request, SIGNED_OUT, artifact));
  });
});

/** The sweep's gate: a scene that is not in the state it names fails its settle, with what never showed; it is not read as the page it is. */
test('a scene forced into the wrong state fails its settle, and settles in the state it names', async ({ page, request }) => {
  test.setTimeout(90_000);
  const building = SCENES.find((s) => s.name === 'harbour-building')!;
  await put(request, { post: harbour('DRAFTING') });
  await page.goto(building.url);
  await expect(settle(page, building, 4_000)).rejects.toThrow(/harbour-building is not in its state: \.s-build-state\[data-state="running"\] never showed/);
  await put(request, building);
  await page.goto(building.url);
  await settle(page, building);
});

/** The design's own screens open without a word: every file in design/screens except the index and the template. */
test('the design screens load clean', async ({ browser }) => {
  test.setTimeout(180_000);
  const files = readdirSync(SCREENS).filter((f) => f.endsWith('.html') && !['index.html', '_template.html'].includes(f));
  expect(files.length).toBe(23);   // interview-v3.html joined them
  const found: string[] = [];
  for (const f of files) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await context.newPage();
    const errors: string[] = [];
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(pathToFileURL(path.join(SCREENS, f)).href);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(700);
    found.push(...errors.map((e) => `${f}: ${e.slice(0, 160)}`));
    await context.close();
  }
  expect(found).toEqual([]);
});

/** What the app used to restyle from its own `s-` selectors is Kiln's now, as variants: each is read where the app uses it. */
test.describe('Kiln variants the app wears', () => {
  test('a read-only brief sentence reads as text: no hover ground, no text cursor', async ({ page, request }) => {
    await put(request, { post: harbour('SPECCING') });
    await page.goto('/p/harbour?view=brief');
    const sentence = page.locator('.s-brief-doc[data-readonly] .k-briefpiece__text[aria-readonly="true"]').first();
    await expect(sentence).toBeVisible();
    await sentence.hover();
    await expect(sentence).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(sentence).toHaveCSS('cursor', 'auto');
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    for (const [name, url] of [['the workspace', '/p/harbour?view=app'], ['Home', '/']] as const) {
      test(`the top bar of ${name} is one row that holds: back, the project, the views; the tools wait in the account menu`, async ({ page, request }) => {
        await put(request, { post: harbour('LIVE') });
        await page.goto(url);
        const bar = page.locator('header.k-topbar').first();
        await expect(bar).toHaveClass(/k-topbar--phone/);
        const cols = await bar.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
        expect(cols).toBe(3);
        const shown = await bar.locator('.k-topbar__right > *').evaluateAll((els) => els.map((e) => ({ avatar: !!e.querySelector('.k-topbar__avatar') || e.classList.contains('k-topbar__avatar'), shown: getComputedStyle(e).display !== 'none' })));
        expect(shown.filter((e) => e.shown).map((e) => e.avatar), 'only the account stays').toEqual([true]);
        await expect(page.locator('.k-topbar__avatar')).toBeVisible();
        if (name === 'the workspace') await expect(bar.locator('.k-topbar__name')).toHaveCSS('max-width', '96px');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      });
    }
  });

  test('the spec is flush with its pane; the Build’s checks and log are flush with their column', async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await put(request, { post: harbour('SPEC_READY', { finished: true }) });
    await page.goto('/p/harbour?view=build');
    await page.locator('.s-build-side__head').getByRole('button', { name: 'Spec', exact: true }).click();
    await expect(page.locator('.k-specdoc--flush').first()).toBeVisible();
    await expect(page.locator('.k-specdoc--flush').first()).toHaveCSS('border-radius', '0px');
    await put(request, { post: harbour('BUILDING', { at: 70 }) });
    await page.goto('/p/harbour?view=build');
    const checks = page.locator('.k-checklist--flush'), log = page.locator('.k-log--flush');
    await expect(checks).toBeVisible();
    await expect(checks).toHaveCSS('border-radius', '0px');
    await expect(checks).toHaveCSS('border-bottom-width', '1px');
    await expect(checks).toHaveCSS('box-shadow', 'none');
    await expect(log).toHaveCSS('border-radius', '0px');
    await expect(log.locator('.k-log__body')).toHaveCSS('flex-grow', '1');
  });

  test('a page’s path in the app’s page menu is set in mono, 11px', async ({ page, request }) => {
    await put(request, { post: harbour('LIVE', { changes: true }) });
    await page.goto('/p/harbour?view=app');
    await page.locator('.k-deviceframe__page').click();
    const end = page.locator('.k-menu__end--mono').first();
    await expect(end).toBeVisible();
    await expect(end).toHaveCSS('font-size', '11px');
    const mono = await page.evaluate(() => { const i = document.createElement('i'); i.style.fontFamily = 'var(--font-mono)'; document.body.append(i); const f = getComputedStyle(i).fontFamily; i.remove(); return f; });
    await expect(end).toHaveCSS('font-family', mono);
  });

  test('a removed image’s label is the same chip as the images beside it, and does not answer a press', async ({ page }) => {
    await page.goto('/dev/kiln');
    const msg = page.locator('.k-msg--you').filter({ hasText: 'Make the front door bigger.' });
    const live = msg.locator('button.k-msg__chip'), gone = msg.locator('.k-msg__chip--static');
    await expect(gone).toHaveCount(1);
    const look = (l: typeof live) => l.evaluate((el) => { const s = getComputedStyle(el), i = getComputedStyle(el.querySelector('.k-i')!); return { pl: s.paddingLeft, pr: s.paddingRight, h: s.height, r: s.borderRadius, bg: s.backgroundColor, ink: s.color, icon: i.color, font: s.font }; });
    expect(await look(gone)).toEqual(await look(live));
    await gone.hover();
    await expect(gone).toHaveCSS('cursor', 'default');
    await expect(gone).toHaveCSS('background-color', (await look(live)).bg);
  });

  // the drawn page wears the app's own look (`--a-*`), so its ground is the same in either theme: one measurement, on Harbour's. A page is drawn so on Home's tiles (an app's Build canvas draws a page as a sketch, with no initials)
  test('the initials in a drawn page hold 4.5:1 on their ground', async ({ page, request }) => {
    await put(request, { post: harbour('BUILDING', { at: 70, finished: true }) });
    await page.goto('/');
    await expect(page.locator('.k-ptile .s-build-av').first()).toBeAttached({ timeout: 15_000 });
    await settle(page);
    // (a tile walks its pictures: the initials are read at a moment they are drawn)
    const read = () => page.evaluate(() => {
      const px = (v: string) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = '#000'; c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = ([r, g, b]: number[]) => { const f = (x: number) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratios = [...document.querySelectorAll('.k-ptile .s-build-av, .k-ptile .s-build-me')].map((el) => { const s = getComputedStyle(el), a = lum(px(s.color)), b = lum(px(s.backgroundColor)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
      return { n: ratios.length, min: Math.min(...ratios) };
    });
    await expect.poll(async () => (await read()).n, { message: 'initials drawn', timeout: 15_000 }).toBeGreaterThan(0);
    const worst = await read();
    expect(worst.n, 'initials drawn').toBeGreaterThan(0);
    expect(worst.min, 'the lowest ratio').toBeGreaterThanOrEqual(4.5);
  });

  test('the App view’s thread starts at the top: a short one leaves no band of air above its first line', async ({ page, request }) => {
    await put(request, { post: harbour('LIVE') });
    await page.goto('/p/harbour?view=app');
    await expect(page.locator('.k-topbar__name')).toHaveText('Harbour Clinics');
    await settle(page);
    const gap = await page.evaluate(() => { const t = document.querySelector('.s-thread')!, first = t.firstElementChild!; return { air: first.getBoundingClientRect().top - t.getBoundingClientRect().top, pad: parseFloat(getComputedStyle(t).paddingTop), room: t.scrollHeight <= t.clientHeight }; });
    expect(gap.room, 'the thread fits its pane').toBe(true);
    expect(gap.air).toBeCloseTo(gap.pad, 0);
    // the other views keep the thread at the bottom, as the screens draw it
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.k-topbar__name')).toHaveText('Harbour Clinics');
    await settle(page);
    expect(await page.evaluate(() => { const t = document.querySelector('.s-thread')!; return t.firstElementChild!.getBoundingClientRect().top - t.getBoundingClientRect().top > 40; })).toBe(true);
  });
});

/** site-plan.html lists the few answers a website's brief took; once the plan is approved they fold into one line, as the other screens draw them. */
test('three answers are listed while the plan waits, and fold into one line once it is approved', async ({ page, request }) => {
  await put(request, { post: [{ slug: 'marrowgrain', status: 'SPEC_READY', finished: true }] });
  await page.goto('/p/marrowgrain?view=build');
  const thread = page.locator('.s-thread');
  await expect(thread.locator('button.k-answered', { hasText: 'Both, but wholesale pays the bills' })).toBeVisible();
  await expect(thread.locator('button.k-answered').filter({ has: page.locator('.k-answered__q') })).toHaveCount(3);
  await expect(thread.locator('.k-msg__done')).toHaveCount(0);
  await put(request, { post: [{ slug: 'marrowgrain', status: 'BUILDING' }] });
  await page.goto('/p/marrowgrain?view=build');
  await expect(thread.locator('.k-msg__done')).toHaveText('3 answers');
  await expect(thread.locator('button.k-answered').filter({ has: page.locator('.k-answered__q') })).toHaveCount(0);   // folded, so inert
});

/** Found by the sweep: focus that leaves the brief's sentences for something else puts out what they lit, as the pointer leaving does. */
test('focus leaving a sentence of the brief for the composer puts out what the sentence lit', async ({ page, request }) => {
  await put(request, { post: harbour('DRAFTING') });
  await page.goto('/p/harbour?view=brief');
  const sentence = page.locator('.s-brief-doc .k-briefpiece--name .k-briefpiece__text');
  await sentence.focus();
  await expect(sentence).toHaveClass(/is-lit/);
  await page.getByRole('textbox', { name: 'Message', exact: true }).focus();
  await expect(page.locator('.s-brief-doc .is-lit')).toHaveCount(0);
});

/** Streams stay few: a browser holds six connections to an origin, and one that stays open for a project that was left starves the next. */
test('ten project opens in one tab leave two streams open at most', async ({ page, request }) => {
  test.setTimeout(240_000);
  await put(request, { post: [...harbour('BUILDING', { at: 70 }), { slug: 'lumenweddings', status: 'BUILDING' }, { slug: 'marrowgrain', status: 'SPEC_READY', finished: true }, { slug: 'ateliertejo', status: 'LIVE' }] });
  const streams = new Set<import('@playwright/test').Request>();
  let peak = 0;
  page.on('response', (r) => { if ((r.headers()['content-type'] ?? '').includes('text/event-stream')) { streams.add(r.request()); peak = Math.max(peak, streams.size); } });
  const closed = (r: import('@playwright/test').Request) => { streams.delete(r); };
  page.on('requestfinished', closed);
  page.on('requestfailed', closed);
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  const settledCounts: number[] = [];
  const names = ['Harbour Clinics', 'Lumen Weddings', 'Marrow & Grain', 'Atelier Tejo'];
  for (let i = 0; i < 10; i++) {
    await page.locator('a.k-ptile').filter({ has: page.locator('.k-ptile__name').getByText(names[i % names.length], { exact: true }) }).first().click();
    await expect(page).toHaveURL(/\/p\//);
    await settle(page);
    await page.waitForTimeout(600);
    settledCounts.push(streams.size);
    await page.getByRole('button', { name: 'All projects' }).click();
    await expect(page.locator('.k-plist')).toBeVisible();
  }
  expect(Math.max(...settledCounts), `open streams once each project had settled: ${settledCounts.join(' ')}`).toBeLessThanOrEqual(2);
  expect(peak, 'a stream was seen at all').toBeGreaterThan(0);
  expect(peak, 'the most open at any moment').toBeLessThanOrEqual(2);
});
