import { chromium, type Page } from '@playwright/test';
import path from 'node:path';
import type { FlowMapEngine } from '../../src/components/studio/map/flowmap';
import type { MapData, MapNode, MapNote, MapStage } from '../../../shared/src/map/types';
import { test, expect, shot, consoleErrors, SIGNED_IN } from '../fixtures';

/**
 * The flow map (src/components/studio/map): the engine ported from studio/design/screens/assets/flowmap.js behind <FlowMap>,
 * on the gallery's `?map=harbour` (Harbour Clinics where the workspace puts its panel, at the plan as plan-ready.html leaves
 * it: every page planned in Harbour's look). `window.__map` is the component's ref; `window.__FlowMap` the engine itself.
 */
type ArtifactMap = { mount(el: HTMLElement, o: object): FlowMapEngine; HARBOUR: MapData };
declare global {
  interface Window {
    __map: FlowMapEngine;
    __FlowMap: { Engine: typeof FlowMapEngine; HARBOUR: MapData };
    /** The artifact's engine, added by the equivalence test. */
    FlowMap: ArtifactMap;
    /** The engine kept past its unmount. */
    __old: FlowMapEngine;
  }
}

const ENGINE = path.join(import.meta.dirname, '..', '..', '..', 'design', 'screens', 'assets', 'flowmap.js');
const PAGES = ['today', 'myday', 'appts', 'patients', 'clinics', 'invoices', 'book', 'signin'];
const RECORDS = ['appointments', 'clinics', 'patients', 'invoices'];

async function open(page: Page) {
  await page.goto('/dev/kiln?map=harbour');
  await expect(page.locator('.s-fm-node')).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
}

/** Every node's and record's box, relative to the map. */
const boxes = (page: Page) => page.evaluate(() => {
  const r = document.querySelector('.s-fm')!.getBoundingClientRect(), out: Record<string, number[]> = {};
  for (const e of document.querySelectorAll<HTMLElement>('.s-fm [data-node], .s-fm [data-rec]')) {
    const b = e.getBoundingClientRect();
    out[e.dataset.node ?? 'rec:' + e.dataset.rec] = [b.left - r.left, b.top - r.top, b.width, b.height].map((n) => Math.round(n * 10) / 10);
  }
  return out;
});

/** A CSS colour as the browser computes it. */
const color = (page: Page, value: string) => page.evaluate((v) => {
  const i = document.createElement('i'); i.style.color = v; document.body.append(i);
  const c = getComputedStyle(i).color; i.remove(); return c;
}, value);

/** The pairs of pieces, one matching `a` and one matching `b`, whose boxes cross (a box against itself does not count). */
const overlaps = (page: Page, a: string, b: string) => page.evaluate(([a, b]) => {
  const name = (e: Element) => (e as HTMLElement).dataset.node ?? ((e as HTMLElement).dataset.rec ? 'rec:' + (e as HTMLElement).dataset.rec : e.textContent!.trim());
  const out: string[] = [];
  for (const x of document.querySelectorAll(a)) for (const y of document.querySelectorAll(b)) {
    if (x === y || !(x as HTMLElement).checkVisibility() || !(y as HTMLElement).checkVisibility()) continue;
    const p = x.getBoundingClientRect(), q = y.getBoundingClientRect();
    if (p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5 && name(x) < name(y)) out.push(`${name(x)} over ${name(y)}`);
  }
  return out;
}, [a, b]);

/** Simple or Technical, as the shell's switch sets it: the engine redraws its words. */
const setDetail = (page: Page, detail: 'simple' | 'technical') => page.evaluate(async (d) => {
  document.documentElement.dataset.view = d;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}, detail);

/** The text on the map that is not a miniature of a page (its sections draw somebody's own type small), as it is drawn: its size under the board's zoom. */
const smallType = (page: Page) => page.evaluate(() => {
  const board = document.querySelector<HTMLElement>('.s-fm-board')!, z = board.getBoundingClientRect().width / board.offsetWidth, small: string[] = [];
  for (const el of board.querySelectorAll<HTMLElement>('*')) {
    if (el.closest('.k-sr, .s-fm-av, .s-fm-node__slot')) continue;
    const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const px = parseFloat(getComputedStyle(el).fontSize) * z;
    if (px < 10.95) small.push(`${el.className} "${el.textContent}" ${px.toFixed(2)}px`);
  }
  return { small, z };
});

