import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, drained, answered, caretToEnd } from '../fixtures';

/**
 * Websites in the same workspace (src/components/studio/views/*, thread/site-plan-run.ts, thread/site-build-run.ts,
 * views/site-inbox.tsx, thread/attachments.ts): a project of kind SITE opens on the same frame and the same four views, the
 * fourth called Site. Plan is site-plan.html (a tree: Home on top, its pages under it, its forms in the band below); Brief, Build
 * and Site follow interview-v2.html, building.html, needs-help.html and live.html with a website's words. Each test puts a website in
 * a status with `_scenario` first (`play`: a stage under way runs to its end instead of holding).
 */
const MOCK = '/api/mock/studio';
/** `finished` (the default here): the whole interview for a DRAFTING website; false: partway through it, two questions held open and the next asked with what each answer would do. */
type Opts = { play?: boolean; from?: number; at?: number; changes?: boolean; noForms?: boolean; rekey?: boolean; longNames?: boolean; finished?: boolean };
const scenario = async (request: APIRequestContext, slug: string, status: string, opts: Opts = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug, status, finished: true, ...opts } })).ok()).toBe(true);

const TEJO = 'ateliertejo', MARROW = 'marrowgrain', LUMEN = 'lumenweddings', NORTH = 'northfieldarchitecture';
/** What Marrow & Grain's first plan says of its own choices (plan-site.js): Studio's line between "Brief approved" and the steps. */
const MARROW_SAY = 'Wholesale gets its own page, with a form that goes to the trade inbox. I wrote its three reasons myself, so swap in your own before the site goes public.';
/** Why the mock's website build could not finish a page. */
const STUCK = 'it needs pictures that aren’t in your uploads yet';
const thread = (page: Page) => page.locator('.s-thread');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
const rec = (page: Page, id: string) => page.locator(`.s-fm [data-rec="${id}"]`);
const steps = (page: Page) => thread(page).locator('.k-steps').last().locator('.k-step');
const labels = (page: Page) => steps(page).locator('.k-step__label');
const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
const viewBtn = (page: Page, name: string) => page.locator('.k-topbar .k-seg[aria-label="View"] .k-seg__item', { hasText: new RegExp(`^${name}$`) });
const frame = (page: Page) => page.locator('.s-live-frame');
const live = (page: Page) => page.frameLocator('.s-live-frame iframe');
const toast = (page: Page, text: string) => page.locator('.k-toast__text', { hasText: text });
/** Console errors that are the app's: a response a test made fail on purpose is logged by the browser, and is not one. */
const own = (errors: string[]) => errors.filter((e) => !/Failed to load resource/.test(e));
/** The job of a project that plans it (its events are what the map is drawn from). */
const planJob = async (request: APIRequestContext, slug: string) => ((await (await request.get(`${MOCK}/projects/${slug}/jobs`)).json()) as { id: string; kind: string }[]).find((j) => j.kind === 'SPEC')!.id;
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const posts = (page: Page) => {
  const seen: { url: string; method: string }[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes(MOCK)) seen.push({ url: r.url().replace(/^.*\/api\/mock\/studio/, ''), method: r.method() }); });
  return seen;
};

async function open(page: Page, slug: string, query = '', ready = '.s-fm .s-fm-board') {
  await page.goto(`/p/${slug}${query}`);
  await expect(page.locator(ready).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Nothing on the page is still moving (a crossfade, a cooling edge, Cinder's hop): the moment a screenshot can be read. */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}

/**
 * The preview has painted: its document is loaded, its images are in, what reveals on scroll has revealed (an element can be
 * "visible" to Playwright while an ancestor is still at opacity 0), and nothing in it is moving but what moves forever.
 * `settled` looks at the top document only, and a screenshot of the iframe before this is a blank frame.
 */
async function previewReady(page: Page) {
  await expect.poll(async () => {
    const inner = page.frames().find((f) => f !== page.mainFrame() && f.url().includes('/site-preview/'));
    if (!inner) return 'no preview yet';
    return inner.evaluate(() => {
      if (document.readyState !== 'complete') return 'loading';
      if (![...document.images].every((i) => i.complete)) return 'images';
      const unrevealed = [...document.querySelectorAll('[data-reveal]:not(.in)')].filter((el) => {
        const r = el.getBoundingClientRect();   // the page reveals an element once about an eighth of it is on screen
        return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= r.height * 0.15;
      });
      if (unrevealed.length) return 'revealing';
      const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
      return moving.length ? 'moving' : 'ready';
    });
  }, { timeout: 20_000 }).toBe('ready');
}

/** The plan job's events with a page's sections taken out, as an event that doesn't fit the plan would arrive. */
async function breakPlan(page: Page, request: APIRequestContext, slug: string) {
  const id = await planJob(request, slug);
  await page.route(new RegExp(`/jobs/${id}/events`), async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(/^data: (.*)$/gm, (line, json: string) => {
      const e = JSON.parse(json);
      if (e.type !== 'site.plan') return line;
      if (e.plan.pages[1]) e.plan.pages[1].sections = null;   // the first of them comes before the pages
      return `data: ${JSON.stringify(e)}`;
    });
    await r.fulfill({ status: 200, contentType: 'text/event-stream', body });
  });
}

type Seen = { most: number; back: string[]; fired: Record<string, number> };
/** Watches every piece of the map from now on: the most firing at once, any that went from made back to raw, how often each fired. */
async function watchPieces(page: Page, early = false) {
  const install = () => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = { most: 0, back: [], fired: {} };
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as HTMLElement, key = el.dataset.key ?? '';
        if (!el.classList.contains('s-fm-piece') || m.oldValue === el.dataset.state) continue;
        if ((m.oldValue === 'planned' || m.oldValue === 'built') && el.dataset.state === 'raw') w.__seen.back.push(key);
        if (el.dataset.state === 'firing') w.__seen.fired[key] = (w.__seen.fired[key] ?? 0) + 1;
      }
      w.__seen.most = Math.max(w.__seen.most, document.querySelectorAll('.s-fm-piece[data-state="firing"]').length);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
  };
  if (early) await page.addInitScript(install); else await page.evaluate(install);
  return () => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
}

test.afterEach(async ({ page }) => {
  await drained(page);   // a write a test only saw sent (Carry on, Approve) is finished before the next test sets its state
  await page.goto('about:blank');   // a stream still open, a sentence still being saved goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the four websites open on their views', () => {
  const CASES: [string, string, string, string, string[]][] = [
    // slug, status, the view it opens on, a piece of that view, the views that are locked
    [NORTH, 'DRAFTING', 'Brief', '.s-brief-panel .s-brief-doc', ['Build', 'Site']],
    [MARROW, 'SPEC_READY', 'Build', '.s-build-map .s-fm-board', ['Site']],
    [LUMEN, 'BUILDING', 'Build', '.s-build-map .s-fm-board', ['Site']],
    [TEJO, 'LIVE', 'Site', '.s-live-frame .k-deviceframe__bar', []],
  ];
  for (const [slug, status, view, piece, locked] of CASES) {
    test(`${slug} (${status}) opens on ${view}, with Site as the third view`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await scenario(request, slug, status);
      await page.goto(`/p/${slug}`);
      await expect(page.locator(piece)).toBeVisible();
      await expect(page.locator('.k-topbar .k-seg[aria-label="View"] .k-seg__item')).toHaveText(['Brief', 'Build', 'Site']);
      await expect(viewBtn(page, view)).toHaveAttribute('aria-pressed', 'true');
      for (const name of ['Brief', 'Build', 'Site']) {
        if (locked.includes(name)) await expect(viewBtn(page, name)).toHaveAttribute('aria-disabled', 'true');
        else await expect(viewBtn(page, name)).not.toHaveAttribute('aria-disabled', 'true');
      }
      await expect(page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item').last()).toHaveText(view);   // the phone's tabs name the panel as the top bar does
      expect(errors).toEqual([]);
    });
  }

  test('⌘K says "Open the site", and opening it goes there', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '?view=brief', '.s-brief-doc');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('option', { name: 'Open in a new tab' })).toBeVisible();   // the bar's own words, so typing "Open the site" finds only the view
    await expect(page.getByRole('option', { name: /the app/ })).toHaveCount(0);   // a website is never "the app"
    await page.getByRole('option', { name: 'Open the site' }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    await expect(frame(page)).toBeVisible();
  });
});

