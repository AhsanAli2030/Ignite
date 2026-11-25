import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * The one canvas can be read (theater/canvas.tsx `FLOOR`): at rest its camera frames what matters now at a zoom where its smallest words are 12 px on screen or
 * more, on the Brief view (the interview's film, its scenes' floor) and on the Build view, at 1440, 1100 and 390 wide. The Build's world is the same wide one in every
 * pane (row one the workflows, the database, ...; the site map under it): a narrow pane frames a region of it, never a column of regions. Overview is the whole, small on purpose, and a region
 * or a scene flies back to a frame that can be read. The person's own pan holds the camera until they press a region. The Build view's head and foot fit:
 * the scenes never run past the head, and none of the controls covers another.
 */
const MOCK = '/api/mock/studio';
const FLOOR = 0.8;
const SIZES = [[1440, 900], [1100, 800], [390, 844]] as const;
const harbour = async (request: APIRequestContext, status: string, data: Record<string, unknown> = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, onePlan: true, finished: true, ...data } })).ok()).toBe(true);

/** The camera's zoom (React Flow's viewport scale) once it has held still for 600 ms. */
async function restZoom(page: Page, root: string) {
  const read = () => page.locator(`${root} .react-flow__viewport`).evaluate((el) => (el as HTMLElement).style.transform);
  let last = '', since = Date.now();
  await expect.poll(async () => {
    const now = await read();
    if (now !== last) { last = now; since = Date.now(); }
    return Date.now() - since;
  }, { message: 'the camera is at rest', timeout: 25_000, intervals: [150] }).toBeGreaterThanOrEqual(600);
  return Number(/scale\(([\d.]+)\)/.exec(last)?.[1] ?? Number.NaN);
}

/** Whether the heading of `region` (its `h2`) is inside the pane `root` (it may be cut at the right only where the region is wider than the pane). */
const headingIn = (page: Page, root: string, region: string) => page.evaluate(([r, k]) => {
  const pane = document.querySelector(r)!.getBoundingClientRect(), h = document.querySelector(`${r} [data-key="region:${k}"] h2`)?.getBoundingClientRect();
  return !!h && h.top >= pane.top - 1 && h.bottom <= pane.bottom + 1 && h.left >= pane.left - 1 && h.left < pane.right;
}, [root, region] as const);
/** Whether one of the app's own tables (not a sign-in table) is framed: its middle inside the pane `root`. */
const tableIn = (page: Page, root: string) => page.evaluate((r) => {
  const pane = document.querySelector(r)!.getBoundingClientRect();
  // (the sign-in tables every app has are drawn with the app's: User, Role, RefreshToken, Notification)
  return [...document.querySelectorAll(`${r} article[data-key^="table:"]`)].filter((e) => !/^table:(User|Role|RefreshToken|Notification)$/.test(e.getAttribute('data-key')!)).some((e) => {
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    return x > pane.left && x < pane.right && y > pane.top && y < pane.bottom;
  });
}, root);
/** The regions' boxes on screen, by key. */
const regionBoxes = (page: Page, root: string) => page.locator(`${root} [data-key^="region:"]`).evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute('data-key')!.slice(7), e.getBoundingClientRect().toJSON() as DOMRect])));

