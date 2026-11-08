import { describe, expect, test } from 'bun:test';
import { briefSchema, emptyBrief, type Brief } from 'studio-shared';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { editPatches, interviewTurn } from '@/lib/mock/studio/interviewer';
import { siteEditPatches } from '@/lib/mock/studio/site/interviewer';
import { applyPatch, emptySiteBrief } from 'studio-shared';
import { briefSentences, briefThings, lc, linker, plainOf, type BriefSentence } from './sentences';

const harbour = BRIEFS.harbour;
const by = (s: BriefSentence[], id: string) => s.find((x) => x.id === id)!;
const withBrief = (over: Partial<Brief>) => briefSchema.parse({ ...harbour, ...over });
const get = (b: Brief, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], b);

describe('briefSentences: Harbour Clinics', () => {
  const s = briefSentences(harbour, 'technical');

  test('the people sentence names its roles as mentions', () => {
    const roles = by(s, 'roles');
    expect(roles.group).toBe('people');
    expect(roles.text).toContain('[[front desk|role:frontDesk]]');
    expect(roles.text).toBe('The [[front desk|role:frontDesk]], [[physio|role:physio]] and [[operations manager|role:manager]] use it. [[Patients|role:patient]] use it from outside the team.');
    expect(roles.bind).toBeUndefined();
    expect(roles.tech).toEqual([['roles', 'frontDesk · physio · manager · patient (public)']]);
  });

  test('the one line is a sentence bound to app.oneLiner', () => {
    const one = by(s, 'oneLiner');
    expect(one).toMatchObject({ group: 'intro', bind: 'app.oneLiner' });
    expect(plainOf(one.text)).toBe(harbour.app.oneLiner);
  });

  test('what it keeps, with a table row per record in Technical', () => {
    const keeps = by(s, 'keeps');
    expect(keeps.text).toBe('It keeps [[patients|rec:patient]], [[appointments|rec:appointment]], [[clinics|rec:clinic]] and [[invoices|rec:invoice]].');
    expect(keeps.tech!.map((r) => r[0])).toEqual(['patients', 'appointments', 'clinics', 'invoices']);
    expect(keeps.tech![0][1]).toContain('clinic_id → clinics');
  });

  test('a lifecycle reads as its path and what else can happen; Technical adds the moves', () => {
    const flow = by(s, 'flow-appointment');
    expect(flow.text).toBe('An [[appointment|rec:appointment]] is booked, checked in, then seen. It can be cancelled or missed.');
    expect(flow.tech![0]).toEqual(['status', 'BOOKED → CHECKED_IN → SEEN · CANCELLED · MISSED']);
    expect(flow.tech!.map((r) => r[0])).toEqual(['status', 'checkIn', 'complete', 'cancel', 'markMissed']);
    expect(flow.tech![3][1]).toBe('BOOKED → CANCELLED · frontDesk, patient · Cancel at least 24 hours before');
  });

  test('a rule is its own words, linked, and bound to its field', () => {
    const rule = by(s, 'rule-0');
    expect(rule.text).toBe('A [[physio|role:physio]] is never booked twice at once');
    expect(rule.bind).toBe('rules.0.text');
    expect(rule.tech).toEqual([['rule', 'validation']]);
    expect(by(s, 'rule-1').text).toBe('[[Patients|role:patient]] can move or cancel up to 24 hours before');
  });

  test('a screen starts its role’s sentence, in the pages’ own ids (kebab keys)', () => {
    const today = by(s, 'screen-today');
    expect(today.text).toBe('The [[front desk|role:frontDesk]] starts on [[Today|page:today]]: the day’s [[appointments|rec:appointment]], by [[clinic|rec:clinic]]: who is next, who is waiting, who is still to pay.');
    expect(today.bind).toBeUndefined();
    expect(today.tech).toEqual([['/today', 'dashboard · frontDesk · manager']]);
    expect(by(s, 'screen-my-day').text).toContain('[[My day|page:my-day]]');
    expect(by(s, 'screen-sign-in').text.startsWith('[[Sign in|page:sign-in]]: ')).toBe(true);
  });

  test('a page shared with a record is a page where the sentence says it is one', () => {
    // "Appointments" is a record's word, so only the explicit mention is the page
    expect(by(s, 'screen-appointments').text.startsWith('[[Appointments|page:appointments]]: the week by [[physio|role:physio]] and day')).toBe(true);
  });

  test('messages and the look', () => {
    expect(by(s, 'notify-0').text).toBe('When an [[appointment|rec:appointment]] is booked, moved or cancelled, tell the [[patient|role:patient]], by text.');
    const look = by(s, 'look');
    expect(look.bind).toBe('design.direction');
    expect(look.tech).toEqual([['colours', '#F6F8F7 · #14211F · #1F7A6D'], ['type', 'Fraunces, Inter']]);
  });

  test('sentences come in the sections’ order, and ids are unique', () => {
    expect(s.map((x) => x.group)).toEqual([...s.map((x) => x.group)].sort((a, b) => ['intro', 'people', 'how', 'screens', 'messages', 'look'].indexOf(a) - ['intro', 'people', 'how', 'screens', 'messages', 'look'].indexOf(b)));
    expect(new Set(s.map((x) => x.id)).size).toBe(s.length);
  });

  test('Simple has no Technical rows', () => {
    expect(briefSentences(harbour, 'simple').every((x) => !('tech' in x))).toBe(true);
    expect(briefSentences(harbour).length).toBe(s.length);
  });
});

