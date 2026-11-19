import { describe, expect, test } from 'bun:test';
import type { Target } from '../src/studio/shared';
import { atMark, resolveApp, revOf } from '../src/studio/target-app';
import { foundOn, resolveAll, type Sources } from '../src/studio/target';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';

/** A target inside the app, resolved to the piece of the manifest (or the website's section) its mark is at, while the app is the one it was picked on. */
const column = { key: 'when', label: 'When' };
const manifest = {
  backend: { entities: [] },
  frontend: {
    pages: [
      { id: 'appointments', path: '/appointments', title: 'Appointments', content: [{ type: 'hero' }, { type: 'table', entity: 'Appointment', columns: [{ key: 'who' }, column] }] },
      { id: 'order', path: '/orders/[number]', title: 'Order', content: [{ type: 'detail', fields: [{ key: 'total' }] }] },
    ],
    navbar: { brand: 'Harbour' },
    menus: { main: [{ label: 'Home' }] },
  },
};
const model = { screens: { pages: [{ id: 'appointments', path: '/appointments', title: 'Appointments' }, { id: 'order', path: '/orders/[number]', title: 'Order' }] } };
const app = (m: unknown = manifest): Sources => ({ kind: 'APP', slug: 'harbour', brief: null, model: model as never, sitePlan: null, manifest: m, jobs: [] });
const REV = revOf(manifest);
const COLUMN = 'pages/appointments/content/1/columns/1';
const el = { tag: 'td', role: 'cell', text: 'Tue 9:30', rect: [1, 2, 3, 4] as [number, number, number, number], path: [2, 0] };
const pick = (extra: Partial<Target> = {}): Target => ({ surface: 'app', label: 'Cell', page: { id: 'appointments', path: '/appointments', url: '/appointments?tab=today' }, marks: [COLUMN, 'pages/appointments/content/1'], element: el, rev: REV, ...extra });

describe('revOf and atMark', () => {
  test('the revision is the first 12 hex digits of the sha1 of the file as parsed and written again', () => {
    expect(revOf(JSON.parse('{"a": 1,  "b": [true, null]}'))).toBe('df11b3b927ce');
    expect(revOf(JSON.parse('{ "a":1,\n"b":[true,null] }'))).toBe(revOf(JSON.parse('{"a": 1,  "b": [true, null]}')));   // the bytes do not matter, the parsed value does
  });

  test('a page is found by its id, the rest by key or position, and nothing by a prototype key', () => {
    const fe = manifest.frontend;
    expect(atMark(fe, COLUMN)).toBe(column);
    expect(atMark(fe, 'pages/order/content/0/fields/0')).toEqual({ key: 'total' });
    expect(atMark(fe, 'navbar')).toBe(fe.navbar);
    expect(atMark(fe, 'menus/main/0')).toEqual({ label: 'Home' });
    for (const gone of ['pages/nope/content/0', 'pages/appointments/content/9', 'pages/appointments/content/01', 'pages/appointments/content/length', 'footer', '__proto__', 'constructor', 'pages/appointments/__proto__', 'navbar/constructor/name', 'menus/main/constructor']) expect(atMark(fe, gone)).toBeUndefined();
  });
});

