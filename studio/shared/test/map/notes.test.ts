import { describe, expect, test } from 'bun:test';
import { BRIEFS } from '../../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../../web/src/lib/mock/studio/site/fixtures';
import { askLabel, cleanAsk, mapFromBrief, mapFromSite, nodeOfRef, problems, questionNotes, type MapData, type OpenQuestion } from '../../src';

/**
 * The open questions as notes on the flow map (item 6): where each hangs, what the map says of it, and that a map with the notes
 * added is still one the engine can lay out. Harbour's lanes: Patient (Book online), Front desk (Appointments, Today, Patients, Invoices),
 * Physio (My day), Operations manager (Clinics); the journey runs Book online → Today (down Patient's lane, then across) and Today →
 * My day (across, then down Physio's lane into its top).
 */
const harbour = BRIEFS.harbour;
const q = (text: string, about = '', label = ''): OpenQuestion => ({ text, label, about });
const none = { openQuestions: [] as OpenQuestion[] };
const at = (m: MapData, id: string) => m.nodes.find((n) => n.id === id)!;
/** The map as the page draws it with the notes: the notes, their edges and the columns they need. */
const drawn = (d: MapData, r: ReturnType<typeof questionNotes>): MapData => ({ ...d, notes: r.notes, edges: [...d.edges, ...r.edges], cols: r.cols });

describe('nodeOfRef', () => {
  const d = mapFromBrief(harbour);

  test('a page is the node of its key, its kebab case or its route', () => {
    expect([nodeOfRef(d, 'page:today'), nodeOfRef(d, 'page:my-day'), nodeOfRef(d, 'page:myDay'), nodeOfRef(d, 'page:/appointments')]).toEqual(['today', 'my-day', 'my-day', 'appointments']);
  });

  test('a person is the first screen in their lane, by column', () => {
    expect([nodeOfRef(d, 'role:frontDesk'), nodeOfRef(d, 'role:physio'), nodeOfRef(d, 'role:patient')]).toEqual(['appointments', 'my-day', 'book']);
    const moved = { ...d, nodes: d.nodes.map((n) => (n.id === 'appointments' ? { ...n, col: 3 } : n)) };
    expect(nodeOfRef(moved, 'role:frontDesk')).toBe('today');   // the lowest column, not the first listed
  });

  test('a record is the screen about it, else the first that shows it', () => {
    expect(nodeOfRef(d, 'rec:appointment')).toBe('appointments');
    expect(nodeOfRef(d, 'rec:patient')).toBe('patients');   // Appointments shows patients too, and comes first; the Patients screen is about them
    expect(nodeOfRef(d, 'rec:clinic')).toBe('clinics');
    const shown = { ...d, nodes: d.nodes.filter((n) => n.id !== 'patients') };
    expect(nodeOfRef(shown, 'rec:patient')).toBe('appointments');
  });

  test('a ref that names nothing, is not a ref, or names the sign-in gate is null', () => {
    for (const ref of ['page:nowhere', 'role:ghost', 'rec:ghost', 'page:sign-in', 'sign-in', 'thing:today', 'page:', '', null, undefined]) expect(nodeOfRef(d, ref)).toBeNull();
  });
});

describe('askLabel', () => {
  test('a short question is its first clause, ended with a question mark', () => {
    expect(askLabel('Who pays?')).toBe('Who pays?');
    expect(askLabel('Who pays: the clinic or the patient?')).toBe('Who pays?');
    expect(askLabel('Is a leave day covered — for the lock rule?')).toBe('Is a leave day covered?');
  });

  test('a long one is cut at a word, 32 characters at most before the ellipsis', () => {
    const label = askLabel('Should a recorded leave day count as covered for the lock rule?');
    expect(label).toBe('Should a recorded leave day…?');
    expect(label.replace('…?', '').length).toBeLessThanOrEqual(32);
    expect(askLabel('Supercalifragilisticexpialidocious-and-more-and-more?')).toBe('Supercalifragilisticexpialidocio…?');   // no word to cut at: cut in the word
    expect(askLabel('A'.repeat(32) + ' next?')).toBe(`${'A'.repeat(32)}…?`);   // a word that ends exactly at 32 stays whole
  });
});

