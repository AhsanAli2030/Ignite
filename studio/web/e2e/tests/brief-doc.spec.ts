import type { Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * The brief, written in place (src/components/studio/brief/brief-doc.tsx on Kiln.write), on the gallery's `?brief=harbour`: the
 * document where the workspace puts the brief, beside a blank map. What the person does is checked at the network: a bound
 * sentence PATCHes /brief, any other sentence is an edit (POST /brief/edits: not an answer), and a question for Studio ("Ask me
 * about it") goes to /messages. All are answered here, so the mock store (one copy per server, shared by every spec) stays as the
 * fixtures made it.
 */
const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
const EDITS = /\/api\/mock\/studio\/projects\/harbour\/brief\/edits$/;
const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
const MOCK = '/api/mock/studio';

type Brief = { data: { roles: { key: string; label: string; description: string; staff: boolean }[]; rules: { text: string; kind: string }[]; screens: { key: string; roles: string[] }[] } };
type Patch = { op?: string; path: string; value?: unknown; match?: string };
type Calls = { patch: { patches?: Patch[]; data?: Brief['data'] }[]; messages: string[]; edits: string[] };
type Stubs = {
  /** Changes the brief the page reads, for a read that happens from now on. */
  brief?: (b: Brief) => void;
  /** How long the interview takes to answer. */
  after?: number;
  /** Refuse every PATCH with this status (the API's own words for a 409). */
  refuse?: number;
  /** What Studio does with an edit: the default records a rule; `nothing`: it finds nothing to record; `ends`: its stream ends with neither `edit.done` nor an error. */
  edit?: 'nothing' | 'ends';
};

/** Answers /brief, /brief/edits and /messages from the mock without changing it, and writes down what came in. */
async function stub(page: Page, o: Stubs = {}): Promise<Calls & { o: Stubs }> {
  const calls: Calls & { o: Stubs } = { patch: [], messages: [], edits: [], o };
  await page.route(BRIEF, async (route) => {
    if (route.request().method() === 'PATCH') {
      calls.patch.push(route.request().postDataJSON());
      if (calls.o.refuse) return route.fulfill({ status: calls.o.refuse, json: { message: calls.o.refuse === 409 ? 'That sentence changed, so it wasn’t removed.' : 'Something went wrong' } });
    }
    const body = (await (await page.request.get(route.request().url())).json()) as Brief;
    calls.o.brief?.(body);
    await route.fulfill({ json: body });
  });
  await page.route(EDITS, async (route) => {
    calls.edits.push(route.request().postDataJSON().text);
    await new Promise((r) => setTimeout(r, calls.o.after ?? 0));
    const rule = { type: 'brief.patch', path: 'rules.-', value: { text: 'Studio’s reading', kind: 'validation' } };
    const frames = calls.o.edit === 'nothing' ? [{ type: 'edit.done', applied: 0 }] : calls.o.edit === 'ends' ? [rule] : [rule, { type: 'edit.done', applied: 1 }];
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  await page.route(MESSAGES, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    calls.messages.push(route.request().postDataJSON().text);
    await new Promise((r) => setTimeout(r, calls.o.after ?? 0));
    const frames = [
      { type: 'brief.patch', path: 'rules.-', value: { text: 'Studio’s reading', kind: 'validation' } },
      { type: 'question.done', id: 'msg_x', dimension: 'rules', suggestions: [] },
    ];
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  return calls;
}

async function open(page: Page, query = 'harbour') {
  await page.goto(`/dev/kiln?brief=${query}`);
  await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const doc = (page: Page) => page.locator('.s-brief-doc');
const line = (page: Page, id: string) => doc(page).locator(`[data-line="${id}"]`);
/** The words of a sentence, where you write. */
const words = (page: Page, id: string) => line(page, id).locator('.k-briefpiece__text');
const group = (page: Page, key: string) => doc(page).locator(`[data-group="${key}"]`);
const menu = (page: Page) => page.locator('#k-mentionmenu');
const log = (page: Page, name: string) => page.locator(`[data-log="${name}"]`);

/** Click into a sentence and put the caret at its end, as a person who wants to add to it. */
async function writeIn(page: Page, id: string) {
  await words(page, id).focus();
  await page.keyboard.press('ControlOrMeta+End');
}
const pieces = (page: Page, key: string) => group(page, key).locator('.k-briefpiece');

// a refetch can still be in flight when a test ends: let the stubs go quietly
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the brief is written in place', () => {
  test('it reads as a document: the name, the one line, five sections of sentences, mentions, and no Save', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await expect(doc(page).locator('h1 .k-briefpiece__text')).toHaveText('Harbour Clinics');
    await expect(doc(page).locator('.k-briefpanel__lede .k-briefpiece__text')).toHaveText('Bookings, check-in and billing for six physiotherapy clinics.');
    await expect(doc(page).locator('h3')).toHaveText(['People and records', 'How it works', 'Screens', 'Messages', 'Look']);
    await expect(words(page, 'roles')).toHaveText('The front desk, physio and operations manager use it. Patients use it from outside the team.');
    await expect(words(page, 'roles').locator('.k-mention')).toHaveCount(4);
    await expect(words(page, 'roles').locator('.k-mention').first()).toHaveAttribute('data-ref', 'role:frontDesk');
    await expect(words(page, 'screen-my-day').locator('.k-mention[data-ref="page:my-day"]')).toHaveText('My day');
    await expect(words(page, 'rule-0').locator('.k-mention')).toHaveAttribute('data-ref', 'role:physio');
    // every sentence is text you click into: a textbox, no editor around it
    const first = words(page, 'rule-0');
    await expect(first).toHaveAttribute('contenteditable', 'true');
    await expect(first).toHaveAttribute('role', 'textbox');
    await expect(page.getByRole('button', { name: /^(save|edit|cancel)/i })).toHaveCount(0);
    await expect(doc(page).getByRole('button', { name: 'Add a detail' })).toHaveCount(5);
    expect(errors).toEqual([]);
  });

  test('Technical adds the rows under each sentence, and flipping the view leaves the sentences alone', async ({ page }) => {
    await open(page);
    const tech = line(page, 'flow-appointment').locator('.s-brief-tech');
    await expect(tech).toBeHidden();
    await doc(page).evaluate((el) => { el.dataset.mark = '1'; });
    await page.locator('#brief').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await expect(tech).toBeVisible();
    await expect(tech).toContainText('BOOKED → CHECKED_IN → SEEN · CANCELLED · MISSED');
    await expect(line(page, 'screen-today').locator('.s-brief-tech')).toContainText('/today');
    await expect(line(page, 'screen-today').locator('.s-brief-tech')).toContainText('dashboard · frontDesk · manager');
    await expect(doc(page)).toHaveAttribute('data-mark', '1');   // not rebuilt
    await page.locator('#brief').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Simple' }).click();
    await expect(tech).toBeHidden();
  });

  test('leaving a changed sentence that is one field patches that field; nothing else is sent', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await doc(page).evaluate((el) => { el.dataset.mark = '1'; });
    await writeIn(page, 'rule-0');
    await page.keyboard.type(' on a Monday');
    await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
    expect(calls.patch).toEqual([]);   // typing sends nothing
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(1);
    expect(calls.patch[0]).toEqual({ patches: [{ path: 'rules.0.text', value: 'A physio is never booked twice at once on a Monday' }] });
    expect(calls.messages).toEqual([]);
    await expect(log(page, 'brief-read')).toHaveText('rule-0');
    await expect(words(page, 'rule-0')).not.toHaveClass(/is-fresh/);   // no tint on the person's own words
    await expect(doc(page)).toHaveAttribute('data-mark', '1');   // the page already shows it: no rebuild
  });

  test('the one line and the name are single-line fields', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await writeIn(page, 'oneLiner');
    await page.keyboard.type(' Six sites.');
    await page.keyboard.press('Enter');   // moves on: no new sentence, no break
    await expect.poll(() => calls.patch.length).toBe(1);
    expect(calls.patch[0].patches).toEqual([{ path: 'app.oneLiner', value: 'Bookings, check-in and billing for six physiotherapy clinics. Six sites.' }]);
    await expect(doc(page).locator('.k-briefpanel__lede .k-briefpiece__text br')).toHaveCount(0);
    await words(page, 'name').focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' (Edinburgh)');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(2);
    expect(calls.patch[1].patches).toEqual([{ path: 'app.name', value: 'Harbour Clinics (Edinburgh)' }]);
    expect(calls.messages).toEqual([]);
  });

  test('a sentence made of several fields goes to Studio as an edit in the person’s words, and what Studio records is handed on', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await writeIn(page, 'keeps');
    await page.keyboard.press('Backspace');   // the full stop
    await page.keyboard.type(' and referrals.');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.edits.length).toBe(1);
    expect(calls.edits[0]).toBe('It keeps patients, appointments, clinics and invoices and referrals.');
    expect(calls.patch).toEqual([]);
    expect(calls.messages).toEqual([]);   // not an answer
    await expect(log(page, 'brief-events')).toHaveText('brief.patch edit.done');
  });

  test('a mention the host lights while its sentence has focus is not a change: leaving the sentence sends nothing', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await words(page, 'keeps').focus();
    // the map names `patients` (a hover, or Tab onto its node): the brief lights the mention, in the sentence the person is in
    await words(page, 'keeps').locator('.k-mention').first().evaluate((m) => m.classList.add('is-lit'));
    await page.keyboard.press('Escape');
    await expect(words(page, 'keeps')).not.toBeFocused();
    await page.waitForTimeout(400);   // what a leave would send goes within a beat
    expect(calls.edits).toEqual([]);
    expect(calls.patch).toEqual([]);
  });

  for (const [name, edit, toast] of [
    ['words Studio finds nothing in to record', 'nothing','Studio read that, but it changed nothing in the brief.'],
    ['an edit whose stream ends with neither edit.done nor an error', 'ends', 'The connection dropped. Check the brief before writing that again.'],
  ] as const) {
    test(`without a host, as in the workspace: ${name} is one sentence, and the page is built again from the brief`, async ({ page }) => {
      const calls = await stub(page, { edit });
      await open(page);
      await writeIn(page, 'keeps');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(' and referrals.');
      await page.keyboard.press('Escape');
      await expect.poll(() => calls.edits.length).toBe(1);
      await expect(page.locator('.k-toast')).toHaveText(toast);
      await expect(words(page, 'keeps')).toHaveText('It keeps patients, appointments, clinics and invoices.');   // the sentence the brief has
      await expect(page.locator('.k-toast')).toHaveCount(1);
      expect(calls.messages).toEqual([]);
    });
  }

  test('Add a detail adds a sentence at the end of its section; once written it goes to Studio as an edit', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    const before = await pieces(page, 'how').count();
    await group(page, 'how').hover();
    await group(page, 'how').getByRole('button', { name: 'Add a detail' }).click();
    await expect(pieces(page, 'how')).toHaveCount(before + 1);
    const fresh = pieces(page, 'how').last().locator('.k-briefpiece__text');
    await expect(fresh).toBeFocused();
    await expect(fresh).toHaveAttribute('data-placeholder', 'Write a detail, or @ to mention');
    await page.keyboard.type('Staff can’t book a closed clinic');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.edits.length).toBe(1);
    expect(calls.edits[0]).toBe('Staff can’t book a closed clinic');
    await expect(fresh.locator('.k-mention[data-ref="rec:clinic"]')).toHaveText('clinic');   // Studio links the words it knows
    expect(calls.patch).toEqual([]);
  });

  test('an emptied new sentence just goes', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    const before = await pieces(page, 'messages').count();
    await group(page, 'messages').getByRole('button', { name: 'Add a detail' }).click();
    await expect(pieces(page, 'messages')).toHaveCount(before + 1);
    await page.keyboard.press('Escape');
    await expect(pieces(page, 'messages')).toHaveCount(before);
    expect(calls.messages).toEqual([]);
    expect(calls.edits).toEqual([]);
    expect(calls.patch).toEqual([]);
  });

  test('@ names a person, a page or a record: the menu filters, ↵ places the mention', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await group(page, 'how').getByRole('button', { name: 'Add a detail' }).click();
    const fresh = pieces(page, 'how').last().locator('.k-briefpiece__text');
    await page.keyboard.type('@ph');
    await expect(menu(page)).toHaveAttribute('data-open', '');
    await expect(menu(page).getByRole('option')).toHaveText(['Physio']);
    // it is on top of the page, under the caret
    expect(await menu(page).evaluate((m) => { const r = m.getBoundingClientRect(); return m.contains(document.elementFromPoint(r.left + 20, r.top + 20)); })).toBe(true);
    await expect(fresh).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Enter');
    await expect(menu(page)).not.toHaveAttribute('data-open', '');
    await expect(fresh.locator('.k-mention')).toHaveAttribute('data-ref', 'role:physio');
    await expect(fresh.locator('.k-mention')).toHaveText('Physio');
    await page.keyboard.type('must be free @appo');
    await expect(menu(page).getByRole('option')).toHaveText(['Appointments', 'Appointment']);   // the page, then the record
    await page.keyboard.press('Escape');   // closes the menu and keeps the words; a second Esc leaves
    await expect(menu(page)).not.toHaveAttribute('data-open', '');
    await expect(fresh).toBeFocused();
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.edits.length).toBe(1);
    expect(calls.edits[0]).toBe('Physio must be free @appo');
  });

  test('an unknown name is offered as new: Add “…”', async ({ page }) => {
    await open(page);
    await group(page, 'how').getByRole('button', { name: 'Add a detail' }).click();
    await page.keyboard.type('The @receptionist');
    await expect(menu(page).getByRole('option')).toHaveText(['Add “receptionist”']);
    await page.keyboard.press('Enter');
    const fresh = pieces(page, 'how').last().locator('.k-mention');
    await expect(fresh).toHaveClass(/k-mention--new/);
    await expect(fresh).toHaveAttribute('data-ref', 'new:receptionist');
  });

  test('↵ splits at the caret, ⌫ joins, ⌘Z undoes the join; only leaving the first half saves it', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    const n = await pieces(page, 'how').count();
    await words(page, 'rule-0').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');   // A
    await page.keyboard.press('ArrowRight');   // the space: the caret is before "physio"
    await page.keyboard.press('Enter');
    await expect(pieces(page, 'how')).toHaveCount(n + 1);
    await expect(words(page, 'rule-0')).toHaveText(/^A\s*$/);
    const second = line(page, 'rule-0').locator('xpath=following-sibling::*[1]').locator('.k-briefpiece__text');   // the new one, after rule-0
    await expect(second).toBeFocused();
    await expect(second).toHaveText('physio is never booked twice at once');
    await page.keyboard.press('Backspace');   // at its start
    await expect(pieces(page, 'how')).toHaveCount(n);
    await expect(words(page, 'rule-0')).toHaveText('A physio is never booked twice at once');
    await expect(words(page, 'rule-0')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(pieces(page, 'how')).toHaveCount(n + 1);
    await expect(words(page, 'rule-0')).toHaveText(/^A\s*$/);
    // the first half was left when the caret moved on to the new sentence, and that is the one thing sent; the new sentence, the join and the undo are not
    await expect.poll(() => calls.patch.length).toBe(1);
    expect(calls.patch).toEqual([{ patches: [{ path: 'rules.0.text', value: 'A' }] }]);
    expect(calls.messages).toEqual([]);
  });

  test('↑ ↓ cross between sentences', async ({ page }) => {
    await open(page);
    await words(page, 'rule-0').focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('ArrowDown');
    await expect(words(page, 'rule-1')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(words(page, 'rule-0')).toBeFocused();
  });

  test('"1", "[", "]" and Esc in a sentence are words and a leave, not shortcuts', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    const url = page.url();
    let navigated = 0;
    page.on('framenavigated', () => navigated++);
    await writeIn(page, 'rule-1');
    await page.keyboard.type('1 [a] ]');
    await expect(words(page, 'rule-1')).toContainText('before1 [a] ]');
    expect(page.url()).toBe(url);
    await page.keyboard.press('Escape');
    await expect(words(page, 'rule-1')).not.toBeFocused();
    await expect.poll(() => calls.patch.length).toBe(1);
    expect(calls.patch[0].patches![0]).toEqual({ path: 'rules.1.text', value: 'Patients can move or cancel up to 24 hours before1 [a] ]' });
    expect(page.url()).toBe(url);
    expect(navigated).toBe(0);
  });

  test('a sentence emptied and left is removed from the brief by its words, and the ones after it keep their fields', async ({ page }) => {
    const calls = await stub(page);
    await open(page);
    await words(page, 'rule-1').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(line(page, 'rule-1')).toHaveCount(0);
    await expect.poll(() => calls.patch.length).toBe(1);
    // one remove op, not the whole brief: no read first, nothing of Studio's to put back
    expect(calls.patch[0]).toEqual({ patches: [{ op: 'remove', path: 'rules.1', match: 'Patients can move or cancel up to 24 hours before' }] });
    // rule-2 is now the second rule: editing it patches rules.1
    await writeIn(page, 'rule-2');
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(2);
    expect(calls.patch[1].patches![0].path).toBe('rules.1.text');
  });

  test('lint findings are notes under their section; "Ask me about it" asks in the conversation', async ({ page }) => {
    const calls = await stub(page, {
      brief: (b) => {   // a role with no screen (advice), and a screen that names a role nobody has (blocks planning)
        b.data.roles.push({ key: 'receptionist', label: 'Receptionist', description: '', staff: true });
        b.data.screens[0].roles.push('ghost');
      },
    });
    await open(page);
    const screens = group(page, 'screens');
    const blocking = screens.locator('.k-lintnote--blocking');
    const advice = screens.locator('.k-lintnote--advisory');
    await expect(blocking).toHaveCount(1);
    await expect(blocking).toContainText('Blocks planning:');
    await expect(blocking).toContainText('"Today" names an unknown role "ghost"');
    await expect(advice).toHaveCount(1);
    await expect(advice).toContainText('Receptionist has no screen yet');
    await expect(blocking.getByRole('button', { name: 'Ask me about it' })).toBeVisible();
    await advice.getByRole('button', { name: 'Ask me about it' }).click();
    await expect.poll(() => calls.messages).toEqual(['Receptionist has no screen yet']);
    await expect(advice.locator('.k-lintnote__act')).toHaveAttribute('aria-disabled', 'true');
    await expect(advice.locator('.k-lintnote__act')).toHaveAttribute('aria-label', 'Asked');
    await blocking.getByRole('button', { name: 'Ask me about it' }).click();
    await expect.poll(() => calls.messages.length).toBe(2);
    expect(calls.messages[1]).toBe('"Today" names an unknown role "ghost"');
    await expect(blocking.getByRole('button', { name: 'Asked' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.s-brief-doc [data-group="people"] .k-lintnote')).toHaveCount(0);
  });

  test('a change Studio makes shows once nothing is being written; while a sentence is, it waits', async ({ page }) => {
    let changed = false;
    const calls = await stub(page, {
      after: 600,
      brief: (b) => { if (changed) b.data.rules.push({ text: 'Rooms are never double-booked', kind: 'validation' }); },
    });
    await open(page);
    await doc(page).evaluate((el) => { el.dataset.mark = '1'; });
    await writeIn(page, 'keeps');
    await page.keyboard.type(' and referrals');
    changed = true;   // Studio will have changed the brief when it has read it
    await words(page, 'rule-2').click();   // leaving "keeps" sends it; the person is now writing in another sentence
    await page.keyboard.type('!');
    await expect.poll(() => calls.edits.length).toBe(1);
    await page.waitForTimeout(1200);   // the reply is in, and the brief has been read again
    await expect(line(page, 'rule-4')).toHaveCount(0);   // …but they are writing
    await expect(words(page, 'rule-2')).toBeFocused();
    await expect(words(page, 'rule-2')).toContainText('!');
    await page.keyboard.press('Escape');
    await expect(line(page, 'rule-4')).toHaveCount(1);
    await expect(words(page, 'rule-4')).toHaveText('Rooms are never double-booked');
    await expect(doc(page)).not.toHaveAttribute('data-mark', '1');   // the document was rebuilt
    expect(calls.patch.map((p) => p.patches![0].path)).toEqual(['rules.2.text']);   // what they wrote in rule-2 was not lost
    await expect(words(page, 'keeps')).toHaveText('It keeps patients, appointments, clinics and invoices.');   // Studio's reading of it
    // the rebuilt document is written in like the first: one ↵ is one new sentence, one patch is one request
    const n = await pieces(page, 'how').count();
    await words(page, 'rule-4').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(pieces(page, 'how')).toHaveCount(n + 1);
    await page.keyboard.press('Escape');
    await writeIn(page, 'rule-3');
    await page.keyboard.type('?');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(3);
    expect(calls.patch.slice(1).map((p) => p.patches![0].path)).toEqual(['rules.4.text', 'rules.3.text']);
  });

  test('emptying a rule sends only the removal: what Studio changed in the meantime is not in the request, so it stays', async ({ page }) => {
    let studio = false;
    const calls = await stub(page, {
      after: 300,
      brief: (b) => {   // Studio added a rule and rewrote the one line while the person was writing
        if (!studio) return;
        b.data.rules.push({ text: 'Rooms are never double-booked', kind: 'validation' });
        (b.data as unknown as { app: { oneLiner: string } }).app.oneLiner = 'Studio’s one line';
      },
    });
    await open(page);
    await writeIn(page, 'keeps');
    await page.keyboard.type(' and referrals');
    studio = true;
    await words(page, 'rule-2').click();   // leaving "keeps" sends it; the person is writing in rule-2 when Studio's change is read
    await expect.poll(() => calls.edits.length).toBe(1);
    await page.waitForTimeout(800);
    await expect(line(page, 'rule-4')).toHaveCount(0);   // the page still has the copy it built: they are writing
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(1);
    expect(calls.patch).toEqual([{ patches: [{ op: 'remove', path: 'rules.2', match: 'A missed appointment texts the patient open times that week' }] }]);
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  test('a rule Studio put before it does not shift what goes: the words find it, and Studio’s rule stays', async ({ page, request }) => {
    // the mock store is the server here: Harbour as the fixtures made it, then a rule in front of the ones the page shows
    const brief = `${MOCK}/projects/harbour/brief`;
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    const before = ((await (await request.get(brief)).json()) as Brief).data;
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && r.url().endsWith('/projects/harbour/brief')) sent.push(r.postDataJSON()); });
    try {
      await open(page);
      const inserted = { text: 'Studio’s rule, at the top', kind: 'validation' };
      expect((await request.patch(brief, { data: { data: { ...before, rules: [inserted, ...before.rules] } } })).ok()).toBe(true);   // an old client's {data}: the only way to put one first
      await words(page, 'rule-2').focus();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toEqual({ patches: [{ op: 'remove', path: 'rules.2', match: before.rules[2].text }] });   // index 2 is now rule 1: it goes by its words
      await expect.poll(async () => (((await (await request.get(brief)).json()) as Brief).data.rules.map((r) => r.text))).toEqual(
        [inserted.text, ...before.rules.filter((_, i) => i !== 2).map((r) => r.text)],
      );
      await expect(page.locator('.k-toast')).toHaveCount(0);
    } finally {
      await page.goto('about:blank');   // nothing of this page is still saving
      await request.patch(brief, { data: { data: before } });   // _scenario sets the status, not the words: put them back for the specs after this one
    }
  });

  test('a rule Studio has since rewritten: the server answers 409, the page is built from it, and it says so', async ({ page }) => {
    let studio = false;
    const calls = await stub(page, {
      refuse: 409,
      brief: (b) => { if (studio) b.data.rules[2].text = 'Missed appointments text the patient the same day'; },
    });
    await open(page);
    await words(page, 'rule-2').focus();
    studio = true;   // Studio's rewrite is what the server has when the removal arrives
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText('That sentence changed, so it wasn’t removed.');
    expect(calls.patch).toEqual([{ patches: [{ op: 'remove', path: 'rules.2', match: 'A missed appointment texts the patient open times that week' }] }]);
    await expect(words(page, 'rule-2')).toHaveText('Missed appointments text the patient the same day');   // nothing stale stays on screen
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('a double submit is silent: the second removal gets a 409 because the words are gone, and the page already shows that', async ({ page }) => {
    let gone = false;
    const calls = await stub(page, {
      refuse: 409,
      brief: (b) => { if (gone) b.data.rules.splice(2, 1); },   // the first removal went through, from this tab or another
    });
    await open(page);
    await words(page, 'rule-2').focus();
    gone = true;
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.patch.length).toBe(1);
    await page.waitForTimeout(800);   // the server is read and the page built again: still nothing to say
    await expect(page.locator('.k-toast')).toHaveCount(0);
    await expect(doc(page).locator('[data-line^="rule-"] .k-briefpiece__text')).toHaveText([
      'A physio is never booked twice at once',
      'Patients can move or cancel up to 24 hours before',
      'Patients get a text when an appointment is booked, moved or cancelled',
    ]);
  });

  test('a removal the server fails (500) puts the sentence back and says it did not save', async ({ page }) => {
    const calls = await stub(page, { refuse: 500 });
    await open(page);
    await words(page, 'rule-2').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText('That change didn’t save.');
    expect(calls.patch).toHaveLength(1);
    await expect(words(page, 'rule-2')).toHaveText('A missed appointment texts the patient open times that week');
  });

  test('saves go one at a time, and a failure of the first of two is told even though the second goes through', async ({ page }) => {
    let inflight = 0, most = 0;
    const sent: { patches?: Patch[] }[] = [];
    await page.route(BRIEF, async (route) => {
      if (route.request().method() === 'PATCH') {
        sent.push(route.request().postDataJSON());
        const first = sent.length === 1;
        inflight++; most = Math.max(most, inflight);
        await new Promise((r) => setTimeout(r, 250));
        inflight--;
        if (first) return route.fulfill({ status: 400, json: { message: 'rules.0.text: Required' } });
      }
      await route.fulfill({ json: await (await page.request.get(route.request().url())).json() });
    });
    await open(page);
    await words(page, 'rule-1').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Backspace');   // joins "Patients can move…" into the rule above
    await expect(line(page, 'rule-1')).toHaveCount(0);
    await page.keyboard.press('Escape');   // leaving the rule above saves its new words, and the one that went is taken out
    await expect(page.locator('.k-toast')).toHaveText('That change didn’t save.');
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[0].patches![0].path).toBe('rules.0.text');
    expect(sent[1].patches).toEqual([{ op: 'remove', path: 'rules.1', match: 'Patients can move or cancel up to 24 hours before' }]);
    await expect.poll(() => inflight).toBe(0);   // both answered, before the stubs go
    expect(most).toBe(1);   // the second went when the first had answered
    await expect(page.locator('.k-toast')).toHaveCount(1);   // not told twice
  });

  /** The project was archived in another tab: the server refuses every write in these words, and the page says them (not "didn’t save", and not silence). */
  const ARCHIVED = { status: 409, json: { message: 'This project is archived.' } };
  test('a sentence saved after the project was archived elsewhere: the server’s 409 is the toast, and the sentence goes back', async ({ page }) => {
    await page.route(BRIEF, (route) => (route.request().method() === 'PATCH' ? route.fulfill(ARCHIVED) : route.continue()));
    await open(page);
    await writeIn(page, 'rule-0');
    await page.keyboard.type(' sometimes');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText('This project is archived.');
    await expect(words(page, 'rule-0')).toHaveText('A physio is never booked twice at once');
  });

  test('a sentence taken out after the project was archived elsewhere is told too: a 409 is not always "the words changed"', async ({ page }) => {
    await page.route(BRIEF, (route) => (route.request().method() === 'PATCH' ? route.fulfill(ARCHIVED) : route.continue()));
    await open(page);
    await words(page, 'rule-2').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText('This project is archived.');
    await expect(words(page, 'rule-2')).toHaveText('A missed appointment texts the patient open times that week');
  });

  test('a save that fails puts the sentence back and says so', async ({ page }) => {
    await page.route(BRIEF, async (route) => {
      if (route.request().method() === 'PATCH') return route.fulfill({ status: 400, json: { message: 'That change doesn’t fit the brief — rules.0.text: Required' } });
      return route.continue();
    });
    await open(page);
    await writeIn(page, 'rule-0');
    await page.keyboard.type(' sometimes');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText('That change didn’t save.');   // one plain sentence, not the API's words
    await expect(words(page, 'rule-0')).toHaveText('A physio is never booked twice at once');
  });
});