test.describe('the Brief view of a website', () => {
  test('the brief is written in place, in sentences about the site, and the map shows its pages as a tree', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING');
    await open(page, MARROW, '', '.s-brief-doc');
    const doc = page.locator('.s-brief-doc');
    await expect(doc.locator('.k-briefpiece--name .k-briefpiece__text')).toHaveText('Marrow & Grain');
    await expect(doc.locator('.s-brief-h')).toHaveText(['Visitors and voice', 'Pages', 'What it says', 'Getting in touch', 'Look and motion']);
    await expect(doc.locator('.k-briefpiece[data-line="page-wholesale"] .k-mention')).toHaveText('Wholesale');
    await expect(doc.locator('.k-briefpiece[data-line="form-wholesale"]')).toContainText('collects café name');
    // the map has the pages as small nodes, Home on top: no records in the brief
    const home = await node(page, 'home').boundingBox(), coffees = await node(page, 'coffees').boundingBox();
    expect(home!.y + home!.height).toBeLessThan(coffees!.y);
    await expect(page.locator('.s-fm-rec')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the head counts the questions left for a website, as an app’s does: the site interview’s own function', async ({ page, request }) => {
    await scenario(request, NORTH, 'DRAFTING');   // 38%, two answers in, the question about pages open: that and content, voice, contact, look and motion are left (purpose and audience have had their answers)
    expect(((await (await request.get(`${MOCK}/projects/${NORTH}/brief`)).json()) as { left: number | null }).left).toBe(6);
    await open(page, NORTH, '', '.s-brief-doc');
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('About 6 more questions');
    await expect(head).not.toContainText('covered');
    await scenario(request, MARROW, 'DRAFTING');   // 100% covered: ready, no count
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(head).toContainText('Ready to build');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
  });

  test('a website between 65% and 79% is ready for the Brief page, as the API says: "Ready to build" in the head, no count', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const brief = `${MOCK}/projects/${MARROW}/brief`;
    const read = async () => (await (await request.get(brief)).json()) as { data: unknown; detail: { total: number }; left: number | null; versions: unknown[] };
    const start = await read();
    try {
      // no pages and no voice: a website that is a little over two thirds covered (the interview hands over at 65%, planning needs 80%)
      expect((await request.patch(brief, { data: { patches: [{ path: 'pages', value: [] }, { path: 'voice.tone', value: '' }] } })).ok()).toBe(true);
      const view = await read();
      expect(view.detail.total).toBeGreaterThanOrEqual(65);
      expect(view.detail.total).toBeLessThan(80);
      expect(view.left).toBe(0);   // nothing left to ask
      expect(((await (await request.get(`${MOCK}/projects/${MARROW}`)).json()) as { briefReady: boolean }).briefReady).toBe(true);
      await open(page, MARROW, '', '.s-brief-doc');
      const head = page.locator('.s-panel .k-briefpanel__head');
      await expect(head).toContainText('Ready to build');
      await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
      await expect(head).not.toContainText('covered');
      await expect(page.getByRole('group', { name: 'The brief is ready to build' })).toBeVisible();
    } finally {
      await request.patch(brief, { data: { data: start.data } });   // the store as the fixtures made it
    }
    const end = await read();
    expect(end.detail.total).toBe(start.detail.total);
    expect(end.versions.length).toBe(start.versions.length);
  });

  test('a sentence that is one field patches it; any other goes to Studio in the person’s words', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const sent: { url: string; body: unknown }[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && /\/brief$/.test(r.url())) sent.push({ url: r.url(), body: r.postDataJSON() }); });
    await open(page, MARROW, '', '.s-brief-doc');
    const one = page.locator('.k-briefpiece--lede .k-briefpiece__text');
    await one.click();
    await caretToEnd(page);
    await page.keyboard.type(' in Bristol');
    await page.locator('.k-briefpiece--name .k-briefpiece__text').click();   // leaving the sentence hands it over
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body).toMatchObject({ patches: [{ path: 'site.oneLiner' }] });
    expect((sent[0].body as { patches: { value: string }[] }).patches[0].value).toMatch(/ in Bristol$/);
  });

  test('taking a website’s open question out is one remove request by its words, found where it is now', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const url = `${MOCK}/projects/${MARROW}/brief`;
    const asked = ['Which delivery areas do you cover?', 'Do you want a shop?'];
    for (const q of asked) expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: q }] } })).ok()).toBe(true);
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && /\/brief$/.test(r.url())) sent.push(r.postDataJSON()); });
    try {
      await open(page, MARROW, '', '.s-brief-doc');
      const words = (id: string) => page.locator(`.s-brief-doc [data-line="${id}"] .k-briefpiece__text`);
      await expect(words('open-1')).toHaveText(asked[1]);
      // the first question is taken out elsewhere: the one the page calls open-1 is at index 0 on the server now
      expect((await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: asked[0] }] } })).ok()).toBe(true);
      await words('open-1').focus();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toEqual({ patches: [{ op: 'remove', path: 'openQuestions.1', match: asked[1] }] });
      await expect.poll(async () => ((await (await request.get(url)).json()) as { data: { openQuestions: string[] } }).data.openQuestions).toEqual([]);
      await expect(page.locator('.k-toast')).toHaveCount(0);
    } finally {
      await page.goto('about:blank');
      for (const q of asked) await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } });   // 409 when it is gone already: the store is as the fixtures made it
    }
  });

  test('a website’s held question leaves the map, and the Still open list, when the fact it waits for is written; the others stay', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const url = `${MOCK}/projects/${MARROW}/brief`;
    const held = [
      { text: 'Email address for collection orders', label: 'Order email?', about: 'page:visit', fact: 'contact.email' },
      { text: 'Phone number for the Visit page', label: 'The phone number?', about: 'page:visit', fact: 'contact.phone' },
      { text: 'Who answers the wholesale form?', label: 'Who answers?', about: 'page:wholesale' },
    ];
    try {
      for (const q of held) expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: q }] } })).ok()).toBe(true);
      await open(page, MARROW, '', '.s-brief-doc');
      await expect(page.locator('.s-fm [data-note]')).toHaveCount(3);
      await expect(page.locator('.s-brief-doc [data-line^="open-"]')).toHaveCount(3);

      // the fact is written on the Brief page (the same PATCH): its question is settled, so its note and its sentence are gone
      expect((await request.patch(url, { data: { patches: [{ path: 'contact.phone', value: '0117 496 0000' }] } })).ok()).toBe(true);
      await page.reload();
      await expect(page.locator('.s-brief-doc')).toBeVisible();
      await expect(page.locator('.s-fm [data-note]')).toHaveCount(2);
      await expect(page.locator('.s-brief-doc [data-line^="open-"] .k-briefpiece__text')).toHaveText([held[0].text, held[2].text]);
      const stored = ((await (await request.get(url)).json()) as { data: { openQuestions: { label: string }[] } }).data.openQuestions;
      expect(stored.map((q) => q.label)).toEqual(['Order email?', 'Who answers?']);
    } finally {
      await page.goto('about:blank');
      await scenario(request, MARROW, 'DRAFTING');   // the store as the fixtures made it
    }
  });

  test('a website’s open question Studio rewrote: the server answers 409, the page is built from it, and it says so', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const url = `${MOCK}/projects/${MARROW}/brief`;
    const was = 'Which delivery areas do you cover?', now = 'Which areas do you deliver to?';
    expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: was }] } })).ok()).toBe(true);
    const sent: unknown[] = [];
    await page.route(new RegExp(`/projects/${MARROW}/brief$`), (r) => {
      if (r.request().method() !== 'PATCH') return r.continue();
      sent.push(r.request().postDataJSON());
      return r.fulfill({ status: 409, json: { message: 'That sentence changed, so it wasn’t removed.' } });
    });
    try {
      await open(page, MARROW, '', '.s-brief-doc');
      const words = page.locator('.s-brief-doc [data-line="open-0"] .k-briefpiece__text');
      await expect(words).toHaveText(was);
      // Studio rewrites it after the page was built: the server has the new words
      expect((await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: was }, { path: 'openQuestions.-', value: now }] } })).ok()).toBe(true);
      await words.focus();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
      await expect(page.locator('.k-toast')).toHaveText('That sentence changed, so it wasn’t removed.');
      expect(sent).toEqual([{ patches: [{ op: 'remove', path: 'openQuestions.0', match: was }] }]);
      await expect(words).toHaveText(now);   // nothing stale stays on screen
      await expect(page.locator('.k-toast')).toHaveCount(1);
    } finally {
      await page.goto('about:blank');
      for (const q of [was, now]) await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } });
    }
  });

  test('a website’s open question removed twice (two tabs): the second is a 409 the page already agrees with, so it says nothing', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const url = `${MOCK}/projects/${MARROW}/brief`;
    const q = 'Do you want a shop?';
    expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: q }] } })).ok()).toBe(true);
    const sent: unknown[] = [];
    let reads = 0;
    await page.route(new RegExp(`/projects/${MARROW}/brief$`), (r) => {
      if (r.request().method() !== 'PATCH') { reads++; return r.continue(); }
      sent.push(r.request().postDataJSON());
      return r.fulfill({ status: 409, json: { message: 'That sentence changed, so it wasn’t removed.' } });
    });
    try {
      await open(page, MARROW, '', '.s-brief-doc');
      const words = page.locator('.s-brief-doc [data-line="open-0"] .k-briefpiece__text');
      await expect(words).toHaveText(q);
      expect((await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } })).ok()).toBe(true);   // the other tab got there first
      const before = reads;
      await words.focus();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
      await expect.poll(() => sent.length).toBe(1);
      await expect.poll(() => reads).toBeGreaterThan(before);   // the brief was read again
      await page.waitForTimeout(600);
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(page.locator('.s-brief-doc [data-line="open-0"]')).toHaveCount(0);
    } finally {
      await page.goto('about:blank');
      await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } });   // 409 when it is gone: the store is as the fixtures made it
    }
  });

  test('Studio read an answer but the brief did not take it: one sentence, and what was shown live is taken back', async ({ page, request }) => {
    await scenario(request, NORTH, 'DRAFTING');
    let posted = false;
    await page.route(new RegExp(`/projects/${NORTH}/brief$`), async (r) => {
      if (posted) await new Promise((done) => setTimeout(done, 900));   // the brief is read again slowly: what was shown live is on the page meanwhile
      await r.continue();
    });
    await page.route(new RegExp(`/projects/${NORTH}/messages$`), (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      posted = true;
      const frames = [
        { type: 'brief.patch', path: 'pages.-', value: { key: 'degreeShow', title: 'Degree show', path: '/degree-show', purpose: 'Degree show, from the interview', sections: ['An opening line'] } },
        { type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' },
      ];
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
    });
    await open(page, NORTH, '', '.s-brief-doc');
    const doc = page.locator('.s-brief-doc');
    await expect(doc.locator('.k-briefpiece[data-line^="page-"]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await input(page).fill('Degree show');
    await input(page).press('Enter');
    await expect(doc.locator('.k-briefpiece[data-line="page-degreeShow"]')).toBeVisible();   // shown live while Studio wrote it
    await expect(page.locator('.k-toast')).toHaveText('Studio couldn’t save that to the brief.');
    await expect(doc.locator('.k-briefpiece[data-line="page-degreeShow"]')).toHaveCount(0);   // not in the brief as stored
    await expect(doc.locator('.k-briefpiece[data-line^="page-"]')).toHaveCount(2);
    await expect(node(page, 'degreeShow')).toHaveCount(0);
  });

  test('words written into a website’s brief are an edit: POST /brief/edits, no answer and no thread line', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const edits: string[] = [], answers: string[] = [];
    await page.route(new RegExp(`/projects/${MARROW}/brief/edits$`), (r) => {
      edits.push(r.request().postDataJSON().text);
      const frames = [{ type: 'brief.patch', path: 'motion.ideas.-', value: 'Cards lift when you hover' }, { type: 'edit.done', applied: 1 }];
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
    });
    await page.route(new RegExp(`/projects/${MARROW}/messages$`), (r) => { if (r.request().method() === 'POST') answers.push(r.request().postDataJSON().text); return r.continue(); });
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(page.getByRole('group', { name: 'The brief is ready to build' })).toContainText('nothing blocking');   // the card has read the brief's open questions: its facts are settled before the thread is read
    const thread = page.locator('.s-thread'), lines = await thread.innerText();
    const words = page.locator('.k-briefpiece[data-line="page-wholesale"] .k-briefpiece__text');
    const was = (await words.textContent())!;
    await words.focus();
    await caretToEnd(page);
    await page.keyboard.type(' It lifts cards when you hover.');
    await page.keyboard.press('Escape');
    await expect.poll(() => edits).toEqual([`${was} It lifts cards when you hover.`]);
    expect(answers).toEqual([]);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    expect(await thread.innerText()).toBe(lines);
  });

  test('the mock reads a website’s edit as the API does: a motion idea, taken out again by its words', async ({ request }) => {
    const brief = `${MOCK}/projects/${MARROW}/brief`, edits = `${brief}/edits`, idea = 'Cards lift when you hover';
    await scenario(request, MARROW, 'DRAFTING');
    const read = async () => (await (await request.get(brief)).json()) as { data: { motion: { ideas: string[] } }; versions: unknown[] };
    const start = await read();
    const frames = async (text: string) => [...(await (await request.post(edits, { data: { text } })).text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as { type: string });
    try {
      expect((await frames(idea)).map((e) => e.type)).toEqual(['brief.patch', 'coverage', 'edit.done']);
      expect((await read()).data.motion.ideas).toEqual([...start.data.motion.ideas, idea]);
      expect((await frames(`Take out: ${idea}`)).at(-1)).toEqual({ type: 'edit.done', applied: 1 });
      expect((await read()).data.motion.ideas).toEqual(start.data.motion.ideas);
      expect(await frames('Take out: words nobody wrote')).toEqual([{ type: 'edit.done', applied: 0 }]);
      expect((await request.post(edits, { data: { text: ' ' } })).status()).toBe(400);
    } finally {
      const now = await read();
      const at = now.data.motion.ideas.indexOf(idea);
      if (at >= 0) await request.patch(brief, { data: { patches: [{ op: 'remove', path: `motion.ideas.${at}`, match: idea }] } });
    }
    expect((await read()).versions.length).toBe(start.versions.length);
  });

  test('an approval that finds the brief changed is one sentence, and the brief is read again', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    let reads = 0;
    await page.route(new RegExp(`/projects/${MARROW}/brief$`), (r) => { reads++; return r.continue(); });
    await page.route(new RegExp(`/projects/${MARROW}/brief/approve$`), (r) => r.fulfill({ status: 409, json: { message: 'The brief changed while you were approving it. Have a look, then approve again.' } }));
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(page.locator('.s-brief-doc [data-line]').first()).toBeVisible();   // the brief has been read: an invalidation that lands on a first read still on its way starts no second one
    const before = reads;
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await card.getByRole('button', { name: /Approve and build/ }).click();
    await expect(page.locator('.k-toast')).toHaveText('The brief changed while you were approving it. Have a look, then approve again.');
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(card).toHaveAttribute('data-state', 'waiting');
  });

  test('hovering a page’s sentence lights its node, and a node lights its sentences', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    await open(page, MARROW, '', '.s-brief-doc');
    await page.locator('.k-briefpiece[data-line="page-wholesale"] .k-briefpiece__text').hover();
    await expect(node(page, 'wholesale')).toHaveClass(/is-lit/);
    await expect(node(page, 'visit')).not.toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await node(page, 'coffees').hover();
    await expect(page.locator('.k-briefpiece[data-line="page-coffees"] .k-briefpiece__text')).toHaveClass(/is-lit/);
  });

  test('approving the brief builds it in one run, and the Build view opens', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const sent = posts(page);
    await open(page, MARROW, '', '.s-brief-doc');
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: /Approve and build/ }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/brief/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
  });

  test('a brief that does not fit a website’s is one sentence, never a crash', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING');
    await page.route(new RegExp(`/projects/${MARROW}/brief(\\?.*)?$`), (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, json: { version: 1, data: { site: null }, coverage: 0 } }) : r.continue()));
    await page.goto(`/p/${MARROW}`);
    await expect(page.locator('.s-statepanel').getByText('The brief came back in a form Studio can’t read.')).toBeVisible();   // one sentence, with Try again, in the panel's own place
    await expect(page.locator('.s-statepanel').getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.locator('.s-brief-doc')).toHaveCount(0);
    expect(own(errors)).toEqual([]);
  });

  test('an interview answer streams, and the brief and the map take what Studio wrote', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, NORTH, 'DRAFTING');
    await open(page, NORTH, '', '.s-brief-doc');
    const doc = page.locator('.s-brief-doc');
    const ask = page.locator('.k-ask__q');   // the open question: one at a time, and none while Studio reads an answer
    await expect(ask).toBeVisible();
    const asked = (await ask.innerText()).slice(0, 30);
    const pages = page.locator('.s-fm-node:not([data-state="ghost"])');   // the pages: what a question proposes is drawn dashed, and is not one yet
    await expect(pages).toHaveCount(2);   // Home and Courses
    await expect(doc.locator('.k-briefpiece[data-line^="page-"]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await input(page).fill('Degree show, Research');   // the pages it asked about
    await input(page).press('Enter');
    await expect(thread(page).locator('.k-trail__chip').filter({ hasText: 'Degree show, Research' })).toBeVisible();   // what was said stays in sight as a chip
    await expect.poll(async () => { const now = await ask.allInnerTexts(); return now.length === 1 && !now[0].startsWith(asked); }, { timeout: 15_000 }).toBe(true);   // the next question
    // the mock's website interview asks the pages again, a multi: its tiles are checkboxes, the pages it proposes are on, and the map draws them dashed
    await expect(page.locator('.k-tiles[data-multi] .k-tile')).toHaveCount(4);
    await expect(page.locator('.k-tile[data-on]')).toHaveCount(3);
    await expect(page.locator('.k-answer-send')).toContainText('About, Services, Contact');
    await expect(page.locator('.s-fm-node[data-state="ghost"]')).toHaveCount(3);
    // what Studio wrote is in the brief, as sentences about the two pages, and on the map, as two more nodes under Home
    await expect(doc.locator('.k-briefpiece[data-line="page-degreeShow"] .k-mention')).toHaveText('Degree show');
    await expect(doc.locator('.k-briefpiece[data-line="page-research"] .k-mention')).toHaveText('Research');
    await expect(doc.locator('.k-briefpiece[data-line^="page-"]')).toHaveCount(4);
    await expect(pages).toHaveCount(4);
    for (const id of ['degreeShow', 'research']) await expect(node(page, id)).toBeVisible();
    const home = await node(page, 'home').boundingBox(), added = await node(page, 'degreeShow').boundingBox();
    expect(home!.y + home!.height).toBeLessThan(added!.y);
    expect(errors).toEqual([]);
  });
});

