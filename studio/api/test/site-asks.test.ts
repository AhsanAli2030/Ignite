import { afterEach, expect, test } from 'bun:test';
import { kitFit, siteBriefSchema, siteMapKey, type SiteBrief } from '../src/studio/shared';
import { interviewTools } from '../../builder/src/site/interviewer';
import { briefText } from '../../builder/src/site/common';

/**
 * What the person asked for, at the website interviewer's tools (docs/superpowers/specs/2026-11-30-website-asks-design.md): `said` is kept by
 * code, an ask's piece is a real kit name and its page a page of the Brief, a described site doesn't finish without its asks, and an ask whose
 * page is gone goes to the home page. The catalog, the planners' half and the report: `bun studio/builder/src/site/asks.ts --check`.
 */
const saved = process.env.STUDIO_ASKS;
afterEach(() => { if (saved === undefined) delete process.env.STUDIO_ASKS; else process.env.STUDIO_ASKS = saved; });

const DESCRIPTION = 'A website for my bakery in Bath: show our prices, where to find us, and count down to the opening day';
const whole = (): SiteBrief => siteBriefSchema.parse({
  site: { name: 'Crumb', oneLiner: 'Cakes and brunch, baked every morning in Bath', audience: 'People in Bath', primaryAction: { label: 'Visit us', goal: 'Come in' } },
  context: { industry: 'independent bakery', goals: 'More visits' },
  voice: { tone: 'Warm and plain' },
  pages: [
    { key: 'home', title: 'Home', path: '/', purpose: 'What we bake', sections: ['What we bake, in a line', 'Our prices, plainly'] },
    { key: 'visit', title: 'Visit', path: '/visit', purpose: 'Where we are', sections: ['Where to find us', 'When we are open'] },
  ],
  content: { story: 'Baked every morning.', offerings: [{ title: 'Sourdough', text: 'A loaf', price: '£4' }] },
  contact: { email: 'hello@crumb.test', address: '7 Little Orchard Lane, Bath' },
  design: { direction: 'Studio designs an original look' },
  motion: { level: 'calm', ideas: ['Loaves rising'] },
  seo: { title: 'Crumb', description: 'A bakery in Bath' },
});
const run = (brief = whole(), mode: 'open' | 'answers' | 'edit' = 'open') => {
  const events: Record<string, unknown>[] = [];
  const tools = interviewTools({ brief, mode, description: DESCRIPTION, out: (e) => { events.push(e); }, log: () => undefined });
  const update = async (patches: { path: string; value_json?: string; op?: 'remove'; match?: string }[]) => JSON.parse((await tools.updateBrief.handler({ patches })).content[0].text) as { applied: number; rejected: { path: string; reason: string }[] };
  return { tools, events, update };
};
const asksJson = (asks: unknown) => JSON.stringify(asks);

test('the description is kept in the Brief by code, as typed, and the model may not write it', async () => {
  const { tools, events, update } = run();
  tools.keepSaid(`  ${DESCRIPTION}\n`);
  expect(tools.brief.said).toBe(DESCRIPTION);
  expect(events).toEqual([{ type: 'brief.patch', path: 'said', value: DESCRIPTION }]);
  tools.keepSaid(DESCRIPTION);
  expect(events.length).toBe(1);   // written once
  const r = await update([{ path: 'said', value_json: '"A nicer description"' }]);
  expect(r.applied).toBe(0);
  expect(r.rejected[0].reason).toContain('kept by Studio');
  expect(tools.brief.said).toBe(DESCRIPTION);
});

test('asks are saved tidied: an id from the words, a path read as its page, the piece as the kit spells it', async () => {
  const { tools, events, update } = run();
  const r = await update([{ path: 'asks', value_json: asksJson([
    { said: 'show our prices', page: '/', piece: 'pricetable' },
    { id: 'find-us', said: 'where to find us', page: 'visit', piece: 'MapBlock' },
    { said: 'count down to the opening day', page: 'home', piece: 'Countdown' },
    { said: 'pay for a cake online', page: 'home', piece: 'PriceTable', cannot: 'a form that emails the order' },
  ]) }]);
  expect(r).toMatchObject({ applied: 1, rejected: [] });
  expect(tools.brief.asks).toEqual([
    { id: 'show-our-prices', said: 'show our prices', page: 'home', piece: 'PriceTable' },
    { id: 'find-us', said: 'where to find us', page: 'visit', piece: 'MapBlock' },
    { id: 'count-down-the', said: 'count down to the opening day', page: 'home', piece: 'Countdown' },
    { id: 'pay-for-cake', said: 'pay for a cake online', page: 'home', cannot: 'a form that emails the order' },
  ]);
  // what is saved is the tidied list, whole
  expect(events.find((e) => e.type === 'brief.patch')).toMatchObject({ path: 'asks', value: tools.brief.asks });
  // one more, appended: checked the same way, saved as the whole list
  const more = await update([{ path: 'asks.-', value_json: asksJson({ said: 'how we have grown since 2019', page: 'home', piece: 'line' }) }]);
  expect(more.applied).toBe(1);
  expect(tools.brief.asks?.at(-1)).toMatchObject({ piece: 'Chart:line', page: 'home' });
});