test.describe('the mock answers a patch as the API does', () => {
  test('a removal that finds nothing is a 409, a patch that is not one is a 400 in the sentence that fits it, and an approved brief gets no new version from any of them', async ({ request }) => {
    const brief = `${MOCK}/projects/harbour/brief`;
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'LIVE' } })).ok()).toBe(true);   // the latest version is approved
    try {
      const versions = async () => ((await (await request.get(brief)).json()) as { versions: unknown[] }).versions.length;
      const before = await versions();
      const send = async (body: unknown) => { const r = await request.patch(brief, { data: body }); return [r.status(), ((await r.json()) as { message?: string }).message] as const; };
      const conflict = 409, invalid = 400;
      const sentence = 'That sentence changed, so it wasn’t removed.';
      expect(await send({ patches: [{ op: 'remove', path: 'rules.1', match: 'Words nobody wrote' }] })).toEqual([conflict, sentence]);
      expect((await send({ patches: [{ op: 'remove', path: 'nothing.0' }] }))[0]).toBe(conflict);
      expect((await send({ patches: [{ op: 'remove', path: 'design.toString' }] }))[0]).toBe(conflict);   // a key every object has is not a key of the brief
      expect(await send({ patches: [{ op: 'move', path: 'rules.0' }] })).toEqual([invalid, 'A patch is a set or a remove']);
      expect(await send({ patches: [{ op: 'remove', path: 'rules.0', match: 4 }] })).toEqual([invalid, 'A removal’s match is the words of what it removes']);
      expect(await send({ patches: [{ op: 'remove' }] })).toEqual([invalid, 'Each patch needs a path']);
      expect(await send({ patches: [{ path: 'rules.-' }] })).toEqual([invalid, 'Each patch that sets needs a path and a value']);
      expect(await send({ patches: 'rules' })).toEqual([invalid, 'Patches are a list']);
      expect(await send({})).toEqual([invalid, 'Send patches or data']);
      // a set the schema refuses: the API's one sentence (studio-shared `refusal`), naming where and why
      const [status, message] = await send({ patches: [{ path: 'rules.-', value: { text: '' } }] });
      expect(status).toBe(invalid);
      expect(message).toMatch(/^That change doesn’t fit the brief — rules\.\d+\.text: \S/);
      expect((await send({ patches: [{ path: 'app', value: 7 }] }))[1]).toMatch(/^That change doesn’t fit the brief — app: /);
      expect(await versions()).toBe(before);
    } finally {
      await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true } });
    }
  });
});