test.describe('the Plan view of a website', () => {
  test('marrowgrain: a tree, Home on top, its three pages under it, its two forms in the band', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');   // the plan has been drawn
    const home = (await node(page, 'home').boundingBox())!;
    const kids = await Promise.all(['coffees', 'wholesale', 'visit'].map(async (id) => (await node(page, id).boundingBox())!));
    for (const k of kids) expect(k.y).toBeGreaterThan(home.y + home.height);
    expect(kids.map((k) => k.x)).toEqual([...kids.map((k) => k.x)].sort((a, b) => a - b));   // a row, in the brief's order
    expect(kids.every((k) => Math.abs(k.y - kids[0].y) < 1)).toBe(true);
    const band = (await page.locator('.s-fm-lane--keeps').boundingBox())!;
    expect(band.y).toBeGreaterThan(kids[0].y + kids[0].height - 1);
    for (const id of ['wholesale', 'newsletter']) {
      const r = (await rec(page, id).boundingBox())!;
      expect(r.y).toBeGreaterThanOrEqual(band.y);
      await expect(rec(page, id)).toHaveAttribute('data-state', 'planned');
    }
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-layout', 'tree');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('.s-build-counts')).toHaveText('4 pages · 12 sections · 2 forms');
    // the page whose words were written without facts is flagged, and a form lights the sections that hold it
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(1);
    await rec(page, 'wholesale').hover();
    await expect(node(page, 'wholesale')).toHaveClass(/is-lit/);
    await expect(node(page, 'coffees')).not.toHaveClass(/is-lit/);
    expect(errors).toEqual([]);
  });

  test('a plan that is ready, opened: its pages are drawn in their look as they stand, not eased to it from the neutrals the map was built in', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(page.locator('.s-fm-node[data-look]')).toHaveCount(4);   // the look has just been put on: an ease to it (1.6 s, the cooling) would be running now
    const eased = await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSTransition && ((a.effect as KeyframeEffect).target as Element | null)?.closest?.('.s-fm-node[data-look] .s-fm-node__slot') && /color/.test(a.transitionProperty)).map((a) => `${((a.effect as KeyframeEffect).target as Element).className} ${(a as CSSTransition).transitionProperty}`));
    expect(eased, 'colours of the pages easing after the plan was drawn').toEqual([]);
  });

  test('the plan says its own choice: Studio’s line sits after "Brief approved" and before the steps, once; a plan with none draws no line', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    const line = thread(page).getByText(MARROW_SAY, { exact: true });
    await expect(line).toHaveCount(1);
    await expect(line).toBeVisible();
    const [approved, said, first] = await Promise.all([
      page.getByRole('group', { name: 'Brief' }).boundingBox(), line.boundingBox(), steps(page).first().boundingBox(),
    ]);
    expect(approved!.y + approved!.height).toBeLessThanOrEqual(said!.y);   // after the brief's approval
    expect(said!.y + said!.height).toBeLessThanOrEqual(first!.y);           // before the plan's steps
    // Lumen Weddings' plan said nothing of its choices: nothing is drawn there, and nothing is made up
    await scenario(request, LUMEN, 'SPEC_READY');
    await open(page, LUMEN);
    await expect(thread(page).getByText(MARROW_SAY)).toHaveCount(0);
    expect(await thread(page).locator('.k-steps').last().evaluate((el) => el.previousElementSibling?.classList.contains('k-msg') ?? false)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('the line arrives while the plan is made: it is written in once, above the steps, and is there when the plan is ready', async ({ page, request }) => {
    test.setTimeout(120_000);
    await scenario(request, MARROW, 'SPECCING', { play: true });
    await open(page, MARROW);
    await expect(thread(page).getByText(MARROW_SAY, { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toBeVisible({ timeout: 60_000 });
    await expect(thread(page).getByText(MARROW_SAY, { exact: true })).toHaveCount(1);
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
  });

  test('another look says no line of its own choices: the first plan’s line is still the one', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await page.getByRole('group', { name: 'The plan is ready' }).getByRole('button', { name: 'Try another look' }).click();
    await expect(page.getByRole('group', { name: 'The plan is ready' }).last()).toBeVisible({ timeout: 60_000 });
    await expect(thread(page).getByText(MARROW_SAY, { exact: true })).toHaveCount(1);   // the first plan's line, still the one: the new run has none
    await expect(thread(page).locator('.k-steps')).toHaveCount(2);
  });

  test('the conversation: the steps, then "Approve the plan and build" with the plan’s size', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan']);
    const card = page.getByRole('group', { name: 'The plan is ready' });
    await expect(card).toContainText('4 pages · 12 sections · 2 forms');
    await expect(card.getByRole('button', { name: /Approve the plan and build/ })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Try another look' })).toBeVisible();
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ask for a change to the plan');
  });

  test('a plan alone plays: the steps tick in order, one piece fires at a time, the pages arrive one after another, then the approval waits once it truly waits', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPECCING', { play: true });
    await open(page, MARROW);
    const seen = await watchPieces(page);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(steps(page)).toHaveCount(4);
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 15_000 });
    await expect(labels(page).nth(0)).toHaveText('Writing every page and its words');
    // the pages are raw, dashed, until Studio writes each one; the first has its words first
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(node(page, 'visit')).toHaveAttribute('data-state', 'raw');
    await expect(steps(page).nth(0).locator('.k-step__sub')).toContainText('of 4');
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan'], { timeout: 50_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('4 pages · 12 sections · 2 forms', { timeout: 15_000 });   // after the gap a build that starts by itself comes in
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'ready');
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) { await expect(node(page, id)).toHaveAttribute('data-state', 'planned'); await expect(node(page, id)).toHaveAttribute('data-look', ''); }
    for (const id of ['wholesale', 'newsletter']) await expect(rec(page, id)).toHaveAttribute('data-state', 'planned');
    const { most, back, fired } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
    // a page fires when it is written and again when it wears the look (and once more as it is laid out)
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) expect(fired[`node:${id}`]).toBeGreaterThanOrEqual(2);
    for (const id of ['wholesale', 'newsletter']) expect(fired[`rec:${id}`]).toBe(1);
    expect(errors).toEqual([]);
  });

  test('the stream drops mid-run and comes back with everything again: no step twice, no piece back to raw', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, MARROW, 'SPECCING', { play: true });
    await open(page, MARROW);
    const seen = await watchPieces(page);
    await expect(node(page, 'coffees')).toHaveAttribute('data-state', 'planned', { timeout: 20_000 });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan'], { timeout: 50_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toHaveCount(1, { timeout: 15_000 });
    const { most, back, fired } = await seen();
    expect(back).toEqual([]);
    expect(most).toBe(1);
    // a form is made once; a replayed event would make it again
    for (const id of ['wholesale', 'newsletter']) expect(fired[`rec:${id}`]).toBe(1);
  });

  test('a change in words re-plans the page it names: one step says what, the page fires, the flag goes', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(1);
    const seen = await watchPieces(page);
    await input(page).fill('On Wholesale → why: Training, equipment and a roaster who picks up the phone');
    await input(page).press('Enter');
    await expect(thread(page).locator('.k-msg--you').last()).toContainText('Training, equipment');
    await expect(labels(page).first()).toHaveText(/Rewriting Wholesale/, { timeout: 15_000 });
    await expect(node(page, 'wholesale')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(labels(page)).toHaveText(['Rewrote Wholesale: why', 'Checked the plan'], { timeout: 40_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' }).last()).toBeVisible();
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(0);
    await expect(thread(page).locator('.k-msg').last()).toContainText('That’s version 2');
    const { most, back, fired } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
    expect(Object.keys(fired).filter((k) => k.startsWith('node:'))).toEqual(['node:wholesale']);   // only the page it named
  });

  test('Try another look: the pages wear the new look one after another, and the plan is ready again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    const before = await node(page, 'home').evaluate((el) => getComputedStyle(el).getPropertyValue('--a-accent'));
    const seen = await watchPieces(page);
    await page.getByRole('group', { name: 'The plan is ready' }).getByRole('button', { name: 'Try another look' }).click();
    await expect(labels(page).first()).toHaveText('Choosing another look', { timeout: 15_000 });
    await expect(labels(page)).toHaveText(['Chose another look', 'Checked the plan'], { timeout: 40_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' }).last()).toBeVisible();
    const after = await node(page, 'home').evaluate((el) => getComputedStyle(el).getPropertyValue('--a-accent'));
    expect(after).not.toBe(before);
    const { most, back } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
  });

  test('a plan that fails its checks: the ErrorCard says so, and Fix it for me runs it again', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_FAILED');
    await open(page, MARROW);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'failed');
    const card = page.getByRole('group', { name: 'The plan didn’t finish' });
    await expect(card).toContainText('The plan didn’t pass its checks, so it can’t be built yet.');
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Stop: what is made is kept, and Carry on runs it again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPECCING');
    const sent = posts(page);
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', /planned|firing/, { timeout: 15_000 });
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/cancel$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'stopped');
    await expect(page.getByText('Stopped. Everything made so far is kept.')).toBeVisible();
    await page.getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/retry$/.test(x.url))).toBe(true);
  });

  test('a website with no forms: no band, no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_READY', { noForms: true });
    await open(page, MARROW);
    await expect(page.locator('.s-fm-rec')).toHaveCount(0);
    await expect(page.locator('.s-fm-lane--keeps')).toHaveCount(0);
    await expect(page.locator('.s-build-counts')).toHaveText(/0 forms$/);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('0 forms');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');
    expect(errors).toEqual([]);
  });

  test('approving the plan starts the build and opens it', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    const sent = posts(page);
    await open(page, MARROW);
    await page.getByRole('group', { name: 'The plan is ready' }).getByRole('button', { name: /Approve the plan and build/ }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/spec/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await page.goto(`/p/${MARROW}?view=build`);
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 4 pages');
  });

  test('a long page name and a long form name in the plan are cut inside their boxes, and whole in their tooltips', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY', { longNames: true });
    await open(page, MARROW);
    const tip = page.locator('#k-tip');
    const cases: [Locator, string][] = [[node(page, 'wholesale'), '.s-fm-node__name'], [page.locator('.s-fm [data-rec]').first(), '.s-fm-rec__name']];
    for (const [box, name] of cases) {
      const text = box.locator(name);
      const whole = ((await text.textContent()) ?? '').trim();
      expect(whole.length, `${name} is a long one`).toBeGreaterThan(60);
      await expect(text).toHaveAttribute('data-trunc', '');
      await expect.poll(() => text.evaluate((el) => el.scrollWidth > el.clientWidth), { message: `${name} is cut` }).toBe(true);
      const outer = (await box.boundingBox())!, inner = (await text.boundingBox())!;
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
      await text.hover();
      await expect(tip).toHaveText(whole);   // the tooltip is the whole name
      await page.mouse.move(0, 0);
    }
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toContainText('accounts, trade pricing and delivery terms');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  });

  test('a tooltip on the plan stays while the conversation scrolls beside it, waiting or open, and goes when the plan itself scrolls', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY', { longNames: true });
    await open(page, MARROW);
    await expect(page.locator('.s-fm-node[data-look]')).toHaveCount(4);
    const text = node(page, 'wholesale').locator('.s-fm-node__name'), tip = page.locator('#k-tip');
    /** A scroll of `sel`, as the page hears one: Kiln's tooltips listen to every scroll of the page. */
    const scrolls = (sel: string) => page.evaluate((s) => { document.querySelector(s)!.dispatchEvent(new Event('scroll')); }, sel);
    await expect.poll(() => text.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await text.hover();
    await scrolls('.s-thread');   // in the half second it waits (the conversation follows what Studio writes): it still opens
    await expect(tip).toHaveAttribute('data-open', '');
    await expect(tip).toHaveText(((await text.textContent()) ?? '').trim());
    await scrolls('.s-thread');
    await page.waitForTimeout(100);
    await expect(tip, 'open through a scroll of the conversation').toHaveAttribute('data-open', '');
    await scrolls('.s-fm');   // what the name is in: it moved from under the tooltip
    await expect(tip).not.toHaveAttribute('data-open');
  });
});