/** The boxes of the elements `sel` finds (drawn ones) that cover one another by more than a pixel, as "a × b"; and any outside `within`. */
const crowded = (page: Page, sel: string, within: string) => page.evaluate(([s, w]) => {
  const box = document.querySelector(w)!.getBoundingClientRect();
  const els = [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const name = (e: HTMLElement) => (e.getAttribute('aria-label') ?? e.textContent ?? e.className).trim().slice(0, 24);
  const out: string[] = [];
  for (let i = 0; i < els.length; i++) {
    const a = els[i].getBoundingClientRect();
    if (a.left < box.left - 1 || a.right > box.right + 1 || a.top < box.top - 1 || a.bottom > box.bottom + 1) out.push(`${name(els[i])} outside`);
    for (let j = i + 1; j < els.length; j++) {
      const b = els[j].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${name(els[i])} × ${name(els[j])}`);
    }
  }
  return out;
}, [sel, within] as const);

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/**
 * An app's Brief view is the interview's film (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5): its scenes (the app, what it covers, who
 * uses it, the workflows) are framed at `SCENE_FLOOR` or closer, where its smallest words (22 px) are 12 px on screen. Wide, the scenes sit side by side in one row;
 * on a phone they are stacked.
 */
const SCENE_FLOOR = 0.55;
/** Whether one of the cards `prefix` names (`module:`, `role:`) is framed: its middle inside the pane `root`. */
const cardIn = (page: Page, root: string, prefix: string) => page.evaluate(([r, k]) => {
  const pane = document.querySelector(r)!.getBoundingClientRect();
  return [...document.querySelectorAll(`${r} [data-key^="${k}"]:not(g)`)].some((e) => {
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    return x > pane.left && x < pane.right && y > pane.top && y < pane.bottom;
  });
}, [root, prefix] as const);

test.describe('the Brief view’s film can be read', () => {
  for (const [w, h] of SIZES) {
    test(`${w} wide: one world of scenes; at rest the camera frames a scene at the scenes’ floor or closer; each scene flies there and can be read; Overview is the whole; a pan holds until a scene is pressed`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await harbour(request, 'DRAFTING');
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour');
      if (w < 761) await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
      const root = '.s-brief-canvas', pane = page.locator(root);
      await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
      expect(await restZoom(page, root)).toBeGreaterThanOrEqual(SCENE_FLOOR - 0.001);
      const scenes = pane.getByRole('group', { name: 'Show on the canvas' });
      // each scene, at the floor or closer, with what it shows in the frame
      for (const [name, region, prefix] of [['Modules', 'modules', 'module:'], ['Roles', 'roles', 'role:'], ['Workflows', 'workflows', 'flow:']] as const) {
        await scenes.getByRole('button', { name, exact: true }).click();
        expect(await restZoom(page, root), name).toBeGreaterThanOrEqual(SCENE_FLOOR - 0.001);
        expect(await headingIn(page, root, region), `${name}: its heading is in the frame`).toBe(true);
        expect(await cardIn(page, root, prefix), `${name}: one of its pieces is in the frame`).toBe(true);
      }
      // the whole: one world, small on purpose; wide, the scenes side by side in one row; on a phone, stacked
      await scenes.getByRole('button', { name: 'Overview' }).click();
      const whole = await restZoom(page, root);
      const r = await regionBoxes(page, root);
      if (w >= 761) {
        expect(whole, 'the whole world, small on purpose').toBeLessThan(SCENE_FLOOR);
        for (const k of ['modules', 'roles', 'workflows']) expect(Math.abs(r[k].top - r.intro.top), `${k} in the row`).toBeLessThan(1);
        expect(r.modules.left).toBeGreaterThan(r.intro.right);
        expect(r.roles.left).toBeGreaterThan(r.modules.right);
      } else {
        expect(r.modules.top).toBeGreaterThan(r.intro.bottom - 1);
        expect(r.roles.top).toBeGreaterThan(r.modules.bottom - 1);
      }
      await scenes.getByRole('button', { name: 'Roles', exact: true }).click();
      expect(await restZoom(page, root)).toBeGreaterThanOrEqual(SCENE_FLOOR - 0.001);
      // the person's own drag holds the camera where they put it; the scene's button takes it back
      const b = (await pane.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 - 120, b.y + b.height / 2 - 80, { steps: 8 });
      await page.mouse.up();
      const held = await restZoom(page, root), moved = await page.locator(`${root} .react-flow__viewport`).evaluate((el) => (el as HTMLElement).style.transform);
      await page.waitForTimeout(1500);
      expect(await page.locator(`${root} .react-flow__viewport`).evaluate((el) => (el as HTMLElement).style.transform), 'the camera stays where the person put it').toBe(moved);
      expect(held).toBeGreaterThanOrEqual(SCENE_FLOOR - 0.001);
      await scenes.getByRole('button', { name: 'Roles', exact: true }).click();
      await restZoom(page, root);
      expect(await headingIn(page, root, 'roles'), 'Roles flies back').toBe(true);
      // the buttons never cover one another, and they sit inside the pane (scrolled sideways where they do not all fit)
      expect(await crowded(page, `${root} .s-brief-canvas__regions`, root), 'the scenes’ buttons inside the pane').toEqual([]);
      expect(await crowded(page, `${root} [role="group"][aria-label="Show on the canvas"] button`, `${root} .s-brief-canvas__regions`).then((x) => x.filter((m) => !m.endsWith('outside'))), 'the scenes’ buttons apart').toEqual([]);
    });
  }

  test('a pane that changes size frames the same thing again, at once and at the floor or closer', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/p/harbour');
    const root = '.s-brief-canvas';
    await expect(page.locator(`${root} .theater[data-fitted]`)).toBeVisible({ timeout: 15_000 });
    await page.locator(root).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: 'Roles', exact: true }).click();
    await restZoom(page, root);
    for (const [w, h] of [[1300, 820], [1600, 900]] as const) {
      await page.setViewportSize({ width: w, height: h });
      expect(await restZoom(page, root)).toBeGreaterThanOrEqual(SCENE_FLOOR - 0.001);
      expect(await cardIn(page, root, 'role:'), `at ${w}, the people still framed`).toBe(true);
    }
  });

  test('the brief’s drawer open: the camera frames beside it, and nothing at the canvas’s foot sits under it', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/p/harbour?sheet=brief');
    const root = '.s-brief-canvas';
    await expect(page.locator('#s-brief-drawer')).toBeVisible();
    await expect(page.locator(`${root} .theater[data-fitted]`)).toBeVisible({ timeout: 15_000 });
    await page.locator(root).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: 'Roles', exact: true }).click();
    await restZoom(page, root);
    const drawer = (await page.locator('#s-brief-drawer').boundingBox())!, foot = (await page.locator(`${root} .s-brief-canvas__foot`).boundingBox())!;
    expect(foot.x + foot.width, 'the foot ends before the drawer').toBeLessThanOrEqual(drawer.x + 1);
    const framed = await page.evaluate(([r]) => {
      const d = document.querySelector('#s-brief-drawer')!.getBoundingClientRect();
      return [...document.querySelectorAll(`${r} [data-key^="role:"]:not(g)`)].some((e) => { const b = e.getBoundingClientRect(); return b.left + b.width / 2 < d.left; });
    }, [root] as const);
    expect(framed, 'a person’s card is framed beside the drawer, not under it').toBe(true);
  });
});

test.describe('the Build view’s canvas can be read, and its head and foot fit', () => {
  for (const [w, h] of SIZES) {
    test(`${w} wide: building, the camera is at the floor or closer; the scenes fit the head; Overview is the whole and a scene flies back`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await harbour(request, 'BUILDING', { at: 45 });
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour?view=build');
      await expect(page.locator('.s-bc [data-key^="page:"]:is([data-state="writing"], [data-state="checking"], [data-state="fixing"])')).toHaveCount(1, { timeout: 15_000 });
      expect(await restZoom(page, '.s-bc')).toBeGreaterThanOrEqual(FLOOR - 0.001);
      // the scenes: none past the head, none over another, the one playing named
      const rail = page.locator('ol.s-build-rail');
      expect(await rail.evaluate((el) => el.scrollWidth - el.clientWidth), 'the scenes fit the head').toBeLessThanOrEqual(1);
      expect(await crowded(page, 'ol.s-build-rail > li', 'ol.s-build-rail')).toEqual([]);
      expect(await crowded(page, '.s-build-head > :is(.s-build-state, ol.s-build-rail, .s-build-open, .s-build-cost)', '.s-build-head')).toEqual([]);
      await expect(rail.locator('[aria-current="step"]')).toContainText('Pages');
      const foot = page.locator('.s-bc__foot');
      expect(await crowded(page, '.s-bc__foot > *', '.s-bc')).toEqual([]);
      await foot.getByRole('button', { name: 'Overview' }).click();
      expect(await restZoom(page, '.s-bc'), 'the whole, small on purpose').toBeLessThan(FLOOR);
      await rail.getByRole('button', { name: /^Pages/ }).click();
      expect(await restZoom(page, '.s-bc')).toBeGreaterThanOrEqual(FLOOR - 0.001);
    });

    test(`${w} wide: watching a finished build, the replay's controls never cover one another and it ends on a frame that can be read`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await harbour(request, 'LIVE');
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour?view=build');
      const foot = page.locator('.s-bc__foot');
      expect(await restZoom(page, '.s-bc'), 'a finished build rests on a frame that can be read').toBeGreaterThanOrEqual(FLOOR - 0.001);
      await foot.getByRole('button', { name: 'Watch the build' }).click();
      await expect(foot.getByRole('button', { name: 'Done watching' })).toBeVisible();
      expect(await crowded(page, '.s-bc__foot > *', '.s-bc')).toEqual([]);
      expect(await page.locator('ol.s-build-rail').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await crowded(page, 'ol.s-build-rail > li', 'ol.s-build-rail')).toEqual([]);
    });
  }
});

