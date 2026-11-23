import { test, expect, consoleErrors } from '../fixtures';
import type { Locator, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * The Kiln conversation components (composer, Studio's line, the person's message, the open question and its controls, answered fold, approval,
 * steps, error, change, mention, notice, toast) on the mock-only gallery at /dev/kiln. Each component's states render with
 * the classes of its Kiln preview.html; the thread section is the conversation as the frame composes it.
 */
const OUT = path.join(import.meta.dirname, '..', 'out');
const sec = (page: Page, id: string) => page.locator(`section#${id}`);
const log = (page: Page, name: string) => page.locator(`[data-log="${name}"]`);
const num = (l: Locator) => l.evaluate((el) => +getComputedStyle(el).opacity);

async function open(page: Page) {
  await page.goto('/dev/kiln');
  await expect(page.locator('h1')).toHaveText('Kiln conversation');
  await page.evaluate(() => document.fonts.ready);
}

test.describe('Kiln conversation components', () => {
  test('the composer renders its four states with the Kiln classes', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const c = sec(page, 'composer');

    const answering = c.locator('.k-composer').nth(0);
    await expect(answering.locator('.k-composer__input')).toHaveAttribute('placeholder', 'Or answer in your own words');
    await expect(answering.locator('.k-composer__input')).toHaveAttribute('aria-label', 'Message');
    await expect(answering.locator('.k-composer__hint .k-kbd')).toHaveText(['1', '4']);
    await expect(answering.locator('.k-composer__hint')).toContainText('to answer');
    await expect(answering.locator('.k-send')).toBeDisabled();   // Send is disabled only while the text is empty
    await answering.locator('.k-composer__input').fill('Online');
    await expect(answering.locator('.k-send')).toBeEnabled();
    await expect(answering).not.toHaveAttribute('data-busy', '');

    const context = c.locator('.k-composer').nth(1);   // the page the person is on rides along as a chip they can remove
    await expect(context.locator('.k-composer__chips .k-chip')).toHaveCount(1);
    await expect(context.locator('.k-chip__text')).toHaveText('Cancellations, no-shows and late arrival fees');
    await expect(context.locator('.k-chip')).toHaveAttribute('data-tip', /^The page you.re on · \/settings\/fees$/);
    await context.getByRole('button', { name: 'Remove the page' }).click();
    await expect(context.locator('.k-chip')).toHaveCount(0);

    const working = c.locator('.k-composer[data-busy]');   // Send becomes Stop in the same slot, the hint becomes Esc, typing stays possible
    await expect(working).toHaveCount(1);
    await expect(working.locator('.k-composer__hint .k-kbd')).toHaveText('Esc');
    await expect(working.locator('.k-composer__hint')).toContainText('to stop');
    await expect(working.locator('.k-composer__input')).toBeEnabled();
    await expect.poll(() => num(working.locator('.k-stop'))).toBe(1);
    await expect.poll(() => num(working.locator('.k-send'))).toBe(0);

    const listening = c.locator('.k-composer[data-recording]');   // the microphone fills, a red dot and a timer replace the hint
    await expect(listening).toHaveCount(1);
    await expect(listening.locator('.k-composer__mic')).toHaveAttribute('aria-label', 'Stop listening');
    await expect(listening.locator('.k-composer__rec')).toContainText('0:07');
    await expect(listening.locator('.k-composer__rec .k-sr')).toHaveText('Listening');
    await expect(listening.locator('.k-composer__rec')).toBeVisible();
    await expect(listening.locator('.k-composer__hint')).toBeHidden();
    expect(errors).toEqual([]);
  });

  /** The top edge of each box, in the order asked for: the conversation's parts stack top to bottom in the frame's three rows. */
  const stacked = (page: Page, selectors: string[]) => page.evaluate((sel) => sel.map((q) => document.querySelector(q)!.getBoundingClientRect().top), selectors);

  test('the composer comes after the thread in every frame variant: the gallery without a notice, the gallery with one, and the workspace frame', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const convo = '#thread .s-convo';
    const [thread, composer] = await stacked(page, [`${convo} > .s-thread`, `${convo} > .s-composer`]);
    expect(thread).toBeLessThan(composer);
    const box = await page.locator(convo).boundingBox();
    const bar = await page.locator(`${convo} > .s-composer`).boundingBox();
    expect(bar!.y + bar!.height).toBeGreaterThan(box!.y + box!.height - 24);   // at the bottom of the section, under the thread, not at its top
    await page.evaluate((q) => { const n = document.createElement('div'); n.className = 's-note'; n.id = 'order-note'; n.innerHTML = '<div class="k-notice">A notice</div>'; document.querySelector(q)!.prepend(n); }, convo);
    const [note, thread2, composer2] = await stacked(page, ['#order-note', `${convo} > .s-thread`, `${convo} > .s-composer`]);
    expect(note).toBeLessThan(thread2);
    expect(thread2).toBeLessThan(composer2);
    await page.goto('/p/harbour');   // the real frame: [notices, thread, composer]
    await expect(page.locator('.s-body > .s-convo > .s-composer')).toBeVisible();
    const [thread3, composer3] = await stacked(page, ['.s-body > .s-convo > .s-thread', '.s-body > .s-convo > .s-composer']);
    expect(thread3).toBeLessThan(composer3);
    expect(errors).toEqual([]);
  });

  test('Send becomes Stop when busy; Enter sends, Shift+Enter adds a line', async ({ page }) => {
    await open(page);
    const t = sec(page, 'thread');
    const composer = t.locator('.k-composer');
    const input = composer.locator('.k-composer__input');

    await expect(composer).not.toHaveAttribute('data-busy', '');
    await expect.poll(() => num(composer.locator('.k-send'))).toBe(1);
    await expect.poll(() => num(composer.locator('.k-stop'))).toBe(0);

    await input.click();
    await input.pressSequentially('first');
    await input.press('Shift+Enter');
    await input.pressSequentially('second');
    await expect(input).toHaveValue('first\nsecond');
    await expect(log(page, 'sent')).toHaveText('—');   // Shift+Enter did not send

    await input.press('Enter');
    await expect(log(page, 'sent')).toHaveText('first\nsecond');
    await expect(input).toHaveValue('');   // sent: the caller emptied it
    await expect(composer).toHaveAttribute('data-busy', '');   // and Studio is working
    await expect(composer.locator('.k-composer__input')).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    await expect.poll(() => num(composer.locator('.k-stop'))).toBe(1);
    await expect.poll(() => num(composer.locator('.k-send'))).toBe(0);
    await expect(input).toBeFocused();   // typing stays possible while it works

    await composer.locator('.k-stop').click();
    await expect(log(page, 'stops')).toHaveText('1');
    await expect(composer).not.toHaveAttribute('data-busy', '');
  });

  test('Esc in the composer stops only while Studio works and the composer has focus', async ({ page }) => {
    await open(page);
    const t = sec(page, 'thread');
    const composer = t.locator('.k-composer');
    const input = composer.locator('.k-composer__input');

    await input.focus();
    await input.press('Escape');   // answering: nothing to stop
    await expect(log(page, 'stops')).toHaveText('0');

    await input.pressSequentially('go');
    await input.press('Enter');
    await expect(composer).toHaveAttribute('data-busy', '');
    await page.locator('h1').click();   // focus is elsewhere
    await page.keyboard.press('Escape');
    await expect(log(page, 'stops')).toHaveText('0');
    await expect(composer).toHaveAttribute('data-busy', '');

    await input.focus();
    await input.press('Escape');
    await expect(log(page, 'stops')).toHaveText('1');
    await expect(composer).not.toHaveAttribute('data-busy', '');
  });

  test('1–N pick an answer only outside a text field (Review Focus 5)', async ({ page }) => {
    await open(page);
    const t = sec(page, 'thread');
    const input = t.locator('.k-composer__input');
    const group = t.locator('.k-ask .k-tiles');
    const tiles = group.locator('.k-tile');
    await expect(tiles).toHaveCount(3);
    await expect(t.locator('.k-ask__decide .k-kbd--hint')).toHaveText('4');   // "Decide for me" is the row under the tiles, and takes the next number
    await expect(tiles.first()).not.toHaveAttribute('data-picked', '');

    await input.focus();
    await page.keyboard.press('1');   // typing "1" in the composer is typing
    await expect(input).toHaveValue('1');
    await expect(log(page, 'picked')).toHaveText('none');
    await expect(tiles.first()).not.toHaveAttribute('data-picked', '');
    await input.fill('');

    // The gallery holds a control of every kind, and a key goes to the one that has focus: the thread's holds it here (on the page, with one control, it takes the keys from the body too).
    await tiles.first().focus();
    await page.keyboard.press('Control+1');   // a chord is not an answer
    await expect(log(page, 'picked')).toHaveText('none');
    await page.keyboard.press('9');   // out of range
    await expect(log(page, 'picked')).toHaveText('none');

    await page.keyboard.press('2');
    await expect(log(page, 'picked')).toHaveText('2');
    await expect(tiles.nth(1)).toHaveAttribute('data-picked', '');
    await expect(group).toHaveAttribute('data-locked', '');
    await expect(group).toHaveAttribute('data-quick', '');   // a key answer animates nothing
    await page.keyboard.press('3');   // answered: it does not change
    await expect(log(page, 'picked')).toHaveText('2');
    await expect.poll(() => num(tiles.first())).toBeCloseTo(0.35, 1);   // the others step back while Studio writes it down

    await t.getByRole('button', { name: 'Reopen the question' }).click();   // unlocked again: "Decide for me" takes its number
    await expect(group).not.toHaveAttribute('data-locked', '');
    await page.locator('h1').click();
    await tiles.first().focus();
    await page.keyboard.press('4');
    await expect(log(page, 'picked')).toHaveText('Decide for me');
    await expect(t.locator('.k-ask__decide')).toHaveAttribute('data-picked', '');
  });

  test('clicking an answer picks it; a locked question ignores clicks; Decide for me is an answer', async ({ page }) => {
    await open(page);
    const ask = sec(page, 'ask').locator('[data-specimen="ask-choice"]');
    const tiles = ask.locator('.k-tile');
    await expect(ask.locator('h2.k-ask__q')).toHaveText('When a patient misses an appointment, what should happen?');
    await expect(ask.locator('h2.k-ask__q em')).toHaveText('misses an appointment');   // the words it is about
    await expect(tiles.locator('.k-tile__t')).toHaveText(['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two']);
    await expect(tiles.locator('.k-tile__d').first()).toHaveText('They get open times that week');
    await expect(tiles.nth(2).locator('.k-tile__d')).toHaveCount(0);   // an answer with no detail has none
    await expect(tiles.locator('.k-tile__k')).toHaveText(['1', '2', '3']);
    await expect(ask.locator('.k-ask__decide')).toContainText('Decide for me');
    await expect(log(page, 'choice-sent')).toHaveText('—');

    await tiles.nth(2).click();
    await expect(log(page, 'choice-sent')).toHaveText('Flag them after two');
    await expect(tiles.nth(2)).toHaveAttribute('data-picked', '');
    await expect(ask.locator('.k-tiles')).toHaveAttribute('data-locked', '');
    await expect(tiles.nth(0)).toBeDisabled();
    await tiles.nth(0).click({ force: true });   // locked: nothing happens
    await expect(log(page, 'choice-sent')).toHaveText('Flag them after two');
    await ask.locator('.k-ask__decide').click({ force: true });
    await expect(log(page, 'choice-sent')).toHaveText('Flag them after two');

    await ask.getByRole('button', { name: 'Ask again' }).click();   // a new question: nothing is picked, and Decide for me is an answer of its own
    await expect(log(page, 'choice-sent')).toHaveText('—');
    await expect(tiles.nth(2)).not.toHaveAttribute('data-picked', '');
    await ask.locator('.k-ask__decide').click();
    await expect(log(page, 'choice-sent')).toHaveText('Decide for me');
    await expect(ask.locator('.k-ask__decide')).toHaveAttribute('data-picked', '');
    await expect.poll(() => num(tiles.first())).toBeCloseTo(0.35, 1);
  });

  test('pointing at or focusing an answer says which (onPreview): the gaps keep it, leaving the tiles and blurring clear it, a sent answer says nothing more', async ({ page }) => {
    await open(page);
    const ask = sec(page, 'ask').locator('[data-specimen="ask-choice"]');
    const tiles = ask.locator('.k-tile');
    const said = log(page, 'choice-pointed');
    await expect(said).toHaveText('none');

    await tiles.nth(1).hover();
    await expect(said).toHaveText('2');
    const a = (await tiles.nth(1).boundingBox())!, b = (await tiles.nth(2).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, (a.y + a.height + b.y) / 2);   // the gap between two answers keeps the last
    await page.waitForTimeout(100);
    await expect(said).toHaveText('2');
    await tiles.nth(2).hover();
    await expect(said).toHaveText('3');
    await ask.locator('h2.k-ask__q').hover();   // off the tiles
    await expect(said).toHaveText('none');

    await tiles.nth(0).focus();   // focus previews too
    await expect(said).toHaveText('1');
    await page.keyboard.press('Tab');
    await expect(said).toHaveText('2');
    await tiles.nth(2).hover();   // the pointer says what is under it
    await expect(said).toHaveText('3');
    await page.locator('h1').click();   // focus leaves the tiles
    await tiles.nth(1).blur();
    await ask.locator('h2.k-ask__q').hover();
    await expect(said).toHaveText('none');

    await tiles.nth(2).click();   // sent: the tiles are locked, and say nothing more
    await expect(log(page, 'choice-sent')).toHaveText('Flag them after two');
    const told = await said.innerText();
    await tiles.nth(0).hover();
    await page.waitForTimeout(100);
    await expect(said).toHaveText(told);
    await expect(said).not.toHaveText('1');
  });

  test('answered questions fold into one line each, and the fold opens', async ({ page }) => {
    await open(page);
    const q = sec(page, 'answered');
    const line = q.locator('button.k-answered').first();
    await expect(line.locator('.k-answered__q')).toHaveText('When a patient misses an appointment, what should happen?');
    await expect(line.locator('.k-answered__a')).toHaveText('Ask them to rebook');
    await expect(line.locator('.k-answered__q')).toHaveAttribute('data-trunc', '');

    const fold = q.locator('.k-msg', { has: page.locator('.k-msg__done') }).first();
    const toggle = fold.locator('.k-msg__done');
    await expect(toggle).toContainText('3 answers');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(fold.locator('.k-msg__sum')).not.toHaveAttribute('data-open', '');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(fold.locator('.k-msg__sum')).toHaveAttribute('data-open', '');
    await expect(fold.locator('.k-answered')).toHaveCount(3);
    await expect(fold.locator('.k-answered').nth(1).locator('.k-answered__a')).toHaveText('By phone');
    await fold.locator('.k-answered').nth(1).click();
    await expect(log(page, 'shows')).toHaveText('3-by-phone');
  });

  test("Studio's line: thinking, streaming with a caret, done, opened; the person's message", async ({ page }) => {
    await open(page);
    const m = sec(page, 'messages');

    const thinking = m.locator('.k-msg', { hasText: 'Choosing what goes on the Today page' }).first();
    await expect(thinking.locator('.k-msg__think')).toHaveAttribute('data-state', 'live');
    await expect(thinking.locator('.k-msg__task')).toHaveText('Choosing what goes on the Today page');
    await expect(thinking.locator('.k-msg__dot .k-live')).toBeVisible();
    await expect(thinking.locator('.k-msg__text')).toHaveCount(0);

    const streaming = m.locator('.k-msg--streaming').first();
    await expect(streaming.locator('.k-msg__caret')).toHaveCount(1);
    await expect(streaming.locator('.k-msg__w').first()).toBeAttached();
    await expect(streaming.locator('.k-msg__text')).toHaveAttribute('aria-busy', 'true');
    await expect(streaming.locator('.k-msg__text')).toHaveAttribute('aria-live', 'polite');

    // Play: the words stream in behind the caret, then it goes
    const demo = m.locator('[data-stream]');
    await demo.getByRole('button', { name: 'Play' }).click();
    await expect(demo.locator('.k-msg')).toHaveClass(/k-msg--streaming/);
    await expect(demo.locator('.k-msg__caret')).toHaveCount(1);
    await expect(demo.locator('.k-msg')).not.toHaveClass(/k-msg--streaming/, { timeout: 10_000 });
    await expect(demo.locator('.k-msg__caret')).toHaveCount(0);
    await expect(demo.locator('.k-msg__text')).toHaveText("I've made the Today page: who's in, who's next and who's late.");
    await expect(demo.locator('.k-msg__think')).toHaveAttribute('data-state', 'done');

    const disclosure = demo.locator('.k-msg__done');   // "Thought for 4s" opens the summary
    await expect(disclosure).toContainText('Thought for 4s');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await disclosure.click();
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    await expect(demo.locator('.k-msg__sum')).toHaveAttribute('data-open', '');
    await expect(demo.locator('.k-msg__sum-body p').first()).toHaveText('Today comes first: the front desk opens it all day.');
    await expect(demo.locator('.k-msg__meta')).toHaveText('turn 3 · read_brief, read_plan · 4.1s · $0.02');
    await disclosure.click();
    await expect(demo.locator('.k-msg__sum')).not.toHaveAttribute('data-open', '');

    const you = m.locator('.k-msg--you').first();   // the person's own words: a quiet block, the page they sent it from as a chip
    await expect(you.locator('.k-msg__text')).toHaveText('Send the reminder a day earlier.');
    await expect(you.locator('.k-msg__chip')).toHaveAttribute('data-tip', 'Open Appointment reminders');
    await expect(you.locator('.k-msg__page')).toContainText('Appointment reminders');
    await you.locator('.k-msg__chip').click();
    await expect(log(page, 'chip')).toHaveText('Appointment reminders');

    const named = m.locator('.k-msg--you', { hasText: 'Put the booking button' });   // page names in their words are mentions
    await expect(named.locator('.k-mention')).toHaveText('Today');
    await expect(named.locator('.k-mention')).toHaveAttribute('data-ref', 'page:today');
    await expect(named.locator('.k-msg__chip')).toHaveCount(0);
  });

  test('Simple hides the path on the chip and the key on Decide for me, never the numbers on the tiles; Technical shows the path', async ({ page }) => {
    await open(page);
    const chip = sec(page, 'messages').locator('.k-msg--you .k-msg__path').first();
    const hint = sec(page, 'ask').locator('.k-ask__decide .k-kbd--hint').first(), tileKey = sec(page, 'ask').locator('.k-tile__k').first();   // the control's own numbers are part of it
    await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
    await expect(chip).toBeHidden();
    await page.getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText('/appointment-reminders');
    await expect(hint).toBeVisible();
    await expect(tileKey).toBeVisible();
    await page.getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Simple' }).click();
    await expect(chip).toBeHidden();
    await expect(hint).toBeHidden();
    await expect(tileKey).toBeVisible();
  });

  test('approval cards: brief, plan, irreversible; approve swaps, then folds to one line', async ({ page }) => {
    await open(page);
    const a = sec(page, 'approval');

    const brief = a.locator('.k-approval[data-kind="brief"]').first();
    await expect(brief).toHaveAttribute('role', 'group');
    await expect(brief).toHaveAttribute('data-state', 'waiting');
    await expect(brief.locator('.k-approval__title')).toHaveText('The brief is ready to build');
    await expect(brief.locator('.k-approval__meta')).toContainText('88% covered · nothing blocking · version 2');
    await expect(brief.getByRole('button', { name: /Approve and build/ })).toBeVisible();
    await expect(brief.locator('.k-approval__acts .k-kbd')).toHaveText(['⌘', '↵']);
    await expect(brief.getByRole('button', { name: 'Keep refining' })).toBeVisible();
    await expect(brief.locator('.k-approval__done')).toBeHidden();

    await brief.getByRole('button', { name: /Approve and build/ }).click();
    await expect(brief).toHaveAttribute('data-state', 'approving');
    await expect(brief.locator('.k-btn--primary .k-btn__label')).toHaveText('Approved');
    await expect(brief).toHaveAttribute('data-state', 'done');
    await expect(brief.locator('.k-approval__line')).toBeVisible();
    await expect(brief.locator('.k-approval__line .k-answered__a')).toHaveText('Brief approved · version 2');
    await expect(brief.locator('.k-approval__full')).toBeHidden();
    await brief.locator('.k-approval__line').click();
    await expect(log(page, 'opened')).toHaveText('Brief approved');

    await a.getByRole('button', { name: 'Reset' }).click();
    await expect(brief).toHaveAttribute('data-state', 'waiting');
    await expect(brief.locator('.k-btn--primary .k-btn__label')).toContainText('Approve and build');

    const plan = a.locator('.k-approval[data-kind="plan"]').first();
    await expect(plan.getByRole('button', { name: /Approve the plan and build/ })).toBeVisible();
    await expect(plan.getByRole('button', { name: 'Try another look' })).toBeVisible();
    await expect(plan.locator('.k-approval__detail')).toBeHidden();   // the gate line is Technical's

    // ⌘↵ approves the waiting card, except the irreversible one, which never takes a chord
    const risk = a.locator('.k-approval[data-kind="risk"]');
    await expect(risk.locator('.k-approval__risk')).toHaveText("Can't be undone");
    await expect(risk.locator('.k-btn--danger')).toHaveText('Remove phone numbers');
    await expect(risk.locator('.k-kbd')).toHaveCount(0);
    await page.keyboard.press('Control+Enter');
    await expect(brief).toHaveAttribute('data-state', /approving|done/);
    await expect(plan).toHaveAttribute('data-state', 'waiting');   // one card per chord
    await expect(risk).toHaveAttribute('data-state', 'waiting');
    await expect(brief).toHaveAttribute('data-state', 'done');
    await page.keyboard.press('Control+Enter');
    await expect(plan).toHaveAttribute('data-state', /approving|done/);
    await expect(plan).toHaveAttribute('data-state', 'done');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(300);
    await expect(risk).toHaveAttribute('data-state', 'waiting');
    await risk.locator('.k-btn--danger').click();
    await expect(risk.locator('.k-btn--danger .k-btn__label')).toHaveText('Removed');
    await expect(risk).toHaveAttribute('data-state', 'done');
    await expect(risk.locator('.k-approval__line .k-answered__a')).toHaveText('Removed the phone number from patients · 412 records');

    await a.locator('.k-approval[data-kind="plan"]').last().scrollIntoViewIfNeeded();
    await expect(a.locator('.k-approval[data-state="done"]').last()).toBeVisible();
  });

  test('steps: next, live, done, stopped, failed, each with its word', async ({ page }) => {
    await open(page);
    const s = sec(page, 'steps');
    const list = s.locator('ol.k-steps').first();
    const rows = list.locator('.k-step');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toHaveAttribute('data-s', 'done');
    await expect(rows.nth(0).locator('a.k-step__link')).toHaveAttribute('href', '#today');
    await expect(rows.nth(0).locator('.k-step__label')).toHaveText('Made the Today page');
    await expect(rows.nth(2)).toHaveAttribute('data-s', 'live');
    await expect(rows.nth(2)).toHaveAttribute('aria-current', 'step');
    await expect(rows.nth(2).locator('.k-step__sub')).toHaveText('Adding example appointments · 18 of 36');
    await expect(rows.nth(3)).toHaveAttribute('data-s', 'next');
    await expect(list.locator('[aria-current="step"]')).toHaveCount(1);
    await expect(rows.nth(0).locator('.k-step__g--done .k-mark[data-s="done"]')).toBeVisible();   // Kiln's marks: a dot of ink once done, heat while it runs, an outline to come
    await expect(rows.nth(2).locator('.k-step__g--live .k-mark[data-s="live"]')).toBeVisible();
    await expect(rows.nth(3).locator('.k-step__g--next .k-mark[data-s="next"]')).toBeVisible();
    await expect(list.locator('use[href^="#ph-check"]')).toHaveCount(0);   // no tick
    await expect(rows.nth(0).locator('.k-step__detail')).toBeHidden();   // Technical's mono line

    const ended = s.locator('ol.k-steps').nth(1).locator('.k-step');
    await expect(ended.nth(0)).toHaveAttribute('data-s', 'stopped');
    await expect(ended.nth(0).locator('.k-step__word')).toHaveText('Stopped');
    await expect(ended.nth(1)).toHaveAttribute('data-s', 'failed');
    await expect(ended.nth(1).locator('.k-step__word')).toHaveText("Didn't finish");
    await expect(ended.nth(1).locator('.k-step__sub')).toHaveText("Didn't finish · appointments have no room");

    await page.getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await expect(rows.nth(0).locator('.k-step__detail')).toBeVisible();
    await expect(rows.nth(0).locator('.k-step__detail')).toHaveText('put_page today · 4.2s');
  });

  test('error card: fix it, try again (counting down), details, copy, fixed', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    const e = sec(page, 'error');
    const card = e.locator('.k-err').first();
    await expect(card).toHaveAttribute('data-state', 'error');
    await expect(page.locator('.k-cinder-layer:not([hidden])')).toHaveCount(0);   // no live Cinder on this page: the card draws the mark
    await expect(card.locator('.k-cinder[data-mood="help"]')).toHaveAttribute('data-scale', '2');
    await expect(card.locator('.k-cinder svg')).toHaveCount(1);   // the runtime drew it
    await expect(card.locator('.k-err__s[data-for="error"]')).toContainText("Didn't work");
    await expect(card.locator('.k-err__safe')).toHaveText('Nothing is lost');
    await expect(card.locator('.k-err__safe')).toHaveAttribute('data-tip', 'The last working version is still running');
    await expect(card.locator('.k-err__what')).toHaveText("I couldn't finish the Patients page: appointments don't keep a room yet.");
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    const retry = card.getByRole('button', { name: 'Try again' });
    await expect(retry).toHaveAttribute('data-tip', '2 tries left');

    const more = card.locator('.k-err__more');   // the raw error stays behind a disclosure
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(card.locator('.k-err__raw')).not.toHaveAttribute('data-open', '');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(card.locator('.k-err__raw')).toHaveAttribute('data-open', '');
    await expect(card.locator('.k-err__code')).toContainText("error TS2339: Property 'room' does not exist on type 'Appointment'.");
    await card.getByRole('button', { name: 'Copy for a developer' }).click();
    await expect(card.locator('.k-err__raw-body .k-btn--ghost')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('check failed: tsc --noEmit');
    await expect(card.getByRole('button', { name: 'Copy for a developer' })).toBeVisible({ timeout: 4000 });   // back after a moment
    await more.click();

    await retry.click();   // try again: Studio works on it, then it needs help again with one try fewer
    await expect(card).toHaveAttribute('data-state', 'fixing');
    await expect(card.locator('.k-err__verb')).toHaveText('Trying again');
    await expect(card.locator('.k-err__work')).toHaveText('Making the page again');
    await expect(card).toHaveAttribute('data-state', 'error');
    await expect(card.getByRole('button', { name: 'Try again' })).toHaveAttribute('data-tip', '1 try left');
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(card).toHaveAttribute('data-state', 'error');
    await expect(card.getByRole('button', { name: 'Try again' })).toHaveCount(0);   // after the third attempt it is gone; Fix it for me stays
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();

    await card.getByRole('button', { name: 'Fix it for me' }).click();
    await expect(card).toHaveAttribute('data-state', 'fixing');
    await expect(card.locator('.k-err__verb')).toHaveText('Fixing it');
    await expect(card.locator('.k-err__work')).toHaveText('Adding a room to appointments');
    await expect(card).toHaveAttribute('data-state', 'fixed');
    await expect(card.locator('.k-err__line .k-answered__a')).toHaveText('Fixed · added a room to appointments');
    await expect(card.locator('.k-err__line')).toHaveAttribute('data-tip', 'Open the Patients page');

    await expect(e.locator('.k-err[data-state="fixing"]')).toHaveCount(1);   // the static specimens
    await expect(e.locator('.k-err[data-state="fixed"]')).toHaveCount(2);
  });

  test('change card: applying, applied, older, undone, stopped, failed, needs new data', async ({ page }) => {
    await open(page);
    const c = sec(page, 'change');
    const by = (state: string, latest = 'true') => c.locator(`.k-change[data-state="${state}"][data-latest="${latest}"]`);

    const applying = by('applying');
    await expect(applying).toHaveAttribute('role', 'group');
    await expect(applying.locator('.k-change__b[data-for="applying"]')).toContainText('Applying');
    await expect(applying.locator('.k-change__clock')).toHaveText(/^0:1\d$/);
    await expect(applying.locator('.k-change__page .k-live')).toBeVisible();   // the page being changed carries the ember dot
    await expect(applying.locator('.k-change__foot')).toBeHidden();
    const before = await applying.locator('.k-change__clock').textContent();
    await expect.poll(() => applying.locator('.k-change__clock').textContent(), { timeout: 4000 }).not.toBe(before);   // a running timer

    const applied = by('applied');
    await expect(applied.locator('.k-change__title')).toHaveText('Book appointment at the top of Today');
    await expect(applied.locator('.k-change__b[data-for="applied"]')).toBeVisible();
    await expect(applied.locator('.k-change__b[data-for="applied"]')).toHaveText('Live');
    await expect(applied.locator('.k-change__page')).toHaveAttribute('data-tip', 'Open Today');
    await expect(applied.getByRole('button', { name: 'Compare' })).toBeVisible();
    await expect(applied.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(applied.getByRole('button', { name: 'Restore' })).toBeHidden();   // only the latest change has Undo
    await expect(applied.locator('.k-change__meta')).toHaveText('2m ago');
    await expect(applied.locator('.k-change__meta')).toHaveAttribute('data-tip', 'Change 14 · 38s · $0.31');
    await expect(applied.locator('.k-change__meta')).toHaveAttribute('tabindex', '0');
    await applied.getByRole('button', { name: 'Compare' }).click();
    await expect(log(page, 'change')).toHaveText('compare');
    await applied.locator('.k-change__page').click();
    await expect(log(page, 'change')).toHaveText('open Today');

    const older = by('applied', 'false');
    await expect(older.getByRole('button', { name: 'Restore' })).toBeVisible();   // an older change has Restore
    await expect(older.getByRole('button', { name: 'Undo' })).toBeHidden();
    await expect(older.locator('.k-change__page')).toHaveCount(4);
    await older.getByRole('button', { name: 'Restore' }).click();
    await expect(log(page, 'change')).toHaveText('restore');

    const undone = by('undone');
    await expect(undone.locator('.k-change__b[data-for="undone"]')).toHaveText('Undone');
    await expect(undone.getByRole('button', { name: 'Compare' })).toBeVisible();
    await expect(undone.getByRole('button', { name: 'Undo' })).toBeHidden();

    const stopped = by('stopped');   // like undone, no actions: nothing changed
    await expect(stopped.locator('.k-change__b[data-for="stopped"]')).toHaveText('Stopped');
    await expect(stopped.locator('.k-change__foot')).toBeHidden();

    const failed = by('failed');
    await expect(failed.locator('.k-change__b[data-for="failed"]')).toHaveText("Didn't work");
    await expect(failed.locator('.k-change__say')).toHaveText('Nothing changed in the app.');
    await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(failed.getByRole('button', { name: 'Undo' })).toBeHidden();

    const data = by('data');
    await expect(data.locator('.k-change__b[data-for="data"]')).toHaveText('Needs new data');
    await expect(data.locator('.k-change__say')).toHaveText("Patients don't keep an insurer yet.");
    await expect(data.getByRole('button', { name: /Change the plan/ })).toBeVisible();
    await expect(data.locator('.k-change__detail')).toBeHidden();   // Technical's data change

    await applied.getByRole('button', { name: 'Undo' }).click();   // the card follows its state
    await expect(log(page, 'change')).toHaveText('undo');
    await expect(c.locator('.k-change[data-state="undone"]')).toHaveCount(2);
  });

  test('mentions: rest, new, and hot cooling to ink', async ({ page }) => {
    await open(page);
    const m = sec(page, 'mention');
    const rest = m.locator('.k-mention:not(.k-mention--new)').first();
    await expect(rest).toHaveText('physio');
    await expect(rest).toHaveAttribute('data-ref', 'role:physio');
    await expect(rest).toHaveAttribute('contenteditable', 'false');
    await expect(rest).toHaveCSS('font-weight', '600');
    const fresh = m.locator('.k-mention--new');
    await expect(fresh).toHaveText('Receptionist');
    await expect(fresh).toHaveCSS('text-decoration-style', 'dashed');
    const hot = m.locator('[data-hot] .k-mention');
    await expect(hot).toHaveText('Today');
    await expect(hot).not.toHaveClass(/is-hot/, { timeout: 2000 });   // it comes in hot and cools to ink
    const color = (l: Locator) => l.evaluate((el) => getComputedStyle(el).color);
    await expect.poll(async () => (await color(hot)) === (await color(rest))).toBe(true);   // its colour settles on ink
  });

  test('notices: four kinds, an action, the status word, and the panel slot', async ({ page }) => {
    await open(page);
    const n = sec(page, 'notice');
    for (const [kind, word, role] of [['info', 'Note: ', 'status'], ['success', 'Done: ', 'status'], ['warning', 'Warning: ', 'status'], ['danger', 'Problem: ', 'alert']] as const) {
      const one = n.locator(`.k-notice--${kind}`).first();
      await expect(one).toHaveAttribute('role', role);
      await expect(one.locator('.k-notice__glyph')).toBeVisible();
      await expect(one.locator('.k-notice__text .k-sr')).toHaveText(word.trim());
    }
    const done = n.locator('.k-notice--success');
    await done.getByRole('button', { name: 'Open it' }).click();
    await expect(log(page, 'notice')).toHaveText('Open it');
    await expect(n.locator('.k-notice--warning .k-notice__tech').first()).toHaveText('version 6 · build 7 failed at /patients');

    const slot = n.locator('.k-notice-slot');
    await expect(slot).toHaveAttribute('data-open', '');
    await expect(slot.locator('.k-notice')).toBeVisible();
    await n.getByRole('button', { name: 'Hide' }).click();
    await expect(slot).not.toHaveAttribute('data-open', '');
    await expect(slot).toHaveAttribute('inert', '');
    const height = () => slot.evaluate((el) => el.getBoundingClientRect().height);
    await expect.poll(height).toBe(0);   // it folds away
    await expect(n.locator('.k-notice-rows')).toBeVisible();   // the last good thing stays
    await n.getByRole('button', { name: 'Show' }).click();
    await expect(slot).toHaveAttribute('data-open', '');
    await expect.poll(height).toBeGreaterThan(30);
  });

  test('toasts: neutral, success, error, undo, first build; at most three; hover pauses', async ({ page }) => {
    await open(page);
    const t = sec(page, 'toast');
    const stack = page.locator('.k-toast-stack');
    const spawn = (name: string) => t.getByRole('button', { name, exact: true }).click();

    await spawn('Success');
    const success = page.locator('.k-toast[data-kind="success"]');
    await expect(success).toHaveCount(1);
    await expect(success.locator('.k-toast__text')).toHaveText('Weekly summary turned on');
    await expect(success.locator('.k-toast__glyph')).toBeVisible();
    await expect(success).toHaveAttribute('role', 'status');
    await expect(stack).toHaveAttribute('aria-live', 'polite');
    await expect(success).not.toHaveAttribute('data-enter', '');

    await spawn('Error');
    const error = page.locator('.k-toast[data-kind="error"]');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error.locator('.k-toast__text')).toHaveText("Couldn't save your settings. Nothing changed.");
    await error.getByRole('button', { name: 'Dismiss' }).click();
    await expect(error).toHaveCount(0);   // gone after its exit

    await spawn('Undo');
    const undo = page.locator('.k-toast', { hasText: 'Archived Marrow & Grain' });
    await expect(undo.locator('.k-toast__bar')).toHaveCount(1);
    await expect(undo).toHaveAttribute('style', /--k-ms: 6000ms/);
    await undo.getByRole('button', { name: 'Undo' }).click();
    await expect(log(page, 'toast')).toHaveText('undo');
    await expect(undo).toHaveCount(0);

    await spawn('Build');
    const build = page.locator('.k-toast[data-kind="build"]');
    await expect(build.locator('.k-cinder[data-mood="done"]')).toHaveAttribute('data-scale', '2');
    await expect(build.locator('.k-cinder svg')).toHaveCount(1);
    await expect(build.locator('.k-toast__text')).toHaveText('Harbour Clinics is live');
    await build.getByRole('button', { name: 'Open' }).click();
    await expect(log(page, 'toast')).toHaveText('open');

    for (const k of ['Neutral', 'Success', 'Neutral', 'Success']) await spawn(k);
    await expect(page.locator('.k-toast:not([data-exit])')).toHaveCount(3);   // a fourth removes the oldest

    await page.locator('.k-toast:not([data-exit])').last().hover();   // hovering pauses the timer
    await page.waitForTimeout(4600);
    await expect(page.locator('.k-toast:not([data-exit])').last()).toBeVisible();
  });

  test('one Cinder per page: with the live Cinder, the error card and the first-build toast draw no mark', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/dev/kiln?cinder=live');
    await expect(page.locator('h1')).toHaveText('Kiln conversation');
    await expect(page.locator('.k-cinder-layer:not([hidden])')).toHaveCount(1);   // the live Cinder is on the page
    await expect(page.locator('.k-cinder')).toHaveCount(0);   // so no static mark is, anywhere
    const card = sec(page, 'error').locator('.k-err').first();
    await expect(card.locator('.k-err__s[data-for="error"]')).toContainText("Didn't work");   // the words stay
    await expect(card.locator('.k-cinder')).toHaveCount(0);

    await sec(page, 'toast').getByRole('button', { name: 'Build', exact: true }).click();
    const build = page.locator('.k-toast[data-kind="build"]');
    await expect(build.locator('.k-toast__text')).toHaveText('Harbour Clinics is live');
    await expect(build.locator('.k-cinder')).toHaveCount(0);
    await build.getByRole('button', { name: 'Open' }).click();
    await expect(log(page, 'toast')).toHaveText('open');
    expect(errors).toEqual([]);
  });

  test('⌘↵ approves the waiting card while the composer has focus, and does not send the draft', async ({ page }) => {
    await open(page);
    const input = sec(page, 'composer').locator('.k-composer').first().locator('.k-composer__input');
    const brief = sec(page, 'approval').locator('.k-approval[data-kind="brief"]').first();
    const plan = sec(page, 'approval').locator('.k-approval[data-kind="plan"]').first();
    await input.fill('Online');
    await input.focus();
    await expect(brief).toHaveAttribute('data-state', 'waiting');

    await input.press('Control+Enter');
    await expect(brief).toHaveAttribute('data-state', /approving|done/);
    await expect(log(page, 'composer-sent')).toHaveText('—');
    await expect(input).toHaveValue('Online');
    await expect(input).toBeFocused();

    await input.press('Meta+Enter');   // ⌘↵ takes the next waiting card
    await expect(plan).toHaveAttribute('data-state', /approving|done/);
    await expect(log(page, 'composer-sent')).toHaveText('—');
    await expect(input).toHaveValue('Online');

    await input.press('Enter');   // a plain ↵ still sends
    await expect(log(page, 'composer-sent')).toHaveText('Online');
    await expect(input).toHaveValue('');
  });

  test('the gallery logs no console errors', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  for (const theme of ['dark', 'light'] as const) {
    test(`kiln-gallery ${theme}`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.setViewportSize({ width: 1100, height: 900 });
      await open(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      mkdirSync(OUT, { recursive: true });
      await page.addStyleTag({ content: '*{animation-duration:0s!important;transition-duration:0s!important}' });   // a still frame
      await page.screenshot({ path: path.join(OUT, `kiln-gallery-${theme}.png`), fullPage: true });
      for (const id of ['thread', 'composer', 'messages', 'answered', 'approval', 'steps', 'error', 'change', 'mention', 'notice']) {
        await sec(page, id).screenshot({ path: path.join(OUT, `kiln-${id}-${theme}.png`) });
      }
    });
  }
});