test.describe('flow map', () => {
  test('draws Harbour: 8 nodes, 4 records and the Sign in gate', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const map = page.locator('.s-fm');
    await expect(map).toHaveCount(1);
    await expect(map.locator('.s-fm-node')).toHaveCount(8);
    await expect(map.locator('.s-fm-rec')).toHaveCount(4);
    await expect(map.locator('.s-fm-node--gate')).toHaveCount(1);
    await expect(map.locator('.s-fm-node--gate')).toHaveAttribute('aria-label', 'Sign in: Email and password');
    await expect(map.locator('.s-fm-lane__name')).toHaveText(['Patient', 'Front desk', 'Physio', 'Operations manager', 'What it keeps']);
    await expect(map.locator('[data-cinder-perch]')).toHaveCount(12);   // nodes and records: Cinder's perches
    for (const id of PAGES) await expect(map.locator(`[data-node="${id}"]`)).toHaveAttribute('data-state', 'planned');
    for (const id of PAGES) await expect(map.locator(`[data-node="${id}"]`)).toHaveAttribute('data-look', '');
    for (const id of RECORDS) await expect(map.locator(`[data-rec="${id}"]`)).toHaveAttribute('data-state', 'planned');
    await expect(map.locator('.s-fm-node use').first()).toHaveAttribute('href', /^#ph-/);   // Kiln's sprite
    // the ref is the live engine (StrictMode mounted it twice; the first was destroyed), and the fixture is the artifact's Harbour
    expect(await page.evaluate(() => window.__map.board.isConnected && window.__map.stage())).toBe('plan');
    await page.addScriptTag({ path: ENGINE });
    expect(await page.evaluate(() => JSON.stringify(window.__FlowMap.HARBOUR) === JSON.stringify(window.FlowMap.HARBOUR))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('draws the same board as the artifact engine, call for call', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.addScriptTag({ path: ENGINE });
    const diffs = await page.evaluate(async () => {
      const { Engine, HARBOUR } = window.__FlowMap, A = window.FlowMap;
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const box = (w: number, h: number) => {
        const d = document.createElement('div');
        d.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;visibility:hidden`;
        document.body.append(d); return d;
      };
      const content = (n: MapNode, s: MapStage) => (s === 'build' && n.id === 'today' ? '<span data-mini="today"></span>' : null);
      const SITE: MapData = {
        name: 'A site', layout: 'tree', cols: 0, lanes: [], verbs: [], keeps: ['What it collects', 'forms'], look: HARBOUR.look,
        nodes: [
          { id: 'home', depth: 0, name: 'Home', icon: 'house', route: '/', sub: 'says hello', areas: '"h h" "c n"', secs: [
            { id: 'h', kind: 'hero', label: ['Hero', 'hero'], tip: ['A hero', 'hero'], uses: [] },
            { id: 'c', kind: 'cards', label: ['Cards', 'cards'], n: 3, tip: ['Cards', 'cards'], uses: [] },
            { id: 'n', kind: 'form', label: ['Newsletter', 'newsletter'], tip: ['Newsletter', 'form'], uses: ['news'] }] },
          { id: 'shop', depth: 1, idx: 0, name: 'Shop', icon: 'storefront', route: '/shop', sub: 'sells beans', secs: [{ id: 'l', kind: 'shop', label: ['List', 'list'], tip: ['List', 'list'], uses: [] }] },
          { id: 'visit', depth: 1, idx: 1, name: 'Visit', icon: 'map-pin', route: '/visit', sub: 'finds the café', secs: [{ id: 'm', kind: 'map', label: ['Map', 'map'], tip: ['Map', 'map'], uses: [] }] },
        ],
        records: [{ id: 'news', col: 0, name: 'Newsletter', table: 'newsletter', n: 1, unit: 'field', tip: 'Sends to hello@', rows: [['', 'Email', 'required']], cols: [['email', 'email']] }],
        edges: [{ id: 't1', a: 'home', b: 'shop' }, { id: 't2', a: 'home', b: 'visit' }],
      };
      const out: string[] = [];
      // the keys each map has (the port doesn't light other maps for a node it doesn't have: the one deliberate difference)
      const HK = ['rec:patients', 'node:today', 'sec:today/n', 'note:missed', 'node:signin', null], SK = ['rec:news', 'node:home', 'sec:home/n', null];
      // Harbour on two lanes and eight rows: wide and short, so the lanes layout ('h') wins
      const WIDE: MapData = {
        ...HARBOUR, cols: 8, lanes: HARBOUR.lanes.slice(0, 2), gate: { id: 'signin', from: 1, to: 1 },
        nodes: HARBOUR.nodes.map((n) => (n.gate ? n : { ...n, lane: n.lane! % 2, col: n.col! + (n.lane! >= 2 ? 4 : 0) })),
        notes: HARBOUR.notes!.map((x) => (x.lane == null ? x : { ...x, lane: x.lane % 2 })),
      };
      const runs: [string, MapData, MapData, number, number, (string | null)[]][] = [
        ['harbour 994×802', HARBOUR, A.HARBOUR, 994, 802, HK], ['harbour 654×662', HARBOUR, A.HARBOUR, 654, 662, HK],
        ['harbour 580×700', HARBOUR, A.HARBOUR, 580, 700, HK], ['harbour 840×640', HARBOUR, A.HARBOUR, 840, 640, HK],
        ['harbour 1200×400', HARBOUR, A.HARBOUR, 1200, 400, HK], ['harbour 420×560', HARBOUR, A.HARBOUR, 420, 560, HK],
        ['wide 1800×500', WIDE, structuredClone(WIDE), 1800, 500, HK],
        ['site 900×700', SITE, structuredClone(SITE), 900, 700, SK],
      ];
      const seen = new Set<string>();   // the layouts the runs reach, so the comparison covers each branch
      for (const [name, data, theirs, w, h, keys] of runs) {
        const a = box(w, h), b = box(w, h);
        const port = new Engine(a, { data, stage: 'plan', state: 'planned', look: data.look, content });
        const art = A.mount(b, { data: theirs, stage: 'plan', state: 'planned', look: theirs.look, content });
        await frame();
        seen.add(port.board.dataset.layout === 'tree' ? 'tree' : port.orient()).add(port.board.dataset.density!).add('narrow ' + (port.board.dataset.narrow ?? 'no'));
        if (a.hasAttribute('data-pan')) seen.add('pan');
        if (port.grid && port.grid.z < 1) seen.add('scaled');
        const both = (f: (m: FlowMapEngine) => void) => { f(port); f(art); };
        // deliberate differences: a verb longer than its segment is marked (data-cramped, Tasks 8 and 9) and hidden rather than
        // drawn over the nodes; in the brief, a node's sub is cut with its tooltip (data-trunc) and read in the node's name (aria-label)
        const uncramped = (html: string) => html.replaceAll(' data-cramped=""', '');
        const unnamed = (html: string) => html.replace(/(<button type="button" class="s-fm-piece s-fm-node[^>]*?) aria-label="[^"]*"/g, '$1');
        const ours = (html: string) => unnamed(uncramped(html).replaceAll('class="s-fm-node__sub" data-trunc=""', 'class="s-fm-node__sub"'));
        // the port names every piece that can be pointed at (`data-label`: what the composer's chip says, use-pointing.ts); the artifact has no such thing. It is taken off before the boards are compared, and asserted on its own below
        const unlabelled = (html: string) => html.replace(/ data-label="[^"]*"/g, '');
        const same = async (step: string) => {
          await frame();
          // the port writes its zoom as --fm-z, and the map's own type under it is set larger by as much (the one deliberate difference, at a zoom under 1): the artifact's board
          // is given the same zoom and laid out again, so its verbs are the size the port's are
          const zoom = String(port.grid?.z ?? 1);
          if (zoom !== (b.style.getPropertyValue('--fm-z') || '1')) { b.style.setProperty('--fm-z', zoom); art.redraw(); await frame(); }
          const brief = port.stage() === 'brief';
          // a website's brief (the artifact's engine never draws one): its nodes are the top strip of their plan cell, 44px, as the lanes' are,
          // and the edges that join them are shorter by as much; the rest of the board is the artifact's, piece for piece
          const tree = brief && data.layout === 'tree';
          const flat = (html: string) => (tree ? html.replace(/height: \d+px/g, 'height: _').replace(/ d="[^"]*"/g, ' d=""') : html);
          if (tree && [...a.querySelectorAll<HTMLElement>('.s-fm-node')].some((n) => n.style.height !== '44px')) out.push(`${name}: ${step}: a brief node is not a strip`);
          if (flat(unlabelled(brief ? ours(a.innerHTML) : uncramped(a.innerHTML))) !== flat(brief ? unnamed(b.innerHTML) : b.innerHTML)) out.push(`${name}: ${step}: the board differs`);
          if ([...a.querySelectorAll('[data-key]')].some((p) => !p.getAttribute('data-label')?.trim())) out.push(`${name}: ${step}: a piece with a key has no label`);
          if (a.hasAttribute('data-pan') !== b.hasAttribute('data-pan')) out.push(`${name}: ${step}: data-pan differs`);
          if (port.orient() !== art.orient()) out.push(`${name}: ${step}: orientation differs`);
          if (data.layout !== 'tree' && JSON.stringify(port.grid) !== JSON.stringify(art.grid)) out.push(`${name}: ${step}: grid differs`);
          if (JSON.stringify(port.states()) !== JSON.stringify(art.states())) out.push(`${name}: ${step}: states differ`);
        };
        const nodes = data.nodes.map((n) => n.id);
        for (const view of ['simple', 'technical']) {
          document.documentElement.dataset.view = view; document.dispatchEvent(new Event('shell:view'));   // the artifact re-renders on shell:view
          await same(`${view}: mount`);
          both((m) => m.setStage('brief')); await same(`${view}: brief`);
          both((m) => m.light(keys[0])); await same(`${view}: brief, a record lit`);
          both((m) => { m.light(null); m.setStage('plan'); nodes.forEach((id) => m.wear(id, true)); }); await same(`${view}: plan, worn`);
          both((m) => { m.state(nodes[0], 'firing'); m.fill(nodes[0], 1); }); await same(`${view}: firing, one section`);
          both((m) => { m.fill(nodes[0], 2); m.hot(nodes[0], 0); }); await same(`${view}: two sections, the first hot`);
          both((m) => m.state(nodes[0], 'planned')); await same(`${view}: cooled`);
          both((m) => { m.state('rec:' + data.records[0].id, 'firing'); m.fill('rec:' + data.records[0].id, 1); }); await same(`${view}: a record firing`);
          both((m) => { m.state('rec:' + data.records[0].id, 'built'); m.fill('rec:' + data.records[0].id); m.state(nodes[1], 'failed'); m.state(nodes[2], 'stopped'); }); await same(`${view}: built, failed, stopped`);
          for (const key of keys) { both((m) => m.light(key)); await same(`${view}: lit ${key}`); }
          both((m) => { m.wear(nodes[1], false); m.wear(nodes[2], { ...HARBOUR.look!, accent: '#C9482B' }); m.setLook(null); }); await same(`${view}: looks`);
          both((m) => m.setStage('build')); await same(`${view}: build`);
          both((m) => m.light(keys[0])); await same(`${view}: build, a record lit`);
          both((m) => { m.light(null); m.redraw(); }); await same(`${view}: redrawn`);
        }
        document.documentElement.dataset.view = 'simple';
        // destroy: the root empties, and nothing after it (a resize, Simple/Technical, the pointer) draws or lights again
        let lit = 0;
        const gone = new Engine(box(w, h), { data, state: 'planned', onLight: () => { lit++; } });
        gone.destroy();
        gone.root.style.width = w - 40 + 'px'; document.documentElement.dataset.view = 'technical';
        gone.root.dispatchEvent(new PointerEvent('pointerleave')); gone.root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        await frame();
        document.documentElement.dataset.view = 'simple';
        await frame();
        if (gone.root.innerHTML !== '' || lit !== 0) out.push(`${name}: destroy left the map alive`);
        port.destroy(); a.remove(); b.remove(); gone.root.remove();
      }
      return { out, seen: [...seen].sort() };
    });
    expect(diffs.out).toEqual([]);
    expect(diffs.seen).toEqual(['full', 'h', 'lite', 'narrow 1', 'narrow 2', 'narrow no', 'pan', 'scaled', 'tree', 'v']);
    expect(errors).toEqual([]);
  });

  test('an open question is a dashed note in its cell, upright and in lanes; its state is its own, never its screen’s', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const out = await page.evaluate(async () => {
      const { Engine, HARBOUR } = window.__FlowMap;
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const ask = (id: string, anchor: string, lane: number, col: number, label: string, asking = false): MapNote => ({ id, kind: 'ask', t: [label, label], tip: `${label} (the whole question)`, uses: ['appointments'], anchor, lane, col, ...(asking ? { asking } : {}) });
      const edge = (n: MapNote) => ({ id: `qe-${n.id}`, a: n.anchor, b: `note:${n.id}`, path: 'note' as const, kind: 'soft' as const });
      const base = { ...HARBOUR, records: [], notes: [] as MapNote[], edges: HARBOUR.edges.filter((e) => !e.b.startsWith('note:')) };
      // upright (Harbour as is): its first screen’s column, in Physio’s lane; lanes (wide and short, two lanes): in the other lane’s row
      const upright = { ...base, cols: 4 }, wide = { ...base, cols: 8, lanes: HARBOUR.lanes.slice(0, 2), gate: { id: 'signin', from: 1, to: 1 }, nodes: HARBOUR.nodes.map((n) => (n.gate ? n : { ...n, lane: n.lane! % 2, col: n.col! + (n.lane! >= 2 ? 4 : 0) })) };
      const runs: [string, MapData, [number, number], MapNote[]][] = [
        ['upright', upright, [900, 760], [ask('q-open', 'appts', 2, 0, 'Who hears about changes?', true), ask('q-0', 'invoices', 2, 3, 'Leave counts as covered?')]],
        ['lanes', wide, [1800, 500], [ask('q-open', 'today', 0, 1, 'Who hears about changes?', true), ask('q-0', 'patients', 0, 2, 'Leave counts as covered?')]],
      ];
      const result: Record<string, unknown> = {};
      for (const [name, d, [w, h], notes] of runs) {
        const root = document.createElement('div');
        root.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;visibility:hidden`;
        document.body.append(root);
        const data: MapData = { ...d, notes, edges: [...d.edges, ...notes.map(edge)] };
        const port = new Engine(root, { data, stage: 'brief', state: 'planned', look: data.look });
        await frame();
        const rect = (e: Element) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        const at = (sel: string) => rect(root.querySelector(sel)!), lane = (i: number) => rect(root.querySelector(`.s-fm-lane[data-lane="${i}"]`)!);
        const up = port.orient() === 'v', anchor = at('[data-node="' + notes[0].anchor + '"]'), q = at('[data-note="q-open"]');
        const before = notes.map((n) => root.querySelector(`[data-note="${n.id}"]`)!.getAttribute('data-state'));
        port.state(notes[0].anchor, 'firing'); port.state(notes[1].anchor, 'raw'); port.setStage('plan'); port.setStage('brief'); await frame();
        const after = notes.map((n) => root.querySelector(`[data-note="${n.id}"]`)!.getAttribute('data-state'));
        port.light(`node:${notes[0].anchor}`); const lit = root.querySelector('[data-note="q-open"]')!.classList.contains('is-lit');
        port.light(null); port.light('note:q-0'); const litAnchor = root.querySelector(`[data-node="${notes[1].anchor}"]`)!.classList.contains('is-lit');
        port.light('rec:appointments'); const litByRecord = root.querySelector('[data-note="q-open"]')!.classList.contains('is-lit');
        const l = lane(notes[0].lane!);
        result[name] = {
          orient: port.orient(), before, after, lit, litAnchor, litByRecord,
          alongGap: Math.abs((up ? q.y - anchor.y : q.x - anchor.x)), inLane: up ? q.x + q.w / 2 > l.x && q.x + q.w / 2 < l.x + l.w : q.y + q.h / 2 > l.y && q.y + q.h / 2 < l.y + l.h,
          edges: [...root.querySelectorAll('[data-edge^="qe-"] path.s-fm-line')].map((p) => !!p.getAttribute('d')),
          role: root.querySelector('[data-note="q-open"]')!.getAttribute('role'), tip: root.querySelector('[data-note="q-open"]')!.getAttribute('data-tip'),
        };
        port.destroy(); root.remove();
      }
      return result;
    });
    expect(out).toEqual({
      upright: expect.objectContaining({ orient: 'v', before: ['ask', 'raw'], after: ['ask', 'raw'], lit: true, litAnchor: true, litByRecord: true, inLane: true, edges: [true, true], role: 'note', tip: 'Who hears about changes? (the whole question)' }),
      lanes: expect.objectContaining({ orient: 'h', before: ['ask', 'raw'], after: ['ask', 'raw'], lit: true, litAnchor: true, litByRecord: true, inLane: true, edges: [true, true] }),
    });
    expect((out as Record<string, { alongGap: number }>).upright.alongGap).toBeLessThan(2);
    expect((out as Record<string, { alongGap: number }>).lanes.alongGap).toBeLessThan(2);
    expect(errors).toEqual([]);
  });

  test('keeps every node in place across Brief, Plan and Build', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const plan = await boxes(page);
    expect(Object.keys(plan)).toHaveLength(12);

    await page.evaluate(() => window.__map.setStage('build'));
    expect(await boxes(page)).toEqual(plan);

    await page.evaluate(() => window.__map.setStage('brief'));   // the top strip of its plan cell; no gate, no records yet
    const brief = await boxes(page);
    expect(Object.keys(brief).sort()).toEqual(PAGES.filter((id) => id !== 'signin').sort());
    for (const [id, [x, y, w, h]] of Object.entries(brief)) {
      expect([x, y, w], id).toEqual(plan[id].slice(0, 3));
      expect(h, id).toBe(44);
    }

    await page.evaluate(() => window.__map.setStage('plan'));
    expect(await boxes(page)).toEqual(plan);

    // the stage prop (the gallery's Stage control) moves nothing either
    await page.locator('#flowmap').getByRole('group', { name: 'Stage' }).getByRole('button', { name: 'Build' }).click();
    expect(await page.evaluate(() => window.__map.stage())).toBe('build');
    expect(await boxes(page)).toEqual(plan);
    expect(errors).toEqual([]);
  });

  test('a record lights the pages that show it and dims the rest', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const map = page.locator('.s-fm');
    await map.locator('[data-rec="patients"]').hover();
    await expect(map.locator('.s-fm-board')).toHaveAttribute('data-lit', '');
    for (const id of ['today', 'myday', 'appts', 'patients', 'invoices', 'book']) await expect(map.locator(`[data-node="${id}"]`), id).toHaveClass(/\bis-lit\b/);
    for (const id of ['clinics', 'signin']) {
      await expect(map.locator(`[data-node="${id}"]`), id).not.toHaveClass(/\bis-lit\b/);
      await expect(map.locator(`[data-node="${id}"]`), id).toHaveCSS('opacity', '0.4');
    }
    await expect(map.locator('[data-rec="patients"]')).toHaveClass(/\bis-lit\b/);
    for (const id of ['appointments', 'clinics', 'invoices']) await expect(map.locator(`[data-rec="${id}"]`), id).toHaveCSS('opacity', '0.4');
    await expect(map.locator('[data-node="today"] [data-sec="c"]')).not.toHaveClass(/\bis-lit\b/);   // Today's counts show appointments only
    await expect(map.locator('[data-node="today"] [data-sec="c"]')).toHaveCSS('opacity', '0.3');
    await expect(page.locator('[data-log="map-lit"]')).toHaveText('rec:patients');   // onLight

    await map.locator('[data-node="today"] [data-sec="p"]').hover();   // a section lights the records it shows
    for (const id of ['invoices', 'patients']) await expect(map.locator(`[data-rec="${id}"]`), id).toHaveClass(/\bis-lit\b/);
    await expect(map.locator('[data-rec="clinics"]')).not.toHaveClass(/\bis-lit\b/);

    await page.mouse.move(40, 400);   // off the map: everything comes back
    await expect(map.locator('.s-fm-board')).not.toHaveAttribute('data-lit');
    await expect(map.locator('.is-lit')).toHaveCount(0);
    await expect(page.locator('[data-log="map-lit"]')).toHaveText('none');

    await map.locator('[data-node="clinics"]').click();   // onPick
    await expect(page.locator('[data-log="map-picked"]')).toHaveText('node:clinics');
    expect(errors).toEqual([]);
  });

  test('firing puts the ember edge on, cooling takes it off', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const map = page.locator('.s-fm'), e1 = map.locator('[data-edge="e1"]');   // Book online → Today
    const ember = await color(page, 'var(--ember)');
    await expect(e1).toHaveAttribute('data-state', 'solid');
    await expect(e1).not.toHaveCSS('color', ember);

    await page.evaluate(() => window.__map.state('today', 'firing'));
    await expect(map.locator('[data-node="today"]')).toHaveAttribute('data-state', 'firing');
    await expect(map.locator('[data-node="today"]')).toHaveCSS('border-top-color', ember);
    for (const id of ['e1', 'e2', 'sa', 'sp', 'clin', 'branch']) await expect(map.locator(`[data-edge="${id}"]`), id).toHaveAttribute('data-state', 'hot');
    await expect(map.locator('[data-edge="e3"]')).toHaveAttribute('data-state', 'solid');   // My day → Invoices doesn't touch Today
    await expect(e1).toHaveCSS('color', ember);
    await expect(map.locator('[data-verb="books"]')).toHaveAttribute('data-state', 'hot');
    expect(await page.evaluate(() => window.__map.state('today'))).toBe('firing');

    await page.evaluate(() => window.__map.state('today', 'planned'));
    await expect(e1).toHaveAttribute('data-state', 'solid');
    await expect(e1).toHaveAttribute('data-cool', '');   // a slow cool to the hairline, then the mark goes
    await expect(map.locator('[data-node="today"]')).toHaveAttribute('data-cool', '');
    await expect(e1).not.toHaveAttribute('data-cool', { timeout: 3000 });
    await expect(e1).not.toHaveCSS('color', ember);
    await expect(map.locator('[data-verb="books"]')).toHaveAttribute('data-state', 'solid');
    expect(errors).toEqual([]);
  });

  test('Build: a node holding its miniature is still lit by the records its page uses', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.locator('#flowmap').getByRole('group', { name: 'Stage' }).getByRole('button', { name: 'Build' }).click();
    const today = page.locator('.s-fm [data-node="today"]');
    await expect(today.locator('.s-fm-node__slot [data-mini="today"]')).toHaveCount(1);   // the content() hook
    await expect(today.locator('.s-fm-sec')).toHaveCount(0);
    expect(await page.evaluate(() => window.__map.slot('today')?.firstElementChild?.getAttribute('data-mini'))).toBe('today');
    await page.evaluate(() => window.__map.light('rec:patients'));
    await expect(today).toHaveClass(/\bis-lit\b/);
    await page.evaluate(() => window.__map.light('rec:clinics'));
    await expect(today).not.toHaveClass(/\bis-lit\b/);
    expect(errors).toEqual([]);
  });

  test('Technical redraws the words: routes, tables, columns and moves', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const map = page.locator('.s-fm');
    await page.locator('#flowmap').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await expect(map.locator('[data-node="today"] .s-fm-node__name')).toHaveText('/today');
    await expect(map.locator('[data-rec="patients"] .s-fm-rec__name')).toHaveText('patients');
    await expect(map.locator('[data-rec="patients"] .s-fm-col').first()).toContainText('name');
    await expect(map.locator('[data-verb="books"]')).toHaveText('book');
    await expect(map.locator('.s-fm-lane__name').first()).toHaveText('patient');
    await expect(map.locator('[data-node="today"] .s-fm-node__name')).toHaveCSS('font-family', /JetBrains Mono/);
    await page.locator('#flowmap').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Simple' }).click();
    await expect(map.locator('[data-node="today"] .s-fm-node__name')).toHaveText('Today');
    await expect(map.locator('[data-verb="books"]')).toHaveText('books');
    expect(errors).toEqual([]);
  });

  test('unmounting destroys the engine: the root empties and nothing redraws it', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.evaluate(() => { window.__old = window.__map; history.pushState(null, '', '/dev/kiln'); });   // ?map goes: the map unmounts
    await expect(page.locator('#flowmap')).toHaveCount(0);
    const after = await page.evaluate(async () => {
      const old = window.__old;
      document.documentElement.dataset.view = 'technical';   // a live engine would redraw its board in Technical words
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const seen = { root: old.root.innerHTML, name: old.board.querySelector('.s-fm-node__name')?.textContent, ref: window.__map };
      document.documentElement.dataset.view = 'simple';
      return seen;
    });
    expect(after).toEqual({ root: '', name: 'Today', ref: null });
    expect(errors).toEqual([]);
  });

  for (const [width, height, detail] of [[1440, 900, 'simple'], [1280, 800, 'simple'], [1100, 760, 'simple'], [1440, 900, 'technical'], [1280, 800, 'technical'], [1100, 760, 'technical']] as const) {
    test(`at ${width}×${height} in ${detail === 'simple' ? 'Simple' : 'Technical'} no map text is under 11px and nothing leaves the panel`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const errors = consoleErrors(page);
      await open(page);
      await setDetail(page, detail);
      await expect(page.locator('.s-fm')).not.toHaveAttribute('data-pan');
      const found = await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('.s-fm')!, board = root.querySelector<HTMLElement>('.s-fm-board')!, r = root.getBoundingClientRect();
        const z = board.getBoundingClientRect().width / board.offsetWidth, small: string[] = [], out: string[] = [];
        for (const el of board.querySelectorAll<HTMLElement>('*')) {
          if (el.closest('.k-sr, .s-fm-av')) continue;   // screen-reader words, and a record's initials (its avatar is the dot)
          const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
          if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const px = parseFloat(getComputedStyle(el).fontSize) * z;
          if (px < 11) small.push(`${el.className} "${el.textContent}" ${px.toFixed(1)}px`);
        }
        for (const el of board.querySelectorAll<HTMLElement>('.s-fm-piece, .s-fm-verb, .s-fm-lane__name')) {
          const b = el.getBoundingClientRect();
          if (b.left < r.left - 0.5 || b.top < r.top - 0.5 || b.right > r.right + 0.5 || b.bottom > r.bottom + 0.5) out.push(el.dataset.key ?? el.className);
        }
        return { small, out, z };
      });
      expect(found.small).toEqual([]);
      expect(found.out).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  // the board zooms out to fit, down to 0.85 (the artifact's engine does as well): the engine writes the zoom as --fm-z and the map's own type is set larger by as much
  for (const detail of ['simple', 'technical'] as const) {
    test(`zoomed out to fit, the map's own type is still drawn at 11px or more in ${detail === 'simple' ? 'Simple' : 'Technical'}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page);
      await setDetail(page, detail);
      for (const [w, h] of [[900, 600], [860, 560], [830, 540]]) {
        await page.locator('.s-fm').evaluate(async (el: HTMLElement, [w, h]) => { el.style.width = `${w}px`; el.style.height = `${h}px`; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, [w, h]);
        const { small, z } = await smallType(page);
        expect(z, `${w}×${h}: the board is zoomed out`).toBeLessThan(0.999);
        expect(z, `${w}×${h}: not past the floor`).toBeGreaterThanOrEqual(0.85);
        expect(small, `${w}×${h} at ${z.toFixed(3)}`).toEqual([]);
      }
    });
  }

  /** The pages put Harbour's look on after the map mounts (as plan-run.js does), and their sections ease into it over dur-cool. */
  const worn = (page: Page) => expect(page.locator('.s-fm [data-node="today"] [data-sec="n"]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');

  test('a raw piece is its sketch alone: no section or row is drawn over it, though nothing has filled it (a plan that has not begun)', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { for (const id of window.__map.ids()) window.__map.state(id, 'raw'); });   // no fill() is called: a map with no run behind it
    // the sections and rows are "in" as far as the engine's own state goes, and not one of them shows
    const drawn = () => page.evaluate(() => [...document.querySelectorAll('.s-fm-node .s-fm-sec, .s-fm-rec__rows')].filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).length);
    expect(await drawn(), 'nothing of the pages or the records is drawn over the sketch').toBe(0);
    // every piece of the map has its sketch, and every sketch is drawn in full
    await expect.poll(() => page.evaluate(() => {
      const sketches = [...document.querySelectorAll('.s-fm-node .s-fm-sketch, .s-fm-rec .s-fm-sketch')].map((e) => getComputedStyle(e).opacity);
      return sketches.length === window.__map.ids().length && sketches.every((o) => o === '1');
    })).toBe(true);
    // and once a page is made its sections are there
    await page.evaluate(() => window.__map.state('today', 'planned'));
    expect(await page.evaluate(() => [...document.querySelectorAll('.s-fm [data-node="today"] .s-fm-sec')].filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).length)).toBeGreaterThan(0);
  });

  test('snap(): what changes inside it starts no transition anywhere in the map; the same change outside it eases (a map made just now is not eased from its neutrals)', async ({ page }) => {
    await open(page);
    const eased = (fn: string) => page.evaluate(async (fn) => {
      const m = window.__map;
      document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish());   // what the mount itself eased is over
      new Function('m', fn)(m);
      await new Promise((r) => requestAnimationFrame(r));
      return document.getAnimations().filter((a) => a instanceof CSSTransition && (a.effect as KeyframeEffect).target instanceof Element && ((a.effect as KeyframeEffect).target as Element).closest('.s-fm') && /color/.test((a as CSSTransition).transitionProperty)).length;
    }, fn);
    expect(await eased("m.wear('today', false); m.wear('patients', false)"), 'a page taking its neutrals back is eased').toBeGreaterThan(0);
    expect(await eased("m.snap(() => { m.wear('today', true); m.wear('patients', true); })"), 'drawn at once inside snap()').toBe(0);
    expect(await page.evaluate(() => window.__map.root.hasAttribute('data-snap')), 'snap() lets go of the transitions when it is done').toBe(false);
    // a state change after it eases again: nothing is left switched off
    expect(await eased("m.wear('today', false)")).toBeGreaterThan(0);
  });

  test('screenshots beside plan-ready and building', async ({ page, artifact }) => {
    await open(page);
    await page.mouse.move(0, 0);
    await worn(page);
    await shot(page, 'flowmap-plan');
    await artifact('plan-ready');
    await page.locator('#flowmap').getByRole('group', { name: 'Stage' }).getByRole('button', { name: 'Build' }).click();
    await page.evaluate(() => { const m = window.__map; m.ids().forEach((id) => { if (id.startsWith('rec:')) return; m.state(id, 'raw'); m.fill(id, 0); m.wear(id, false); }); });
    await expect(page.locator('.s-fm [data-node="appts"] .s-fm-node__slot')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');   // out of the look, dashed
    await shot(page, 'flowmap-build');
    await artifact('building', { query: 'at=0' });   // the build stage as the run starts: every page dashed

    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await worn(page);
    await shot(page, 'flowmap-1100');
    await artifact('plan-ready', { as: 'plan-ready-1100' });
    await page.locator('#flowmap').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await shot(page, 'flowmap-1100-technical');
    await artifact('plan-ready', { view: 'technical', as: 'plan-ready-1100-technical' });
  });
});

/**
 * A map drawn for a preview keeps what is real where it is (`MapData.held`): the pages a preview adds find their own cells and the board grows for the
 * ones that find none, but no real piece moves. Each test sets the preview straight on the engine, as the Brief view's hover does.
 */
test.describe('a preview', () => {
  /** The real map's pieces, each by its box relative to the map (the pieces a preview adds are left out). */
  const real = async (page: Page, not: string[] = []) => Object.fromEntries(Object.entries(await boxes(page)).filter(([id]) => !not.includes(id)));
  const ghost = (id: string, lane: number, col: number) => ({ id, lane, col });

  /** Puts the pages `adds` on the map as a preview does: free, on the real grid. */
  const preview = (page: Page, adds: { id: string; lane: number; col: number }[]) => page.evaluate((list) => {
    const m = window.__map, D = structuredClone(m.data), today = D.nodes.find((n) => n.id === 'today')!;
    for (const a of list) D.nodes.push({ ...structuredClone(today), ...a, name: a.id, free: true });
    D.held = { lanes: D.lanes.length, cols: D.cols, kids: 0 };
    m.setData(D);
  }, adds);

  test('a page that would sit on a line the journey runs along takes the nearest cell no line crosses', async ({ page }) => {
    await open(page);
    const before = await real(page);
    // Book online (lane 0, row 0) runs down its lane into Today (row 1): row 1 of that lane is under the line, so the page that wanted it takes row 2
    await preview(page, [ghost('ghost', 0, 1)]);
    const after = await boxes(page);
    expect(Math.abs(after.ghost[1] - after.patients[1]), 'the row of Patients (row 2), not Today’s').toBeLessThan(2);
    expect(Math.abs(after.ghost[0] - after.book[0]), 'in Book online’s lane').toBeLessThan(2);
    expect(await real(page, ['ghost'])).toEqual(before);
  });

  test('a page that would sit across the link of a note takes the nearest cell the link does not cross', async ({ page }) => {
    await open(page);
    // a badge in the clinics’ lane (3) in row 0 that hangs from Appointments (lane 1) has its link across Physio’s lane (2) in row 0; with My day’s way out to
    // Invoices taken off, row 3 of Physio’s lane is the one cell there that no line crosses (row 1 is under the journey, row 2 is My day’s)
    await page.evaluate(() => {
      const m = window.__map, D = structuredClone(m.data);
      D.notes = [...(D.notes ?? []), { id: 'far', kind: 'badge', icon: 'bell', t: ['Far', 'far'], tip: 'Far', uses: [], anchor: 'appts', lane: 3, col: 0 }];
      D.edges = [...D.edges.filter((e) => e.id !== 'e3'), { id: 'qe-far', a: 'appts', b: 'note:far', path: 'note', kind: 'soft' }];
      m.setData(D);
    });
    const before = await real(page);
    await preview(page, [ghost('ghost', 2, 0)]);   // it would like row 0 of Physio’s lane: under the link
    const after = await boxes(page);
    expect(Math.abs(after.ghost[1] - after.invoices[1]), 'row 3, not row 0').toBeLessThan(2);
    expect(Math.abs(after.ghost[0] - after.myday[0]), 'in Physio’s lane').toBeLessThan(2);
    expect(await real(page, ['ghost'])).toEqual(before);
  });

  // Chromium under Playwright hides scrollbars; a browser of its own keeps them, as a desktop's are
  const classic = async (baseURL: string | undefined, viewport: { width: number; height: number }, run: (page: Page) => Promise<void>) => {
    const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
    try {
      const context = await browser.newContext({ baseURL, viewport });
      await context.addInitScript((value) => localStorage.setItem('auth-storage', value), SIGNED_IN);
      const page = await context.newPage();
      await open(page);
      await run(page);
    } finally {
      await browser.close();
    }
  };
  const bars = (page: Page) => page.locator('.s-fm').evaluate((el: HTMLElement) => ({ pan: el.hasAttribute('data-pan'), taken: el.offsetWidth - el.clientWidth + el.offsetHeight - el.clientHeight }));

  test('a board that grows for a page past the map leaves every real piece where it was, with classic scrollbars', async ({ baseURL }) => {
    await classic(baseURL, { width: 1440, height: 900 }, async (page) => {
      const before = await real(page);
      // four pages for the clinics’ lane, which has three free cells: the fourth finds none, stays past the map, and the board grows with scrollbars
      await preview(page, [ghost('g1', 3, 0), ghost('g2', 3, 0), ghost('g3', 3, 0), ghost('g4', 3, 9)]);
      const bar = await bars(page);
      expect(bar.pan, 'the board grew').toBe(true);
      expect(bar.taken, 'and classic scrollbars took room').toBeGreaterThan(0);
      expect(await real(page, ['g1', 'g2', 'g3', 'g4'])).toEqual(before);
    });
  });

  test('a real map that already pans, with classic scrollbars in it, keeps every piece where it was under a preview', async ({ baseURL }) => {
    await classic(baseURL, { width: 1100, height: 420 }, async (page) => {
      const own = await bars(page);
      expect(own.pan, 'the real map pans').toBe(true);
      expect(own.taken, 'with classic scrollbars in it').toBeGreaterThan(0);
      const before = await real(page);
      await preview(page, [ghost('g1', 3, 0)]);   // one page that finds a free cell: the real map's scrollbars are in the pane, and the preview is laid out for it as it is
      expect(await real(page, ['g1'])).toEqual(before);
    });
  });

  test('the questions the preview adds to the home page do not push the real row of pages down', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 560 });
    await open(page);
    // Harbour as a tree: Today the home page, its other pages under it, four questions open at the home page
    const asks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, kind: 'ask' as const, t: [`Question ${i}`, `Question ${i}`] as [string, string], tip: `Question ${i}`, uses: [], anchor: 'today' }));
    await page.evaluate((notes) => {
      const m = window.__map, D = structuredClone(m.data);
      D.layout = 'tree'; delete D.gate; D.edges = []; D.verbs = [];
      D.nodes = D.nodes.filter((n) => !n.gate).map((n, i, all) => (n.id === 'today' ? { ...n, depth: 0 as const, lane: undefined, col: undefined } : { ...n, depth: 1 as const, idx: all.filter((x) => x.id !== 'today').indexOf(n), lane: undefined, col: undefined }));
      D.notes = notes;
      m.setData(D);
    }, asks(4));
    await expect(page.locator('.s-fm-ask')).toHaveCount(4);
    const before = await real(page);
    // the preview has two more questions at the home page
    await page.evaluate((notes) => {
      const m = window.__map, D = structuredClone(m.data);
      D.notes = notes; D.held = { lanes: 0, cols: 0, kids: D.nodes.filter((n) => n.depth === 1).length };
      m.setData(D);
    }, asks(6));
    await expect(page.locator('.s-fm-ask')).toHaveCount(6);
    expect(await real(page)).toEqual(before);
    // and the preview's questions are not drawn over a page, a record or one another: they take columns of their own beside the real ones
    expect(await overlaps(page, '.s-fm-ask', '.s-fm [data-node], .s-fm [data-rec], .s-fm-ask')).toEqual([]);
  });

  test('the questions the preview adds are drawn clear of the real pages in a narrow map too, where they go to the right of the line down to the pages', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 560 });
    await open(page);
    const asks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, kind: 'ask' as const, t: [`Question ${i}`, `Question ${i}`] as [string, string], tip: `Question ${i}`, uses: [], anchor: 'today' }));
    await page.evaluate((notes) => {
      const m = window.__map, D = structuredClone(m.data);
      D.layout = 'tree'; delete D.gate; D.edges = []; D.verbs = [];
      D.nodes = D.nodes.filter((n) => !n.gate).map((n, i, all) => (n.id === 'today' ? { ...n, depth: 0 as const, lane: undefined, col: undefined } : { ...n, depth: 1 as const, idx: all.filter((x) => x.id !== 'today').indexOf(n), lane: undefined, col: undefined }));
      D.notes = notes;
      m.setData(D);
    }, asks(3));
    const before = await real(page);
    await page.evaluate((notes) => {
      const m = window.__map, D = structuredClone(m.data);
      D.notes = notes; D.held = { lanes: 0, cols: 0, kids: D.nodes.filter((n) => n.depth === 1).length };
      m.setData(D);
    }, asks(12));
    await expect(page.locator('.s-fm-ask')).toHaveCount(12);
    expect(await real(page)).toEqual(before);
    expect(await overlaps(page, '.s-fm-ask', '.s-fm [data-node], .s-fm [data-rec], .s-fm-ask')).toEqual([]);
    // 12 questions need columns on both sides of the line down to the pages
    const sides = await page.evaluate(() => { const mid = document.querySelector('.s-fm [data-node="today"]')!.getBoundingClientRect(); const c = (mid.left + mid.right) / 2; return [...document.querySelectorAll('.s-fm-ask')].map((e) => e.getBoundingClientRect().left >= c ? 'right' : 'left'); });
    expect(new Set(sides), 'both sides').toEqual(new Set(['left', 'right']));
  });
});