/**
 * The canvas's pieces can be pressed (theater/inspect.tsx, nodes.tsx): a role on a workflow's card shows what it can do (its moves stay in its colour, the
 * others dim, a line lists them), a press on a piece opens what there is to know about it beside it, never over it, and the brief still opens on its sentence.
 */
test.describe('the canvas’s pieces answer a press', () => {
  /** How strongly a move is drawn: the opacity of its line, found by the words on its label. */
  const strength = (page: Page, words: string) => page.locator('.s-brief-canvas div[data-key^="move:"]', { hasText: words }).first()
    .evaluate((el) => Number(getComputedStyle(document.querySelector(`g[data-key="${CSS.escape(el.getAttribute('data-key')!)}"]`)!).opacity));

  test('a role pressed on a workflow’s card: its moves stay, the others dim, and a line says what it can do; a second compares; Esc lets go', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const pane = page.locator('.s-brief-canvas');
    await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
    const card = pane.locator('[data-key="flow:appointmentFlow"]');
    const role = (name: string) => card.getByRole('group', { name: 'Who can do what' }).getByRole('button', { name: `What ${name} can do` });
    await role('Physio').click();
    await expect(role('Physio')).toHaveAttribute('aria-pressed', 'true');
    await expect(card.getByRole('status')).toHaveText('Physio can: Finish');
    await expect.poll(() => strength(page, 'Finish')).toBe(1);
    await expect.poll(() => strength(page, 'Check in'), 'a move another role makes dims').toBeLessThan(0.5);
    await role('Front desk').click();
    await expect(card.getByRole('status')).toContainText('Front desk can: Check in');
    await expect.poll(() => strength(page, 'Check in'), 'the second role’s moves are back').toBe(1);
    await page.keyboard.press('Escape');
    await expect(role('Physio')).toHaveAttribute('aria-pressed', 'false');
    await expect(role('Front desk')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => strength(page, 'Finish')).toBe(1);
  });

  test('a press on a move opens what there is to know about it beside it, not over it, and the brief opens on its sentence; Esc closes it', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const pane = page.locator('.s-brief-canvas');
    await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
    const label = pane.locator('div[data-key^="move:"]', { hasText: 'Check in' }).first();
    await label.click();
    const pop = pane.getByRole('dialog', { name: 'Check in' });
    await expect(pop).toContainText('Who makes it');
    await expect(pop).toContainText('Front desk');
    const a = (await label.boundingBox())!, b = (await pop.boundingBox())!;
    expect(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 0 || Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 0, 'the popover is beside the move, not over it').toBe(true);
    await expect(page.locator('.s-brief-doc .is-lit').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
  });
});