describe('an app', () => {
  test('a column of the revision it was picked on: exact, at its address, and the piece is the column', () => {
    const r = resolveApp(app(), pick());
    expect(r).toMatchObject({ label: 'Cell', kind: 'element', exact: true, data: { address: COLUMN, piece: column, around: ['pages/appointments/content/1'], page: { id: 'appointments', title: 'Appointments', path: '/appointments', url: '/appointments?tab=today' }, element: { tag: 'td', text: 'Tue 9:30', path: [2, 0] } } });
    expect(r.why).toBeUndefined();
    expect(r.data).not.toHaveProperty('element.rect');
  });

  test('the same mark on another revision, or on none, or one that is not there: not exact, no address, and the page and the words are what is known', () => {
    for (const t of [pick({ rev: 'abc123abc123' }), pick({ rev: undefined }), pick({ marks: ['pages/appointments/content/1/columns/7'] })]) {
      const r = resolveApp(app(), t);
      expect(r).toMatchObject({ kind: 'element', exact: false, data: { page: { id: 'appointments' }, element: { text: 'Tue 9:30' } } });
      expect(r.data).not.toHaveProperty('address');
      expect(r.data).not.toHaveProperty('piece');
      expect(r.why).toContain('The app changed after this was picked');
    }
    expect(resolveApp(app(null), pick()).exact).toBe(false);   // no manifest: built before pointing
  });

  test('a page of the plan whose path is not a string (none, a number, null, or no page at all) is skipped, and does not take the targets of the request with it', () => {
    for (const draft of [{ id: 'draft', title: 'No path' }, { id: 'draft', path: 7 }, { id: 'draft', path: null }, null]) {
      const bad: Sources = { ...app(), model: { screens: { pages: [draft, ...model.screens.pages] } } as never };
      expect(resolveApp(bad, pick())).toMatchObject({ exact: true, data: { page: { id: 'appointments', title: 'Appointments' } } });
    }
  });

  test('a plan whose pages are not a list does not throw: the manifest’s pages stand in, else none', () => {
    for (const pages of [{}, 42, 'x']) {
      const odd: Sources = { ...app(), model: { screens: { pages }, pages: model.screens.pages } as never };
      expect(resolveApp(odd, pick())).toMatchObject({ exact: true, data: { page: { id: 'appointments', title: 'Appointments' } } });
      const none: Sources = { ...app(), model: { screens: { pages } } as never };
      const r = resolveApp(none, pick());
      expect(r).toMatchObject({ exact: true, data: { address: COLUMN } });   // no page is found, so the page is told as the person's pick had it
      expect(r.data).toMatchObject({ page: { id: 'appointments', path: '/appointments' } });
    }
  });

  test('a target with no page: the mark still resolves, and the answer says no page', () => {
    const r = resolveApp(app(), pick({ page: undefined }));
    expect(r).toMatchObject({ exact: true, data: { address: COLUMN, piece: column } });
    expect(r.data).not.toHaveProperty('page');
  });

  test('a mark that is only a collection root names nothing: not exact, no piece, and a reason of its own (not "the app changed"), however the app has it', () => {
    const withIt = { ...manifest, frontend: { ...manifest.frontend, blocks: { b: { type: 'card' } }, views: { v: {} }, surfaces: { s: {} }, flows: { f: {} }, labels: { enums: {} }, auth: { signInPage: 'login', demoAccounts: [] } } };
    for (const mark of ['pages', 'blocks', 'views', 'menus', 'surfaces', 'flows', 'labels', 'auth']) {
      expect(atMark(withIt.frontend, mark)).toBeUndefined();
      for (const rev of [revOf(withIt), 'abc123abc123']) {   // the revision does not matter: no mark is ever one of these
        const r = resolveApp(app(withIt), pick({ marks: [mark], rev }));
        expect(r).toMatchObject({ kind: 'element', exact: false, why: 'This names a whole list of the plan, not one piece of it.' });
        expect(r.data).not.toHaveProperty('piece');
        expect(r.data).not.toHaveProperty('address');
      }
    }
    expect(atMark(manifest.frontend, 'navbar')).toBe(manifest.frontend.navbar);   // a single segment that is not a collection is still one part
    expect(atMark(manifest.frontend, 'menus/main')).toEqual([{ label: 'Home' }]);
  });

  test('an element in a menu has no marks: not exact, and the element is quoted', () => {
    const r = resolveApp(app(), pick({ label: 'Menu item', marks: [], element: { tag: 'div', role: 'menuitem', name: 'Archive', text: 'Archive', rect: [0, 0, 1, 1] } }));
    expect(r).toMatchObject({ kind: 'element', exact: false, data: { page: { id: 'appointments' }, element: { tag: 'div', role: 'menuitem', name: 'Archive', text: 'Archive' } } });
    expect(r.why).toContain('not a piece of the plan on its own');
    expect(r.data).not.toHaveProperty('address');
  });

  test('an element with no marks that holds marked parts resolves like a box: the parts found, not exact, and says it holds them', () => {
    const wrapper = (extra: Partial<Target> = {}) => pick({ label: 'Group', marks: [], element: { tag: 'div', name: 'Appointments', text: 'Appointments Tue 9:30', rect: [0, 0, 9, 9], path: [0] }, inside: ['pages/appointments/content/0', COLUMN, 'pages/appointments/content/5'], ...extra });
    const r = resolveApp(app(), wrapper());
    expect(r).toMatchObject({ kind: 'element', exact: false, why: 'This part holds the plan pieces listed; it is not one itself.', data: { parts: [{ address: 'pages/appointments/content/0', piece: { type: 'hero' } }, { address: COLUMN, piece: column }], element: { tag: 'div', text: 'Appointments Tue 9:30' } } });
    expect((r.data as { parts: unknown[] }).parts).toHaveLength(2);
    expect(r.data).not.toHaveProperty('address');
    expect(resolveApp(app(), wrapper({ rev: 'abc123abc123' }))).toMatchObject({ exact: false, why: expect.stringContaining('The app changed after this was picked') });   // none found (another revision): the app changed, not a wrapper that holds nothing
    expect(resolveApp(app(), wrapper({ inside: ['pages/nowhere/content/0'] }))).toMatchObject({ exact: false, why: expect.stringContaining('not a piece of the plan') });   // the same revision and none found: a plain wrapper
  });

  test('an element with no marks and nothing inside: a menu, a dialog, a list or an option keeps the menu reason, anything else is not a piece of the plan', () => {
    const one = (role?: string) => resolveApp(app(), pick({ marks: [], element: { tag: 'div', role, text: 'Archive', rect: [0, 0, 1, 1] } }));
    for (const role of ['menu', 'dialog', 'listbox', 'option', 'menuitem']) expect(one(role).why).toContain('a menu, a dialog or a list the page opens');
    for (const role of [undefined, 'text', 'region']) expect(one(role).why).toBe('This part is not a piece of the plan: only the page and the element’s words are known.');
    expect(one('menuitem').data).not.toHaveProperty('parts');
  });

  test('an element inside a marked piece that also holds marked parts keeps its piece and lists the parts, the piece first in the size budget', () => {
    const r = resolveApp(app(), pick({ inside: ['pages/appointments/content/0', 'pages/appointments/content/5'] }));
    expect(r).toMatchObject({ exact: true, data: { address: COLUMN, piece: column, parts: [{ address: 'pages/appointments/content/0', piece: { type: 'hero' } }] } });
    expect(r.why).toBeUndefined();
    const big = { ...manifest, frontend: { ...manifest.frontend, navbar: { items: 'x'.repeat(5000) }, menus: { main: 'y'.repeat(5000) } } };
    const full = resolveApp(app(big), pick({ marks: ['navbar'], inside: ['menus/main'], rev: revOf(big) }));
    expect(full).toMatchObject({ exact: true, data: { address: 'navbar', piece: { items: 'x'.repeat(5000) }, parts: [{ address: 'menus/main' }], note: 'The piece is large: read it at its address.' } });   // 5000 and 5000 are not both under 8000: the second is named and left out
    expect((full.data as { parts: object[] }).parts[0]).not.toHaveProperty('piece');
  });

  test('a part inside the piece that is sent goes as its address only; one outside it keeps its piece', () => {
    const r = resolveApp(app(), pick({ marks: ['pages/appointments/content/1'], inside: [COLUMN, 'pages/appointments/content/0'] }));
    expect(r).toMatchObject({ exact: true, data: { address: 'pages/appointments/content/1', piece: { type: 'table' }, parts: [{ address: COLUMN }, { address: 'pages/appointments/content/0', piece: { type: 'hero' } }] } });
    expect((r.data as { parts: object[] }).parts[0]).not.toHaveProperty('piece');
    const box = resolveApp(app(), pick({ area: [0, 0, 9, 9], marks: ['pages/appointments/content/1'], inside: [COLUMN] }));
    expect(box.data).toMatchObject({ parts: [{ address: COLUMN, piece: column }] });   // a box sends no piece of its own: the part is not held by anything else
    const wide = { ...manifest, frontend: { ...manifest.frontend, navbar: { columns: [{ pad: 'x'.repeat(3500) }, { pad: 'y'.repeat(3500) }] } } };
    const kept = resolveApp(app(wide), pick({ marks: ['navbar'], inside: ['navbar/columns/0', 'navbar/columns/1'], rev: revOf(wide) }));
    expect(kept.data).toMatchObject({ address: 'navbar', parts: [{ address: 'navbar/columns/0' }, { address: 'navbar/columns/1' }] });
    expect(JSON.stringify(kept.data).length).toBeLessThan(7500);   // the doubled columns would be 7000 more
    expect(kept.data).not.toHaveProperty('note');
  });

  test('a record page: the page by its route, and the record by the param’s own name and decoded value', () => {
    const r = resolveApp(app(), pick({ page: { id: 'order', path: '/orders/[number]', url: '/orders/A%2F1?tab=x' }, marks: ['pages/order/content/0/fields/0'] }));
    expect(r).toMatchObject({ exact: true, data: { address: 'pages/order/content/0/fields/0', piece: { key: 'total' }, page: { id: 'order', title: 'Order', path: '/orders/[number]', record: { name: 'number', value: 'A/1' } } } });
    expect(resolveApp(app(), pick()).data).not.toHaveProperty('page.record');
  });

  test('a piece of more than 8000 characters is left out, and says to read it at its address; exact stays', () => {
    const big = { ...manifest, frontend: { ...manifest.frontend, navbar: { items: 'x'.repeat(9000) } } };
    const r = resolveApp(app(big), pick({ marks: ['navbar'], rev: revOf(big) }));
    expect(r).toMatchObject({ exact: true, data: { address: 'navbar', note: 'The piece is large: read it at its address.' } });
    expect(r.data).not.toHaveProperty('piece');
    expect(resolveApp(app(), pick({ marks: ['navbar'] })).data).not.toHaveProperty('note');
  });

  test('a piece of exactly 8000 characters is kept; one of 8001 is left out', () => {
    const pad = (n: number) => ({ pad: 'x'.repeat(n - JSON.stringify({ pad: '' }).length) });
    for (const [n, kept] of [[8000, true], [8001, false]] as const) {
      const m = { ...manifest, frontend: { ...manifest.frontend, navbar: pad(n) } };
      expect(JSON.stringify(m.frontend.navbar)).toHaveLength(n);
      const r = resolveApp(app(m), pick({ marks: ['navbar'], rev: revOf(m) }));
      expect(r.exact).toBe(true);
      expect(r.data).toHaveProperty('address', 'navbar');
      if (kept) { expect(r.data).toHaveProperty('piece'); expect(r.data).not.toHaveProperty('note'); }
      else { expect(r.data).not.toHaveProperty('piece'); expect(r.data).toHaveProperty('note', 'The piece is large: read it at its address.'); }
    }
  });

  test('a box: the parts it touches are listed by address and piece, and it is never exact; a changed app lists none', () => {
    const box = (inside: string[], extra: Partial<Target> = {}) => resolveApp(app(), pick({ label: 'Area', area: [0, 0, 300, 200], marks: [COLUMN], inside, ...extra }));
    const whole = box(['pages/appointments/content/0', COLUMN]);
    const BOX = 'A box names the plan pieces it touches; it may cover only part of one.';
    expect(whole).toMatchObject({ kind: 'area', exact: false, why: BOX, data: { parts: [{ address: 'pages/appointments/content/0', piece: { type: 'hero' } }, { address: COLUMN, piece: column }], element: { tag: 'td' } } });
    const partial = box(['pages/appointments/content/0', 'pages/appointments/content/5', COLUMN]);
    expect(partial).toMatchObject({ kind: 'area', exact: false, why: BOX });
    expect((partial.data as { parts: unknown[] }).parts).toHaveLength(2);
    expect(box([COLUMN], { rev: 'abc123abc123' })).toMatchObject({ exact: false, data: { parts: [] }, why: BOX });
    expect(box([])).toMatchObject({ exact: false, data: { parts: [] }, why: BOX });
  });
});

