import { describe, expect, test } from 'bun:test';
import { SITES } from '../../../web/src/lib/mock/studio/site/fixtures';
import { mapFromSite, readSiteMap } from '../../src/map/from-site';

const site = (slug: string) => SITES.find((s) => s.slug === slug)!;

describe('mapFromSite: Marrow & Grain (the approved site-plan screen)', () => {
  const { brief, plan } = site('marrowgrain');
  const m = mapFromSite(brief, plan);
  const node = (id: string) => m.nodes.find((n) => n.id === id)!;

  test('a tree: home on top, its pages in a row under it', () => {
    expect(m.layout).toBe('tree');
    expect(m.lanes).toEqual([]);
    expect(m.keeps).toEqual(['What it collects', 'forms']);
    expect(m.nodes.map((n) => [n.id, n.depth, n.idx])).toEqual([['home', 0, undefined], ['coffees', 1, 0], ['wholesale', 1, 1], ['visit', 1, 2]]);
    expect(m.edges.map((e) => [e.a, e.b])).toEqual([['home', 'coffees'], ['home', 'wholesale'], ['home', 'visit']]);
    expect(m.nodes.every((n) => n.lane === undefined && n.col === undefined)).toBe(true);
  });

  test('the header is the plan\'s: its links and its call to action; the brief alone has none', () => {
    expect(m.nav).toEqual({ links: ['Coffees', 'Wholesale', 'Visit'], cta: 'Shop the coffee' });
    expect(mapFromSite(brief).nav).toBeUndefined();
    const noCta = { ...plan!, nav: { links: plan!.nav.links } };
    expect(mapFromSite(brief, noCta).nav).toEqual({ links: ['Coffees', 'Wholesale', 'Visit'] });
  });

  test('each page is its plan, drawn with the kinds and grids of the artifact', () => {
    expect(node('home').secs.map((s) => s.kind)).toEqual(['hero', 'ticker', 'cards', 'band', 'form']);
    expect(node('home').areas).toBe('"hero hero" "origins origins" "coffees coffees" "cafe newsletter"');
    expect(node('coffees').secs.map((s) => s.kind)).toEqual(['shop', 'story']);
    expect(node('wholesale').secs.map((s) => s.kind)).toEqual(['cards', 'nums', 'form']);
    expect(node('visit').secs.map((s) => s.kind)).toEqual(['text', 'map']);
    expect(node('visit').areas).toBe('"hours" "map" "map"');
    expect(node('visit')).toMatchObject({ name: 'Visit', route: '/visit', sub: 'Café hours and map' });
  });

  test('words: label, tip, counts and numbers as the artifact writes them', () => {
    const [hero, , cards] = node('home').secs;
    expect(hero.tip).toEqual(['Coffee roasted under a railway arch · Shop the coffee', 'hero · split-text, parallax']);
    expect(cards.n).toBe(3);
    expect(node('wholesale').secs[1].nums).toEqual(['42', '6 kg', '24 h']);
    expect(node('wholesale').secs[2].label).toEqual(['Talk to Ollie', 'enquire']);
    expect(node('visit').secs[1].tip[1]).toBe('map · still');
  });

  test('words written without facts are flagged; forms light with the sections that hold them', () => {
    expect(node('wholesale').secs[0].flag).toBe('I wrote these without facts from you');
    expect(node('home').secs[0].flag).toBeUndefined();
    expect(node('wholesale').secs[2].uses).toEqual(['wholesale']);
    expect(node('home').secs[4].uses).toEqual(['newsletter']);
  });

  test('the forms are the records band', () => {
    expect(m.records.map((r) => [r.id, r.col, r.n, r.unit, r.tip])).toEqual([['wholesale', 0, 5, 'fields', 'Sends to trade@marrowandgrain.co.uk'], ['newsletter', 1, 1, 'field', 'Sends to hello@marrowandgrain.co.uk']]);
    expect(m.records[0].cols).toEqual([['cafe', 'text'], ['name', 'text'], ['email', 'email'], ['volume', 'select · 4'], ['message', 'longText']]);
    expect(m.records[0].rows[0]).toEqual(['', 'Café name', 'required']);
    expect(m.records[0].rows[3]).toEqual(['', 'Coffee a week', 'optional']);
  });
});

