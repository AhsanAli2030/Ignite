/**
 * The keyboard walk: every kit element in the gallery (specs/elements) driven by the keyboard alone, against the
 * keyboard map ELEMENTS.md gives it (the `keyboard` lines in src/app/views/widgets.ts). Each check presses real keys
 * in Chrome and reads the state that should follow: a radio checked, a tab selected, a value moved, a panel opened
 * or shut, the photo counter moved on. Whatever opens must take focus, and whatever closes must give it back.
 *
 * Every gallery page is also walked with Tab from top to bottom: each stop must show a focus indicator, be visible,
 * and not sit inside aria-hidden content.
 *
 *   bun test/app/elements.keyboard.ts [--only=calendar,map,walk] [--web=URL] [--api=URL]
 *
 * Needs the gallery running (`bun --cwd gen-projects/elements dev`: web :4400, API :4401). Leaves the data as it
 * was: the thread's send is intercepted, and the save heart is pressed twice. playwright-core comes from
 * EDGE_PLAYWRIGHT.
 */
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:4400';
const API = `${flag('api') ?? 'http://localhost:4401'}/apis/v1`;
const ONLY = flag('only')?.split(',');
const MEMBER = { email: 'ava@elements.dev', password: 'member1234' };
const STUDIO = { email: 'studio@elements.dev', password: 'studio1234' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
type Who = typeof MEMBER | undefined;
interface Check {
  el: string;
  as?: Who;
  run(p: Page, note: (s: string) => void): Promise<void>;
}

class Miss extends Error {}
const must = (ok: unknown, what: string) => {
  if (!ok) throw new Miss(what);
};
/** Waits (up to 3s) for a re-render to land. */
async function until(p: Page, fn: () => Promise<unknown>, what: string, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn().catch(() => false)) return;
    if (Date.now() > end) throw new Miss(what);
    await p.waitForTimeout(50);
  }
}
const attr = (l: Page, name: string) => l.getAttribute(name, { timeout: 3000 }) as Promise<string | null>;
const focused = (l: Page) => l.evaluate((el: Element) => el === document.activeElement) as Promise<boolean>;
const focusIn = (p: Page, sel: string) => p.evaluate((s: string) => !!document.activeElement?.closest(s), sel) as Promise<boolean>;
const dropped = (p: Page) => p.evaluate(() => !document.activeElement || document.activeElement === document.body) as Promise<boolean>;
const day = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const month = (d: string, n: number) => {
  const [y, m, dd] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10);
};

async function open(p: Page, path: string) {
  await p.goto(`${WEB}${path}`, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => undefined);
  await p.waitForTimeout(400);
}

let PLACE = 'ridge-cabin';
let THREAD = '';