describe('cleanAsk', () => {
  test('a label is trimmed and cut at 60 characters, a ref is kept when it has a ref’s shape', () => {
    expect(cleanAsk({ label: '  Who hears about changes?  ', about: ' rec:appointment ' })).toEqual({ label: 'Who hears about changes?', about: 'rec:appointment' });
    expect(cleanAsk({ label: 'x'.repeat(80) }).label).toHaveLength(60);
    for (const about of ['page:today', 'role:frontDesk', 'page:/visit']) expect(cleanAsk({ about }).about).toBe(about);
  });

  test('anything that is not words, and a ref that is not one, is empty', () => {
    expect(cleanAsk({})).toEqual({ label: '', about: '' });
    expect(cleanAsk({ label: 7, about: ['page:today'] })).toEqual({ label: '', about: '' });
    for (const about of ['today', 'page:', 'thing:today', 'page:to day', 'the appointments page', '']) expect(cleanAsk({ about }).about).toBe('');
  });
});

describe('questionNotes: Harbour', () => {
  const d = mapFromBrief(harbour);

  test('the open question: state ask, in the anchor’s column in the nearest free lane, with the soft edge from its screen', () => {
    const r = questionNotes(none, d, { text: 'Who should hear when an appointment changes?', label: 'Who hears about changes?', about: 'rec:appointment' });
    expect(r.notes).toEqual([{
      id: 'q-open', kind: 'ask', t: ['Who hears about changes?', 'Who hears about changes?'], tip: 'Who should hear when an appointment changes?',
      uses: ['appointment'], anchor: 'appointments', lane: 2, col: 0, asking: true,
    }]);
    expect(r.edges).toEqual([{ id: 'qe-q-open', a: 'appointments', b: 'note:q-open', path: 'note', kind: 'soft' }]);
    expect(at(d, 'appointments')).toMatchObject({ lane: 1, col: 0 });
    expect(r.cols).toBe(d.cols);
  });

  test('each of the brief’s open questions follows, in the order they are held, raw (not asking), with the index for an id', () => {
    const r = questionNotes({ openQuestions: [q('Who pays?', 'page:invoices', 'Who pays?'), q('Leave counts?', 'role:physio')] }, d, { text: 'Open one?', about: 'page:book' });
    expect(r.notes.map((n) => [n.id, n.anchor, !!n.asking])).toEqual([['q-open', 'book', true], ['q-0', 'invoices', false], ['q-1', 'my-day', false]]);
    expect(r.edges.map((e) => e.id)).toEqual(['qe-q-open', 'qe-q-0', 'qe-q-1']);
  });

  test('the free-cell rule: the anchor’s column; the lane below wins a tie; a node, an earlier note and a line take a cell', () => {
    // Appointments (lane 1, column 0): Book online holds (0, 0) and Clinics (3, 0), so Physio's cell is the only one free in the column
    const a = questionNotes({ openQuestions: [q('One?', 'page:appointments'), q('Two?', 'page:appointments'), q('Three?', 'page:appointments')] }, d);
    expect(a.notes.map((n) => [n.lane, n.col])).toEqual([[2, 0], [1, 4], [1, 5]]);   // then none is free: the anchor's lane, past its last screen
  });

  test('a line is not a free cell: the journey’s runs are skipped, then the anchor’s lane to the right', () => {
    // Today (lane 1, column 1): (0, 1) is where Book online’s run comes down to Today, (2, 1) where the run to My day crosses, (3, 1) is free
    const r = questionNotes({ openQuestions: [q('If they miss it?', 'page:today')] }, d);
    expect(r.notes[0]).toMatchObject({ anchor: 'today', lane: 3, col: 1 });
  });

  test('a lane at the same distance above and below: the one below', () => {
    const lonely = { ...d, nodes: d.nodes.filter((n) => ['today', 'patients'].includes(n.id) || n.gate), edges: [] };   // nothing in lanes 0, 2 and 3, and no lines
    expect(questionNotes({ openQuestions: [q('Which?', 'page:today')] }, lonely).notes[0]).toMatchObject({ lane: 2, col: 1 });
    expect(questionNotes({ openQuestions: [q('Which?', 'page:today'), q('Again?', 'page:today')] }, lonely).notes.map((n) => n.lane)).toEqual([2, 0]);   // then the lane above, then 3 (distance 2)
  });

  test('overflow: no lane free in the column puts it in the anchor’s lane to the right, and the board grows a column', () => {
    const r = questionNotes({ openQuestions: [q('Who?', 'page:invoices')] }, d);   // Invoices is Front desk’s fourth screen: column 3
    expect(r.notes[0]).toMatchObject({ lane: 2, col: 3 });   // free below
    const full = { ...d, nodes: d.nodes.map((n) => (n.id === 'my-day' ? { ...n, col: 3 } : n.id === 'clinics' ? { ...n, col: 3 } : n.id === 'book' ? { ...n, col: 3 } : n)) };
    const r2 = questionNotes({ openQuestions: [q('Who?', 'page:invoices')] }, full);
    expect(r2.notes[0]).toMatchObject({ lane: 1, col: 4 });
    expect(r2.cols).toBe(5);
    expect(r2.edges[0].path).toBe('u');   // in the anchor’s own lane the edge runs along it
  });

  test('ten open questions about one screen each find their own cell and the board grows', () => {
    const many = Array.from({ length: 10 }, (_, i) => q(`Question ${i}?`, 'page:today'));
    const r = questionNotes({ openQuestions: many }, d);
    expect(r.notes).toHaveLength(10);
    expect(new Set(r.notes.map((n) => `${n.lane}:${n.col}`)).size).toBe(10);
    expect(r.cols).toBeGreaterThan(d.cols);
    expect(problems(drawn(d, r))).toEqual([]);
  });

  test('no anchor, no note: nothing about, a ref that names nothing, and no match', () => {
    expect(questionNotes({ openQuestions: [q('Why?'), q('Why not?', 'page:nowhere'), q('Which?', 'role:ghost')] }, d, { text: 'How?', about: 'rec:ghost' })).toEqual({ notes: [], edges: [], cols: d.cols });
  });

  test('the text match anchors what `about` does not; a bad `about` falls back to it, then to nothing', () => {
    const match = (text: string) => (/today/i.test(text) ? 'page:today' : null);
    const r = questionNotes({ openQuestions: [q('What shows on Today?'), q('Bad ref about Today?', 'page:nowhere'), q('Nothing here?', 'page:nowhere')] }, d, null, match);
    expect(r.notes.map((n) => [n.id, n.anchor])).toEqual([['q-0', 'today'], ['q-1', 'today']]);
    expect(r.notes.every((n) => n.uses.length === 0)).toBe(true);
    expect(questionNotes({ openQuestions: [q('Which?', 'page:book')] }, d, null, () => 'page:today').notes[0].anchor).toBe('book');   // `about` first
    const recMatch = questionNotes({ openQuestions: [q('Invoices?')] }, d, null, () => 'rec:invoice').notes[0];
    expect(recMatch).toMatchObject({ anchor: 'invoices', uses: ['invoice'] });
  });

  test('a held question that says the open question’s words is not drawn twice', () => {
    const r = questionNotes({ openQuestions: [q('Who hears?', 'page:today'), q('Leave?', 'page:today')] }, d, { text: ' Who hears? ', about: 'page:book' });
    expect(r.notes.map((n) => [n.id, n.tip])).toEqual([['q-open', 'Who hears?'], ['q-1', 'Leave?']]);   // keeps its index in the brief
  });

  test('the label is the brief’s, else made from the words', () => {
    const r = questionNotes({ openQuestions: [q('Should a recorded leave day count as covered for the lock rule?', 'page:today', 'Leave counts as covered?'), q('Should a recorded leave day count as covered for the lock rule?', 'page:today')] }, d);
    expect(r.notes.map((n) => n.t[0])).toEqual(['Leave counts as covered?', 'Should a recorded leave day…?']);
    expect(r.notes[1].tip).toBe('Should a recorded leave day count as covered for the lock rule?');   // the tooltip is whole
  });

  test('an empty map has no notes; a map with only the gate has none either', () => {
    const empty = mapFromBrief({ ...harbour, screens: [], roles: [], records: [], lifecycles: [] });
    expect(empty.nodes).toEqual([]);
    expect(questionNotes({ openQuestions: [q('Who?', 'page:today')] }, empty, { text: 'Why?', about: 'role:x' })).toEqual({ notes: [], edges: [], cols: empty.cols });
  });

  test('problems() is empty for the Harbour map with its notes, whatever they are about', () => {
    const held = [q('Who pays?', 'page:invoices'), q('When?', 'role:physio'), q('Which clinic?', 'rec:clinic'), q('And?', 'page:today'), q('Where?', 'page:book')];
    const r = questionNotes({ openQuestions: held }, d, { text: 'Who hears?', label: 'Who hears about changes?', about: 'rec:appointment' });
    expect(r.notes).toHaveLength(6);
    expect(problems(drawn(d, r))).toEqual([]);
  });

  test('no two notes share a cell, none sits on a screen', () => {
    const r = questionNotes({ openQuestions: ['page:today', 'page:today', 'page:appointments', 'page:patients', 'page:invoices', 'role:physio', 'role:manager'].map((a, i) => q(`Q${i}?`, a)) }, d);
    const cells = [...d.nodes.filter((n) => !n.gate).map((n) => `${n.lane}:${n.col}`), ...r.notes.map((n) => `${n.lane}:${n.col}`)];
    expect(new Set(cells).size).toBe(cells.length);
  });

  test('a note that sits on a screen, or on another note, is a problem', () => {
    const r = questionNotes({ openQuestions: [q('One?', 'page:today'), q('Two?', 'page:today')] }, d);
    const onScreen = { ...drawn(d, r), notes: r.notes.map((n, i) => (i ? { ...n, lane: 1, col: 0 } : n)) };
    expect(problems(onScreen)).toContain('note q-1 sits on a screen');
    const onNote = { ...drawn(d, r), notes: r.notes.map((n) => ({ ...n, lane: 3, col: 2 })) };
    expect(problems(onNote)).toContain('note q-1 sits on note q-0');
    expect(problems({ ...drawn(d, r), notes: r.notes.map((n) => ({ ...n, anchor: 'nowhere' })) })).toContain('note q-0 has no anchor');
  });
});