test.describe('a plan that does not read', () => {
  const SENTENCE = 'The plan didn’t read, so the map shows the brief’s pages.';
  for (const [slug, status, view, pages] of [[MARROW, 'SPEC_READY', 'Build, ready to build', 4], [LUMEN, 'FAILED', 'Build', 4]] as const) {
    test(`${view}: one sentence says so, the map is the brief’s pages, and the console hears of it once`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await scenario(request, slug, status);
      await breakPlan(page, request, slug);
      await open(page, slug);
      await expect(page.locator('.s-unread .k-notice-slot')).toHaveAttribute('data-open', '');
      await expect(page.locator('.s-unread .k-notice')).toContainText(SENTENCE);
      await expect(page.locator('.s-fm-node')).toHaveCount(pages);   // the brief's pages, home on top; nothing blank
      const home = await node(page, 'home').boundingBox(), second = await page.locator('.s-fm-node').nth(1).boundingBox();
      expect(home!.y + home!.height).toBeLessThan(second!.y);
      // the page goes on rendering (the mouse, the clock, a poll): the console is not written to each time
      await page.mouse.move(500, 400);
      await page.mouse.move(520, 420);
      await page.waitForTimeout(2500);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('The site’s plan didn’t read');
      await expect(page.locator('.s-unread .k-notice-slot')).toHaveAttribute('data-open', '');
    });
  }

  test('a plan that reads shows no sentence', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'wholesale').locator('.s-fm-sec').first()).toBeVisible();
    await expect(page.locator('.s-unread .k-notice-slot')).not.toHaveAttribute('data-open', '');
  });
});

test.describe('the Build view of a website', () => {
  test('a build writes the pages in order, one firing at a time, each page filling with its sections, then the site runs', async ({ page, request }) => {
    test.setTimeout(150_000);
    const errors = consoleErrors(page);
    await scenario(request, LUMEN, 'BUILDING', { play: true });
    await open(page, LUMEN);
    const seen = await watchPieces(page);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(thread(page).locator('.s-build-steps').last().locator(':scope > ol.k-steps > .k-step')).toHaveCount(4);   // header and footer; then the code, every page, the start
    await expect(thread(page).locator('.s-build-steps').last().locator('.s-pages__m')).toHaveCount(4);   // the four pages between them are one step, a mark each
    await expect(page.locator('.s-build-counts')).toContainText('of 4 pages');
    for (const id of ['stories', 'about', 'enquire']) await expect(node(page, id)).toHaveAttribute('data-state', 'raw');   // dashed until written
    await expect(thread(page).getByText('I’m starting with Home.')).toBeVisible();
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'firing', { timeout: 30_000 });
    // a page fills as its sections are written: the first shows before the last
    const secs = node(page, 'home').locator('.s-fm-sec');
    await expect(secs.first()).not.toHaveAttribute('data-state', 'off', { timeout: 15_000 });
    await expect(secs.last()).toHaveAttribute('data-state', 'off');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built', { timeout: 30_000 });
    await expect(node(page, 'stories')).toHaveAttribute('data-state', /firing|planned/, { timeout: 30_000 });
    const mid = await seen();
    expect(mid.most).toBe(1);   // one at a time while the pages are written (the wave when the site runs lights them together)
    expect(mid.back).toEqual([]);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'done', { timeout: 120_000 });
    for (const id of ['home', 'stories', 'about', 'enquire']) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(thread(page).getByText('It’s running. Try it, then tell me what to change.')).toBeVisible();
    await expect(page.locator('.s-build-open')).toHaveText('Open the site');
    await expect(page.locator('.s-build-counts')).toContainText('4 pages');
    expect((await seen()).back).toEqual([]);
    expect(params(page)).toEqual({});   // the first build ends where it was watched: Build, with Open the site
    await page.locator('.s-build-open').click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    await expect(frame(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a build held half way: the steps say where it is, the pages made are solid, the rest dashed', async ({ page, request }) => {
    await scenario(request, LUMEN, 'BUILDING', { at: 17.5 });   // two pages are checked, one is being written, one is not begun
    await open(page, LUMEN);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(page.locator('.s-build-counts')).toContainText('2 of 4 pages');   // the run has been told
    const states = await page.locator('.s-fm-node').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state));
    expect(states.filter((s) => s === 'built')).toHaveLength(2);
    expect(states.filter((s) => s === 'firing')).toHaveLength(1);
    expect(states.filter((s) => s === 'raw')).toHaveLength(1);
    await expect(page.locator('.s-build-counts')).toContainText('pages');
  });

  test('a build that fails: the page it couldn’t finish keeps the danger edge, and the ErrorCard says which', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'stories')).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built');
    const card = page.getByRole('group', { name: 'The build didn’t finish' });
    await expect(card).toContainText(`I couldn’t finish the Stories page: ${STUCK}.`);   // the fixer's reason, in the site's words
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Try again' })).toBeVisible();   // three tries, as an app's build
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    expect(errors).toEqual([]);
  });

  // The planner keys a page as it likes and keeps its address (here `pressKit` at /press-kit); the build's events name the page by
  // that address. Both streams are read from the start when the view opens, and the build's can arrive first.
  for (const status of ['LIVE', 'FAILED'] as const) {
    test(`${status}: a page keyed differently from its address is the page the build lights, though the build is read before the plan`, async ({ page, request }) => {
      test.setTimeout(45_000);
      const errors = consoleErrors(page);
      await scenario(request, LUMEN, status, { rekey: true });
      const jobs = (await (await request.get(`${MOCK}/projects/${LUMEN}/jobs`)).json()) as { id: string; kind: string }[];
      const plan = jobs.find((j) => j.kind === 'SPEC')!.id, build = jobs.find((j) => j.kind === 'BUILD')!.id;
      let buildRead = false, buildFirst = false;
      page.on('requestfinished', (r) => { if (r.url().includes(`/jobs/${build}/events`)) buildRead = true; });
      await page.route(new RegExp(`/jobs/${plan}/events`), async (r) => {
        await expect.poll(() => buildRead, { timeout: 10_000 }).toBe(true).catch(() => undefined);
        buildFirst = buildRead;
        await new Promise((done) => setTimeout(done, 400));
        await r.continue();
      });
      await page.goto(`/p/${LUMEN}?view=build`);
      await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible({ timeout: 15_000 });
      await expect(node(page, 'pressKit')).toBeVisible();
      expect(buildFirst, 'the build was read first').toBe(true);
      await expect(page.locator('.s-fm-node')).toHaveCount(4);
      await expect(node(page, 'stories')).toHaveCount(0);   // no page that is only its address
      await expect(node(page, 'pressKit')).toHaveAttribute('data-state', status === 'LIVE' ? 'built' : 'failed');
      await expect(node(page, 'home')).toHaveAttribute('data-state', 'built');
      if (status === 'LIVE') {
        for (const id of ['home', 'pressKit', 'about', 'enquire']) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
        await expect(page.locator('.s-build-counts')).toContainText('4 pages');
      } else {
        await expect(page.getByRole('group', { name: 'The build didn’t finish' })).toContainText(`I couldn’t finish the Press kit page: ${STUCK}.`);
        await expect(node(page, 'about')).toHaveAttribute('data-state', 'raw');   // not begun
      }
      expect(errors).toEqual([]);
    });
  }

  test('Fix it for me goes on from the pages it had: one POST to continue, the card says it is fixing, then folds to "Fixed" once the site runs', async ({ page, request }) => {
    test.setTimeout(150_000);
    await scenario(request, LUMEN, 'FAILED');
    const sent = posts(page);
    await open(page, LUMEN);
    const card = page.getByRole('group', { name: 'The build didn’t finish' });
    await card.getByRole('button', { name: 'Fix it for me' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/continue$/.test(x.url))).toBe(true);
    await expect(card).toHaveAttribute('data-state', 'fixing');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built');   // kept: whole from the start
    await expect(thread(page).locator('ol[aria-label="Build steps"]')).toHaveCount(1);   // it goes on in the same turn, on the same steps
    await expect(card).toHaveAttribute('data-state', 'fixed', { timeout: 120_000 });
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'done');
    await expect(node(page, 'stories')).toHaveAttribute('data-state', 'built');
    await expect(card.locator('.k-err__line')).toContainText('Fixed · made the Stories page');
  });

  test('Try again builds it again from the start: one POST to retry, a new turn of steps', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, LUMEN, 'FAILED');
    const sent = posts(page);
    await open(page, LUMEN);
    await page.getByRole('group', { name: 'The build didn’t finish' }).getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/retry$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 15_000 });
    await expect(thread(page).locator('ol[aria-label="Build steps"]')).toHaveCount(2);
  });

  test('Stop on a build in progress: Carry on builds it again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, LUMEN, 'BUILDING', { at: 20 });
    const sent = posts(page);
    await open(page, LUMEN);
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/cancel$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'stopped');
    await expect(page.locator('.s-build-notice')).toContainText('Stopped.');
    await page.locator('.s-build-notice').getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/continue$/.test(x.url))).toBe(true);
  });
});

