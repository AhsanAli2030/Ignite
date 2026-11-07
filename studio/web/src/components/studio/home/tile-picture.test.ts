import { describe, expect, test } from 'bun:test';
import { landing, lookFromSite, mapFromBrief, mapFromPlan, mapFromSite, miniWho, tileNeed, tilePicture, type Brief, type MapData, type TileInput, type TileNeed, type TilePicture } from 'studio-shared';
import { miniHTML } from '@/components/studio/build/mini';
import type { MiniCtx, MiniPart } from '@/components/studio/build/page-sketch';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { SITES } from '@/lib/mock/studio/site/fixtures';
import { planOf } from '@/lib/mock/studio/spec-model';

/**
 * A tile draws the page of its trimmed picture exactly as it drew the page of the whole map (what each tile derived for
 * itself before the list carried pictures): the same markup, for every project the mock has, with and without a plan.
 */
const NEEDS: TileNeed[] = ['page', 'full'];
const markup = (data: MapData, id: string, who: Pick<MiniCtx, 'me' | 'email'>, tech: boolean, part: MiniPart) => {
  const node = data.nodes.find((n) => n.id === id)!;
  return miniHTML(node, Array.from({ length: 1 + node.secs.length }, () => part), { app: 'Name', data, tech, ...who });
};

/** What the tile derived for itself: the whole map, its landing page, the demo people. */
type Old = { data: MapData; who: ReturnType<typeof miniWho> };
function same(input: TileInput, old: Old, need: TileNeed) {
  const pic: TilePicture = tilePicture(input, need);
  if (!landing(old.data)) return expect(pic).toEqual({ kind: 'sketch', pages: [] });   // nothing settled yet (a brief with no pages): the sketch, as it was
  expect(pic.kind).toBe('page');
  if (pic.kind !== 'page') return;
  const home = old.data.nodes.find((n) => n.id === pic.node)!;
  expect(home).toBeTruthy();
  expect(home.gate).toBeFalsy();
  expect({ me: pic.me, email: pic.email }).toEqual(old.who);
  // `full` carries every page; `page` the landing page (and the others of its lane, only as names)
  const ids = need === 'full' ? old.data.nodes.map((n) => n.id) : [home.id];
  for (const id of ids) for (const tech of [false, true]) for (const part of ['in', 'raw', 'plan'] as const) {
    expect(markup(pic.map, id, pic, tech, part)).toBe(markup(old.data, id, old.who, tech, part));
  }
  expect(pic.map.look).toEqual(old.data.look);
  expect(JSON.stringify(pic).length).toBeLessThan(need === 'full' ? 24_000 : 8_000);
}

describe('an app\'s tile', () => {
  for (const [slug, brief] of Object.entries(BRIEFS) as [string, Brief][]) {
    const plan = planOf(slug, brief);
    const model = { ...plan.model, screens: plan.screens, look: plan.look, seed: plan.seed };
    const app = (m?: typeof model): TileInput => ({ kind: 'APP', brief, model: m });
    for (const need of NEEDS) {
      test(`${slug}, ${need}, from its plan`, () => {
        const data = mapFromPlan(brief, plan.screens, model, { seed: { counts: plan.seed.counts, sample: plan.seed.sample }, look: plan.look });
        same(app(model), { data, who: miniWho(data, plan.seed.demo) }, need);
      });
      test(`${slug}, ${need}, before its plan is written`, () => {
        const data = mapFromBrief(brief);
        same(app(), { data, who: miniWho(data, undefined) }, need);
      });
    }
  }
});

describe('a website\'s tile', () => {
  for (const f of SITES) {
    for (const need of NEEDS) {
      test(`${f.slug}, ${need}${f.plan ? '' : ', before its plan is written'}`, () => {
        const data = mapFromSite(f.brief, f.plan, f.look ? lookFromSite(f.look) : undefined);
        same({ kind: 'SITE', brief: f.brief, site: { plan: f.plan, look: f.look } }, { data, who: miniWho(data, undefined) }, need);
      });
    }
  }
});

describe('the plan-ready tile', () => {
  const marrow = SITES.find((s) => s.slug === 'marrowgrain')!;
  const data = mapFromSite(marrow.brief, marrow.plan, lookFromSite(marrow.look!));
  const home = data.nodes.find((n) => n.depth === 0)!;
  const html = (part: MiniPart) => miniHTML(home, Array.from({ length: 1 + home.secs.length }, () => part), { app: marrow.brief.site.name, data, tech: false, me: {}, email: '' });

  test('is the plan as a skeleton in the site\'s look: the nav with its call to action, bars and boxes where the words and pictures go', () => {
    const planned = html('plan');
    expect(planned).toContain('Shop the coffee');                       // the nav's call to action
    for (const l of ['Coffees', 'Wholesale', 'Visit']) expect(planned).toContain(`>${l}</i>`);
    for (const kind of ['hero', 'cards', 'band']) expect(planned).toContain(`s-sk--${kind}`);
    expect(planned).toContain('s-sk-img');
  });

  test('has no word of the page in it: no heading, no label, no sentence', () => {
    const planned = html('plan');
    for (const s of home.secs) {
      const sec = marrow.plan!.pages[0].sections.find((x) => x.id === s.id)!;
      if (sec.heading) expect(planned).not.toContain(sec.heading);
      if (s.label && !data.nav!.links.includes(s.label[0])) expect(planned).not.toContain(s.label[0]);   // (a section may share a name with a link)
    }
    expect(planned).not.toContain('s-build-raw');
    expect(html('raw')).toContain('s-build-raw');   // the dashed plan of a page being built keeps its labels
  });
});

describe('which tiles draw a page', () => {
  test('every status a project can be in has an answer', () => {
    const answers = ['DRAFTING', 'READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'LIVE', 'STOPPED', 'FAILED', 'ARCHIVED'].map((s) => tileNeed(s, true));
    expect(answers).toEqual(['sketch', 'sketch', 'full', 'page', 'page', 'full', 'page', 'page', 'page', 'sketch']);
  });
});
