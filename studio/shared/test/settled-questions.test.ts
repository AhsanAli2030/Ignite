import { describe, expect, test } from 'bun:test';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { applyPatch, applySitePatch, mapFromBrief, mapFromSite, questionNotes, type BriefPatch, type SiteBrief } from '../src';

/**
 * A website's held questions are facts the person settles on the Brief page ("Order email?"). Nothing took one out when the fact was written
 * (the real run's Build map kept it): a question that names the brief path of its fact (`fact`) goes, with its note on the map, when a write
 * gives that path a value.
 */
const site = () => { const b = structuredClone(SITES.find((f) => f.slug === 'marrowgrain')!.brief) as SiteBrief; b.contact.email = ''; return b; };
const held = { text: 'Email address for collection orders', label: 'Order email?', about: 'page:visit', fact: 'contact.email' };
const other = { text: 'Opening hours for the Visit page', label: 'The opening hours?', about: 'page:visit', fact: 'content.places.0.hours' };
const noFact = { text: 'Who answers the wholesale form?', label: 'Who answers?', about: 'page:wholesale' };
const holding = (...qs: Record<string, string>[]) => ({ ...site(), openQuestions: qs });
const noteIds = (b: SiteBrief) => questionNotes(b, mapFromSite(b)).notes.map((n) => n.id);

describe('a held question whose fact gets a value', () => {
  test('goes when the fact is written, and the others stay', () => {
    const b = holding(held, noFact, other);
    expect(noteIds(b)).toHaveLength(3);
    const now = applySitePatch(b, { path: 'contact.email', value: 'orders@marrowgrain.example' });
    expect(now.openQuestions.map((q) => q.label)).toEqual(['Who answers?', 'The opening hours?']);
    expect(noteIds(now)).toHaveLength(2);   // its note is not on the map
  });

  test('a write under the fact or over it settles it too; a write to another path does not', () => {
    expect(applySitePatch(holding(held), { path: 'contact', value: { ...site().contact, email: 'a@b.example' } }).openQuestions).toEqual([]);
    const under = { ...held, fact: 'contact.forms.0' };
    expect(applySitePatch(holding(under), { path: 'contact.forms.0.sendTo', value: 'x@y.example' }).openQuestions).toEqual([]);
    expect(applySitePatch(holding(held), { path: 'contact.phone', value: '+351 21 000 0000' }).openQuestions).toHaveLength(1);
  });

  test('a blank write, and a value the path held when the question was held, settle nothing; a new value does', () => {
    expect(applySitePatch(holding(held), { path: 'contact.email', value: '  ' }).openQuestions).toHaveLength(1);
    const had = { ...site(), contact: { ...site().contact, email: 'old@example.com' }, openQuestions: [held] };
    expect(applySitePatch(had, { path: 'contact.email', value: 'old@example.com' }).openQuestions).toHaveLength(1);
    expect(applySitePatch(had, { path: 'contact.email', value: 'new@example.com' }).openQuestions).toEqual([]);
  });

  test('a question without a fact, or holding a question, stays; a removal never settles one', () => {
    expect(applySitePatch(holding(noFact), { path: 'contact.email', value: 'a@b.example' }).openQuestions).toEqual([{ ...noFact }]);
    const added = applySitePatch(site(), { path: 'openQuestions.-', value: held });
    expect(added.openQuestions).toHaveLength(1);   // the question's own path is filled or not: adding it settles nothing
    const filled = { ...holding(held), contact: { ...site().contact, email: 'a@b.example' } };
    expect(applySitePatch(filled, { op: 'remove', path: 'contact.forms.0' }).openQuestions).toHaveLength(1);
  });

  test('a batch applied one patch at a time (the API’s, the page’s) settles it the same way, in whatever order the question came', () => {
    const patches: BriefPatch[] = [{ path: 'openQuestions.-', value: held }, { path: 'contact.email', value: 'a@b.example' }, { path: 'openQuestions.-', value: noFact }];
    expect(patches.reduce(applySitePatch, site()).openQuestions.map((q) => q.label)).toEqual(['Who answers?']);
  });
});

describe('an app’s held question', () => {
  test('goes when its fact is written, off the map as well', () => {
    const b = { ...structuredClone(BRIEFS.harbour), openQuestions: [{ text: 'Which currency do invoices use?', label: 'Which currency?', about: 'page:invoices', fact: 'app.currency' }] };
    expect(questionNotes(b, mapFromBrief(b)).notes).toHaveLength(1);
    const now = applyPatch(b, { path: 'app.currency', value: 'EUR' });
    expect(now.app.currency).toBe('EUR');
    expect(now.openQuestions).toEqual([]);
    expect(questionNotes(now, mapFromBrief(now)).notes).toEqual([]);
  });
});