test.describe('the Site view', () => {
  test('the site in the device frame: its pages in the picker, the size control, Reload, Open in a new tab', async ({ page, request, context }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(live(page).getByRole('heading', { level: 1 })).toContainText('Buildings that hold the light');
    await expect(page.locator('.k-deviceframe__page-name')).toHaveText('Home');
    await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/');
    await page.getByRole('button', { name: /^Page:/ }).click();
    await expect(page.getByRole('menuitemradio')).toHaveText([/Home/, /Work/, /Studio/, /Contact/]);   // the plan's pages; no demo people on a website
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await page.getByRole('menuitemradio', { name: /Work/ }).click();
    await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/work', { timeout: 10_000 });
    await expect(input(page).locator('xpath=ancestor::div[contains(@class,"k-composer")]').locator('.k-chip__text')).toHaveText('Work');   // the page on screen goes with the next message
    await page.getByRole('button', { name: 'Phone' }).click();
    await expect(frame(page)).toHaveAttribute('data-device', 'phone');
    await page.getByRole('button', { name: 'Reload the preview' }).click();
    await expect(live(page).locator('main h1, main h2').first()).toBeVisible();   // /work, in a phone
    const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open in a new tab' }).click()]);
    expect(new URL(popup.url()).pathname).toMatch(/\/site-preview\/ateliertejo\/work$/);
    await popup.close();
    expect(errors).toEqual([]);
  });

  test('a change asked for lands on the site: the card applies, then it is live with Undo', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Make the home headline reveal word by word');
    await input(page).press('Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/changes`)).toBe(true);
    const card = thread(page).locator('.k-change').last();
    await expect(card).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(card).toHaveAttribute('data-state', 'applied', { timeout: 30_000 });
    await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(card).toContainText('Home');
    expect(errors).toEqual([]);
  });

  test('asleep: the card says so, Wake it asks, the site comes back', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'STOPPED');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    const card = page.locator('.k-deviceframe__sleep');
    await expect(card.locator('.k-deviceframe__sleep-title')).toHaveText('The preview is asleep');
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/preview/wake`)).toBe(true);
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
    await expect(live(page).getByRole('heading', { level: 1 })).toContainText('Buildings that hold the light');
    expect(errors).toEqual([]);
  });

  test('Wake failing: one plain sentence, the card stays, the words stay, and a second try wakes it', async ({ page, request }) => {
    await scenario(request, TEJO, 'STOPPED');
    await page.route(/\/preview\/wake$/, (r) => r.fulfill({ status: 500, json: { message: 'spawn ENOENT' } }));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Add a journal page');
    const card = page.locator('.k-deviceframe__sleep');
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect(toast(page, 'Studio couldn’t wake the preview.')).toBeVisible();
    await expect(page.getByText('spawn ENOENT')).toHaveCount(0);   // the API's words are for the logs
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    await expect(card.getByRole('button', { name: 'Wake it' })).not.toHaveAttribute('aria-busy', 'true');
    await expect(input(page)).toHaveValue('Add a journal page');
    await page.unroute(/\/preview\/wake$/);
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
  });

  test('sending while asleep wakes the site first, then asks for the change', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, TEJO, 'STOPPED');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Make the footer darker');
    await input(page).press('Enter');
    await expect.poll(() => sent.map((x) => x.url).filter((u) => /wake|changes$/.test(u)), { timeout: 10_000 }).toEqual([`/projects/${TEJO}/preview/wake`, `/projects/${TEJO}/changes`]);
  });

  test('Versions: the first build and the change, the change live', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE', { changes: true });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await page.getByRole('button', { name: 'Versions' }).click();
    const rows = page.locator('.k-versions[aria-label="Versions"] .k-versions__row');
    await expect(rows.locator('.k-versions__title')).toHaveText(['Darker footer, one-line address', 'First full build']);
    await expect(rows.first().locator('.k-versions__status')).toHaveText('Live');
    await page.keyboard.press('Escape');
  });

  test('a site that is not answering (its server is down) is asleep too: the card shows, nothing blank', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site-preview\/ateliertejo(\/.*)?$/, (r) => r.abort('connectionrefused'));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
  });
});

test.describe('the Inbox', () => {
  const trigger = (page: Page) => page.getByRole('button', { name: /^Inbox/ });
  const panel = (page: Page) => page.getByRole('dialog', { name: 'Inbox' });
  const bar = '.s-live-frame .k-deviceframe__bar';

  test('what visitors sent, newest first: the form over who sent it and when; a row opens to what was sent', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await expect(trigger(page)).toHaveAccessibleName('Inbox, 3 new');
    await trigger(page).click();
    await expect(panel(page)).toBeVisible();
    const rows = panel(page).locator('.s-inbox__row');
    await expect(rows).toHaveCount(3);
    await expect(rows.first().locator('.k-versions__title')).toHaveText('Start a project');
    await expect(rows.first().locator('.k-versions__when')).toContainText('Sofia Mendes · 14m ago');
    await expect(rows.first().locator('.k-versions__status')).toHaveText('New');
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page).locator('.s-inbox__fields').first()).toContainText('We bought a narrow 1890s building');
    await expect(panel(page)).toContainText('Kept here, for studio@ateliertejo.pt');
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toHaveAccessibleName('Inbox');   // read when it closes
    await page.reload();
    await expect(trigger(page)).toHaveAccessibleName('Inbox');   // and remembered
    expect(errors).toEqual([]);
  });

  for (const way of ['Esc', 'the button again', 'a click outside', 'a click in the site itself', 'tabbing out']) {
    test(`closed by ${way}: the messages are read`, async ({ page, request }) => {
      await scenario(request, TEJO, 'LIVE');
      await open(page, TEJO, '', bar);
      await expect(live(page).getByRole('heading', { level: 1 })).toBeVisible();
      await expect(trigger(page)).toHaveAccessibleName('Inbox, 3 new');
      if (way === 'tabbing out') { await trigger(page).focus(); await page.keyboard.press('Enter'); } else await trigger(page).click();
      await expect(panel(page)).toBeVisible();
      if (way === 'Esc') await page.keyboard.press('Escape');
      else if (way === 'the button again') await trigger(page).click();
      else if (way === 'a click outside') await thread(page).click({ position: { x: 8, y: 8 } });
      else if (way === 'a click in the site itself') await live(page).locator('body').click({ position: { x: 20, y: 300 } });   // an iframe's clicks never reach this page
      else for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');   // its three rows, then out
      await expect(panel(page)).toBeHidden();
      await expect(trigger(page)).toHaveAccessibleName('Inbox');
      await page.reload();
      await expect(trigger(page)).toHaveAccessibleName('Inbox');   // and remembered
    });
  }

  test('a message sent through the site’s form arrives, new', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    // what is read is what was on screen: closed before the list has loaded (a cold server, a slow read), nothing was seen and nothing is marked read, so the seeded messages stay new
    await expect(panel(page).locator('.s-inbox__row').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toHaveAccessibleName('Inbox');
    const r = await request.post(`${MOCK}/site-preview/${TEJO}/__forms/startProject`, { data: { name: 'Rui Nobre', email: 'rui@example.pt', projectType: 'Renovation', message: 'A kitchen, mostly.' } });
    expect(r.status()).toBe(201);
    // the Inbox reads every 5 seconds: the first read may have been before the message, the next is 5 s on
    await expect(trigger(page)).toHaveAccessibleName('Inbox, 1 new', { timeout: 10_000 });
    await trigger(page).click();
    await expect(panel(page).locator('.s-inbox__row').first().locator('.k-versions__when')).toContainText('Rui Nobre');
  });

  test('closed before the list has loaded: nothing was seen, so nothing is marked read', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, async (r) => { if (r.request().method() === 'GET') await new Promise((done) => setTimeout(done, 2500)); await r.fallback(); });
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('Loading messages');
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toHaveAccessibleName(/^Inbox, \d+ new$/, { timeout: 15_000 });   // the list came in after: what nobody saw is still new
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await trigger(page).click();
    await expect(panel(page).locator('.s-inbox__row').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toHaveAccessibleName('Inbox');   // opened with the list on screen: read
  });

  test('empty: one line', async ({ page, request }) => {
    await scenario(request, MARROW, 'LIVE');
    await open(page, MARROW, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('No messages yet');
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(0);
    await expect(trigger(page)).toHaveAccessibleName('Inbox');
  });

  test('a failed load says so, once, and Try again reads it again', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 500, json: { message: 'EACCES' } }));
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('The inbox didn’t load.');
    await expect(panel(page)).not.toContainText('EACCES');
    await page.unroute(/\/site\/outbox$/);
    await panel(page).getByRole('button', { name: 'Try again' }).click();
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    expect(own(errors)).toEqual([]);
  });

  test('a malformed answer is the same one sentence, and never a crash', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 200, json: [{ id: 1, form: null }] }));
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('The inbox didn’t load.');
    await expect(live(page).getByRole('heading', { level: 1 })).toBeVisible();   // the site itself is untouched
    expect(own(errors)).toEqual([]);
  });

  test('a list that is on screen stays when a later read fails, with a note and Try again', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 500, json: {} }));   // the next poll fails
    await expect(panel(page).locator('.k-notice')).toContainText('The list may be out of date.', { timeout: 15_000 });
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    await page.unroute(/\/site\/outbox$/);
    await panel(page).getByRole('button', { name: 'Try again' }).click();
    await expect(panel(page).locator('.k-notice')).toHaveCount(0);
  });

  test('a long message wraps and scrolls inside its row; nothing leaves the panel or the window', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const long = `${'A long, long note about a kitchen. '.repeat(120)}https://example.com/${'a-very-long-address-without-spaces'.repeat(8)}`;
    const r = await request.post(`${MOCK}/site-preview/${TEJO}/__forms/startProject`, { data: { name: 'Rui Nobre With A Very Long Name That Goes On And On', email: 'rui@example.pt', projectType: 'Renovation', message: long } });
    expect(r.status()).toBe(201);
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    const row = panel(page).locator('.s-inbox__row').first();
    await expect(row.locator('.k-versions__when')).toContainText('Rui Nobre With');
    await row.click();
    const fields = panel(page).locator('.s-inbox__fields').first();
    await expect(fields).toBeVisible();
    const m = await page.evaluate(() => {
      const f = document.querySelector<HTMLElement>('.s-inbox__item[data-open] .s-inbox__fields')!, p = document.querySelector<HTMLElement>('.s-inbox .k-versions')!.getBoundingClientRect();
      return { scrolls: f.scrollHeight > f.clientHeight + 1, wide: [...f.querySelectorAll('dd')].some((d) => d.scrollWidth > d.clientWidth + 1), inside: p.left >= 0 && p.right <= innerWidth && p.bottom <= innerHeight, height: f.clientHeight };
    });
    expect(m).toMatchObject({ scrolls: true, wide: false, inside: true });
    expect(m.height).toBeLessThanOrEqual(320);
    // the title and the sender are cut with a tooltip, not wrapped
    expect(await row.locator('.k-versions__when').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(row.locator('.k-versions__when')).toHaveAttribute('data-trunc');
  });

  test('from the keyboard: Enter opens it with no motion on its first row, Esc closes it and gives focus back', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-instant', '');
    await expect(panel(page).locator('.s-inbox__row').first()).toBeFocused();
    await page.keyboard.press('Enter');   // a row opens
    await expect(panel(page).locator('.s-inbox__row').first()).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(panel(page).locator('.s-inbox__fields').first()).toBeFocused();   // a long message scrolls from the keyboard
    await page.keyboard.press('Tab');
    await expect(panel(page).locator('.s-inbox__row').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
  });
});