const CHECKS: Check[] = [
  {
    el: 'imageCompare',
    async run(p) {
      await open(p, '/sections');
      const range = p.locator('[data-el="imageCompare"] input[type="range"]').first();
      await range.scrollIntoViewIfNeeded();
      await range.focus();
      const at = async () => Number(await range.inputValue());
      const before = await at();
      await p.keyboard.press('ArrowRight');
      await until(p, async () => (await at()) > before, 'ArrowRight moves the divide');
      await p.keyboard.press('Home');
      await until(p, async () => (await at()) === 0, 'Home goes to the start');
      await p.keyboard.press('End');
      await until(p, async () => (await at()) === 100, 'End goes to the end');
    },
  },
  {
    el: 'figures',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/design');
      const link = p.locator('a[data-el="figures"][data-part="item"]').first();
      await link.focus();
      must(await focused(link), 'a figure that links can be reached');
      await p.keyboard.press('Enter');
      await until(p, async () => p.url().includes('/studio/charts'), 'Enter opens it', 15_000);
    },
  },
  {
    el: 'rating',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      const group = p.locator('[data-el="rating"] [role="radiogroup"]').first();
      const radios = group.locator('[role="radio"]');
      must((await radios.count()) === 5, 'five radios');
      await group.locator('[role="radio"][tabindex="0"]').focus();
      const picks = async (key: string, n: number) => {
        await p.keyboard.press(key);
        await until(p, async () => (await attr(radios.nth(n - 1), 'aria-checked')) === 'true' && (await focused(radios.nth(n - 1))), `${key} picks and focuses star ${n}`);
      };
      await picks('End', 5);
      await picks('Home', 1);
      await picks('ArrowRight', 2);
      await picks('ArrowUp', 3);
      await picks('ArrowLeft', 2);
    },
  },
  {
    el: 'tabs',
    async run(p) {
      await open(p, '/navigation');
      for (const which of [0, 1]) {
        const list = p.locator('[role="tablist"][data-el="tabs"]').nth(which);
        const tabs = list.locator('[role="tab"]');
        const n = await tabs.count();
        must(n >= 2, 'two or more tabs');
        await list.locator('[role="tab"][aria-selected="true"]').focus();
        const sel = async (key: string, i: number) => {
          await p.keyboard.press(key);
          await until(p, async () => (await attr(tabs.nth(i), 'aria-selected')) === 'true' && (await focused(tabs.nth(i))), `${key} selects and focuses tab ${i + 1} (set ${which + 1})`);
        };
        await sel('Home', 0);
        await sel('ArrowRight', 1);
        await sel('End', n - 1);
        await sel('Home', 0);
        await sel('ArrowLeft', n - 1);
        const panel = await attr(tabs.nth(n - 1), 'aria-controls');
        await until(p, () => p.locator(`[id="${panel}"]`).isVisible(), 'the selected tab shows its panel');
      }
      await until(p, async () => new URL(p.url()).searchParams.has('tab'), 'the second set keeps its tab in the URL');
    },
  },
  {
    el: 'dialog',
    async run(p) {
      await open(p, '/navigation');
      const triggers = p.locator('[data-el="dialog"][data-part="trigger"]');
      const n = await triggers.count();
      must(n >= 4, 'four dialogs');
      for (let i = 0; i < n; i++) {
        const tr = triggers.nth(i);
        const name = (await tr.innerText()).trim();
        await tr.focus();
        await p.keyboard.press('Enter');
        await until(p, () => p.locator('[role="dialog"]').first().isVisible(), `Enter opens "${name}"`);
        await until(p, () => focusIn(p, '[role="dialog"]'), `"${name}" takes focus`);
        for (let k = 0; k < 6; k++) {
          await p.keyboard.press(k % 3 === 2 ? 'Shift+Tab' : 'Tab');
          must(await focusIn(p, '[role="dialog"]'), `Tab stays inside "${name}"`);
        }
        await p.keyboard.press('Escape');
        await until(p, async () => !(await p.locator('[role="dialog"]').count()), `Esc closes "${name}"`);
        await until(p, () => focused(tr), `"${name}" gives focus back to its trigger`);
      }
    },
  },
  {
    el: 'accordion',
    async run(p) {
      await open(p, '/navigation');
      for (const which of [0, 1]) {
        const heads = p.locator('[data-el="accordion"][data-part="root"]').nth(which).locator('button[aria-expanded]');
        const n = await heads.count();
        must(n >= 2, 'two or more headers');
        await heads.first().focus();
        const was = await attr(heads.first(), 'aria-expanded');
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(heads.first(), 'aria-expanded')) !== was, 'Enter toggles a section');
        await p.keyboard.press(' ');
        await until(p, async () => (await attr(heads.first(), 'aria-expanded')) === was, 'Space toggles it back');
        const goes = async (key: string, i: number) => {
          await p.keyboard.press(key);
          await until(p, () => focused(heads.nth(i)), `${key} moves to header ${i + 1}`);
        };
        await goes('ArrowDown', 1);
        await goes('End', n - 1);
        await goes('Home', 0);
        await goes('ArrowUp', n - 1);
      }
    },
  },
  {
    el: 'counter',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      const spin = p.locator('[data-el="counter"][role="spinbutton"]').first();
      const num = async (a: string) => Number(await attr(spin, a));
      await spin.focus();
      const v0 = await num('aria-valuenow');
      const [min, max] = [await num('aria-valuemin'), await num('aria-valuemax')];
      const to = async (key: string, v: number) => {
        await p.keyboard.press(key);
        await until(p, async () => (await num('aria-valuenow')) === v, `${key} sets the count to ${v}`);
      };
      await to('ArrowUp', v0 + 1);
      await to('ArrowDown', v0);
      await to('End', max);
      await to('Home', min);
      // the popover counter: Enter opens its rows with focus in them, Esc closes and gives focus back
      const trig = p.locator('[data-el="counter"][data-part="trigger"]').first();
      await trig.focus();
      await p.keyboard.press('Enter');
      await until(
        p,
        async () => (await focusIn(p, '[data-el="counter"][data-part="popover"]')) && (await p.evaluate(() => document.activeElement?.getAttribute('role'))) === 'spinbutton',
        'Enter opens the rows with focus on the first count',
      );
      const summary = (await trig.innerText()).trim();
      await p.keyboard.press('ArrowUp');
      await until(p, async () => (await trig.innerText()).trim() !== summary, 'the arrow keys work there at once');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[data-el="counter"][data-part="popover"]').count()), 'Esc closes the rows');
      await until(p, () => focused(trig), 'focus comes back to the trigger');
    },
  },
  {
    el: 'combobox',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      for (const which of [0, 1]) {
        const input = p.locator('[data-el="combobox"][role="combobox"]').nth(which);
        // the gallery's two comboboxes share one field: start each from empty
        await input.fill('');
        await input.focus();
        await p.keyboard.press('ArrowDown');
        await until(p, async () => (await attr(input, 'aria-expanded')) === 'true' && !!(await attr(input, 'aria-activedescendant')), 'ArrowDown opens the suggestions and marks one');
        const first = await attr(input, 'aria-activedescendant');
        await p.keyboard.press('ArrowDown');
        await until(p, async () => (await attr(input, 'aria-activedescendant')) !== first, 'ArrowDown moves to the next suggestion');
        await p.keyboard.press('ArrowUp');
        await until(p, async () => (await attr(input, 'aria-activedescendant')) === first, 'ArrowUp moves back');
        await p.keyboard.press('ArrowDown');
        const id = await attr(input, 'aria-activedescendant');
        const option = p.locator(`[id="${id}"]`);
        const value = ((await option.innerText()) as string).split('\n')[0].trim();
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(input, 'aria-expanded')) === 'false', 'Enter picks and closes');
        must((await input.inputValue()).trim() === value, `Enter puts "${value}" in the field (got "${await input.inputValue()}")`);
        await p.keyboard.press('ArrowDown');
        await until(p, async () => (await attr(input, 'aria-expanded')) === 'true', 'ArrowDown opens the list again');
        await p.keyboard.press('Escape');
        await until(p, async () => (await attr(input, 'aria-expanded')) === 'false', 'Esc closes');
        must(await focused(input), 'focus stays in the field');
      }
    },
  },
  {
    el: 'range',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      const thumbs = p.locator('[data-el="range"][role="slider"]');
      for (const which of [0, 1]) {
        const th = thumbs.nth(which);
        const num = async (a: string) => Number(await attr(th, a));
        await th.focus();
        const v0 = await num('aria-valuenow');
        const to = async (key: string, want: () => Promise<number>, what: string) => {
          const v = await want();
          await p.keyboard.press(key);
          await until(p, async () => (await num('aria-valuenow')) === v, `${key} ${what} (${v}, got ${await num('aria-valuenow')})`);
        };
        const dir = which ? -1 : 1;
        await to(which ? 'ArrowLeft' : 'ArrowRight', async () => v0 + dir * 500, 'moves a thumb by a step');
        await to(which ? 'PageDown' : 'PageUp', async () => v0 + dir * 5500, 'moves it by ten steps');
        await to('End', () => num('aria-valuemax'), 'goes to the thumb’s upper bound');
        await to('Home', () => num('aria-valuemin'), 'goes to the thumb’s lower bound');
        await to(which ? 'End' : 'Home', async () => v0, 'goes back');
      }
    },
  },
  {
    el: 'toggle',
    as: MEMBER,
    async run(p) {
      await open(p, `/places/${PLACE}`);
      const btn = p.locator('[data-el="toggle"][aria-pressed]').first();
      const was = await attr(btn, 'aria-pressed');
      try {
        await btn.focus();
        const saved = () => until(p, async () => (await attr(btn, 'aria-busy')) === null, 'the save finishes', 10_000);
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(btn, 'aria-pressed')) !== was, 'Enter toggles');
        await saved();
        must(await focused(btn), 'focus stays on the toggle');
        await p.keyboard.press(' ');
        await until(p, async () => (await attr(btn, 'aria-pressed')) === was, 'Space toggles back');
        await saved();
      } finally {
        await open(p, `/places/${PLACE}`);
        if ((await attr(btn, 'aria-pressed')) !== was) {
          await btn.click();
          await until(p, async () => (await attr(btn, 'aria-busy')) === null && (await attr(btn, 'aria-pressed')) === was, 'the save is put back', 10_000);
        }
      }
      await open(p, `/places/${PLACE}`);
      must((await attr(btn, 'aria-pressed')) === was, 'the save is as it was');
    },
  },
  {
    el: 'calendar',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      const grid = p.locator('[data-el="calendar"][data-part="grid"]').first();
      const at = () => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset?.day ?? '') as Promise<string>;
      await grid.locator('[data-day][tabindex="0"]').focus();
      const d0 = await at();
      must(d0, 'a focusable day');
      const goes = async (key: string, want: string) => {
        await p.keyboard.press(key);
        await until(p, async () => (await at()) === want, `${key} moves to ${want} (at ${await at()})`);
      };
      await goes('ArrowRight', day(d0, 1));
      await goes('ArrowDown', day(d0, 8));
      await goes('ArrowLeft', day(d0, 7));
      await goes('ArrowUp', d0);
      await goes('PageDown', month(d0, 1));
      await goes('PageUp', month(month(d0, 1), -1));
      // the week starts on the day the grid's first column names (the locale's first day)
      const d1 = await at();
      const first = await grid.evaluate((g: Element) => {
        const name = g.querySelector('th')?.getAttribute('abbr') ?? '';
        const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { weekday: 'long', timeZone: 'UTC' });
        return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2023, 0, 1 + i)))).indexOf(name);
      });
      must(first >= 0, 'the grid names its first weekday');
      const a = day(d1, -((new Date(`${d1}T00:00:00Z`).getUTCDay() - first + 7) % 7));
      const b = day(a, 6);
      await goes('Home', a);
      await goes('End', b);
      await goes('ArrowDown', day(b, 7));
      await p.keyboard.press('Enter');
      const cell = () => p.locator(`[data-el="calendar"][data-day="${day(b, 7)}"]`).first().evaluate((el: Element) => el.closest('td')?.getAttribute('aria-selected'));
      await until(p, async () => (await cell()) === 'true', 'Enter picks the day');
      // the popover range: Enter opens it on a day, Esc closes it and focus comes back
      const trig = p.locator('[data-el="calendar"][data-part="trigger"]').first();
      must(await trig.count(), 'the popover calendar has a trigger part');
      await trig.focus();
      await p.keyboard.press('Enter');
      await until(
        p,
        async () => (await focusIn(p, '[data-el="calendar"][data-part="popover"]')) && (await p.evaluate(() => document.activeElement?.getAttribute('aria-current') === 'date' || document.activeElement?.closest('td')?.getAttribute('aria-selected') === 'true')),
        'Enter opens the popover with focus on the selected day, or today',
      );
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[data-el="calendar"][data-part="popover"]').count()), 'Esc closes the popover');
      await until(p, () => focused(trig), 'focus comes back to the trigger');
    },
  },
  {
    el: 'rail',
    async run(p, note) {
      await open(p, '/navigation');
      for (const which of [0, 1]) {
        const vp = p.locator('[data-el="rail"][data-part="viewport"]').nth(which);
        const items = (await vp.evaluate((el: Element) => el.querySelectorAll('a[href],button:not([disabled]),input,[tabindex="0"]').length)) as number;
        must(items > 0, 'items to reach');
        await vp.locator('a[href],button:not([disabled]),input,[tabindex="0"]').first().focus();
        let reached = 1;
        for (;;) {
          await p.waitForTimeout(120);
          const shown = (await vp.evaluate((el: Element) => {
            const a = document.activeElement as HTMLElement;
            const r = a.getBoundingClientRect();
            const v = el.getBoundingClientRect();
            if (r.left < v.left - 1 || r.right > v.right + 1) return false;
            // nor under the solid half of a showing edge fade (a bare chip rail)
            return Array.from(el.parentElement?.querySelectorAll('[data-part="edge"]') ?? []).every((edge) => {
              const s = getComputedStyle(edge);
              if (s.display === 'none' || s.opacity === '0') return true;
              const e = edge.getBoundingClientRect();
              const solid = e.width * 0.55;
              return e.left <= v.left + 1 ? r.left >= e.left + solid - 1 : r.right <= e.right - solid + 1;
            });
          })) as boolean;
          must(shown, `item ${reached} of rail ${which + 1} is in full view when it has focus`);
          await p.keyboard.press('Tab');
          if (!(await vp.evaluate((el: Element) => el.contains(document.activeElement)))) break;
          reached++;
        }
        must(reached === items, `Tab reaches each item of rail ${which + 1} (${reached} of ${items})`);
        note(`rail ${which + 1}: ${items} items`);
      }
    },
  },
  {
    el: 'gallery',
    async run(p) {
      await open(p, `/places/${PLACE}`);
      const tile = p.locator('[data-el="gallery"][data-part="tile"]').first();
      const viewer = p.locator('[data-el="gallery"][data-part="viewer"]');
      const counter = p.locator('[data-el="gallery"][data-part="counter"]');
      const count = async () => (await counter.innerText()).trim();
      await tile.focus();
      await p.keyboard.press('Enter');
      await until(p, () => viewer.isVisible(), 'Enter opens the viewer');
      const c1 = await count();
      await p.keyboard.press('ArrowRight');
      await until(p, async () => (await count()) !== c1, 'ArrowRight shows the next photo');
      await p.keyboard.press('ArrowLeft');
      await until(p, async () => (await count()) === c1, 'ArrowLeft goes back');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await viewer.count()), 'Esc closes the viewer');
      await until(p, () => focused(tile), `closing the viewer gives focus back to the photo (focus on ${await p.evaluate(() => document.activeElement?.tagName)})`);
      // the photo tour
      const more = p.locator('[data-el="gallery"][data-part="more"]');
      if (await more.isVisible()) {
        await more.focus();
        await p.keyboard.press('Enter');
        const tour = p.locator('[data-el="gallery"][data-part="tour"]');
        await until(p, () => tour.isVisible(), 'Enter opens the photo tour');
        await until(p, () => focusIn(p, '[data-el="gallery"][data-part="tour"]'), 'the tour takes focus');
        await p.keyboard.press('Escape');
        await until(p, async () => !(await tour.count()), 'Esc closes the tour');
        await until(p, () => focused(more), 'closing the tour gives focus back to its button');
      }
    },
  },
  {
    el: 'navLinks',
    async run(p, note) {
      await open(p, '/chrome');
      // a long menu in a narrow header: one line, the rest behind "More"
      const nav = p.locator('nav[aria-label="Long menu"]');
      const more = nav.locator('[data-part="more"]');
      must((await more.count()) === 1, 'a menu that does not fit folds into a "More" button');
      const rows = (await nav.evaluate((el: Element) => new Set(Array.from(el.querySelectorAll('li:not(.invisible) a, [data-part="more"]')).map((a) => Math.round(a.getBoundingClientRect().top))).size)) as number;
      must(rows === 1, `the links stay on one line (${rows} lines)`);
      await more.focus();
      await p.keyboard.press('Enter');
      await until(p, () => p.locator('[role="menu"]').first().isVisible(), 'Enter opens the More menu');
      await p.keyboard.press('ArrowDown');
      await until(p, () => focusIn(p, '[role="menu"]'), 'arrow keys move into the menu');
      note(`${await p.locator('[role="menu"] [role="menuitem"]').count()} links behind More`);
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[role="menu"]').count()), 'Esc closes the menu');
      await until(p, () => focused(more), 'focus goes back to the More button');
    },
  },
  {
    el: 'schedule',
    as: STUDIO,
    async run(p, note) {
      await open(p, '/studio/schedule');
      // the professional one (the second on the page): a row for each driver
      const root = p.locator('[data-el="schedule"][data-part="root"]').nth(1);
      await until(p, async () => (await root.locator('[data-day]').count()) > 7, 'the week shows a button for each driver and day');
      const title = root.locator('[data-part="title"]');
      const at = () => p.evaluate(() => ({ day: (document.activeElement as HTMLElement | null)?.dataset?.day, lane: (document.activeElement as HTMLElement | null)?.dataset?.lane }));
      const first = root.locator('[data-day][tabindex="0"]').first();
      await first.focus();
      const a = await at();
      await p.keyboard.press('ArrowRight');
      const b = await at();
      must(a.day && b.day && b.day > a.day && b.lane === a.lane, `Arrow Right moves to the next day (${a.day} → ${b.day})`);
      await p.keyboard.press('ArrowDown');
      const c = await at();
      must(c.day === b.day && c.lane !== b.lane, 'Arrow Down moves to the next row, on the same day');
      await p.keyboard.press('ArrowUp');
      must((await at()).lane === b.lane, 'Arrow Up moves back up');
      await p.keyboard.press('End');
      const end = await at();
      await p.keyboard.press('Home');
      const home = await at();
      must(!!end.day && !!home.day && end.day > home.day && end.lane === home.lane, 'Home and End go to the first and last day of the row');
      const was = await title.innerText();
      await p.keyboard.press('PageDown');
      await until(p, async () => (await title.innerText()) !== was, 'Page Down shows the next week');
      await p.keyboard.press('PageUp');
      await until(p, async () => (await title.innerText()) === was, 'Page Up comes back');
      note(`${was}`);
      // Enter on a day opens it as a day view
      await p.keyboard.press('Enter');
      await until(p, async () => (await attr(root.getByRole('button', { name: /^day$/i }), 'aria-pressed')) === 'true', 'Enter opens the day');
      // the view buttons are real buttons
      const month = root.getByRole('button', { name: /^month$/i });
      await month.focus();
      await p.keyboard.press('Enter');
      await until(p, async () => (await attr(month, 'aria-pressed')) === 'true', 'Enter on Month shows the month');
    },
  },
  {
    el: 'notificationCenter',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/notifications');
      const root = p.locator('[data-el="notificationCenter"][data-part="root"]').first();
      const items = root.locator('[data-part="item"]:visible');
      await until(p, async () => (await items.count()) >= 2, 'the notifications are listed', 10_000);
      await items.first().focus();
      must(await focused(items.first()), 'Tab reaches the first notification');
      await p.keyboard.press('ArrowDown');
      await until(p, async () => focused(items.nth(1)), 'Arrow Down moves to the next');
      await p.keyboard.press('Home');
      await until(p, async () => focused(items.first()), 'Home goes to the first');
      const state = () => items.first().getAttribute('data-state');
      const was = await state();
      await p.keyboard.press('r');
      await until(p, async () => (await state()) !== was, 'R marks it read or unread', 6000);
      await items.first().focus();
      await p.keyboard.press('r');
      await until(p, async () => (await state()) === was, 'R again puts it back', 6000);
    },
  },
  {
    el: 'attachments',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/files');
      // the create form's drop area (staged files: nothing is added to a real record)
      const zone = p.locator('form [data-el="attachments"][data-part="zone"]').first();
      await zone.scrollIntoViewIfNeeded();
      await zone.focus();
      must(await focused(zone), 'Tab reaches the drop area');
      const chooser = p.waitForEvent('filechooser', { timeout: 5000 });
      await p.keyboard.press('Enter');
      const fc = await chooser.catch(() => null);
      must(!!fc, 'Enter opens the file picker');
      const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000000200015e2b6b6f0000000049454e44ae426082', 'hex');
      await fc!.setFiles({ name: 'keyboard-check.png', mimeType: 'image/png', buffer: png });
      const chip = p.locator('form [data-el="attachments"][data-part="chip"]', { hasText: 'keyboard-check.png' });
      await until(p, async () => (await chip.count()) > 0, 'the file is sent and shown', 10_000);
      const remove = chip.getByRole('button', { name: /Remove keyboard-check\.png/ });
      await remove.focus();
      await p.keyboard.press('Enter');
      await until(p, async () => (await chip.count()) === 0, 'its remove button works from the keyboard', 8000);
    },
  },
  {
    el: 'richText',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/kinds/softbox-kit');
      // the toolbar editor: one tab stop, arrows along it
      await p.getByRole('button', { name: 'Toolbar' }).click();
      const bar = p.locator('[data-el="richText"] [role="toolbar"]').first();
      await until(p, async () => (await bar.count()) > 0, 'the editor loads with its toolbar', 10_000);
      const first = bar.locator('button').first();
      await first.focus();
      must(await focused(first), 'Tab reaches the toolbar');
      await p.keyboard.press('ArrowRight');
      must(await bar.locator('button').nth(1).evaluate((b: Element) => b === document.activeElement), '→ moves to the next button');
      await p.keyboard.press('End');
      const last = await bar.locator('button:not([disabled])').last().evaluate((b: Element) => b === document.activeElement);
      must(last, 'End moves to the last button');
      await p.keyboard.press('Home');
      must(await focused(first), 'Home moves back to the first');
      // the link row opens with Enter and closes with Escape, giving focus back to the text
      await bar.getByRole('button', { name: 'Link' }).focus();
      await p.keyboard.press('Enter');
      const link = p.locator('[data-el="richText"] [data-part="link"] input').first();
      await until(p, async () => (await link.count()) > 0 && (await focused(link)), 'Enter opens the link row and focuses it');
      await p.keyboard.press('Escape');
      await until(p, async () => (await link.count()) === 0, 'Escape closes the link row');
    },
  },
  {
    el: 'keyValue',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/kinds/softbox-kit');
      const tree = p.locator('[data-el="keyValue"][data-variant="tree"]').first();
      const toggle = tree.locator('[data-part="toggle"]').first();
      await toggle.focus();
      must(await focused(toggle), 'Tab reaches a branch');
      const was = await toggle.getAttribute('aria-expanded');
      await p.keyboard.press('Enter');
      await until(p, async () => (await toggle.getAttribute('aria-expanded')) !== was, 'Enter opens or closes the branch');
      await p.keyboard.press('Space');
      await until(p, async () => (await toggle.getAttribute('aria-expanded')) === was, 'Space flips it back');
    },
  },
  {
    el: 'prose',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/kinds/softbox-kit');
      const more = p.locator('[data-el="prose"][data-part="more"]').first();
      await more.focus();
      must(await focused(more), 'Tab reaches Read more');
      must((await more.getAttribute('aria-expanded')) === 'false', 'it starts closed');
      await p.keyboard.press('Enter');
      await until(p, async () => (await more.getAttribute('aria-expanded')) === 'true', 'Enter opens the rest');
    },
  },
  {
    el: 'fileInput',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/kinds/softbox-kit');
      // the document field (no file yet): Enter on its picker opens the file chooser; nothing is uploaded
      const pick = p.locator('[data-el="fileInput"][data-variant="button"] button').first();
      await pick.focus();
      must(await focused(pick), 'Tab reaches the picker');
      const chooser = p.waitForEvent('filechooser', { timeout: 5000 });
      await p.keyboard.press('Enter');
      must(!!(await chooser.catch(() => null)), 'Enter opens the file picker');
      // a gallery's Remove buttons are reachable
      const remove = p.locator('[data-el="fileInput"][data-variant="gallery"] button[aria-label^="Remove"]').first();
      await remove.focus();
      must(await focused(remove), 'Tab reaches a Remove button');
    },
  },
  // ── the element families ──────────────────────────────────────────────────────────────
  {
    el: 'signaturePad',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/capture');
      // the keyboard path is the typed name: the mode button reaches a text box
      // an earlier run may have signed the first pad: Sign again opens it
      const again = p.locator('[data-el="signaturePad"][data-part="again"]').first();
      if (!(await p.locator('[data-el="signaturePad"][data-part="mode"]').count()) && (await again.count())) await again.click();
      const mode = p.locator('[data-el="signaturePad"][data-part="mode"]').first();
      await mode.focus();
      must(await focused(mode), 'Tab reaches "Type your name instead"');
      await p.keyboard.press('Enter');
      const typed = p.locator('[data-el="signaturePad"] [data-part="typed"]').first();
      await until(p, async () => (await typed.count()) > 0, 'Enter opens the typed name');
    },
  },
  {
    el: 'mediaPlayer',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/media');
      const root = p.locator('[data-el="mediaPlayer"]').first();
      await root.locator('[data-part="play"]').first().focus();
      await p.keyboard.press('k');
      await until(p, async () => !(await root.locator('video').first().evaluate((v: HTMLVideoElement) => v.paused)), 'K starts playing');
      await p.keyboard.press('k');
      await until(p, async () => root.locator('video').first().evaluate((v: HTMLVideoElement) => v.paused), 'K pauses');
    },
  },
  {
    el: 'sortableList',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/sortable');
      const list = p.locator('[data-el="sortableList"]').first();
      const first = await list.locator('[data-part="title"]').first().innerText();
      await list.locator('[data-part="handle"]').first().focus();
      await p.keyboard.press('Space');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('Escape');
      await until(p, async () => (await list.locator('[data-part="title"]').first().innerText()) === first, 'Escape puts it back');
    },
  },
  {
    el: 'timer',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/timer');
      const root = p.locator('[data-el="timer"]').first();
      const before = await root.locator('[data-part="time"]').first().innerText();
      await root.locator('[data-part="start"]').first().focus();
      await p.keyboard.press('Space');
      await until(p, async () => (await root.locator('[data-part="time"]').first().innerText()) !== before, 'Space starts the timer');
    },
  },
  {
    el: 'tree',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/tree');
      const item = p.locator('[data-el="tree"] [role="treeitem"]').first();
      await item.focus();
      must(await focused(item), 'Tab reaches the tree');
      await p.keyboard.press('ArrowDown');
      const now = await p.evaluate(() => document.activeElement?.getAttribute('role'));
      must(now === 'treeitem', '↓ moves to the next item');
    },
  },
  {
    el: 'plan',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/plan');
      // the plan is one tab stop: the item that holds it, then the arrows
      const plan = p.locator('[data-el="plan"][data-part="root"]').nth(2);
      const start = plan.locator('[data-part="item"][tabindex="0"]').first();
      const name = await start.getAttribute('aria-label');
      await start.focus();
      // the arrows move to the nearest item that way, and back
      await p.keyboard.press('ArrowRight');
      must((await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))) !== name, '→ moves to the next item');
      await p.keyboard.press('ArrowLeft');
      must((await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === name, '← comes back');
      // Enter chooses a free one (a taken one is refused)
      await p.keyboard.press('Enter');
      const chosen = plan.locator('[data-part="item"][data-state*="chosen"], [data-part="item"][aria-selected="true"], [data-part="item"][aria-pressed="true"]');
      await until(p, async () => (await chosen.count()) > 0, 'arrows then Enter choose a seat');
    },
  },
  {
    el: 'state',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/kinds/softbox-kit');
      const btn = p.getByRole('button', { name: 'Show or hide' });
      await btn.focus();
      const before = await p.locator('[data-el="keyValue"][data-part="root"]').count();
      await p.keyboard.press('Enter');
      await until(p, async () => (await p.locator('[data-el="keyValue"][data-part="root"]').count()) !== before, 'a toggle button changes what the page shows');
      must((await btn.getAttribute('aria-pressed')) === 'false', 'and says it is off');
      await p.keyboard.press('Space');
      await until(p, async () => (await p.locator('[data-el="keyValue"][data-part="root"]').count()) === before, 'pressed again, it comes back');
    },
  },
  {
    el: 'picker',
    as: STUDIO,
    async run(p) {
      // V6: a record picker in a view form, from the keyboard only (nothing is saved)
      await open(p, '/studio/forms');
      const trigger = p.locator('form[data-cc-create="Task"] [role="combobox"]').first();
      await trigger.focus();
      must(await focused(trigger), 'Tab reaches the picker');
      await p.keyboard.press('Enter');
      const search = p.locator('[cmdk-input]');
      await until(p, async () => (await search.count()) > 0 && (await focused(search)), 'Enter opens it, its search focused');
      await until(p, async () => (await p.locator('[cmdk-item]').count()) > 0, 'it offers rows');
      await p.keyboard.press('ArrowDown');
      const picked = (await p.locator('[cmdk-item][data-selected="true"]').first().innerText()).trim();
      await p.keyboard.press('Enter');
      await until(p, async () => (await search.count()) === 0, 'Enter picks the row and closes it');
      await until(p, async () => (await trigger.innerText()).includes(picked), `the picker shows the row picked (${picked})`);
      must(await focused(trigger), 'focus comes back to the picker');
      await p.keyboard.press('Enter');
      await until(p, async () => (await search.count()) > 0, 'it opens again');
      await p.keyboard.press('Escape');
      await until(p, async () => (await search.count()) === 0 && (await focused(trigger)), 'Escape closes it, focus back');
    },
  },
  {
    el: 'wizardFields',
    as: STUDIO,
    async run(p) {
      // V14: a create wizard's step, by the keyboard: a required field left empty is named and focused
      await open(p, '/studio/forms');
      const wizard = p.locator('[data-cc-create="Gear"]').filter({ has: p.locator('[data-el="steps"]') }).first();
      const go = wizard.getByRole('button', { name: /^Continue/ });
      await go.focus();
      await p.keyboard.press('Enter');
      const name = wizard.getByLabel(/^Name/);
      await until(p, async () => (await name.getAttribute('aria-invalid')) === 'true' && (await focused(name)), 'Continue with nothing typed marks the name and focuses it');
      await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cc-draft:')).forEach((k) => localStorage.removeItem(k)));
    },
  },
  {
    el: 'board',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/board');
      const board = p.locator('[data-el="board"][data-part="root"]').nth(1);
      const col = board.locator('[data-drop-col="DOING"]');
      const titles = () => col.locator('[data-drag-id] [data-part="title"]').allInnerTexts();
      await until(p, async () => (await titles()).length >= 2, 'the column has cards', 10_000);
      const before = await titles();
      const first = col.locator('[data-drag-id]').first();
      await first.focus();
      await p.keyboard.press('Escape');
      await p.keyboard.press(' ');
      await until(p, async () => (await first.getAttribute('aria-selected')) === 'true', 'Space picks the card up');
      await p.keyboard.press('Escape');
      await until(p, async () => (await first.getAttribute('aria-selected')) === 'false', 'Escape puts it back');
      await first.focus();
      await p.keyboard.press(' ');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press(' ');
      await until(p, async () => (await titles())[1] === before[0], 'Space, Arrow Down, Space moves it one place down', 8000);
      const moved = col.locator('[data-drag-id]').nth(1);
      await moved.focus();
      await p.keyboard.press(' ');
      await p.keyboard.press('ArrowUp');
      await p.keyboard.press(' ');
      await until(p, async () => (await titles())[0] === before[0], 'and back up the same way', 8000);
    },
  },
  {
    el: 'gantt',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/timeline');
      const root = p.locator('[data-el="gantt"][data-part="root"]').first();
      const bar = root.locator('[data-part="bar"][aria-label^="Print run"]');
      await until(p, async () => (await bar.count()) > 0, 'the bars are drawn', 10_000);
      const label = () => bar.getAttribute('aria-label');
      const was = await label();
      await bar.focus();
      must(await focused(bar), 'Tab reaches a bar');
      await p.keyboard.press('Alt+ArrowRight');
      await until(p, async () => (await label()) !== was, 'Alt + Arrow Right moves it a day', 8000);
      await bar.focus();
      await p.keyboard.press('Alt+ArrowLeft');
      await until(p, async () => (await label()) === was, 'Alt + Arrow Left moves it back', 8000);
    },
  },
  {
    el: 'chat',
    as: STUDIO,
    async run(p) {
      // nothing is really sent: the send is answered here
      await p.route('**/apis/v1/chat/conversations/*/messages', async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'kb', createdAt: new Date().toISOString() }) });
      });
      await open(p, '/studio/messages');
      const root = p.locator('[data-el="chat"][data-part="root"]').first();
      const input = root.locator('[data-part="input"]');
      await until(p, async () => (await input.count()) > 0, 'a conversation is open with its composer', 10_000);
      await input.focus();
      must(await focused(input), 'Tab reaches the composer');
      await p.keyboard.type('Keyboard check');
      await p.keyboard.press('Shift+Enter');
      await p.keyboard.type('second line');
      must((await input.inputValue()).includes('\n'), 'Shift + Enter adds a line');
      await p.keyboard.press('Enter');
      await until(p, async () => (await input.inputValue()) === '', 'Enter sends it');
      await until(p, async () => (await root.locator('[data-part="message"]', { hasText: 'second line' }).count()) > 0, 'and it shows at once');
      await p.unroute('**/apis/v1/chat/conversations/*/messages');
    },
  },
  {
    // the calendar's other looks: the strip is a row (left / right a day), the agenda a list (up / down a day), the year a
    // grid of small months (down a week); each picks with Enter
    el: 'calendar (looks)',
    as: STUDIO,
    async run(p, note) {
      await open(p, '/studio/variants');
      const at = () => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset?.day ?? '') as Promise<string>;
      const look = async (variant: string, steps: [string, number][], pick?: (d: string) => Promise<boolean>) => {
        const cell = p.locator(`.cell--calendar--${variant}`);
        must(await cell.count(), `the ${variant} calendar is on the page`);
        await cell.locator('[data-day][tabindex="0"]').first().focus();
        let d = await at();
        must(d, `${variant}: a focusable day`);
        for (const [key, by] of steps) {
          const want = day(d, by);
          await p.keyboard.press(key);
          await until(p, async () => (await at()) === want, `${variant}: ${key} moves to ${want} (at ${await at()})`);
          d = want;
        }
        if (pick) {
          await p.keyboard.press('Enter');
          await until(p, () => pick(d), `${variant}: Enter picks ${d}`);
        }
      };
      const selected = (d: string) => p.locator(`.cell--calendar--agenda [data-day="${d}"]`).evaluate((b: Element) => b.closest('li')?.getAttribute('aria-selected') === 'true');
      await look('strip', [['ArrowRight', 1], ['ArrowRight', 1], ['ArrowLeft', -1]], (d) => p.locator(`.cell--calendar--strip [data-day="${d}"]`).evaluate((b: Element) => b.closest('[role="gridcell"]')?.getAttribute('aria-selected') === 'true'));
      await look('agenda', [['ArrowDown', 1], ['ArrowDown', 1], ['ArrowUp', -1]], selected);
      await look('year', [['ArrowDown', 7], ['ArrowRight', 1]]);
      await look('split', [['ArrowRight', 1], ['ArrowDown', 7]]);
      note('strip, agenda, year and split');
    },
  },
  {
    // a map with its list: Tab reaches each place, Enter shows it on the map (its card opens, its pin says so)
    el: 'map (list)',
    as: STUDIO,
    async run(p, note) {
      await open(p, '/studio/variants');
      const cell = p.locator('.cell--map--split');
      const first = cell.locator('[data-part="item"]').first();
      // the places come with the list's data: wait for them, the page is busy loading every variant
      await until(p, async () => (await first.count()) > 0, 'the split map lists its places', 15_000);
      await first.focus();
      await p.keyboard.press('Enter');
      await until(p, async () => (await cell.locator('[data-part="card"]').count()) > 0, 'Enter on a place opens its card on the map');
      must((await cell.locator('[data-part="pin"][aria-expanded="true"]').count()) === 1, 'the chosen place\'s pin says it is open');
      await p.keyboard.press('Tab');
      const next = await p.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-part'));
      must(next === 'item', `Tab goes on to the next place (got ${next})`);
      note('list → card → next place');
    },
  },
  {
    el: 'map',
    async run(p, note) {
      await open(p, '/places');
      const map = p.locator('[data-el="map"][data-part="root"]').first();
      const marks = map.locator('[data-part="pin"],[data-part="cluster"]');
      const n = await marks.count();
      must(n > 0, 'pins on the map');
      await map.focus();
      const reached = new Set<number>();
      for (let i = 0; i < n + 8; i++) {
        await p.keyboard.press('Tab');
        const k = (await map.evaluate((el: Element) => {
          const a = document.activeElement;
          if (!a || !el.contains(a)) return -2;
          return Array.from(el.querySelectorAll('[data-part="pin"],[data-part="cluster"]')).indexOf(a);
        })) as number;
        if (k === -2) break;
        if (k >= 0) reached.add(k);
      }
      must(reached.size === n, `Tab reaches each pin (${reached.size} of ${n})`);
      note(`${n} pins and clusters`);
      const pin = map.locator('[data-part="pin"]').first();
      if (await pin.count()) {
        await pin.focus();
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(pin, 'aria-expanded')) === 'true' && (await map.locator('[data-part="card"]').first().isVisible()), 'Enter opens the pin’s card');
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(pin, 'aria-expanded')) === 'false', 'Enter again closes it');
      }
      const zoom = () => map.evaluate((el: Element) => Math.max(...Array.from(el.querySelectorAll('[data-part="tiles"] img')).map((i) => Number((i as HTMLImageElement).src.split('/').slice(-3)[0])))) as Promise<number>;
      await map.focus();
      const z0 = await zoom();
      await p.keyboard.press('+');
      await until(p, async () => (await zoom()) === z0 + 1, '+ zooms in');
      await p.keyboard.press('-');
      await until(p, async () => (await zoom()) === z0, '− zooms out');
      const src = (await map.locator('[data-part="tiles"] img').nth(2).getAttribute('src')) as string;
      const tile = () => map.evaluate((el: Element, s: string) => {
        const i = Array.from(el.querySelectorAll('[data-part="tiles"] img')).find((x) => x.getAttribute('src') === s) as HTMLElement | undefined;
        return i ? { x: parseFloat(i.style.left), y: parseFloat(i.style.top) } : null;
      }, src) as Promise<{ x: number; y: number } | null>;
      const t0 = await tile();
      await p.keyboard.press('ArrowRight');
      await until(p, async () => Math.abs(((await tile())?.x ?? 1e9) - (t0!.x - 80)) < 2, 'ArrowRight pans the map');
      await p.keyboard.press('ArrowDown');
      await until(p, async () => Math.abs(((await tile())?.y ?? 1e9) - (t0!.y - 80)) < 2, 'ArrowDown pans the map');
    },
  },
  {
    el: 'map (pick)',
    as: MEMBER,
    async run(p) {
      await open(p, '/inputs');
      const map = p.locator('[data-el="map"][data-part="root"]').filter({ has: p.locator('[data-part="pick"]') });
      const line = p.getByText(/^Latitude /);
      const pin = async () => {
        const text = await line.innerText();
        // the values are grouped by the locale (38,713,900): keep the digits and the sign
        const num = (re: RegExp) => Number((text.match(re)?.[1] ?? '').replace(/[^\d-]/g, ''));
        return { lat: num(/Latitude\s+(-?[\d.,\s\u00a0\u202f]+)/), lng: num(/longitude\s+(-?[\d.,\s\u00a0\u202f]+)/) };
      };
      await map.scrollIntoViewIfNeeded();
      await until(p, async () => (await pin()).lat === 38_713_900, 'the pin starts where the form has it (Lisbon)');
      const start = await pin();
      await map.focus();
      await p.keyboard.press('ArrowRight');
      await until(p, async () => (await pin()).lng > start.lng, 'ArrowRight moves the map: the pin goes east');
      await p.keyboard.press('ArrowUp');
      await until(p, async () => (await pin()).lat > start.lat, 'ArrowUp: the pin goes north');
      // choosing another city starts the pin there
      await p.locator('[data-el="combobox"][role="combobox"]').first().fill('Banff');
      await until(p, async () => Math.abs((await pin()).lat - 51_178_400) < 1_000, 'choosing Banff starts the pin there');
    },
  },
  {
    el: 'searchBar',
    async run(p) {
      await open(p, '/');
      const segs = p.locator('[data-el="search"][data-part="segment"]');
      const n = await segs.count();
      must(n >= 3, 'segments');
      await segs.nth(0).focus();
      await p.keyboard.press('Tab');
      must(await focused(segs.nth(1)), 'Tab moves to the next segment');
      await p.keyboard.press('Shift+Tab');
      must(await focused(segs.nth(0)), 'Shift+Tab moves back');
      const panel = p.locator('[data-el="search"][data-part="panel"]');
      for (const i of [0, 1, n - 1]) {
        const seg = segs.nth(i);
        const name = (await seg.locator('[data-part="label"]').innerText()).trim();
        await seg.focus();
        await p.keyboard.press('Enter');
        await until(p, async () => (await attr(seg, 'aria-expanded')) === 'true' && (await panel.isVisible()), `Enter opens the ${name} panel`);
        await until(p, () => focusIn(p, '[data-el="search"][data-part="panel"]'), `focus goes into the ${name} panel`);
        await p.keyboard.press('Escape');
        if (await panel.count()) await p.keyboard.press('Escape');
        await until(p, async () => !(await panel.count()), `Esc closes the ${name} panel`);
        await until(p, () => focused(seg), `closing the ${name} panel gives focus back to its segment`);
      }
    },
  },
  {
    el: 'filters',
    async run(p) {
      await open(p, '/places');
      const before = p.url();
      const trig = p.locator('[data-el="filters"][data-part="trigger"]').first();
      const panel = p.locator('[data-el="filters"][data-part="panel"][role="dialog"]');
      await trig.focus();
      await p.keyboard.press('Enter');
      await until(p, () => panel.isVisible(), 'Enter opens the filters');
      await until(p, () => focusIn(p, '[data-el="filters"][data-part="panel"]'), 'focus goes into the filters');
      const seen = new Set<string>();
      for (let i = 0; i < 30; i++) {
        await p.keyboard.press('Tab');
        must(await focusIn(p, '[data-el="filters"][data-part="panel"]'), 'Tab stays inside the filters');
        seen.add((await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))) as string);
      }
      must(seen.size >= 10, `Tab reaches the controls (${seen.size})`);
      const chip = panel.locator('button[aria-pressed]').first();
      await chip.focus();
      must((await attr(chip, 'aria-pressed')) === 'false', 'a chip starts off');
      await p.keyboard.press(' ');
      await until(p, async () => (await attr(chip, 'aria-pressed')) === 'true', 'Space turns a chip on');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await panel.count()), 'Esc closes the filters');
      must(p.url() === before, 'Esc applies nothing');
      await until(p, () => focused(trig), 'focus comes back to the trigger');
      await p.keyboard.press('Enter');
      await until(p, () => panel.isVisible(), 'the filters open again');
      must((await attr(chip, 'aria-pressed')) === 'false', 'the choice that was not applied is gone');
      await p.keyboard.press('Escape');
    },
  },
  {
    el: 'priceSummary',
    as: MEMBER,
    async run(p) {
      await open(p, '/me');
      const btn = p.locator('[data-el="price"][data-part="details"]').first();
      must(await btn.count(), 'a compact summary on a trip');
      await btn.focus();
      must((await attr(btn, 'aria-expanded')) === 'false', 'it starts folded');
      await p.keyboard.press('Enter');
      await until(p, async () => (await attr(btn, 'aria-expanded')) === 'true', 'Enter shows the price details');
      must(await btn.locator('xpath=..').locator('[data-part="label"]').count(), 'the rows show');
      await p.keyboard.press(' ');
      await until(p, async () => (await attr(btn, 'aria-expanded')) === 'false', 'Space folds them again');
    },
  },
  {
    el: 'thread',
    as: MEMBER,
    async run(p) {
      const sent: string[] = [];
      await p.route('**/apis/v1/**', (route: Page) => {
        const r = route.request();
        if (r.method() !== 'GET' && !r.url().includes('/auth/')) {
          sent.push(r.url());
          return route.abort();
        }
        return route.continue();
      });
      must(THREAD, 'a thread to open');
      await open(p, `/me/messages/${THREAD}`);
      const box = p.locator('[data-el="thread"] textarea');
      await box.focus();
      await p.keyboard.type('First line');
      await p.keyboard.press('Shift+Enter');
      await p.keyboard.type('second line');
      must((await box.inputValue()) === 'First line\nsecond line', 'Shift+Enter adds a line');
      must(!sent.length, 'Shift+Enter does not send');
      await p.keyboard.press('Enter');
      await until(p, async () => sent.length === 1, 'Enter sends');
      await until(p, async () => (await box.inputValue()) === '', 'the composer empties');
      const replies = p.locator('[data-el="thread"][data-part="reply"]');
      must(await replies.count(), 'quick replies to reach');
      await box.focus();
      let at = -1;
      for (let i = 0; i < 12 && at < 0; i++) {
        await p.keyboard.press('Shift+Tab');
        at = (await replies.evaluateAll((els: Element[]) => els.indexOf(document.activeElement as Element))) as number;
      }
      must(at >= 0, 'Tab reaches the quick replies');
      await p.keyboard.press('Enter');
      await until(p, async () => (await box.inputValue()).length > 0 && (await focused(box)), 'Enter on a quick reply fills the composer and returns to it');
      must(sent.length === 1, 'a quick reply does not send by itself');
    },
  },
  {
    el: 'featureList',
    async run(p) {
      await open(p, '/structure');
      const more = p.locator('[data-el="facts"][data-part="more"]').first();
      must(await more.count(), 'a "Show all" button');
      await more.focus();
      await p.keyboard.press('Enter');
      await until(p, () => p.locator('[role="dialog"]').first().isVisible(), 'Enter opens the full list');
      await until(p, () => focusIn(p, '[role="dialog"]'), 'the dialog takes focus');
      must((await p.locator('[role="dialog"] li').count()) >= 3, 'the dialog lists every feature');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[role="dialog"]').count()), 'Esc closes it');
      await until(p, () => focused(more), 'focus goes back to "Show all"');
    },
  },
  {
    el: 'siteHeader',
    as: MEMBER,
    async run(p, note) {
      await open(p, '/structure');
      const account = p.locator('[data-el="siteHeader"][data-part="account"]');
      await account.focus();
      await p.keyboard.press('Enter');
      await until(p, () => p.locator('[role="menu"]').first().isVisible(), 'Enter opens the account menu');
      await p.keyboard.press('ArrowDown');
      await until(p, () => focusIn(p, '[role="menu"]'), 'arrow keys move into the menu');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[role="menu"]').count()), 'Esc closes the account menu');
      await until(p, () => focused(account), 'focus goes back to the account button');
      // on a phone the links move into a drawer
      await p.setViewportSize({ width: 390, height: 844 });
      await open(p, '/structure');
      const button = p.locator('[data-el="siteHeader"][data-part="drawerButton"]');
      await until(p, () => button.isVisible(), 'a menu button on phones');
      await button.focus();
      await p.keyboard.press('Enter');
      await until(p, () => p.locator('[role="dialog"]').first().isVisible(), 'Enter opens the drawer');
      await until(p, () => focusIn(p, '[role="dialog"]'), 'the drawer takes focus');
      const links = await p.locator('[role="dialog"] [data-part="drawerLink"]').count();
      must(links >= 5, 'the drawer holds the links');
      await p.keyboard.press('Escape');
      await until(p, async () => !(await p.locator('[role="dialog"]').count()), 'Esc closes the drawer');
      await until(p, () => focused(button), 'focus goes back to the menu button');
      note(`${links} links in the drawer`);
    },
  },
  {
    el: 'sideBar',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio');
      const root = p.locator('[data-el="sideBar"][data-part="root"]');
      await p.evaluate(() => localStorage.removeItem('sideBar:studio'));
      await open(p, '/studio');
      must((await attr(root, 'data-state')) === 'collapsed', 'the rail starts collapsed to its icons');
      const page = async () => (await p.locator('main').boundingBox())!;
      const before = await page();
      const link = p.locator('[data-el="sideBar"] a').first();
      await link.focus();
      await link.hover();
      await p.waitForTimeout(300);
      must((await attr(root, 'data-state')) === 'collapsed', 'hovering and focusing a link leave it as it is');
      must((await page()).x === before.x, 'and the page has not moved');
      await p.keyboard.press('Tab');
      await until(p, () => focusIn(p, '[data-el="sideBar"]'), 'Tab moves through the rail');
      const button = p.locator('[data-el="sideBar"][data-part="toggle"]');
      await button.focus();
      must((await attr(button, 'aria-expanded')) === 'false', 'its button says it is folded');
      await p.keyboard.press('Enter');
      await until(p, async () => (await attr(root, 'data-state')) === 'open', 'Enter on the button opens it');
      await until(p, async () => (await page()).x > before.x, 'beside the page: the page moves over, nothing lies on it');
      await p.keyboard.press('Enter');
      await until(p, async () => (await attr(root, 'data-state')) === 'collapsed', 'Enter folds it again');
      await p.evaluate(() => localStorage.removeItem('sideBar:studio'));
    },
  },
  {
    el: 'card',
    async run(p) {
      await open(p, '/structure');
      const card = p.locator('[data-el="card"][data-part="root"]').filter({ has: p.locator('[data-part="overlay"]') }).first();
      const link = card.locator('h3 a');
      await link.focus();
      must(await focused(link), "the card's title is its link");
      await p.keyboard.press('Tab');
      await until(p, () => focusIn(p, '[data-el="card"] [data-part="overlay"]'), 'Tab reaches the control on the photo');
    },
  },
  {
    el: 'dataTable',
    async run(p) {
      await open(p, '/structure');
      const rows = p.locator('[data-el="dataTable"] table a');
      must((await rows.count()) >= 3, 'a link per row');
      await rows.first().focus();
      await p.keyboard.press('Tab');
      await until(p, () => focused(rows.nth(1)), 'Tab moves to the next row');
    },
  },
  {
    el: 'chart',
    as: STUDIO,
    async run(p) {
      await open(p, '/studio/charts');
      const charts = p.locator('[data-el="chart"][data-part="root"]');
      const n = await charts.count();
      must(n >= 3, 'three charts');
      for (let i = 0; i < n; i++) {
        const plot = charts.nth(i).locator('[tabindex="0"]').first();
        const tip = charts.nth(i).locator('[data-part="tooltip"]');
        await plot.focus();
        await p.keyboard.press('ArrowRight');
        await until(p, () => tip.isVisible(), `ArrowRight shows a period's value (chart ${i + 1})`);
        const t1 = (await tip.innerText()).trim();
        await p.keyboard.press('ArrowRight');
        await until(p, async () => (await tip.innerText()).trim() !== t1, `ArrowRight moves to the next period (chart ${i + 1})`);
        await p.keyboard.press('ArrowLeft');
        await until(p, async () => (await tip.innerText()).trim() === t1, `ArrowLeft moves back (chart ${i + 1})`);
        await p.keyboard.press('Escape');
        await until(p, async () => !(await tip.isVisible()), `Esc hides the value (chart ${i + 1})`);
      }
    },
  },
];