test.describe('the mock reads an edit as the API does', () => {
  /** The events of a stream: every `data:` frame. */
  const frames = async (res: { text(): Promise<string> }) => [...(await res.text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as { type: string; [k: string]: unknown });

  test('words become a rule and "Take out: …" takes it out again: patches, coverage, edit.done; no message, no new version; nothing else is accepted', async ({ request }) => {
    const brief = `${MOCK}/projects/harbour/brief`, edits = `${brief}/edits`, messages = `${MOCK}/projects/harbour/messages`;
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    const read = async () => (await (await request.get(brief)).json()) as { data: Brief['data']; versions: unknown[] };
    const start = await read(), thread = await (await request.get(messages)).json();
    const rule = 'Physios never see two patients at once';
    try {
      // what is refused: no words, no project
      for (const data of [{}, { text: '   ' }, { text: 4 }]) {
        const r = await request.post(edits, { data });
        expect(r.status()).toBe(400);
        expect(((await r.json()) as { message: string }).message).toBe('Write the change first');
      }
      expect((await request.post(`${MOCK}/projects/nowhere/brief/edits`, { data: { text: 'x' } })).status()).toBe(404);
      // words nothing can be done with: edit.done, nothing applied, nothing written
      const nothing = await frames(await request.post(edits, { data: { text: 'Take out: Words nobody wrote' } }));
      expect(nothing).toEqual([{ type: 'edit.done', applied: 0 }]);
      expect((await read()).data.rules).toEqual(start.data.rules);
      // words become a rule
      const added = await frames(await request.post(edits, { data: { text: rule } }));
      expect(added.map((e) => e.type)).toEqual(['brief.patch', 'coverage', 'edit.done']);
      expect(added[0]).toMatchObject({ type: 'brief.patch', path: 'rules.-', value: { text: rule } });
      expect(added[2]).toEqual({ type: 'edit.done', applied: 1 });
      expect((await read()).data.rules.map((r) => r.text)).toEqual([...start.data.rules.map((r) => r.text), rule]);
      // and "Take out" removes it by its words
      const taken = await frames(await request.post(edits, { data: { text: `Take out: ${rule}` } }));
      expect(taken[0]).toEqual({ type: 'brief.patch', op: 'remove', path: `rules.${start.data.rules.length}`, match: rule });
      expect(taken.at(-1)).toEqual({ type: 'edit.done', applied: 1 });
      expect((await read()).data.rules).toEqual(start.data.rules);
      // an edit is not part of the conversation
      expect(await (await request.get(messages)).json()).toEqual(thread);
    } finally {
      const now = await read();   // whatever a failed run left, taken out again
      const at = now.data.rules.findIndex((r) => r.text === rule);
      if (at >= 0) await request.patch(brief, { data: { patches: [{ op: 'remove', path: `rules.${at}`, match: rule }] } });
    }
    expect((await read()).versions.length).toBe(start.versions.length);   // an unapproved brief gets no new version from an edit
  });
});

test.describe('the mock records words that ask something as an open question', () => {
  const frames = async (res: { text(): Promise<string> }) => [...(await res.text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as { type: string; [k: string]: unknown });
  type Held = { text: string; label: string; about: string };

  for (const [name, slug, words, label, about] of [
    ['an app', 'harbour', 'Who pays when an appointment is missed?', 'Who pays when an appointment is…?', 'rec:appointment'],
    ['an app, about nothing it knows', 'harbour', 'Why?', 'Why?', ''],
    ['a website (Northfield’s brief, still being written)', 'northfieldarchitecture', 'Does the Courses page need a prospectus?', 'Does the Courses page need a…?', 'page:courses'],
  ] as const) {
    test(`${name}: an open question the words name, not a rule or an idea; nothing else changes; no message`, async ({ request }) => {
      const brief = `${MOCK}/projects/${slug}/brief`, edits = `${brief}/edits`, messages = `${MOCK}/projects/${slug}/messages`;
      expect((await request.post(`${MOCK}/_scenario`, { data: { slug, status: 'DRAFTING', finished: true } })).ok()).toBe(true);
      const read = async () => (await (await request.get(brief)).json()) as { data: { openQuestions: Held[]; rules?: unknown[]; motion?: { ideas: string[] } } };
      const start = await read(), thread = await (await request.get(messages)).json();
      try {
        const got = await frames(await request.post(edits, { data: { text: `  ${words}  ` } }));
        expect(got.map((e) => e.type)).toEqual(['brief.patch', 'coverage', 'edit.done']);
        expect(got[0]).toEqual({ type: 'brief.patch', path: 'openQuestions.-', value: { text: words, label, about } });
        expect(got[2]).toEqual({ type: 'edit.done', applied: 1 });
        const now = await read();
        expect(now.data.openQuestions).toEqual([...start.data.openQuestions, { text: words, label, about }]);
        expect(now.data.rules).toEqual(start.data.rules);   // nothing was guessed into a rule
        expect(now.data.motion?.ideas).toEqual(start.data.motion?.ideas);   // or into a motion idea
        expect(await (await request.get(messages)).json()).toEqual(thread);
      } finally {
        await request.patch(brief, { data: { patches: [{ op: 'remove', path: `openQuestions.${start.data.openQuestions.length}`, match: words }] } });   // 409 when it is gone already
      }
      expect((await read()).data.openQuestions).toEqual(start.data.openQuestions);
    });
  }

  test('a question in the middle of words is a statement: it stays a rule, as before', async ({ request }) => {
    const brief = `${MOCK}/projects/harbour/brief`, words = 'Who asks? Nobody does, ever';
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    try {
      const got = await frames(await request.post(`${brief}/edits`, { data: { text: words } }));
      expect(got[0]).toMatchObject({ type: 'brief.patch', path: 'rules.-', value: { text: words } });
    } finally {
      const rules = ((await (await request.get(brief)).json()) as { data: { rules: { text: string }[] } }).data.rules;
      const at = rules.findIndex((r) => r.text === words);
      if (at >= 0) await request.patch(brief, { data: { patches: [{ op: 'remove', path: `rules.${at}`, match: words }] } });
    }
  });
});

test.describe('screenshots beside interview-v2', () => {
  test('brief-doc-1280-light', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.mouse.move(0, 0);
    await shot(page, 'brief-doc-1280-light');
    await artifact('interview-v2', { theme: 'light', as: 'brief-doc-1280-light' });
  });

  test('brief-doc-technical', async ({ page, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await page.mouse.move(0, 0);
    await shot(page, 'brief-doc-technical');
    await artifact('interview-v2', { view: 'technical', as: 'brief-doc-technical' });
  });

  test('brief-doc-writing', async ({ page }) => {
    await stub(page);
    await open(page);
    await group(page, 'how').getByRole('button', { name: 'Add a detail' }).click();
    await page.keyboard.type('The @ph');
    await expect(menu(page)).toHaveAttribute('data-open', '');
    await shot(page, 'brief-doc-writing');
  });
});
