import { describe, expect, test } from 'bun:test';
import { mapFromSite, type JobEvent, type SitePlan, type StoredJobEvent } from 'studio-shared';
import { SITES } from '@/lib/mock/studio/site/fixtures';
import { planRun } from '@/lib/mock/studio/site/scripts';
import { foldSitePlan, siteEdit, siteSize } from './site-plan';

const marrow = SITES.find((s) => s.slug === 'marrowgrain')!;
const plan = marrow.plan!, look = marrow.look!;
const stored = (script: [number, JobEvent][]): StoredJobEvent[] => script.map(([o, e], i) => ({ ...e, seq: i + 1, at: new Date(Date.UTC(2026, 10, 6, 10, 0, o)).toISOString() }) as StoredJobEvent);
const edited = (f: (p: SitePlan) => SitePlan) => f(structuredClone(plan));

describe('foldSitePlan', () => {
  test('a first run: the plan as the last event has it, the look, the agents’ lanes and the verdict', () => {
    const f = foldSitePlan(stored(planRun(plan, look)));
    expect(f.plan?.pages.map((p) => p.key)).toEqual(['home', 'coffees', 'wholesale', 'visit']);
    expect(f.look?.character).toBe(look.character);
    expect(Object.keys(f.lanes).sort()).toEqual(['compose-coffees', 'compose-home', 'compose-visit', 'compose-wholesale', 'content', 'look', 'words-coffees', 'words-home', 'words-visit', 'words-wholesale']);   // (a page writer for every page: the one run's)
    expect(f.lanes.content.state).toBe('done');
    expect(f.check).toMatchObject({ ok: true, errors: 0 });
  });
  test('before any event there is nothing', () => {
    expect(foldSitePlan([])).toEqual({ plan: null, look: null, check: null, lanes: {} });
  });
});

describe('siteEdit', () => {
  test('one section rewritten is named, with the page and the section as its tool', () => {
    const after = edited((p) => ({ ...p, pages: p.pages.map((x) => (x.key !== 'wholesale' ? x : { ...x, sections: x.sections.map((s, i) => (i ? s : { ...s, heading: 'Training and a phone that rings' })) })) }));
    const e = siteEdit(plan, after)!;
    expect(e.words).toEqual(['Rewrite Wholesale: why', 'Rewriting Wholesale: why', 'Rewrote Wholesale: why']);   // named as its node named it, not as the new heading is
    expect(e.tool).toBe('edit_section wholesale.why');
    expect(e.pages).toEqual(['wholesale']);
    expect(e.section).toEqual({ page: 'wholesale', index: 0 });
  });
  test('a page added or taken out is named', () => {
    const more = edited((p) => ({ ...p, pages: [...p.pages, { ...p.pages[1], key: 'journal', path: '/journal', title: 'Journal' }] }));
    expect(siteEdit(plan, more)).toMatchObject({ words: ['Add the Journal page', 'Adding the Journal page', 'Added the Journal page'], tool: 'add_page journal', pages: ['journal'] });
    const fewer = edited((p) => ({ ...p, pages: p.pages.filter((x) => x.key !== 'visit') }));
    expect(siteEdit(plan, fewer)).toMatchObject({ words: ['Remove the Visit page', 'Removing the Visit page', 'Removed the Visit page'], tool: 'remove_page visit', pages: [] });
  });
  test('more than one section of a page is the page; more than one page is the plan', () => {
    const page = edited((p) => ({ ...p, pages: p.pages.map((x) => (x.key !== 'home' ? x : { ...x, sections: x.sections.map((s) => ({ ...s, heading: `${s.heading}!` })) })) }));
    expect(siteEdit(plan, page)).toMatchObject({ words: ['Rewrite Home', 'Rewriting Home', 'Rewrote Home'], tool: 'put_page home', section: null });
    const two = edited((p) => ({ ...p, pages: p.pages.map((x) => (x.key === 'home' || x.key === 'visit' ? { ...x, title: `${x.title} page` } : x)) }));
    expect(siteEdit(plan, two)).toMatchObject({ words: ['Change the plan', 'Changing the plan', 'Changed the plan'], tool: 'put_page ×2' });
  });
  test('a layout only a composer decided is not a change; nor is nothing', () => {
    const laid = edited((p) => ({ ...p, pages: p.pages.map((x) => ({ ...x, sections: x.sections.map((s) => ({ ...s, composition: 'Two columns', tone: 'ink' as const })) })) }));
    expect(siteEdit(plan, laid)).toBeNull();
    expect(siteEdit(plan, plan)).toBeNull();
    expect(siteEdit(null, plan)).toBeNull();
  });
});

test('siteSize: pages, the sections on them, the forms', () => {
  expect(siteSize(mapFromSite(marrow.brief, plan))).toEqual({ pages: 4, sections: 12, forms: 2 });
  expect(siteSize(null)).toEqual({ pages: 0, sections: 0, forms: 0 });
});