describe('briefSentences: other briefs', () => {
  test('a purpose that already starts with its page’s name is the sentence, bound to the purpose', () => {
    const b = withBrief({ screens: harbour.screens.map((x) => (x.key === 'today' ? { ...x, purpose: 'Today lists the day’s appointments' } : x)) });
    const today = by(briefSentences(b), 'screen-today');
    expect(today.bind).toBe('screens.0.purpose');
    expect(plainOf(today.text)).toBe('Today lists the day’s appointments');
  });

  test('a role description that is already about its role is a sentence bound to the description', () => {
    const b = withBrief({ roles: harbour.roles.map((r) => (r.key === 'patient' ? { ...r, description: 'Patients book online, without an account' } : r)) });
    const one = by(briefSentences(b), 'role-patient');
    expect(one.bind).toBe('roles.0.description');
    expect(one.text).toBe('[[Patients|role:patient]] book online, without an account');
  });

  test('every bound sentence is exactly its field, in every fixture brief', () => {
    for (const [slug, b] of Object.entries(BRIEFS)) {
      for (const s of briefSentences(b)) {
        if (s.bind) expect([slug, s.id, plainOf(s.text)]).toEqual([slug, s.id, get(b, s.bind)]);
      }
    }
  });

  test('an empty brief has no sentences and does not throw', () => {
    expect(briefSentences(emptyBrief(), 'technical')).toEqual([]);
    expect(briefThings(emptyBrief())).toEqual([]);
  });

  test('titles that look like markup stay one mention', () => {
    const b = withBrief({ screens: [{ key: 'odd', title: 'A|B [x]', roles: [], purpose: 'Odd one', kind: 'list' }] });
    const t = by(briefSentences(b), 'screen-odd').text;
    expect(t.match(/\[\[/g)).toHaveLength(1);
    expect(t).toBe('[[A B  x |page:odd]]: odd one.');
  });

  test('a role and a record of the same name: the person keeps the word, the record is "… record" in the menu', () => {
    const things = briefThings(harbour);
    expect(things.find((t) => t.ref === 'rec:patient')).toMatchObject({ name: 'Patient record', words: [] });
    expect(things.find((t) => t.ref === 'rec:appointment')!.words).toEqual(['appointment', 'appointments']);
    expect(things.find((t) => t.ref === 'role:frontDesk')!.words).toEqual(['front desk', 'front desks']);
    expect(things.find((t) => t.ref === 'page:my-day')).toMatchObject({ name: 'My day', kind: 'page', tech: '/my-day', words: [] });
  });
});

describe('linker', () => {
  const link = linker(briefThings(harbour));
  test('links whole words, longest first, and leaves mentions alone', () => {
    expect(link('Physios and the front desk')).toBe('[[Physios|role:physio]] and the [[front desk|role:frontDesk]]');
    expect(link('physiotherapy')).toBe('physiotherapy');
    expect(link('A [[physio|role:physio]] sees a patient')).toBe('A [[physio|role:physio]] sees a [[patient|role:patient]]');
  });
  test('a page is linked by its exact name, and only if nobody else has the name', () => {
    expect(link('Open Today first')).toBe('Open [[Today|page:today]] first');
    expect(link('open today first')).toBe('open today first');
    expect(link('The Appointments tab')).toBe('The [[Appointments|rec:appointment]] tab');   // a record has the word: no page link
  });
});

describe('the mock interviewer reads words written into a brief (an edit, not an answer)', () => {
  test('free words become a rule, not the one line', () => {
    const patches = editPatches(harbour, 'Physios never see two patients at once');
    expect(patches).toEqual([{ path: 'rules.-', value: expect.objectContaining({ text: 'Physios never see two patients at once' }) }]);
  });

  test('"Take out: X" removes the list item that says X, by its words and where it is', () => {
    const last = harbour.rules.length - 1;
    expect(editPatches(harbour, `Take out: ${harbour.rules[last].text}`)).toEqual([{ op: 'remove', path: `rules.${last}`, match: harbour.rules[last].text }]);
    expect(editPatches(harbour, `take out:   ${harbour.notifications[0].when}`)).toEqual([{ op: 'remove', path: 'notifications.0', match: harbour.notifications[0].when }]);
    const held = (...texts: string[]) => ({ ...harbour, openQuestions: texts.map((text) => ({ text, label: '', about: '' })) });
    expect(editPatches(held('Who pays?', 'When?'), 'Take out: When?')).toEqual([{ op: 'remove', path: 'openQuestions.1', match: 'When?' }]);
  });

  test('words that end in a question mark are an open question, not a rule: labelled as the map would and about the first thing they name', () => {
    expect(editPatches(harbour, 'Who pays when an appointment is missed?')).toEqual([
      { path: 'openQuestions.-', value: { text: 'Who pays when an appointment is missed?', label: 'Who pays when an appointment is…?', about: 'rec:appointment' } },
    ]);
    expect(editPatches(harbour, '  Does the front desk work Sundays?  ')[0]).toEqual({ path: 'openQuestions.-', value: { text: 'Does the front desk work Sundays?', label: 'Does the front desk work Sundays?', about: 'role:frontDesk' } });
    expect(editPatches(harbour, 'Why?')).toEqual([{ path: 'openQuestions.-', value: { text: 'Why?', label: 'Why?', about: '' } }]);   // it names nothing: no ref
    expect(editPatches(harbour, 'Is that all? ')[0]).toMatchObject({ path: 'openQuestions.-' });   // trailing space after the mark is still a question
    expect(editPatches(harbour, 'Physios never see two patients at once?')[0]).toMatchObject({ path: 'openQuestions.-' });
    expect(editPatches(harbour, 'Who asks? Nobody.')[0]).toMatchObject({ path: 'rules.-' });   // a question in the middle of words is a statement
  });

  test('a stored question that is an object is taken out by its words, and a question just recorded is found by them', () => {
    const recorded = applyPatch(harbour, editPatches(harbour, 'Who pays when an appointment is missed?')[0] as never);
    expect(recorded.openQuestions.at(-1)).toMatchObject({ text: 'Who pays when an appointment is missed?', about: 'rec:appointment' });
    expect(editPatches(recorded, 'Take out: Who pays when an appointment is missed?')).toEqual([{ op: 'remove', path: `openQuestions.${recorded.openQuestions.length - 1}`, match: 'Who pays when an appointment is missed?' }]);
  });

  test('"Take out:" of words nothing says is nothing to do, not a rule that says "take out"', () => {
    expect(editPatches(harbour, 'Take out: Words nobody wrote')).toEqual([]);
  });

  test('a website: a removal one object down (a motion idea) is found, other words are a motion idea', () => {
    const site = { ...emptySiteBrief(), motion: { level: 'lively' as const, ideas: ['Sections fade up', 'Gentle hover'] } };
    expect(siteEditPatches(site, 'Take out: Gentle hover')).toEqual([{ op: 'remove', path: 'motion.ideas.1', match: 'Gentle hover' }]);
    expect(siteEditPatches(site, 'Cards lift when you hover')).toEqual([{ path: 'motion.ideas.-', value: 'Cards lift when you hover' }]);
    expect(siteEditPatches(site, 'Is there a page for the press?')).toEqual([{ path: 'openQuestions.-', value: { text: 'Is there a page for the press?', label: 'Is there a page for the press?', about: expect.any(String) } }]);
    expect(siteEditPatches(site, 'Take out: nothing like this')).toEqual([]);
  });

  test('words sent after the closing line (it asks nothing) are read as an edit; an answer to a question is still an answer', () => {
    const closing = interviewTurn(harbour, 'purpose', 'Physios never see two patients at once', applyPatch, true);
    expect(closing.patches.map((p) => p.path)).toEqual(['rules.-']);
    const asked = interviewTurn(harbour, 'purpose', 'Physios never see two patients at once', applyPatch);
    expect(asked.patches.map((p) => p.path)).toEqual(['app.oneLiner']);   // the answer to a question about the purpose: no longer special-cased
  });
});

describe('lc: a sentence’s first word in the middle of another', () => {
  test('a capitalised word is lower-cased, and so is a leading one-letter "A"', () => {
    expect(lc('Today’s patients')).toBe('today’s patients');
    expect(lc('A visit to the coffee list')).toBe('a visit to the coffee list');
    expect(lc('A')).toBe('A');   // the bare letter is not an article
  });
  test('"I", acronyms and words that are already lower case stay', () => {
    expect(lc('I will pay')).toBe('I will pay');
    expect(lc('SMS reminders')).toBe('SMS reminders');
    expect(lc('API keys')).toBe('API keys');
    expect(lc('already lower')).toBe('already lower');
    expect(lc('')).toBe('');
  });
});