describe('questionNotes: a website', () => {
  const { brief, plan } = SITES.find((s) => s.slug === 'marrowgrain')!;
  const d = mapFromSite(brief);   // the brief stage: its pages by name, with no sections yet

  test('a tree has no cells: the note is about a page and has neither lane nor column, and the edge runs straight down', () => {
    const r = questionNotes({ openQuestions: [q('The address?', 'page:visit', 'The address for Visit?')] }, d, { text: 'Which coffees?', label: 'Which coffees?', about: 'page:coffees' });
    expect(r.notes.map((n) => [n.id, n.anchor, n.lane, n.col, !!n.asking])).toEqual([['q-open', 'coffees', undefined, undefined, true], ['q-0', 'visit', undefined, undefined, false]]);
    expect(r.edges.map((e) => [e.a, e.b, e.path, e.kind])).toEqual([['coffees', 'note:q-open', 'u', 'soft'], ['visit', 'note:q-0', 'u', 'soft']]);
    expect(r.cols).toBe(d.cols);
    expect(problems(drawn(d, r))).toEqual([]);
  });

  test('a form is a record: its page is the one with the section that uses it, once the plan has sections; a role names nothing on a website', () => {
    const planned = mapFromSite(brief, plan), form = planned.records[0].id;
    expect(questionNotes({ openQuestions: [q('Who gets it?', `rec:${form}`)] }, planned).notes.map((n) => n.anchor)).toEqual([planned.nodes.find((n) => n.secs.some((s) => s.uses[0] === form))!.id]);
    expect(questionNotes({ openQuestions: [q('Who gets it?', `rec:${form}`)] }, d).notes).toEqual([]);   // the brief stage has no sections to show it in
    expect(questionNotes({ openQuestions: [q('Who?', 'role:owner')] }, d).notes).toEqual([]);
  });

  test('a website’s page key, in its own case, is found', () => {
    const camel = { ...d, nodes: d.nodes.map((n) => (n.id === 'visit' ? { ...n, id: 'visitUs' } : n)), edges: [] };
    expect(nodeOfRef(camel, 'page:visitUs')).toBe('visitUs');
  });
});