/** Every gallery page, top to bottom with Tab: each stop shows focus, is visible, and is not aria-hidden. */
async function walk(p: Page, path: string) {
  await open(p, path);
  await p.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await p.evaluate(() => {
    (window as unknown as { __kw: unknown }).__kw = { prev: null, snap: '', name: '', seen: new WeakSet() };
  });
  const problems: string[] = [];
  let stops = 0;
  for (let i = 0; i < 220; i++) {
    await p.keyboard.press('Tab');
    const r = (await p.evaluate(() => {
      const STYLE = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'backgroundColor', 'borderTopColor', 'color', 'textDecorationLine', 'opacity'] as const;
      const snap = (el: Element) => {
        const out: string[] = [];
        let n: Element | null = el;
        for (let k = 0; n && k < 3; n = n.parentElement, k++) {
          const s = getComputedStyle(n);
          const r = n.getBoundingClientRect();
          out.push(`${STYLE.map((x) => s[x]).join('|')}|${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return out.join('/');
      };
      const kw = (window as unknown as { __kw: { prev: HTMLElement | null; snap: string; name: string; seen: WeakSet<Element> } }).__kw;
      const a = document.activeElement as HTMLElement | null;
      const unseen = kw.prev && kw.prev.isConnected && kw.prev !== a && snap(kw.prev) === kw.snap ? kw.name : null;
      if (!a || a === document.body || a.tagName === 'NEXTJS-PORTAL' || kw.seen.has(a)) return { unseen, end: true };
      kw.seen.add(a);
      const rect = a.getBoundingClientRect();
      const host = a.closest('[data-el]');
      const name = `${host ? host.getAttribute('data-el') : 'page'}${a.dataset.part ? `.${a.dataset.part}` : ''} <${a.tagName.toLowerCase()}> "${(a.getAttribute('aria-label') ?? a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
      kw.prev = a;
      kw.snap = snap(a);
      kw.name = name;
      return { unseen, end: false, name, hidden: rect.width * rect.height < 1 || getComputedStyle(a).visibility === 'hidden', ariaHidden: !!a.closest('[aria-hidden="true"]') };
    })) as { unseen: string | null; end: boolean; name?: string; hidden?: boolean; ariaHidden?: boolean };
    if (r.unseen) problems.push(`no visible focus: ${r.unseen}`);
    if (r.end) break;
    stops++;
    if (r.hidden) problems.push(`focus on something invisible: ${r.name}`);
    if (r.ariaHidden) problems.push(`focusable inside aria-hidden: ${r.name}`);
  }
  return { stops, problems: [...new Set(problems)] };
}

async function signIn(ctx: Page, who: typeof MEMBER) {
  const p = await ctx.newPage();
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const status = await p.evaluate(
    async ([u, b]: [string, unknown]) => (await fetch(u, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).status,
    [`${API}/auth/login`, who],
  );
  if (status >= 300) throw new Error(`sign-in as ${who.email}: ${status}`);
  return p;
}

const started = Date.now();
let failures = 0;
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  const opts = { viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' };
  const visitor = await browser.newContext(opts);
  const member = await browser.newContext(opts);
  const studio = await browser.newContext(opts);
  PLACE = ((await (await fetch(`${API}/elements/shop/places?limit=1`)).json()).data?.[0]?.slug as string) ?? PLACE;
  const mp = await signIn(member, MEMBER);
  THREAD = ((await mp.evaluate(async (u: string) => (await fetch(u, { credentials: 'include' })).json(), `${API}/elements/threads?limit=1`)).data?.[0]?.id as string) ?? '';
  await mp.close();
  await (await signIn(studio, STUDIO)).close();
  const ctxOf = (who: Who) => (who === MEMBER ? member : who === STUDIO ? studio : visitor);

  console.log('keyboard maps');
  for (const c of CHECKS.filter((x) => !ONLY || ONLY.includes(x.el))) {
    const p = await ctxOf(c.as).newPage();
    const notes: string[] = [];
    const t0 = Date.now();
    try {
      await c.run(p, (s) => notes.push(s));
      console.log(`  ✓ ${c.el.padEnd(13)} ${((Date.now() - t0) / 1000).toFixed(1)}s${notes.length ? `  (${notes.join('; ')})` : ''}`);
    } catch (err) {
      failures++;
      console.log(`  ✗ ${c.el.padEnd(13)} ${err instanceof Miss ? err.message : (err as Error).stack}`);
    } finally {
      await p.close();
    }
  }

  if (!ONLY || ONLY.includes('walk')) {
    console.log('\nTab through every page');
    const pages: { path: string; as?: Who }[] = [
      { path: '/' },
      { path: '/sections' },
      { path: '/studio/design', as: STUDIO },
      { path: '/display' },
      { path: '/navigation' },
      { path: '/chrome' },
      { path: '/chrome', as: MEMBER },
      { path: '/structure' },
      { path: '/sign-in' },
      { path: '/inputs' },
      { path: '/inputs', as: MEMBER },
      { path: '/places' },
      { path: `/places/${PLACE}` },
      { path: '/me', as: MEMBER },
      ...(THREAD ? [{ path: `/me/messages/${THREAD}`, as: MEMBER }] : []),
      { path: '/studio', as: STUDIO },
      { path: '/studio/charts', as: STUDIO },
      { path: '/studio/schedule', as: STUDIO },
      { path: '/studio/notifications', as: STUDIO },
      { path: '/studio/files', as: STUDIO },
      { path: '/studio/board', as: STUDIO },
      { path: '/studio/timeline', as: STUDIO },
      // the element families
      ...['booking', 'availability', 'sortable', 'schedule-move', 'form-builder', 'form-fill', 'capture', 'media', 'social', 'codes', 'bracket', 'leaderboard', 'timer', 'tree', 'plan', 'whiteboard', 'zones'].map((x) => ({ path: `/studio/${x}`, as: STUDIO })),
      { path: '/studio/messages', as: STUDIO },
      { path: '/studio/kinds', as: STUDIO },
      { path: '/studio/kinds/softbox-kit', as: STUDIO },
      { path: '/studio/forms', as: STUDIO },
    ];
    for (const w of pages) {
      const p = await ctxOf(w.as).newPage();
      try {
        const { stops, problems } = await walk(p, w.path);
        if (problems.length) failures++;
        console.log(`  ${problems.length ? '✗' : '✓'} ${w.path.padEnd(28)} ${stops} stops`);
        for (const x of problems.slice(0, 12)) console.log(`      ${x}`);
        if (problems.length > 12) console.log(`      … +${problems.length - 12} more`);
      } finally {
        await p.close();
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`\n${failures ? '✗' : '✓'} keyboard: ${failures} failure(s) in ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(failures ? 1 : 0);