describe('mapFromSite: edges of the data', () => {
  test('before a plan: the brief’s pages, names only; the forms are already known', () => {
    const { brief } = site('marrowgrain');
    const m = mapFromSite(brief);
    expect(m.nodes.map((n) => n.name)).toEqual(['Home', 'Coffees', 'Wholesale', 'Visit']);
    expect(m.nodes.every((n) => n.secs.length === 0 && n.areas === undefined)).toBe(true);
    expect(m.records).toHaveLength(2);
  });

  test('an empty brief and a brief with one page', () => {
    expect(mapFromSite({ ...site('northfieldarchitecture').brief, pages: [], contact: { ...site('northfieldarchitecture').brief.contact, forms: [] } })).toMatchObject({ nodes: [], edges: [], records: [] });
    const one = mapFromSite({ ...site('northfieldarchitecture').brief, pages: site('northfieldarchitecture').brief.pages.slice(0, 1) });
    expect(one.nodes.map((n) => n.depth)).toEqual([0]);
    expect(one.edges).toEqual([]);
  });

  test('every fixture site has one home on top and a tree edge into each other page', () => {
    for (const s of SITES) {
      const m = mapFromSite(s.brief, s.plan);
      expect(m.nodes.filter((n) => n.depth === 0)).toHaveLength(1);
      expect(m.edges).toHaveLength(m.nodes.length - 1);
      expect(new Set(m.nodes.map((n) => n.id)).size).toBe(m.nodes.length);
      for (const n of m.nodes) for (const sec of n.secs) for (const u of sec.uses) expect(m.records.some((r) => r.id === u)).toBe(true);
    }
  });
});

describe('mapFromSite: a plan under way', () => {
  const { brief, plan } = site('marrowgrain');
  const partial = { ...plan!, pages: [plan!.pages[2], plan!.pages[0]] };   // Wholesale and Home written, in the order the writer got to them

  test('the brief’s pages keep their places; the ones the plan has not reached are names only', () => {
    const m = mapFromSite(brief, partial, undefined, { unwritten: true });
    expect(m.nodes.map((n) => [n.id, n.depth, n.idx, n.secs.length > 0])).toEqual([['home', 0, undefined, true], ['coffees', 1, 0, false], ['wholesale', 1, 1, true], ['visit', 1, 2, false]]);
    expect(m.edges).toHaveLength(3);
  });

  test('a finished plan has no page the brief has and the plan has not', () => {
    const m = mapFromSite(brief, partial);
    expect(m.nodes.map((n) => n.id)).toEqual(['home', 'wholesale']);
  });

  test('a page only the plan has (asked for later) follows the brief’s pages, whether the plan is finished or not', () => {
    const journal = { ...plan!.pages[1], key: 'journal', path: '/journal', title: 'Journal' };
    const more = { ...plan!, pages: [...plan!.pages, journal] };
    for (const unwritten of [true, false]) {
      const m = mapFromSite(brief, more, undefined, { unwritten });
      expect(m.nodes.map((n) => n.id)).toEqual(['home', 'coffees', 'wholesale', 'visit', 'journal']);
      expect(m.nodes.at(-1)).toMatchObject({ depth: 1, idx: 3, name: 'Journal' });
    }
  });

  test('a plan that gave a page another key but the same address is that page, not a new one', () => {
    const rekeyed = { ...plan!, pages: plan!.pages.map((p) => (p.key === 'visit' ? { ...p, key: 'findus' } : p)) };
    const m = mapFromSite(brief, rekeyed, undefined, { unwritten: true });
    expect(m.nodes.map((n) => n.id)).toEqual(['home', 'coffees', 'wholesale', 'findus']);
  });
});

describe('lookFromSite: the faces are the ones Google knows', () => {
  test('a catalog key is its family, and the look is named by its character', async () => {
    const { lookFromSite } = await import('../../src/map/from-site');
    const { look } = site('marrowgrain');
    const l = lookFromSite({ ...look!, type: { ...look!.type, heading: 'bricolage', body: 'figtree' }, character: 'warm, nerdy, a little loud' })!;
    expect([l.head, l.body, l.name]).toEqual(['Bricolage Grotesque', 'Figtree', 'Warm, nerdy, a little loud']);
  });
});

describe('readSiteMap: a plan that does not read is the brief’s pages, said once', () => {
  const { brief, plan, look } = site('marrowgrain');

  test('a plan that reads is its map, nothing bad', () => {
    const r = readSiteMap(brief, plan, look, false);
    expect(r.bad).toBeNull();
    expect(r.data.nodes.every((n) => n.secs.length > 0)).toBe(true);
    expect(r.data.nodes.map((n) => n.id)).toEqual(['home', 'coffees', 'wholesale', 'visit']);
  });

  test('a page with no sections (an event that does not fit the plan): the brief’s pages, and what went wrong is returned, not thrown', () => {
    const broken = structuredClone(plan);
    (broken.pages[1] as unknown as { sections: unknown }).sections = null;
    const r = readSiteMap(brief, broken, look, false);
    expect(r.bad).toBeInstanceOf(Error);
    expect(r.data.nodes.map((n) => n.id)).toEqual(brief.pages.map((p) => p.key));   // every page of the brief, home on top
    expect(r.data.nodes.every((n) => n.secs.length === 0)).toBe(true);
    expect(r.data.layout).toBe('tree');
  });
});