test('a piece that is not in the catalog, and a page that is not in the Brief, are refused with what to write instead', async () => {
  const { tools, update } = run();
  const piece = await update([{ path: 'asks', value_json: asksJson([{ said: 'photos of our cakes', page: 'home', piece: 'Gallery' }]) }]);
  expect(piece.applied).toBe(0);
  expect(piece.rejected[0].reason).toContain('did you mean GalleryGrid?');
  const page = await update([{ path: 'asks', value_json: asksJson([{ said: 'meet the bakers', page: 'team' }]) }]);
  expect(page.rejected[0].reason).toContain('there is no page "team" (the pages: home, visit)');
  const style = await update([{ path: 'asks', value_json: asksJson([{ said: 'a film of the kitchen', page: 'home', piece: 'VideoBand' }]) }]);
  expect(style.rejected[0].reason).toContain('the kit has no "VideoBand"');   // film is the Brief's `experience`, never an ask's piece
  expect(tools.brief.asks).toBeUndefined();
});

test('a described site does not finish without its asks; with them it does, and an ask whose page is gone goes to the home page', async () => {
  const { tools, events, update } = run(whole(), 'answers');
  const held = await tools.finish.handler({ summary: 'A bakery site.', decided: [] });
  expect(held.isError).toBe(true);
  expect(held.content[0].text).toContain('asks: record each concrete thing the person asked for');
  await update([{ path: 'asks', value_json: asksJson([{ said: 'where to find us', page: 'visit', piece: 'MapBlock' }]) }]);
  // the Visit page is taken out after the ask was recorded
  await update([{ path: 'pages', value_json: JSON.stringify(tools.brief.pages.filter((p) => p.key === 'home')) }]);
  const done = await tools.finish.handler({ summary: 'A bakery site.', decided: [] });
  expect(done.isError).toBeFalsy();
  expect(tools.ended).toBe('finished');
  expect(tools.brief.asks).toEqual([{ id: 'where-find', said: 'where to find us', page: 'home', piece: 'MapBlock' }]);
  expect(events.filter((e) => e.type === 'brief.patch' && e.path === 'asks').length).toBe(2);
});

test('a few words ask for nothing, and STUDIO_ASKS=off checks and keeps nothing', async () => {
  const short = interviewTools({ brief: whole(), mode: 'answers', description: 'A site for my bakery', out: () => undefined, log: () => undefined });
  expect((await short.finish.handler({ summary: 'A bakery site.', decided: [] })).isError).toBeFalsy();
  process.env.STUDIO_ASKS = 'off';
  const { tools, events } = run(whole(), 'answers');
  tools.keepSaid(DESCRIPTION);
  expect(events).toEqual([]);
  expect((await tools.finish.handler({ summary: 'A bakery site.', decided: [] })).isError).toBeFalsy();
  // a Brief that has them is read by the planners without them
  const asking = siteBriefSchema.parse({ ...whole(), said: DESCRIPTION, asks: [{ id: 'prices', said: 'show our prices', page: 'home', piece: 'PriceTable' }] });
  expect(briefText(asking)).not.toContain('show our prices');
  delete process.env.STUDIO_ASKS;
  expect(briefText(asking)).toContain('"said": "show our prices"');
  expect(briefText(asking)).toContain(DESCRIPTION);
});

test('a Brief made before asks reads as it did: no new fields, the same site-map key', () => {
  const old = whole();
  expect('said' in old).toBe(false);
  expect('asks' in old).toBe(false);
  expect(JSON.stringify(old)).not.toContain('"asks"');
  expect(siteMapKey(siteBriefSchema.parse(JSON.parse(JSON.stringify(old))))).toBe(siteMapKey(old));
});

test('a kind of organisation no recipe names gets no film or depth by rule; a matched kind keeps its parts', () => {
  const plain = siteBriefSchema.parse({ site: { name: 'Northgate', oneLiner: 'A weekly newsletter about local history', type: 'business' }, context: { industry: 'local history newsletter' } });
  expect(kitFit(plain)).toMatchObject({ kind: 'default', parts: [] });
  expect(kitFit(whole())).toMatchObject({ kind: 'venue', parts: ['cinematic', 'webgl'] });
  expect(kitFit(siteBriefSchema.parse({ site: { name: 'Hale & Co', oneLiner: 'Family law in Leeds' }, context: { industry: 'law firm' } }))).toMatchObject({ kind: 'sober', parts: ['depth'] });
});