test.describe('the Inbox opened before its list is there', () => {
  test('from the keyboard: focus waits on the button, then goes to the first row when the rows arrive', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, async (r) => { await new Promise((done) => setTimeout(done, 2000)); await r.continue(); });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const trigger = page.getByRole('button', { name: /^Inbox/ }), panel = page.getByRole('dialog', { name: 'Inbox' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.s-inbox__row')).toHaveCount(0);   // nothing to land on yet
    await expect(trigger).toBeFocused();
    await expect(panel.locator('.s-inbox__row').first()).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
});

test.describe('"Add images" in the composer', () => {
  // a 1×1 PNG
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const file = (name: string, type = 'image/png', buffer: Buffer = PNG) => ({ name, mimeType: type, buffer });
  const picker = (page: Page) => page.locator('.k-composer input[type="file"]');
  const chips = (page: Page) => page.locator('.k-composer .k-chip[data-state]');
  const ASSETS = /\/assets$/;
  const assets = async (request: APIRequestContext, slug = TEJO) => ((await (await request.get(`${MOCK}/projects/${slug}/site`)).json()) as { assets: { key: string; label: string }[] }).assets;

  // The ruling: where the person talks about the site. The Brief's composer offers it too (live.html and asleep.html have it on the
  // Site; the Brief answers the interview), which interview-v2.html does not draw: a deviation, for a website's pictures and logo.
  const WHERE: [string, string, string, string, boolean][] = [
    // slug, status, what the view shows, what the composer is for, offered
    [NORTH, 'DRAFTING', '.s-brief-doc', 'Brief, answering the interview', true],
    [MARROW, 'DRAFTING', '.s-brief-doc', 'Brief, ready to build', true],
    [MARROW, 'SPEC_READY', '.s-build-map .s-fm-board', 'Plan, changing the plan', false],
    [LUMEN, 'BUILDING', '.s-build-map .s-fm-board', 'Build, words wait for it', false],
    [LUMEN, 'FAILED', '.s-build-map .s-fm-board', 'Build that needs help', false],
    [TEJO, 'LIVE', '.s-live-frame .k-deviceframe__bar', 'Site, asking for a change', true],
    [TEJO, 'STOPPED', '.s-live-frame .k-deviceframe__bar', 'Site, asleep (sending wakes it)', true],
    // an app's: only where they ask for a change to the running app (live.html and asleep.html), not on the Brief, the Plan or the Build
    ['harbour', 'LIVE', '.s-live-frame .k-deviceframe__bar', 'an app’s App view, asking for a change', true],
    ['harbour', 'STOPPED', '.s-live-frame .k-deviceframe__bar', 'an app’s App view, asleep (sending wakes it)', true],
    ['harbour', 'DRAFTING', '.s-brief-canvas', 'an app’s Brief', false],   // an app's Brief view is its film (the brief a drawer over it)
    ['harbour', 'SPEC_READY', '.s-build-map .s-bc .react-flow__viewport', 'an app’s Plan', false],   // an app's Build view is its canvas
    ['harbour', 'BUILDING', '.s-build-map .s-bc .react-flow__viewport', 'an app’s Build', false],
  ];
  for (const [slug, status, ready, what, offered] of WHERE) {
    test(`${what}: “Add images” is ${offered ? 'there' : 'not there'}`, async ({ page, request }) => {
      await scenario(request, slug, status);
      await page.goto(`/p/${slug}`);
      await expect(page.locator(ready).first()).toBeVisible();
      await expect(page.locator('.k-composer')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(offered ? 1 : 0);
      await expect(picker(page)).toHaveCount(offered ? 1 : 0);
    });
  }

  // Item 3: one store and one set of routes for a project's images, a website's and an app's alike (`/projects/:slug/assets*`)
  test('the project’s image routes upload, list, serve and remove a website’s image; the old /site/assets routes are gone', async ({ request }) => {
    await scenario(request, TEJO, 'LIVE');
    const url = `${MOCK}/projects/${TEJO}/assets`;
    const list = async () => (await (await request.get(url)).json()) as { key: string; label: string; url: string }[];
    const before = (await list()).length;
    const up = await request.post(url, { multipart: { file: { name: 'rooftop-view.png', mimeType: 'image/png', buffer: PNG }, kind: 'photo' } });
    expect(up.status()).toBe(201);
    const made = (await up.json()) as { key: string; label: string; url: string };
    expect(made.label).toBe('rooftop view');
    expect(made.url).toBe(`${MOCK}/projects/${TEJO}/assets/${made.key}`);
    expect((await list()).map((a) => a.key)).toContain(made.key);
    expect((await list()).length).toBe(before + 1);
    expect((await assets(request)).map((a) => a.key)).toContain(made.key);   // the site's own view carries it too
    const bytes = await request.get(made.url);
    expect([bytes.status(), bytes.headers()['content-type']]).toEqual([200, 'image/png']);
    // served as the API serves it: sandboxed, and taken for what its bytes say
    expect(bytes.headers()['content-security-policy']).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(bytes.headers()['x-content-type-options']).toBe('nosniff');
    expect(bytes.headers()['cache-control']).toBe('private, no-cache');
    expect((await request.delete(made.url)).status()).toBe(200);
    expect((await list()).map((a) => a.key)).not.toContain(made.key);
    expect((await request.get(made.url)).status()).toBe(404);
    for (const old of [`${MOCK}/projects/${TEJO}/site/assets`, `${MOCK}/projects/${TEJO}/site/assets/photo1`]) expect((await request.get(old)).status()).toBe(404);
  });

  test('an image the plan or the look shows is a 409 in the API’s own sentence, and stays', async ({ request }) => {
    await scenario(request, TEJO, 'LIVE');
    const site = (await (await request.get(`${MOCK}/projects/${TEJO}/site`)).json()) as { plan: { pages: { title: string; sections: { media: string[] }[] }[] }; assets: { key: string }[] };
    const home = site.plan.pages.find((p) => p.sections.some((x) => x.media.includes('asset:photo1')))!;
    const used = await request.delete(`${MOCK}/projects/${TEJO}/assets/photo1`);
    expect(used.status()).toBe(409);
    expect(((await used.json()) as { message: string }).message).toBe(`That image is used on ${home.title}. Ask for it to be replaced first.`);
    const logo = await request.delete(`${MOCK}/projects/${TEJO}/assets/logo`);
    expect(logo.status()).toBe(409);
    expect(((await logo.json()) as { message: string }).message).toBe('That image is the site’s logo. Ask for another look or upload a new logo first.');
    expect((await assets(request)).map((a) => a.key)).toEqual(expect.arrayContaining(['photo1', 'logo']));
  });

  test('an image added on the Brief is in the site’s images before the plan is made', async ({ page, request }) => {
    await scenario(request, NORTH, 'DRAFTING');
    await open(page, NORTH, '', '.s-brief-doc');
    const before = (await assets(request, NORTH)).length;
    await picker(page).setInputFiles(file('degree-show.jpg', 'image/jpeg'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await assets(request, NORTH)).map((a) => a.label)).toContain('degree show');
    expect((await assets(request, NORTH)).length).toBe(before + 1);
  });

  test('an image is added at once, shown as a chip, goes with the next message and then belongs to the site', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const before = (await assets(request)).length;
    await picker(page).setInputFiles(file('clinic-front.jpg', 'image/jpeg'));
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('clinic-front.jpg');
    expect(sent.filter((x) => x.method === 'POST' && x.url === `/projects/${TEJO}/assets`)).toHaveLength(1);
    expect((await assets(request)).map((a) => a.label)).toContain('clinic front');
    await input(page).fill('Put this photo above the studio’s story');
    await input(page).press('Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/changes`)).toBe(true);
    await expect(chips(page)).toHaveCount(0);   // it went with the message
    expect((await assets(request)).length).toBe(before + 1);   // and stays in the site's images
    expect(errors).toEqual([]);
  });

  test('a removed image: the chip goes, and the upload with it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const before = (await assets(request)).length;
    await picker(page).setInputFiles(file('studio-desk.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await assets(request)).length).toBe(before + 1);
    await page.getByRole('button', { name: 'Remove studio-desk.png' }).click();
    await expect(chips(page)).toHaveCount(0);
    expect(sent.some((x) => x.method === 'DELETE' && /\/assets\/[a-z0-9-]+$/.test(x.url))).toBe(true);
    expect((await assets(request)).length).toBe(before);
  });

  test('too big: never sent, one sentence, nothing else is lost', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Use the big one');
    await picker(page).setInputFiles([file('ok.png'), file('big.png', 'image/png', Buffer.alloc(9 * 1024 * 1024))]);
    await expect(toast(page, 'big.png is over 8 MB.')).toBeVisible();
    await expect(chips(page)).toHaveCount(1);   // the other one went on
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('ok.png');
    await expect(input(page)).toHaveValue('Use the big one');
    expect(sent.filter((x) => x.url.endsWith('/assets'))).toHaveLength(1);
  });

  test('the wrong kind of file: never sent, one sentence', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('notes.txt', 'text/plain', Buffer.from('hello')));
    await expect(toast(page, 'notes.txt isn’t a PNG, JPG, WebP, AVIF or SVG image.')).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    expect(sent.filter((x) => x.url.endsWith('/assets'))).toHaveLength(0);
  });

  test('the server answers 500: the chip says it failed, the words stay, and Try again sends it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'EIO: write failed' } }) : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Put it first');
    await picker(page).setInputFiles(file('first.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio couldn’t save that image. Try again.')).toBeVisible();
    await expect(page.getByText('EIO')).toHaveCount(0);
    await expect(input(page)).toHaveValue('Put it first');
    const n = (await assets(request)).length;
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try first.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await assets(request)).length).toBe(n + 1);
    expect(own(errors)).toEqual([]);
  });

  test('offline: the chip keeps the file and says why; back online, Try again sends it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.abort('connectionfailed') : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('A new photo for the studio page');
    await picker(page).setInputFiles(file('offline.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio’s server isn’t answering. Try again when it is back.')).toBeVisible();
    await expect(input(page)).toHaveValue('A new photo for the studio page');
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try offline.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
  });

  test('the API refuses it in its own words (400): its sentence is shown as a plain one, the chip can be removed', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'A site can hold 60 images; remove one first' } }) : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('one-too-many.png'));
    await expect(toast(page, 'A site holds 60 images: remove one first.')).toBeVisible();
    await page.getByRole('button', { name: 'Remove one-too-many.png' }).click();
    await expect(chips(page)).toHaveCount(0);
  });

  test('a refusal in words Studio does not know is its own plain sentence: never the framework’s', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'Unexpected field "file" (MulterError: LIMIT_UNEXPECTED_FILE)' } }) : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('odd.png'));
    await expect(toast(page, 'odd.png can’t be used.')).toBeVisible();
    await expect(page.getByText(/Multer|Unexpected field/)).toHaveCount(0);
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
  });

  test('a removal that fails leaves the chip: nothing is lost', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('keeps.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await page.route(/\/assets\/[a-z0-9-]+$/, (r) => (r.request().method() === 'DELETE' ? r.fulfill({ status: 409, json: { message: 'That image is used on Home. Ask for it to be replaced first.' } }) : r.continue()));
    await page.getByRole('button', { name: 'Remove keeps.png' }).click();
    await expect(toast(page, 'That image is used on Home. Ask for it to be replaced first.')).toBeVisible();   // the API's own sentence, as it wrote it
    await expect(chips(page)).toHaveCount(1);
  });

  test('words sent while an image is still being added show at once, and go after it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const order: string[] = [];
    const words = 'Use this photo on the home page', said = thread(page).locator('.k-msg--you', { hasText: words });
    page.on('request', (r) => { if (r.method() === 'POST' && /\/(assets|changes)$/.test(r.url())) order.push(r.url().split('/').pop()!); });
    await page.route(ASSETS, async (r) => { if (r.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1500)); await r.continue(); });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('slow.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'uploading');
    await input(page).fill(words);
    await input(page).press('Enter');
    await expect(said).toHaveCount(1);   // in the thread now, not gone for as long as the upload takes
    await expect(input(page)).toHaveValue('');
    expect(order).toEqual(['assets']);   // nothing asked for yet
    await expect.poll(() => order, { timeout: 15_000 }).toEqual(['assets', 'changes']);
    await expect(said).toHaveCount(1);   // the same words, now as the change's own
  });

  test('words sent while an image is being added, and it fails: the words come back with the failed chip; nothing goes without it', async ({ page, request }) => {
    test.setTimeout(30_000);
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    const order: string[] = [];
    const words = 'Use this photo on the home page', said = thread(page).locator('.k-msg--you', { hasText: words });
    page.on('request', (r) => { if (r.method() === 'POST' && /\/(assets|changes)$/.test(r.url())) order.push(r.url().split('/').pop()!); });
    let fail!: () => void;
    const failing = new Promise<void>((done) => { fail = done; });
    await page.route(ASSETS, async (r) => {
      if (r.request().method() !== 'POST') { await r.continue(); return; }
      await failing;
      await r.fulfill({ status: 500, json: { message: 'EIO: write failed' } });
    });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('doomed.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'uploading');
    await input(page).fill(words);
    await input(page).press('Enter');
    await expect(said).toHaveCount(1);
    await expect(input(page)).toHaveValue('');
    fail();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio couldn’t save that image. Try again.')).toBeVisible();
    await expect(said).toHaveCount(0);   // no longer shown as said
    await expect(input(page)).toHaveValue(words);   // handed back, to send again
    expect(order).toEqual(['assets']);   // never sent without the image
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try doomed.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await input(page).press('Enter');
    await expect.poll(() => order, { timeout: 15_000 }).toEqual(['assets', 'assets', 'changes']);
    await expect(said).toHaveCount(1);
    expect(own(errors)).toEqual([]);
  });

  test('leaving while words wait for an image asks first; once it is added, it does not', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, async (r) => { if (r.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1500)); await r.continue(); });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const asks = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    expect(await asks()).toBe(false);
    await picker(page).setInputFiles(file('slow.png'));
    await input(page).fill('Use this photo on the home page');
    await input(page).press('Enter');
    await expect(thread(page).locator('.k-msg--you', { hasText: 'Use this photo' })).toHaveCount(1);
    expect(await asks()).toBe(true);
    await expect.poll(asks, { timeout: 15_000 }).toBe(false);
  });

  test('from the keyboard: Tab reaches "Add images", Enter opens the file chooser', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const chooser = page.waitForEvent('filechooser');   // listening from the start: the keys are faster than the page's side of it
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).focus();
    await page.keyboard.press('Tab');
    if (await page.getByRole('button', { name: 'Add images' }).evaluate((el) => el !== document.activeElement)) await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add images' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await chooser).isMultiple()).toBe(true);
  });
});