/** The character on the canvas stands whole in front of the card it is on (creature/live.ts `sizeAt`, `data-cinder-whole`): never sunk behind its edge, never under it. */
test.describe('the character on the canvas', () => {
  test.use({ body: 'gather' });
  test('on the page being written: what is at its middle is the character, all of it is drawn, and it stands on the card’s edge', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, 'BUILDING', { at: 45 });
    await page.goto('/p/harbour?view=build');
    const writing = '.s-bc [data-key^="page:"]:is([data-state="writing"], [data-state="checking"], [data-state="fixing"])';
    await expect(page.locator(writing)).toHaveCount(1, { timeout: 15_000 });
    // at rest on the card: its box has held still for a moment
    let last = '', since = Date.now();
    await expect.poll(async () => {
      const now = await page.evaluate(() => { const r = document.querySelector('.k-creature__hit')?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : ''; });
      if (now !== last) { last = now; since = Date.now(); }
      return now && Date.now() - since;
    }, { message: 'the character is at rest', timeout: 30_000, intervals: [200] }).toBeGreaterThanOrEqual(800);
    expect(await page.evaluate((sel) => {
      const hit = document.querySelector('.k-creature__hit')!, r = hit.getBoundingClientRect(), card = document.querySelector(sel)!.getBoundingClientRect();
      const s = Number(/scale\(([\d.]+)\)/.exec((document.querySelector('.k-creature') as HTMLElement).style.transform)?.[1] ?? 1), mid = r.left + r.width / 2;
      return { front: document.elementFromPoint(mid, r.top + r.height / 2) === hit, whole: r.height >= (76 + 8) * s - 1.5, on: r.bottom <= card.top + 2 && mid >= card.left && mid <= card.right };
    }, writing)).toEqual({ front: true, whole: true, on: true });
  });

  /**
   * A change is shown where it happens (views/brief-canvas.tsx `useDirector`, build-canvas.tsx `useChanges`): a live app's change that needs new data goes to
   * the plan, and the plan's edit adds a step to a workflow. The camera goes to that workflow before the pages, the new state is in the frame when it arrives,
   * and the character ends on (or beside) it; then the camera is back on the pages.
   */
  test('a plan edit that adds a workflow step: the camera and the character go to the workflow first, and the new state arrives in the frame', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, 'LIVE', { onePlan: false });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/p/harbour');
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Appointments need a confirmation step');
    await input.press('Enter');
    const card = page.locator('.s-thread .k-change').last();
    await expect(card).toHaveAttribute('data-state', 'data', { timeout: 15_000 });
    // kept in the page from now on: each aim of the Build canvas, how the new state first was, and whether the character stood on (or by) its workflow's card
    await page.evaluate(() => {
      const KEY = 'state:appointmentFlow:CONFIRMED', CARD = 'flow:appointmentFlow';
      const rec = { aims: [] as string[], arrived: null as null | { inside: boolean; aim: string }, by: false };
      (window as unknown as { __ch: typeof rec }).__ch = rec;
      const look = () => {
        const pane = document.querySelector('.s-bc__canvas');
        const aim = pane?.getAttribute('data-aim') ?? '';
        if (aim && rec.aims.at(-1) !== aim) rec.aims.push(aim);
        const st = pane?.querySelector(`[data-key="${KEY}"]:not(g)`);
        if (pane && st && !rec.arrived) {
          // the pane less the agents' fold over its right edge
          const p = pane.getBoundingClientRect(), right = document.querySelector('.s-bc__agents')?.getBoundingClientRect().left ?? p.right, r = st.getBoundingClientRect();
          rec.arrived = { inside: r.left >= p.left - 1 && r.right <= right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1, aim };
        }
        const hit = document.querySelector('.k-creature__hit')?.getBoundingClientRect(), c = pane?.querySelector(`[data-key="${CARD}"]:not(g)`)?.getBoundingClientRect();
        if (hit && c && hit.width) {
          const mid = hit.left + hit.width / 2;
          if (Math.abs(hit.bottom - c.top) < 40 && mid >= c.left - 20 && mid <= c.right + 20) rec.by = true;
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await card.getByRole('button', { name: 'Change the plan' }).click();
    await expect(page.locator('.s-bc__canvas')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.s-bc [data-key="state:appointmentFlow:CONFIRMED"]')).toBeVisible({ timeout: 30_000 });
    const rec = () => page.evaluate(() => (window as unknown as { __ch: { aims: string[]; arrived: { inside: boolean; aim: string } | null; by: boolean } }).__ch);
    // the camera is back on the pages once the change has played
    await expect.poll(async () => { const r = await rec(); return r.aims.slice(r.aims.indexOf('flow:appointmentFlow')).some((a) => /^(region:pages|pages:)/.test(a)); }, { timeout: 20_000 }).toBe(true);
    const r = await rec();
    expect(r.aims, 'the camera went to the workflow the plan changed').toContain('flow:appointmentFlow');
    expect(r.arrived, 'the new state arrived with the camera on its workflow, in the frame').toEqual({ inside: true, aim: 'flow:appointmentFlow' });
    expect(r.by, 'the character stood on its workflow’s card').toBe(true);
  });
});