describe('a website', () => {
  const { plan } = SITES.find((s) => s.slug === 'marrowgrain')!;
  const site: Sources = { kind: 'SITE', slug: 'marrowgrain', brief: null, model: null, sitePlan: plan, sitePlanRaw: plan, manifest: null, jobs: [] };
  const on = (extra: Partial<Target> = {}): Target => ({ surface: 'app', label: 'Heading', page: { path: '/wholesale', url: '/wholesale/?x=1' }, marks: ['numbers'], element: { tag: 'h2', text: 'The numbers', rect: [0, 0, 1, 1] }, rev: revOf(plan), ...extra });

  test('a section of the page is its file; on another revision, on a page with none, or not of that page, it is not exact', () => {
    expect(resolveApp(site, on())).toMatchObject({ exact: true, data: { page: { id: 'wholesale', path: '/wholesale' }, section: { id: 'numbers', file: 'src/sections/wholesale/numbers.tsx' }, element: { tag: 'h2' } } });
    for (const t of [on({ rev: 'abc123abc123' }), on({ rev: undefined }), on({ marks: ['hero'] }), on({ page: { path: '/nowhere', url: '/nowhere' } })]) {
      const r = resolveApp(site, t);
      expect(r).toMatchObject({ exact: false, why: expect.stringContaining('The site changed') });
      expect(r.data).not.toHaveProperty('section');
    }
  });

  test('a section id that is a word of a collection root is still a section id: only an app’s marks are read as pointers', () => {
    const r = resolveApp(site, on({ marks: ['pages'] }));
    expect(r).toMatchObject({ exact: false, why: expect.stringContaining('The site changed') });
  });

  test('a part in no section (the header, the footer) says so, not that a menu or a dialog opens', () => {
    const r = resolveApp(site, on({ marks: [] }));
    expect(r.exact).toBe(false);
    expect(r.why).toBe('This part is in no section of the page (the header or the footer): only the page and the element’s words are known.');
    for (const t of [on({ marks: [], rev: undefined }), on({ marks: [], rev: 'abc123abc123' })]) expect(resolveApp(site, t).why).toContain('The site changed after this was picked');   // no marks and not the revision it was picked on: the app cannot tell a header from a part it does not know
  });

  test('a wrapper of sections: the sections it holds, not exact', () => {
    const r = resolveApp(site, on({ marks: [], inside: ['why', 'numbers', 'nope'] }));
    expect(r).toMatchObject({ kind: 'element', exact: false, why: 'This part holds the plan pieces listed; it is not one itself.', data: { parts: [{ address: 'why', piece: { file: 'src/sections/wholesale/why.tsx' } }, { address: 'numbers' }] } });
  });

  test('a box over sections', () => {
    const r = resolveApp(site, on({ area: [0, 0, 9, 9], inside: ['why', 'numbers'], marks: ['why'] }));
    expect(r).toMatchObject({ kind: 'area', exact: false, data: { parts: [{ address: 'why', piece: { file: 'src/sections/wholesale/why.tsx' } }, { address: 'numbers' }] } });
  });
});

