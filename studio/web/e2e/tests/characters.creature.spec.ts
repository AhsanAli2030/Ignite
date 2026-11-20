import type { Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';
import { CINDER, CREATURE, DRAWN, isShown } from '../creature-kit';
import { axeViolations } from '../resilience-kit';

/**
 * The characters (docs/superpowers/specs/2026-11-18-studio-characters-design.md): /characters shows every character on one line with nothing drawn
 * around any of them and nothing holding them in, alive and able to be played with, each in its own manner; choosing one makes it the person's
 * character everywhere. What a character is doing is asked of the canvas (`lineup.state`, in the window's own px).
 * Run in the `creature` project (software WebGL: the file's name ends as that project's does).
 */
test.use({ body: 'gather' });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(async ({ page }) => { await page.addInitScript(DRAWN); });

type State = { x: number; y: number; h: number; mood: string; carried: boolean; heat: number; front: boolean };
const place = (page: Page, name: string) => page.locator(`.s-chars__place[data-character="${name}"]`);
const state = (page: Page, name: string) => page.evaluate((n) => (document.querySelector('.s-chars__canvas') as unknown as { lineup: { state(n: string): State } }).lineup.state(n), name);
/** The line is drawn and every character stands still on it. */
const ready = async (page: Page) => {
  await expect(page.locator('.s-chars__line')).toHaveAttribute('data-drawn', 'yes', { timeout: 30_000 });
  await expect.poll(async () => (await state(page, 'gather')).h, { timeout: 10_000 }).toBeGreaterThan(40);
  // they come down onto their lines one after another: wait until all three stand still
  await expect.poll(async () => { const a = await Promise.all(['gather', 'clinker', 'bisque'].map((n) => state(page, n))); await page.waitForTimeout(150); const b = await Promise.all(['gather', 'clinker', 'bisque'].map((n) => state(page, n))); return a.every((s, i) => Math.abs(s.y - b[i].y) < .5 && Math.abs(s.h - b[i].h) < .5); }, { timeout: 10_000 }).toBe(true);
};
const open = async (page: Page) => { await page.goto('/characters'); await ready(page); };
const middle = async (page: Page, name: string) => { const b = (await place(page, name).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height * .5 }; };
const chooser = (page: Page, name: string) => page.getByRole('button', { name: `Use ${name}` });
const chosen = (page: Page) => page.evaluate(() => localStorage.getItem('studio-character'));

test.describe('the characters', () => {
  test('all four are on one line with nothing drawn around them, each named, the one in use marked and brought forward', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await expect(page.locator('.s-chars__place')).toHaveCount(4);
    await expect(page.locator('.s-chars__name')).toHaveText(['Gather', 'Clinker', 'Bisque', 'Cinder']);
    await expect(place(page, 'gather')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.s-chars__whoname')).toContainText('Gather');
    await expect(page.locator('.s-chars__inuse')).toHaveText('In use');
    await expect(chooser(page, 'Gather')).toHaveCount(0);   // it is in use: nothing to press
    await expect(page.locator('.s-chars__back')).toHaveText('Gather');   // its name, very large, behind them
    // its manner, measured: the same four for each
    await expect(page.locator('.s-chars__meter > dt')).toHaveText(['Bounce', 'Pace', 'Heat', 'Weight']);
    expect(await page.locator('.s-chars__meter > dd').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.querySelectorAll('i[data-on]').length, e.querySelectorAll('i').length]))).toEqual([['6 of 6', 6, 6], ['6 of 6', 6, 6], ['5 of 6', 5, 6], ['2 of 6', 2, 6]]);
    // no card, frame or ground: a place draws nothing of its own, and the canvas is clear, takes no pointer and covers the whole window
    const drawnAround = await page.evaluate(() => [...document.querySelectorAll('.s-chars__place, .s-chars__canvas, .s-chars__line')].map((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopWidth, c.boxShadow, c.outlineStyle].join('|'); }));
    for (const d of drawnAround) expect(d).toBe('rgba(0, 0, 0, 0)|0px|none|none');
    expect(await page.locator('.s-chars__canvas').evaluate((c) => getComputedStyle(c).pointerEvents)).toBe('none');
    expect(await page.locator('.s-chars__canvas').evaluate((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width === innerWidth, r.height === innerHeight, getComputedStyle(c).position]; })).toEqual([0, 0, true, true, 'fixed']);
    // each stands in the middle of its place, above its name, and the one in use is the larger
    for (const n of ['gather', 'clinker', 'bisque']) {
      const s = await state(page, n), b = (await place(page, n).boundingBox())!, label = (await place(page, n).locator('.s-chars__name').boundingBox())!;
      expect(Math.abs(s.x - (b.x + b.width / 2))).toBeLessThan(2);
      expect(s.y + s.h / 2).toBeLessThan(label.y);
    }
    expect((await state(page, 'gather')).h).toBeGreaterThan((await state(page, 'clinker')).h * 1.4);   // the one being shown is the hero
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('alive: the pointer brings one forward and it perks up; a poke is answered in its own way', async ({ page }) => {
    await open(page);
    const c = await middle(page, 'clinker');
    await page.mouse.move(c.x, c.y, { steps: 5 });
    await expect.poll(async () => (await state(page, 'clinker')).mood).toBe('listening');
    await expect.poll(async () => (await state(page, 'clinker')).front).toBe(true);
    await expect(page.locator('.s-chars__whoname')).toHaveText('ClinkerCleaved coal');
    await expect(page.locator('.s-chars__wholine')).toContainText('Heavy, slow and steady');
    await expect(page.locator('.s-chars__back')).toHaveText('Clinker');
    expect(await page.locator('.s-chars__meter > dd').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['1 of 6', '2 of 6', '6 of 6', '6 of 6']);
    await expect(chooser(page, 'Clinker')).toBeVisible();
    // Clinker flares when it is poked, and keeps its heat for a while
    const cold = (await state(page, 'clinker')).heat;
    await page.mouse.click(c.x, c.y);
    await expect.poll(async () => (await state(page, 'clinker')).heat, { timeout: 3000 }).toBeGreaterThan(Math.max(.7, cold + .3));
    await page.waitForTimeout(1200);
    expect((await state(page, 'clinker')).heat).toBeGreaterThan(.3);   // slow to cool
    // Gather hops: it leaves the line for a moment
    const g = await middle(page, 'gather'), rest = (await state(page, 'gather')).y;
    await page.mouse.move(g.x, g.y, { steps: 5 });
    await page.mouse.click(g.x, g.y);
    await expect.poll(async () => rest - (await state(page, 'gather')).y, { timeout: 4000 }).toBeGreaterThan(6);
    // Bisque never gets very hot, whatever is done to it
    const b = await middle(page, 'bisque');
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(600);
    expect((await state(page, 'bisque')).heat).toBeLessThan(.6);
  });

  test('picked up, it goes anywhere in the window with the hand (over the page’s head, to its far side); thrown, it flies on, comes down and goes back to its place', async ({ page }) => {
    await open(page);
    const g = await middle(page, 'gather'), home = await state(page, 'gather');
    await page.mouse.move(g.x, g.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(1300, 40, { steps: 10 });   // up over the top bar, at the far side of the window: nothing holds it to its line
    await expect.poll(async () => (await state(page, 'gather')).carried).toBe(true);
    const held = await state(page, 'gather');
    expect(held.x).toBeGreaterThan(1150);
    expect(held.y).toBeLessThan(140);
    // down under its own line too
    await page.mouse.move(700, 860, { steps: 6 });
    await expect.poll(async () => (await state(page, 'gather')).y).toBeGreaterThan(home.y + 150);
    // thrown: it is let go while the hand is moving, and it goes on by itself
    await page.mouse.move(600, 500, { steps: 3 });
    await page.mouse.move(900, 200, { steps: 3 });
    await page.mouse.up();
    await expect.poll(async () => (await state(page, 'gather')).carried).toBe(false);
    await expect.poll(async () => Math.abs((await state(page, 'gather')).x - home.x), { timeout: 12_000 }).toBeLessThan(3);
    await expect.poll(async () => Math.abs((await state(page, 'gather')).y - home.y), { timeout: 6000 }).toBeLessThan(3);
    await expect(page.locator('.s-chars__whoname')).toContainText('Gather');   // a carry is not a poke, and not a choice
    expect(await chosen(page)).toBeNull();
  });

  test('choosing one makes it the person’s character everywhere: on Home it is that one, in its own body; Cinder gives the creature’s place to Cinder', async ({ page }) => {
    await page.goto('/');
    await isShown(page, CREATURE);
    const gather = await page.locator('.k-creature').getAttribute('data-peek');
    await open(page);
    const c = await middle(page, 'clinker');
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await chooser(page, 'Clinker').click();
    expect(await chosen(page)).toBe('clinker');
    await expect(place(page, 'clinker')).toHaveAttribute('aria-current', 'true');
    await expect(place(page, 'gather')).not.toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.s-chars__inuse')).toHaveText('In use');
    await expect(chooser(page, 'Clinker')).toHaveCount(0);
    await page.goto('/');
    await isShown(page, CREATURE);
    await expect.poll(() => page.locator('.k-creature').getAttribute('data-peek'), { timeout: 10_000 }).not.toBe(gather);   // another body stands there (its eyes are at another height)
    // Cinder: the 2D one, as before
    await open(page);
    await place(page, 'cinder').hover();
    await chooser(page, 'Cinder').click();
    expect(await chosen(page)).toBe('cinder');
    await page.goto('/');
    await isShown(page, CINDER);
    expect(await page.locator(CREATURE).count() === 0 || await page.locator(CREATURE).evaluate((e) => (e as HTMLElement).hidden)).toBe(true);
    // and back to Gather
    await open(page);
    await place(page, 'gather').hover();
    await chooser(page, 'Gather').click();
    await page.goto('/');
    await isShown(page, CREATURE);
    await expect.poll(() => page.locator('.k-creature').getAttribute('data-peek'), { timeout: 10_000 }).toBe(gather);
  });

  test('chosen without leaving Studio (the account menu there, the browser’s Back to Home): it is that one at once, with no reload', async ({ page }) => {
    await page.goto('/');
    await isShown(page, CREATURE);
    const gather = await page.locator('.k-creature').getAttribute('data-peek');
    await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });   // gone if the document is ever loaded again
    /** To /characters through the account menu, `name` chosen there, and back to Home with the browser's Back: the document is never loaded again. */
    const choose = async (name: string) => {
      await page.getByRole('button', { name: 'Account' }).click();
      await page.getByRole('menuitem', { name: 'Characters' }).click();
      await expect(page).toHaveURL(/\/characters$/);
      await ready(page);
      const c = await middle(page, name.toLowerCase());
      await page.mouse.move(c.x, c.y, { steps: 4 });
      await chooser(page, name).click();
      expect(await chosen(page)).toBe(name.toLowerCase());
      await page.goBack();
      await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
    };
    const peek = () => page.locator('.k-creature').getAttribute('data-peek');
    await choose('Clinker');
    await isShown(page, CREATURE);
    await expect.poll(peek, { timeout: 10_000 }).not.toBe(gather);   // Clinker's body, not Gather's
    await choose('Cinder');
    await isShown(page, CINDER);
    expect(await page.locator(CREATURE).evaluate((e) => (e as HTMLElement).hidden)).toBe(true);
    await choose('Gather');
    await isShown(page, CREATURE);
    await expect.poll(peek, { timeout: 10_000 }).toBe(gather);
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  });

  test('the older switch still means Cinder until a character is chosen', async ({ page }) => {
    await page.addInitScript(() => { if (!localStorage.getItem('studio-character')) localStorage.setItem('studio-body', 'cinder'); });
    await open(page);
    await expect(place(page, 'cinder')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.s-chars__whoname')).toContainText('Cinder');
  });

  test('from the keyboard: arrows move along the line, Space pokes, Enter chooses; every character is a button with its name', async ({ page }) => {
    await open(page);
    await expect(place(page, 'gather')).toHaveAccessibleName('Gather, molten glass, in use');
    await expect(place(page, 'clinker')).toHaveAccessibleName('Clinker, cleaved coal');
    await place(page, 'gather').focus();
    await page.keyboard.press('ArrowRight');
    await expect(place(page, 'clinker')).toBeFocused();
    await expect(page.locator('.s-chars__whoname')).toHaveText('ClinkerCleaved coal');
    const cold = (await state(page, 'clinker')).heat;
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page, 'clinker')).heat, { timeout: 3000 }).toBeGreaterThan(cold + .3);
    expect(await chosen(page)).toBeNull();   // a poke chooses nothing
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await expect(place(page, 'cinder')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(place(page, 'gather')).toBeFocused();   // round the end
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    await expect(place(page, 'bisque')).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await chosen(page)).toBe('bisque');
    await expect(place(page, 'bisque')).toHaveAttribute('aria-current', 'true');
    // one stop in the line for Tab: the one brought forward
    expect(await page.locator('.s-chars__place[tabindex="0"]').count()).toBe(1);
  });

  test('no serious or critical accessibility violation, dark and light', async ({ page }) => {
    await open(page);
    expect(await axeViolations(page)).toEqual([]);
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await page.waitForTimeout(300);
    expect(await axeViolations(page)).toEqual([]);
  });

  test('reduced motion: nothing hops or walks; they can still be poked, carried and chosen', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.addInitScript(() => { localStorage.setItem('auth-storage', JSON.stringify({ state: { user: { id: 'e2e-admin', email: 'admin@codecraft.dev', firstName: 'Admin', lastName: 'User', fullName: 'Admin User', roles: ['ADMIN'] }, isAuthenticated: true }, version: 0 })); });
    await open(page);
    const g = await middle(page, 'gather');
    await page.mouse.move(g.x, g.y, { steps: 4 });
    await page.waitForTimeout(400);
    const home = await state(page, 'gather'), rest = home.y;
    await page.mouse.click(g.x, g.y);
    let most = 0;
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(80); most = Math.max(most, rest - (await state(page, 'gather')).y); }
    expect(most).toBeLessThan(3);   // no hop
    await page.mouse.down(); await page.mouse.move(g.x + 200, g.y - 60, { steps: 5 });
    await expect.poll(async () => (await state(page, 'gather')).carried).toBe(true);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await state(page, 'gather')).x - home.x)).toBeLessThan(1);   // back at once: no walk
    const c = await middle(page, 'clinker');
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await chooser(page, 'Clinker').click();
    expect(await chosen(page)).toBe('clinker');
    await ctx.close();
  });

  test('where 3D cannot be drawn: Cinder alone, and one sentence says why', async ({ page }) => {
    await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return /^webgl/.test(t) ? null : (get as (...x: unknown[]) => unknown).call(this, t, ...a); } as typeof get; });
    await page.goto('/characters');
    await expect(page.locator('.s-chars__line')).toHaveAttribute('data-drawn', 'no', { timeout: 30_000 });
    await expect(page.locator('.s-chars__place')).toHaveCount(1);
    await expect(place(page, 'cinder')).toBeVisible();
    await expect(page.locator('.s-chars__only')).toHaveText('Gather, Clinker and Bisque are drawn in 3D, which this browser can’t do here. Cinder works everywhere.');
    await expect(page.locator('.s-chars__whoname')).toContainText('Cinder');
  });

  test('400px wide: two rows of two, each on its own line, nothing wider than the screen', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 820 });
    await open(page);
    const tops = await page.locator('.s-chars__place').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops[0]).toBe(tops[1]); expect(tops[2]).toBe(tops[3]); expect(tops[2]).toBeGreaterThan(tops[0]);
    // Bisque stands on the second row's line. Waited for: the places are in two rows as soon as the page is laid out, and the bodies come to their lines a moment
    // after (about a second: they are still for an instant where the line was first drawn, which is when `ready` is satisfied)
    await expect.poll(async () => (await state(page, 'bisque')).y - (await state(page, 'clinker')).y, { timeout: 10_000 }).toBeGreaterThan(150);
    const g = await state(page, 'gather');
    expect(g.h).toBeGreaterThan(90);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

  test('reached from the account menu and from the command menu', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Characters' }).click();
    await expect(page).toHaveURL(/\/characters$/);
    await expect(page.getByRole('heading', { name: 'Your character' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeFocused();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(page.getByRole('dialog', { name: 'Command menu' }).getByRole('option', { name: 'Choose your character' })).toBeVisible();
    await page.keyboard.type('character');
    await expect(page.getByRole('dialog', { name: 'Command menu' }).getByRole('option', { name: 'Choose your character' })).toHaveAttribute('aria-selected', 'true');   // the list has been narrowed to it
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/characters$/);
  });
});