test.describe('long text and many pages', () => {
  test('a long page name and a long form name are cut with a tooltip in the brief, the map and the sentences', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const longTitle = 'Wholesale accounts, trade pricing and delivery terms for independent cafés and restaurants across the south west';
    const brief = (await (await request.get(`${MOCK}/projects/${MARROW}/brief`)).json()) as { data: { pages: { title: string }[] } };
    expect((await request.patch(`${MOCK}/projects/${MARROW}/brief`, { data: { patches: [{ path: 'pages.2.title', value: longTitle }] } })).ok()).toBe(true);
    expect(brief.data.pages[2].title).toBe('Wholesale');
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveText(longTitle);
    expect(await node(page, 'wholesale').locator('.s-fm-node__name').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveAttribute('data-trunc', '');
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-fm-node')].every((n) => n.scrollWidth <= n.clientWidth + 1))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  });
});

test.describe('many pages', () => {
  test('a site of eleven pages: the map pans instead of squeezing, every page keeps its box, the sentences stay in order', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING');
    const patches = Array.from({ length: 7 }, (_, i) => ({ path: 'pages.-', value: { key: `extra${i + 1}`, title: `Page number ${i + 1}`, path: `/extra-${i + 1}`, purpose: `The ${i + 1}th extra page`, sections: ['Words'] } }));
    expect((await request.patch(`${MOCK}/projects/${MARROW}/brief`, { data: { patches } })).ok()).toBe(true);
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(page.locator('.s-fm-node')).toHaveCount(11);
    const boxes = await page.locator('.s-fm-node').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    expect(boxes.every((b) => b.w >= 100)).toBe(true);   // never squeezed below a readable node
    const row = boxes.slice(1).map((b) => b.x);
    expect(row).toEqual([...row].sort((a, b) => a - b));   // the pages stay in the brief's order, left to right
    expect(await page.locator('.s-fm').evaluate((el) => el.hasAttribute('data-pan'))).toBe(true);   // the map pans
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await expect(page.locator('.s-brief-doc .k-briefpiece[data-line^="page-"]')).toHaveCount(11);
    expect(errors).toEqual([]);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= 390);

  test('every view of a website fits, and the tabs switch between the conversation and the panel', async ({ page, request }) => {
    const errors = consoleErrors(page);
    for (const [slug, status, panel] of [[NORTH, 'DRAFTING', '.s-brief-panel'], [MARROW, 'SPEC_READY', '.s-build-map .s-fm-board'], [LUMEN, 'FAILED', '.s-build-map .s-fm-board'], [TEJO, 'LIVE', '.s-live-frame']] as const) {
      await scenario(request, slug, status);
      await page.goto(`/p/${slug}`);
      const tabs = page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item');
      await expect(tabs).toHaveCount(2);
      await tabs.last().click();   // the panel (a drafting or a failed project opens on the conversation)
      await expect(page.locator(panel).first()).toBeVisible();
      expect(await fits(page)).toBe(true);
      await tabs.first().click();   // the conversation
      await expect(page.locator('.s-convo')).toBeVisible();
      await expect(page.locator(panel).first()).toBeHidden();
      expect(await fits(page)).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test('the preview bar, the Inbox and the composer’s chips fit', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.goto(`/p/${TEJO}`);
    await expect(page.locator('.s-live-frame .k-deviceframe__bar')).toBeVisible();
    await page.getByRole('button', { name: /^Inbox/ }).click();
    const box = (await page.getByRole('dialog', { name: 'Inbox' }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await fits(page)).toBe(true);
    await page.keyboard.press('Escape');
    await page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item').first().click();
    await page.locator('.k-composer input[type="file"]').setInputFiles({ name: 'a-photograph-with-a-very-long-file-name-that-keeps-going-and-going.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await expect(page.locator('.k-composer .k-chip[data-state]')).toHaveCount(1);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-composer, .k-composer__chips, .k-chip[data-state]')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  });
});

test.describe('keyboard only', () => {
  test('⌘↵ approves the brief (it is built in one run), and an old plan that waits, from the composer', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, MARROW, 'DRAFTING');
    const sent = posts(page);
    await open(page, MARROW, '', '.s-brief-doc');
    await input(page).focus();
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/brief/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toBeVisible();
    await input(page).focus();
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/spec/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
  });

  test('the map’s pages and forms are buttons a keyboard reaches, and they light what they hold', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');   // the plan has been drawn
    await rec(page, 'newsletter').focus();
    await expect(node(page, 'home')).toHaveClass(/is-lit/);   // the newsletter form is in the home page's last section
    await expect(node(page, 'wholesale')).not.toHaveClass(/is-lit/);
    await node(page, 'visit').focus();
    await expect(node(page, 'visit')).toHaveClass(/is-lit/);
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-lit', '');
  });

  test('the view and the panel are reachable in order: Tab from the top bar to the panel', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await viewBtn(page, 'Build').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('option', { name: 'Open the site' })).toBeVisible();
    await page.keyboard.type('Open the site');
    await page.keyboard.press('Enter');
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
  });
});

test.describe('screenshots', () => {
  /** Nothing in the map's pieces or the thread runs past its edge. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-fm-node, .s-fm-rec, .s-thread .k-approval, .s-thread .k-steps, .k-topbar, .s-build-head')].every((el) => el.scrollWidth <= el.clientWidth + 1));
  const plan = async (page: Page, request: APIRequestContext) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await settled(page);
  };

  test('plan', async ({ page, request, artifact }) => {
    await plan(page, request);
    await shot(page, 'site-plan');
    await artifact('site-plan');
    expect(await fits(page)).toBe(true);
  });

  test('plan, with its line', async ({ page, request, artifact }) => {
    await plan(page, request);
    await expect(thread(page).getByText(MARROW_SAY, { exact: true })).toBeVisible();
    await shot(page, 'site-plan-say-1440-dark');
    await artifact('site-plan', { as: 'site-plan-say-1440-dark' });
    expect(await fits(page)).toBe(true);
  });

  for (const [w, h] of [[1280, 800], [1100, 760]]) {
    test(`plan at ${w}`, async ({ page, request, artifact }) => {
      await page.setViewportSize({ width: w, height: h });
      await plan(page, request);
      await shot(page, `site-plan-${w}`);
      await artifact('site-plan', { as: `site-plan-${w}` });
      expect(await fits(page)).toBe(true);
    });
  }

  test('plan, light', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await plan(page, request);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await shot(page, 'site-plan-light');
    await artifact('site-plan', { theme: 'light', as: 'site-plan-light' });
    expect(await fits(page)).toBe(true);
  });

  test('plan, Technical', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await plan(page, request);
    await shot(page, 'site-plan-technical');
    await artifact('site-plan', { view: 'technical', as: 'site-plan-technical' });
    expect(await fits(page)).toBe(true);
  });

  test('brief', async ({ page, request, artifact }) => {
    await scenario(request, NORTH, 'DRAFTING');
    await open(page, NORTH, '', '.s-brief-doc');
    await expect(page.locator('.k-ask__q')).toBeVisible();
    await expect(node(page, 'home')).toBeVisible();
    await settled(page);
    await shot(page, 'site-brief');
    await artifact('interview-v3');
    expect(await fits(page)).toBe(true);
  });

  test('build', async ({ page, request, artifact }) => {
    await scenario(request, LUMEN, 'BUILDING', { at: 17.5 });
    await open(page, LUMEN);
    await expect(thread(page).locator('.s-build-steps > ol.k-steps > .k-step')).toHaveCount(4);   // header and footer, the code, every page, the start
    await expect(thread(page).locator('.s-build-steps .s-pages__m')).toHaveCount(4);   // the four pages, one step
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(1);
    await shot(page, 'site-build');
    await artifact('building', { query: 'at=0.4', as: 'site-build' });
    expect(await fits(page)).toBe(true);
  });

  test('build that needs help', async ({ page, request, artifact }) => {
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.getByRole('group', { name: 'The build didn’t finish' })).toBeVisible();
    await settled(page);
    await shot(page, 'site-build-failed');
    await artifact('needs-help', { as: 'site-build-failed' });
    expect(await fits(page)).toBe(true);
  });

  test('site, live', async ({ page, request, artifact }) => {
    await scenario(request, TEJO, 'LIVE', { changes: true });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(live(page).getByRole('heading', { level: 1 })).toBeVisible();
    await previewReady(page);
    await settled(page);
    await shot(page, 'site-live');
    await artifact('live', { as: 'site-live' });
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-deviceframe__bar, .s-thread .k-change, .k-topbar')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  });

  test('site, asleep', async ({ page, request, artifact }) => {
    await scenario(request, TEJO, 'STOPPED');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    await expect(page.locator('.k-deviceframe__sleep')).toBeVisible();
    await settled(page);   // opened asleep, nothing was asked of the site, so the card stands on a blank device
    await shot(page, 'site-asleep');
    await artifact('asleep', { as: 'site-asleep' });
  });
});

test.describe('Technical', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('studio.view', 'technical')); });

  test('Plan: routes in mono, the counts in routes, each step’s tool, the plan’s version in the card', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await expect(page.locator('.s-build-counts')).toHaveText('4 routes · 12 sections · 2 forms');
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveText('/wholesale');
    await expect(rec(page, 'wholesale').locator('.s-fm-rec__name')).toHaveText('wholesale');
    await expect(steps(page).first().locator('.k-step__detail')).toContainText('write_pages');
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('plan v1 · 4 pages · 12 sections · 2 forms');
    await expect(page.locator('.s-build-side__head, .s-build-side .s-plan-doc')).toHaveCount(0);   // a website's plan is the map: no spec to open, and so no Seg to show it
  });

  test('Build: the four checks and the log beside the map', async ({ page, request }) => {
    await scenario(request, LUMEN, 'LIVE');
    await open(page, LUMEN, '?view=build');
    const checks = page.locator('.k-checklist__item');
    await expect(checks).toHaveCount(4);
    await expect(checks.locator('.k-checklist__name .k-checklist__tech')).toHaveText(['Types', 'Production build', 'Pages', 'Forms']);
    for (const i of [0, 1, 2, 3]) await expect(checks.nth(i)).toHaveAttribute('data-state', 'passed');
    const log = page.locator('.k-log');
    await expect(log.locator('.k-log__line').filter({ hasText: 'types: ok' })).toHaveCount(1);
    await expect(log.locator('.k-log__line').filter({ hasText: 'Writing /stories' })).toHaveCount(1);
    await expect(log.locator('.k-log__phase')).not.toHaveCount(0);
    await expect(page.locator('.s-build-counts')).toContainText('4 routes');
  });

  test('Build that failed: the checks that did not pass say so, and the log has the error', async ({ page, request }) => {
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.locator('.k-checklist__item[data-state="waiting"]')).toHaveCount(4);   // it stopped before the checks
    await expect(page.locator('.k-log__line[data-level="error"]')).not.toHaveCount(0);
    await expect(page.locator('.k-err__raw')).toHaveAttribute('data-open', '');   // the details are open in Technical
  });
});

test.describe('answer previews on a website', () => {
  // the mock is one copy per server: leave Marrow & Grain as the other specs find it (the whole interview), not partway
  test.afterAll(async ({ request }) => { await scenario(request, MARROW, 'DRAFTING'); });
  const option = (page: Page, i: number) => page.locator('.s-thread .k-ask .k-tile').nth(i);   // "Decide for me" is the row under the tiles, not one of them
  const ghosts = (page: Page) => page.locator('.s-fm [data-state="ghost"]');

  for (const [w, h] of [[1440, 900], [1280, 800]] as const) test(`DRAFTING reads like an interview partway; pointing at an answer previews the pages it adds as dashed nodes on the tree, wholly in the map (${w}), leaving clears them, and picking makes them real`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING', { finished: false });
    const seed = (await (await request.get(`${MOCK}/projects/${MARROW}/messages`)).json()) as { id: string; text: string; label: string | null; about: string | null; suggestions: string[]; effects: unknown[][] | null }[];
    const last = seed.at(-1)!;
    expect(last).toMatchObject({ label: 'Which other pages?', about: 'page:home', suggestions: ['Wholesale and Visit', 'Wholesale only', 'Decide for me'] });
    expect(last.effects!.map((e) => e?.length)).toEqual([3, 2, 3]);
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(page.locator('.s-panel .k-briefpanel__meta[aria-live="polite"]')).toHaveText('About 5 more questions');
    await expect(page.locator('.s-fm [data-note]')).toHaveCount(3);   // the question being asked and the two the brief holds
    await expect(node(page, 'wholesale')).toHaveCount(0);
    await expect(node(page, 'visit')).toHaveCount(0);

    // what is real does not move: every screen and note keeps its box while the pages are previewed (the row is not centred again)
    const placed = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.s-fm [data-key]')].filter((e) => e.dataset.state !== 'ghost').map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.key!, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2)]; })));
    await page.waitForTimeout(1500);
    const before = await placed();
    expect(Object.keys(before)).toEqual(expect.arrayContaining(['node:home', 'node:coffees', 'note:q-open']));
    await option(page, 0).hover();   // Wholesale and Visit
    await expect(node(page, 'wholesale')).toHaveAttribute('data-state', 'ghost');
    await page.waitForTimeout(200);
    expect(await placed()).toEqual(before);
    // the new pages lie wholly in the visible map, on no piece, and the lines to them end on their tops
    const pane = (await page.locator('.s-fm').boundingBox())!;
    const inside = (b: { x: number; y: number; width: number; height: number }) => b.x >= pane.x && b.y >= pane.y && b.x + b.width <= pane.x + pane.width && b.y + b.height <= pane.y + pane.height;
    const pieces = Object.entries(before).map(([key, r]) => ({ key, x: (r as number[])[0], y: (r as number[])[1], width: (r as number[])[2], height: (r as number[])[3] }));
    for (const id of ['wholesale', 'visit']) {
      const b = (await node(page, id).boundingBox())!;
      expect(inside(b), `${id} lies in the map`).toBe(true);
      for (const p of pieces) expect(b.x < p.x + p.width && p.x < b.x + b.width && b.y < p.y + p.height && p.y < b.y + b.height, `${id} over ${p.key}`).toBe(false);
    }
    for (const line of await page.locator('.s-fm-edge[data-state="ghost"] .s-fm-line').all()) {   // and each line stays in the map
      const b = (await line.boundingBox())!;
      expect(b.x >= pane.x - 1 && b.x + b.width <= pane.x + pane.width + 1, 'a ghost line stays in the map').toBe(true);
    }
    // they sit on the grid the real pages do: one row centred under Home when it fits, else one to a row on the column of Coffees (its left edge)
    type R = { x: number; y: number; width: number; height: number };
    const [coffees, home, wholesale, visit] = await Promise.all(['coffees', 'home', 'wholesale', 'visit'].map(async (id) => (await node(page, id).boundingBox())! as R));
    const ghostsList = [wholesale, visit];
    const row = ghostsList.every((g) => g.y === ghostsList[0].y);
    if (row) expect(Math.abs((wholesale.x + visit.x + visit.width) / 2 - (home.x + home.width / 2)), 'the row is centred under Home').toBeLessThan(1);
    else for (const g of ghostsList) expect(g.x, 'a stacked page is on the column of Coffees').toBe(coffees.x);
    expect(row === (w >= 1440), 'one row where two pages fit side by side in the pane').toBe(true);
    for (const g of ghostsList) expect(g.width, 'the width of a real page').toBe(coffees.width);
    if (row) expect(visit.x - (wholesale.x + wholesale.width), 'the gap between real siblings in a row is kept').toBeGreaterThanOrEqual(16);
    // the air round them is no less than a real page keeps: the gap from Home to the first note hanging under it, read from the real map
    const at = (k: string) => { const r = before[k] as number[]; return { x: r[0], y: r[1], width: r[2], height: r[3] }; };
    const homeBox = at('node:home');
    const underHome = Object.keys(before).filter((k) => k.startsWith('note:')).map(at).filter((n) => n.y >= homeBox.y + homeBox.height && n.x < homeBox.x + homeBox.width && homeBox.x < n.x + n.width);
    const kept = Math.min(...underHome.map((n) => n.y - (homeBox.y + homeBox.height)));
    expect(kept, 'Home has notes under it').toBeGreaterThan(0);
    const others = [...pieces, ...ghostsList.map((g, i) => ({ key: `ghost ${i}`, ...g }))];
    for (const [i, g] of ghostsList.entries()) for (const p of others.filter((q) => q.key !== `ghost ${i}`)) {
      if (!(g.x < p.x + p.width && p.x < g.x + g.width)) continue;   // not above or below it
      const gap = g.y >= p.y + p.height ? g.y - (p.y + p.height) : p.y >= g.y + g.height ? p.y - (g.y + g.height) : -1;
      expect(gap, `ghost ${i} against ${p.key}`).toBeGreaterThanOrEqual(kept - 0.5);
    }
    // one dashed trunk from Home down the gutter beside Coffees, branching to each: nothing runs down beside Coffees on its other side, or through it
    const walked = await page.evaluate(() => [...document.querySelectorAll<SVGPathElement>('.s-fm-edge[data-state="ghost"] .s-fm-line')].map((p) => {
      const m = p.getScreenCTM()!, len = p.getTotalLength();
      return Array.from({ length: Math.ceil(len / 4) + 1 }, (_, k) => { const q = p.getPointAtLength(Math.min(len, k * 4)); return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f]; });
    }));
    expect(walked).toHaveLength(2);
    const beside = (q: number[], side: 'left' | 'right') => q[1] >= coffees.y && q[1] <= coffees.y + coffees.height && (side === 'left' ? q[0] < coffees.x : q[0] > coffees.x + coffees.width);
    for (const path of walked) {
      expect(path.some((q) => q[0] > coffees.x && q[0] < coffees.x + coffees.width && q[1] > coffees.y && q[1] < coffees.y + coffees.height), 'a line through Coffees').toBe(false);
      expect(path.some((q) => beside(q, 'right')), 'a line down the far side of Coffees').toBe(false);
      expect(path.some((q) => beside(q, 'left')), 'each line comes down the gutter beside Coffees').toBe(true);
    }
    await expect(page.locator('.s-brief-doc .s-brief-ghost')).toHaveCount(3);   // and the brief says what they write: the two pages and the form
    await expect(page.locator('.s-brief-doc .s-brief-ghost').first()).toHaveAttribute('aria-hidden', 'true');
    await shot(page, `brief-view-ghost-site-${w}-dark`);
    await expect(node(page, 'visit')).toHaveAttribute('data-state', 'ghost');
    await expect(page.locator('.s-fm-edge[data-state="ghost"]')).toHaveCount(2);   // a line from Home to each
    expect(await node(page, 'wholesale').evaluate((el) => getComputedStyle(el).borderStyle)).toBe('dashed');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');   // what is real stays real
    await option(page, 1).hover();   // Wholesale only
    await expect(node(page, 'wholesale')).toHaveAttribute('data-state', 'ghost');
    await expect(node(page, 'visit')).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(await placed()).toEqual(before);
    await page.locator('.s-thread .k-ask__q').hover();
    await expect(ghosts(page)).toHaveCount(0);
    await expect(node(page, 'wholesale')).toHaveCount(0);
    await expect(page.locator('.s-brief-doc .s-brief-ghost')).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(await placed()).toEqual(before);

    await option(page, 1).hover();
    const posted = page.waitForRequest((r) => r.method() === 'POST' && /\/messages$/.test(r.url()));
    await option(page, 1).click();
    expect((await posted).postDataJSON()).toEqual({ text: 'Wholesale only', pick: { message: last.id, option: 1 } });
    await expect(page.locator('.s-brief-doc .k-briefpiece[data-line="page-wholesale"]')).toContainText('Wholesale', { timeout: 6000 });   // the pick's effects are in the brief
    await expect(node(page, 'wholesale')).toHaveAttribute('data-state', 'planned', { timeout: 6000 });
    await expect(node(page, 'visit')).toHaveCount(0);
    await expect(ghosts(page)).toHaveCount(0);
    // applied once, and its effects are used up
    const brief = (await (await request.get(`${MOCK}/projects/${MARROW}/brief`)).json()) as { data: { pages: { key: string }[]; contact: { forms: unknown[] } } };
    expect(brief.data.pages.map((p) => p.key)).toEqual(['home', 'coffees', 'wholesale']);
    expect(brief.data.contact.forms).toHaveLength(1);
    const after = (await (await request.get(`${MOCK}/projects/${MARROW}/messages`)).json()) as { id: string; effects: unknown }[];
    expect(after.find((m) => m.id === last.id)!.effects).toBeNull();
    expect(errors).toEqual([]);
  });

  test('a website’s next question brings its previews after it: the stream says `question.effects`, and they are stored on the message', async ({ request }) => {
    await scenario(request, MARROW, 'DRAFTING', { finished: false });
    const seed = (await (await request.get(`${MOCK}/projects/${MARROW}/messages`)).json()) as { id: string }[];
    // a typed answer to the pages question: the stream is patches, the next question, then its previews
    const res = await request.post(`${MOCK}/projects/${MARROW}/messages`, { data: { text: 'Wholesale and a journal' } });
    const events = [...(await res.text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as { type: string; id?: string; effects?: unknown[] });
    const done = events.findIndex((e) => e.type === 'question.done'), fx = events.findIndex((e) => e.type === 'question.effects');
    expect(done).toBeGreaterThan(-1);
    expect(fx).toBeGreaterThan(done);   // after the question, not before
    expect(events[fx].id).toBe(events[done].id);
    expect(events[fx].id).not.toBe(seed.at(-1)!.id);
    const stored = (await (await request.get(`${MOCK}/projects/${MARROW}/messages`)).json()) as { id: string; effects: unknown }[];
    expect(stored.find((m) => m.id === events[fx].id)!.effects).toEqual(events[fx].effects);
  });
});
