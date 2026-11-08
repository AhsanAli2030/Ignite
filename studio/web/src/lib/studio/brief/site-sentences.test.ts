import { describe, expect, test } from 'bun:test';
import { emptySiteBrief } from 'studio-shared';
import { SITES } from '@/lib/mock/studio/site/fixtures';
import { plainOf } from './sentences';
import { siteSentences, siteThings, SITE_GROUPS } from './site-sentences';

const marrow = SITES.find((s) => s.slug === 'marrowgrain')!.brief;
const by = (id: string) => siteSentences(marrow).find((s) => s.id === id)!;

test('the main action reads as one sentence: its goal’s "A" is a lower-case article after the colon', () => {
  expect(plainOf(by('action').text)).toBe('The main action is “Shop the coffee”: a visit to the coffee list, then a wholesale enquiry for trade.');
});

describe('siteSentences: Marrow & Grain', () => {
  const all = siteSentences(marrow);
  test('every sentence is in a section the document has, in its order', () => {
    const groups = new Set<string>(SITE_GROUPS.map(([k]) => k));
    expect(all.every((s) => s.group === 'intro' || groups.has(s.group))).toBe(true);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    const order = SITE_GROUPS.map(([k]) => k as string), at = all.filter((s) => s.group !== 'intro').map((s) => order.indexOf(s.group));
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
  test('the sentences that are one field of the brief are bound to it', () => {
    expect(by('oneLiner')).toMatchObject({ group: 'intro', bind: 'site.oneLiner', text: marrow.site.oneLiner });
    expect(plainOf(by('story').text)).toBe(marrow.content.story);
    expect(by('story').bind).toBe('content.story');
    expect(all.filter((s) => s.bind).map((s) => s.bind)).toEqual(expect.arrayContaining(['site.oneLiner', 'content.story', 'design.direction']));
    expect(by('audience').bind).toBeUndefined();   // composed: an edit goes to Studio in the person’s words
  });
  test('a page is a mention of its node, with its purpose; a form is a mention of its record', () => {
    expect(by('page-wholesale').text).toMatch(/^\[\[Wholesale\|page:wholesale\]\]: /);
    expect(by('form-wholesale').text).toMatch(/\[\[wholesale enquiry form\|rec:wholesale\]\] collects café name/);
    expect(by('form-wholesale').text).toContain('sends it to trade@marrowandgrain.co.uk');
    expect(siteThings(marrow).map((t) => [t.ref, t.kind])).toEqual([['page:home', 'page'], ['page:coffees', 'page'], ['page:wholesale', 'page'], ['page:visit', 'page'], ['rec:wholesale', 'record'], ['rec:newsletter', 'record']]);
  });
  test('Technical adds each sentence’s rows (the path and its sections; the fields); Simple has none', () => {
    expect(by('page-wholesale').tech).toBeUndefined();
    const tech = siteSentences(marrow, 'technical').find((s) => s.id === 'page-wholesale')!.tech!;
    expect(tech[0]).toEqual(['/wholesale', '3 sections']);
    expect(siteSentences(marrow, 'technical').find((s) => s.id === 'form-wholesale')!.tech!.map(([k]) => k)).toEqual(['cafe', 'name', 'email', 'volume', 'message', 'success']);
  });
});

test('an empty brief: no section without a sentence, nothing breaks', () => {
  const b = emptySiteBrief();
  const s = siteSentences(b);
  expect(s.map((x) => x.id)).toEqual(['style', 'motion']);
  expect(siteThings(b)).toEqual([]);
});

test('open questions are bound list items, in their own section', () => {
  const b = { ...marrow, openQuestions: [{ text: 'Who runs the café on Sundays?', label: 'Who runs Sundays?', about: 'page:visit' }] };
  expect(siteSentences(b).find((s) => s.id === 'open-0')).toMatchObject({ group: 'open', bind: 'openQuestions.0.text', text: 'Who runs the café on Sundays?' });
});
