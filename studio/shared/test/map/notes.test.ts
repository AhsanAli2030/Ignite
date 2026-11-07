import { describe, expect, test } from 'bun:test';
import { BRIEFS } from '../../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../../web/src/lib/mock/studio/site/fixtures';
import { askLabel, mapFromBrief, mapFromSite, nodeOfRef, problems, questionNotes, type MapData, type OpenQuestion } from '../../src';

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

/**
 * What the link from a screen to its note runs over, as the engine draws it (out of the screen's side, along the gutter beside its lane when
 * the note is in another row, across the lanes in the note's row): the cells of the note's row between the two lanes. Any of them that holds
 * a screen or another note is a link through it. Empty when the link crosses nothing.
 */
const crossed = (d: MapData, r: ReturnType<typeof questionNotes>) => r.notes.flatMap((n) => {
  const from = at(d, n.anchor), lo = Math.min(from.lane!, n.lane!), hi = Math.max(from.lane!, n.lane!);
  const cells = Array.from({ length: Math.max(0, hi - lo - 1) }, (_, i) => lo + 1 + i);
  return cells.flatMap((lane) => [
    ...d.nodes.filter((x) => !x.gate && x.lane === lane && x.col === n.col).map((x) => `${n.id} crosses ${x.id}`),
    ...r.notes.filter((o) => o.id !== n.id && o.lane === lane && o.col === n.col).map((o) => `${n.id} crosses ${o.id}`),
  ]);
});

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

  test('the free-cell rule: the anchor’s column first, the nearest lane first; a screen, an earlier note and a line take a cell', () => {
    // Appointments (lane 1, column 0): Book online holds (0, 0) and Clinics (3, 0), so Physio's cell is the only one free in the column
    const r = questionNotes({ openQuestions: [q('One?', 'page:appointments'), q('Two?', 'page:appointments'), q('Three?', 'page:appointments')] }, d);
    // the next ones go to the neighbouring columns: the later first, and in the same lane order (Patient’s cell at column 2 is free; Physio’s is My day)
    expect(r.notes.map((n) => [n.lane, n.col])).toEqual([[2, 0], [0, 2], [2, 3]]);
    expect(crossed(d, r)).toEqual([]);
  });

  test('a line is not a free cell, nor is a cell whose link would cross a screen: the journey’s runs are skipped, then the next column', () => {
    // Today (lane 1, column 1): (0, 1) is where Book online’s run comes down to Today and (2, 1) where the run to My day crosses; (3, 1) is free but
    // its link would cross (2, 1); at column 2 Physio’s cell is My day and Patient’s is free
    const r = questionNotes({ openQuestions: [q('If they miss it?', 'page:today')] }, d);
    expect(r.notes[0]).toMatchObject({ anchor: 'today', lane: 0, col: 2 });
    expect(crossed(d, r)).toEqual([]);
  });

  test('a lane at the same distance above and below: the one below', () => {
    const lonely = { ...d, nodes: d.nodes.filter((n) => ['today', 'patients'].includes(n.id) || n.gate), edges: [] };   // nothing in lanes 0, 2 and 3, and no lines
    expect(questionNotes({ openQuestions: [q('Which?', 'page:today')] }, lonely).notes[0]).toMatchObject({ lane: 2, col: 1 });
    expect(questionNotes({ openQuestions: [q('Which?', 'page:today'), q('Again?', 'page:today')] }, lonely).notes.map((n) => n.lane)).toEqual([2, 0]);   // then the lane above, then 3 (distance 2)
  });

  test('a question about the front desk’s first screen, with Physio’s cell taken: not along the front desk’s lane, under its screens, but in a neighbouring column of another lane', () => {
    const r = questionNotes({ openQuestions: [q('Who covers the front desk at lunch?', 'role:frontDesk')] }, d, { text: 'Who should hear?', about: 'rec:appointment' });
    expect(r.notes.map((n) => [n.id, n.anchor, n.lane, n.col])).toEqual([['q-open', 'appointments', 2, 0], ['q-0', 'appointments', 0, 2]]);
    expect(r.notes.every((n) => n.lane !== 1)).toBe(true);   // the old rule put it at (1, 4), at the end of the lane
    expect(r.edges.map((e) => e.path)).toEqual(['note', 'note']);
    expect(crossed(d, r)).toEqual([]);
  });

  test('a question about a screen two lanes away from the free cell: not a link through the screen between', () => {
    // Book online (0, 0): the only free cell of column 0 is Physio’s (2, 0), and its link would cross Appointments (1, 0)
    const r = questionNotes({ openQuestions: [q('Where do they book?', 'page:book')] }, d);
    expect(r.notes[0]).toMatchObject({ anchor: 'book', lane: 1, col: 4 });   // no cell on the board qualifies: a new column, in the lane beside
    expect(r.cols).toBe(5);
    expect(crossed(d, r)).toEqual([]);
  });

  test('a new column, when nothing on the board qualifies, goes on growing as notes need it, and no link crosses anything', () => {
    const many = Array.from({ length: 8 }, (_, i) => q(`Where do they book ${i}?`, 'page:book'));
    const r = questionNotes({ openQuestions: many }, d);
    expect(r.notes).toHaveLength(8);
    expect(new Set(r.notes.map((n) => `${n.lane}:${n.col}`)).size).toBe(8);
    expect(r.cols).toBeGreaterThan(5);
    expect(crossed(d, r)).toEqual([]);
    expect(problems(drawn(d, r))).toEqual([]);
  });

  test('a map with one lane has no other lane to hang a note in: it goes in a new column of that lane, and the link goes along the gutter', () => {
    const one = mapFromBrief({ ...harbour, roles: [] });
    expect(one.lanes).toHaveLength(1);
    const r = questionNotes({ openQuestions: [q('Which?', 'page:today'), q('And?', 'page:today')] }, one);
    expect(r.notes.map((n) => [n.lane, n.col])).toEqual([[0, one.cols], [0, one.cols + 1]]);
    expect(r.cols).toBe(one.cols + 2);
    expect(problems(drawn(one, r))).toEqual([]);
  });

  test('ten open questions about one screen each find their own cell, the board grows, and no link crosses a screen or a note', () => {
    const many = Array.from({ length: 10 }, (_, i) => q(`Question ${i}?`, 'page:today'));
    const r = questionNotes({ openQuestions: many }, d);
    expect(r.notes).toHaveLength(10);
    expect(new Set(r.notes.map((n) => `${n.lane}:${n.col}`)).size).toBe(10);
    expect(r.cols).toBeGreaterThan(d.cols);
    expect(crossed(d, r)).toEqual([]);   // for every note, the cells its link passes hold no screen and no other note
    expect(r.notes.every((n) => n.lane !== at(d, 'today').lane)).toBe(true);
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