describe('resolveAll and foundOn', () => {
  test('the pieces of one request come to at most 32000 characters: the target first, then the notes in order; one that does not fit is left out and says to read it at its address, a smaller one after it still goes in', () => {
    const pad = (n: number) => ({ pad: 'x'.repeat(n - JSON.stringify({ pad: '' }).length) });
    const m = { ...manifest, frontend: { ...manifest.frontend, menus: { m1: pad(7000), m2: pad(7000), m3: pad(7000), m4: pad(7000), m5: pad(7000) }, navbar: pad(3000) } };
    const on = (mark: string) => pick({ marks: [mark], rev: revOf(m) });
    const all = resolveAll(app(m), on('menus/m1'), ['menus/m2', 'menus/m3', 'menus/m4', 'menus/m5', 'navbar'].map((mark) => ({ text: mark, target: on(mark) })));   // 7000 x 4 = 28000, the fifth would be 35000; then 3000 is 31000
    const kept = (d: unknown) => 'piece' in (d as object);
    expect(kept(all.target!.data)).toBe(true);
    expect(all.notes!.map((n) => kept(n.about.data))).toEqual([true, true, true, false, true]);
    expect(all.notes![3].about).toMatchObject({ exact: true, data: { address: 'menus/m5', note: 'This piece did not fit: read it at its address.' } });   // 7000 is under the target's own 8000: the request's budget ran out, so it is not called large
    expect(all.notes![4].about.data).not.toHaveProperty('note');
    expect(foundOn(app(m), on('menus/m5')).target!.found).toBe(true);   // being left out of the file does not change whether it was found
  });


  test('a target inside the app and every note resolve, numbered from 1; found is exact', () => {
    const src = app(), stale = pick({ rev: 'abc123abc123' }), notes = [{ text: 'Wider', target: pick() }, { text: 'Gone', target: stale }];
    const all = resolveAll(src, pick({ marks: [] }), notes);
    expect(all.target).toMatchObject({ kind: 'element', exact: false });
    expect(all.notes).toMatchObject([{ n: 1, text: 'Wider', about: { exact: true } }, { n: 2, text: 'Gone', about: { exact: false } }]);
    const found = foundOn(src, pick(), notes);
    expect([found.target.found, ...found.notes.map((n) => n.target.found)]).toEqual([true, true, false]);
  });
});
