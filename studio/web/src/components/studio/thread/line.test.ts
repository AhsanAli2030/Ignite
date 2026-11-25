import { describe, expect, test } from 'bun:test';
import { effectsOf, lineOf, messagePick, optionPick, optionsOf, pieceOf, piecesOf, readThread, samePatch, shortOf, taskOf, unreadOf, writingTask, NOT_READ } from './line';

const set = [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }];
const msg = (suggestions: string[], effects?: unknown) => ({ id: 'm1', text: 'What next?', suggestions, label: 'Next?', about: 'page:today', effects });

describe('lineOf: a question’s answers, with what each would do and which suggestion each is', () => {
  test('"Decide for me" is added when the interviewer gave none, and has no effects and no place among the suggestions', () => {
    const l = lineOf(msg(['A', 'B'], [set, null]));
    expect(l.options).toEqual(['A', 'B', 'Decide for me']);
    expect(l.effects).toEqual([set, null, null]);
    expect(l.at).toEqual([0, 1, -1]);
  });
  test('the interviewer’s own "Decide for me" is not added twice and keeps its effects', () => {
    const l = lineOf(msg(['A', 'decide for me'], [null, set]));
    expect(l.options).toEqual(['A', 'decide for me']);
    expect(l.effects).toEqual([null, set]);
    expect(l.at).toEqual([0, 1]);
  });
  test('"Review the brief" is no answer: left out, and the effects and places of the answers after it stay theirs', () => {
    const l = lineOf(msg(['Review the brief', 'Add a rule'], [null, set]));
    expect(l.options).toEqual(['Add a rule', 'Decide for me']);
    expect(l.effects).toEqual([set, null]);
    expect(l.at).toEqual([1, -1]);
  });
  test('no effects, effects that are not a list or that do not read: every option is without one, and the question is as it was', () => {
    for (const effects of [undefined, null, 'nope', { 0: set }, [[{ path: 3 }]]]) {
      const l = lineOf(msg(['A'], effects));
      expect(l.options).toEqual(['A', 'Decide for me']);
      expect(l.effects).toEqual([null, null]);
    }
  });
  test('a closing line with nothing to pick has no options at all', () => {
    const l = lineOf(msg([]));
    expect(l).toMatchObject({ options: [], effects: [], at: [], label: 'Next?', about: 'page:today' });
  });
  test('label and about are empty strings when the message has none', () => {
    expect(lineOf({ id: 'm', text: 't', suggestions: [], label: null, about: null })).toMatchObject({ label: '', about: '' });
  });
});

describe('readThread', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string, suggestions: string[] = [], effects?: unknown) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions, label: null, about: null, effects: effects as never, createdAt: '' });
  test('the idea, each answered question as a pair, and the last question with its answers and their effects', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?'), row('PERSON', 'Me'), row('STUDIO', 'What next?', ['A'], [set])]);
    expect(t.first).toBe('An app');
    expect(t.answered).toEqual([{ id: 'STUDIOWho?', q: 'Who?', a: 'Me' }]);
    expect(t.last).toMatchObject({ text: 'What next?', options: ['A', 'Decide for me'], effects: [set, null] });
  });
  test('nothing waits when the last word is the person’s', () => {
    expect(readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?'), row('PERSON', 'Me')]).last).toBeNull();
  });
});

describe('readThread: a line of Studio’s that leads into the question', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string, suggestions: string[] = []) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions, label: null, about: null, effects: null, createdAt: '' });
  test('a line with no answers before a question that has some is its preface, and the question keeps its own words', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?', ['Me']), row('PERSON', 'Me'), row('STUDIO', 'I set the look to clinical but warm.'), row('STUDIO', 'What next?', ['A'])]);
    expect(t.last).toMatchObject({ text: 'What next?', preface: 'I set the look to clinical but warm.' });
    expect(t.answered).toEqual([{ id: 'STUDIOWho?', q: 'Who?', a: 'Me' }]);
  });
  test('the preface goes with the answer: the next question has none unless it is given one', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'I set it.'), row('STUDIO', 'Q1?', ['A']), row('PERSON', 'A'), row('STUDIO', 'Q2?', ['B'])]);
    expect(t.answered).toEqual([{ id: 'STUDIOQ1?', q: 'Q1?', a: 'A' }]);
    expect(t.last).toMatchObject({ text: 'Q2?', preface: '' });
  });
  test('Studio’s closing line (nothing to pick, nothing after it) is the last line, not a preface', () => {
    expect(readThread([row('PERSON', 'An app'), row('STUDIO', 'That covers it.')]).last).toMatchObject({ text: 'That covers it.', preface: '' });
  });
});

describe('samePatch', () => {
  test('the same change is the same whatever order a store gave its keys', () => {
    expect(samePatch({ path: 'rules.-', value: { text: 'A', kind: 'validation' } }, { path: 'rules.-', value: { kind: 'validation', text: 'A' } })).toBe(true);
    expect(samePatch({ op: 'remove', path: 'rules.0', match: 'A' }, { op: 'remove', path: 'rules.0', match: 'A' })).toBe(true);
  });
  test('another path, value or kind of change is not', () => {
    expect(samePatch({ path: 'a', value: 1 }, { path: 'b', value: 1 })).toBe(false);
    expect(samePatch({ path: 'a', value: { x: [1, 2] } }, { path: 'a', value: { x: [2, 1] } })).toBe(false);
    expect(samePatch({ op: 'remove', path: 'rules.0' }, { path: 'rules.0', value: 1 })).toBe(false);
  });
});

describe('a question in its pieces: one sentence at title size, the rest read before it', () => {
  const q = (text: string, extra: object = {}) => lineOf({ id: 'm1', text, suggestions: ['A', 'B'], ...extra });
  const CASE = 'A $15,000 request: the first director signs off, and the second is on leave for a week. The request has been waiting since Monday and the requester has asked twice.';
  test('the interviewer’s pieces are kept: the question is the title, its lead and each answer’s second line go with it ("Decide for me" has none)', () => {
    const l = q('Should it wait?', { lead: ['The second director is on leave.'], details: ['For a week', null] });
    expect(l).toMatchObject({ text: 'Should it wait?', said: 'Should it wait?', lead: ['The second director is on leave.'], details: ['For a week', null, null] });
  });
  test('an old question that runs long gives its last sentence as the title when that asks something, and the rest is read before it', () => {
    const l = q(`${CASE} Should it wait, or can the manager reassign it to another director?`);
    expect(l.text).toBe('Should it wait, or can the manager reassign it to another director?');
    expect(l.lead).toEqual([CASE]);
    expect(l.said).toContain('Should it wait');   // the map still knows it by everything that was said
  });
  test('one with no question of its own to lift out ("…Right?") has no title: all of it is read at reading size, and the fold calls it by its label', () => {
    const l = q(`${CASE} Right?`, { label: 'Second sign-off?' });
    expect(l.text).toBe('');
    expect(l.lead).toEqual([`${CASE} Right?`]);
    expect(shortOf(l)).toBe('Second sign-off?');
  });
  test('a line with nothing to pick is not a question: it is said whole, however long', () => {
    expect(lineOf({ id: 'm1', text: `${CASE} Right?`, suggestions: [] }).text).toBe(`${CASE} Right?`);
  });
  test('what the thread says of a patch: the piece by its name, and plain words for what has none', () => {
    expect(taskOf({ path: 'screens.-', value: { title: 'Approvals' } })).toBe('Adding the Approvals screen');
    expect(taskOf({ path: 'app.oneLiner', value: 'x' })).toBe('Writing it into the brief');
    expect(taskOf({ op: 'remove', path: 'rules.2' })).toBe('Taking it out of the brief');
  });
});

describe('lineOf: the control, and what is a question', () => {
  const ctl = (suggestions: string[], control: unknown, extra: object = {}) => lineOf({ id: 'm1', text: 'What next?', suggestions, control, ...extra });
  test('a message with no control is read by its answers: yes and no is a confirm, anything else a choice (the fallback)', () => {
    expect(lineOf(msg(['Yes, weekly', 'No'])).control).toEqual({ kind: 'confirm' });
    expect(lineOf(msg(['A', 'B'])).control).toEqual({ kind: 'choice' });
    expect(lineOf(msg(['A', 'B', 'C', 'D', 'E'], undefined)).control).toEqual({ kind: 'choice' });   // too many for a choice is still answered
  });
  test('a control that does not read falls back as if it had none', () => {
    expect(ctl(['A', 'B'], { kind: 'dial' }).control).toEqual({ kind: 'choice' });
    expect(ctl(['A', 'B'], { kind: 'scale', at: 9 }).control).toEqual({ kind: 'choice' });
  });
  test('"Decide for me" is offered on a choice and on words, and on no other control', () => {
    expect(ctl(['A', 'B'], { kind: 'choice' }).options).toEqual(['A', 'B', 'Decide for me']);
    expect(ctl(['Start here'], { kind: 'words' }).options).toEqual(['Start here', 'Decide for me']);
    expect(ctl(['Yes', 'No'], { kind: 'confirm' }).options).toEqual(['Yes', 'No']);
    expect(ctl(['A', 'B', 'C'], { kind: 'multi', on: [0] }).options).toEqual(['A', 'B', 'C']);
    expect(ctl(['Low', 'Mid', 'High'], { kind: 'scale', at: 1 }).options).toEqual(['Low', 'Mid', 'High']);
  });
  test('a number and words with nothing to start from are questions with no suggestions: they have a control, and their focus is kept when it is in the question', () => {
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    const n = ctl([], number, { text: 'How long is a first appointment?', focus: 'first appointment' });
    expect(n).toMatchObject({ control: number, options: [], at: [], text: 'How long is a first appointment?', focus: 'first appointment' });
    expect(ctl([], { kind: 'words' })).toMatchObject({ control: { kind: 'words' }, options: ['Decide for me'], at: [-1] });
    expect(ctl([], { kind: 'choice' }).control).toBeNull();   // a choice with nothing to pick is no question
    expect(ctl(['A', 'B'], { kind: 'choice' }, { focus: 'not in it' }).focus).toBeNull();
  });
  test('the old "Review the brief" alone is no answer: the line is read as it was said', () => {
    const l = lineOf({ id: 'm1', text: 'That covers it. Ready when you are.', suggestions: ['Review the brief'] });
    expect(l).toMatchObject({ control: null, options: [], text: 'That covers it. Ready when you are.' });
  });
  test('the message’s own suggestions stay on the line, as stored', () => {
    expect(lineOf(msg(['Review the brief', 'Add a rule'])).suggestions).toEqual(['Review the brief', 'Add a rule']);
  });
  test('a question that runs longer than a title still reads: its last sentence is the title, the rest is read before it', () => {
    const long = 'The first director signs off and the second is on leave for a week while the request waits since Monday and the requester has asked twice about it. Should it wait?';
    const l = ctl(['A', 'B'], { kind: 'choice' }, { text: long });
    expect(l.text).toBe('Should it wait?');
    expect(l.lead.length).toBe(1);
    expect(ctl([], { kind: 'words' }, { text: long.replace(' Should it wait?', ' Right?') })).toMatchObject({ text: '' });
  });
});

describe('a pick, by the control’s places and by the message’s own suggestions', () => {
  const l = lineOf({ id: 'm1', text: 'Who hears?', suggestions: ['Review the brief', 'A', 'B', 'C'], control: undefined, effects: [null, [{ path: 'a', value: 1 }], [{ path: 'b', value: 2 }], null] });
  // options: A B C Decide for me; at: 1 2 3 -1
  test('an option of the control is the suggestion `at` names; "Decide for me" is no pick of the message', () => {
    expect(messagePick({ option: 1 }, l)).toEqual({ option: 2 });
    expect(messagePick({ option: 3 }, l)).toBeUndefined();
    expect(messagePick({ options: [0, 2] }, l)).toEqual({ options: [1, 3] });
    expect(messagePick({ options: [0, 3] }, l)).toBeUndefined();
    expect(messagePick({ value: 45 }, l)).toEqual({ value: 45 });
  });
  test('and back: the places in `options` a pick of the message is of', () => {
    expect(optionPick({ option: 2 }, l)).toEqual({ option: 1 });
    expect(optionPick({ options: [3, 1] }, l)).toEqual({ options: [2, 0] });
    expect(optionPick({ option: 0 }, l)).toBeNull();   // "Review the brief" is not listed
    expect(optionsOf({ options: [3, 1] }, l)).toEqual([0, 2]);
    expect(optionsOf({ value: 3 }, l)).toEqual([]);
    expect(optionsOf(undefined, l)).toEqual([]);
  });
  test('the effects of the answers on, joined in the options’ order whatever order they were named in', () => {
    expect(effectsOf(l, [1, 0])).toEqual([[{ path: 'a', value: 1 }], [{ path: 'b', value: 2 }]].flat());
    expect(effectsOf(l, [2])).toEqual([]);
  });
});

describe('an answer the conversation ends on', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions: [] as string[], label: null, about: null, effects: null, createdAt: '2026-11-20T10:00:00.000Z' });
  const q = (id: string, text: string) => ({ ...row('STUDIO', text), id, suggestions: ['A', 'B'], control: { kind: 'choice' } });
  test('is `unread`, with its question as it was asked; a question after it, or no question before it, and there is none', () => {
    const t = readThread([row('PERSON', 'An app'), q('q1', 'Which one?'), row('PERSON', 'A')]);
    expect(t.unread).toMatchObject({ text: 'A', question: { id: 'q1', text: 'Which one?' } });
    expect(t.last).toBeNull();
    expect(t.answered.map((x) => x.a)).toEqual(['A']);
    expect(readThread([row('PERSON', 'An app'), q('q1', 'Which one?'), row('PERSON', 'A'), q('q2', 'And then?')]).unread).toBeNull();
    expect(readThread([row('PERSON', 'An app'), row('STUDIO', 'That covers it.'), row('PERSON', 'Thanks')]).unread).toBeNull();   // words after a line that asked nothing
    expect(readThread([row('PERSON', 'An app')]).unread).toBeNull();
  });
  test('`unreadOf`: the question is open again, says so first, and the answer is no chip', () => {
    const t = unreadOf(readThread([row('PERSON', 'An app'), q('q0', 'First?'), row('PERSON', 'B'), q('q1', 'Which one?'), row('PERSON', 'A')]));
    expect(t.last).toMatchObject({ id: 'q1', text: 'Which one?', options: ['A', 'B', 'Decide for me'] });
    expect(t.last!.lead[0]).toBe(NOT_READ);
    expect(t.answered.map((x) => x.a)).toEqual(['B']);
    expect(t.unread).toBeNull();
    const whole = readThread([row('PERSON', 'An app'), q('q1', 'Which one?')]);
    expect(unreadOf(whole)).toBe(whole);   // nothing unread: itself
  });
});

describe('lineOf: "Decide for me" is the last answer, wherever the interviewer put it', () => {
  const m = { id: 'q', text: 'Which one?', suggestions: ['Decide for me', 'By the hour', 'By the day'], details: [null, 'Rounded up', null], effects: [null, [{ path: 'rules.-', value: { text: 'Hourly' } }], null], control: { kind: 'choice' } };
  test('the answers come first, in their order, and keep their own second lines and effects', () => {
    const l = lineOf(m);
    expect(l.options).toEqual(['By the hour', 'By the day', 'Decide for me']);
    expect(l.at).toEqual([1, 2, 0]);
    expect(l.details).toEqual(['Rounded up', null, null]);
    expect(l.effects[0]).toEqual([{ path: 'rules.-', value: { text: 'Hourly' } }]);
    expect(messagePick({ option: 0 }, l)).toEqual({ option: 1 });   // a pick of the first tile is the message's second suggestion
  });
  test('a second one is not listed', () => {
    expect(lineOf({ ...m, suggestions: ['A', 'Decide for me', 'B', 'Decide for me'], details: null, effects: null }).options).toEqual(['A', 'B', 'Decide for me']);
  });
});

describe('piecesOf: every piece a patch writes', () => {
  const before = { screens: [{ key: 'today', title: 'Today' }], rules: [{ text: 'A physio is never booked twice' }] };
  test('a piece set whole is that one piece', () => {
    expect(piecesOf({ path: 'screens.-', value: { key: 'myDay', title: 'My day' } }, before)).toEqual([{ kind: 'Screen', name: 'My day', about: 'page:myDay' }]);
  });
  test('a collection written whole is the pieces the brief did not hold', () => {
    const value = [{ key: 'today', title: 'Today' }, { key: 'myDay', title: 'My day' }, { key: 'queue', title: 'Queue' }];
    expect(piecesOf({ path: 'screens', value }, before).map((x) => x.name)).toEqual(['My day', 'Queue']);
    expect(piecesOf({ path: 'screens', value }, null).map((x) => x.name)).toEqual(['Today', 'My day', 'Queue']);
    expect(piecesOf({ path: 'rules', value: [{ text: 'A physio is never booked twice' }, { text: 'No visit starts before 8' }] }, before)).toEqual([{ kind: 'Rule', name: 'No visit starts before 8', about: null }]);
    expect(piecesOf({ path: 'records', value: [{ key: 'visit', label: 'Visit' }] }, before)).toEqual([{ kind: 'Record', name: 'Visit', about: 'rec:visit' }]);
  });
  test('a change to a workflow is a row: the step or the move added, changed or taken out, by its name, on its record', () => {
    const flow = { lifecycles: [{ record: 'appointment', states: [{ key: 'BOOKED', label: 'Booked' }], moves: [{ key: 'checkIn', label: 'Check in', from: ['BOOKED'], to: 'CHECKED_IN' }, { key: 'markMissed', label: 'Mark missed', from: ['BOOKED'], to: 'MISSED' }] }] };
    expect(piecesOf({ path: 'lifecycles.0.states.-', value: { key: 'RESCHEDULED', label: 'Rescheduled' } }, flow)).toEqual([{ kind: 'Step', name: 'Rescheduled', about: 'rec:appointment' }]);
    expect(piecesOf({ path: 'lifecycles.0.moves.-', value: { key: 'reschedule', label: 'Move to another day', from: ['BOOKED'], to: 'RESCHEDULED' } }, flow)).toEqual([{ kind: 'Move', name: 'Move to another day', about: 'rec:appointment' }]);
    expect(piecesOf({ path: 'lifecycles.0.moves.0.roles', value: ['physio', 'frontDesk'] }, flow)).toEqual([{ kind: 'Move', name: 'Check in', about: 'rec:appointment' }]);
    expect(piecesOf({ op: 'remove', path: 'lifecycles.0.moves.1' }, flow)).toEqual([{ kind: 'Taken out', name: 'Mark missed', about: 'rec:appointment' }]);
    expect(piecesOf({ path: 'lifecycles.-', value: { record: 'invoice', states: [], moves: [] } }, flow)).toEqual([{ kind: 'Journey', name: 'Invoice', about: null }]);   // a journey written whole
    expect(taskOf({ path: 'lifecycles.0.moves.-', value: { label: 'No-show' } })).toBe('Mapping it from start to finish');
  });
  test('what writes no piece writes none', () => {
    expect(piecesOf({ path: 'screens', value: [{ key: 'today', title: 'Today' }] }, before)).toEqual([]);   // written down again, nothing added
    expect(piecesOf({ path: 'openQuestions', value: [{ text: 'How big is the deposit?' }] }, before)).toEqual([]);
    expect(piecesOf({ path: 'app', value: { name: 'Harbour' } }, before)).toEqual([]);
    expect(piecesOf({ path: 'design.direction', value: 'Clinical' }, before)).toEqual([]);
    expect(piecesOf({ op: 'remove', path: 'screens' }, before)).toEqual([]);
  });
  test('the thought line says how many', () => {
    expect(taskOf({ path: 'screens', value: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] })).toBe('Adding 3 screens');
    expect(taskOf({ path: 'rules', value: [{ text: 'a' }, { text: 'b' }] })).toBe('Writing down the rules');
    expect(taskOf({ path: 'screens', value: [{ title: 'A' }] })).toBe('Adding a screen');
    expect(writingTask({ path: 'screens' })).toBe('Adding screens');   // still being written: how many is not known yet
    expect(writingTask({ path: 'screens.-', name: 'My day' })).toBe('Adding the My day screen');
  });
  test('an app’s round and its end, as the interviewer starts them: the calls, not pieces of the brief', () => {
    expect(writingTask({ path: 'ask_batch' })).toBe('Writing the questions');
    expect(writingTask({ path: 'finish' })).toBe('Finishing the brief');
    expect(writingTask({ path: 'ask' })).toBe('Choosing the next question');   // a website's question, as before
  });
});

describe('pieceOf: the piece a patch writes', () => {
  test('one for each kind of piece of an app’s brief, with what it lands on when it has a mention ref', () => {
    expect(pieceOf({ path: 'screens.-', value: { key: 'myDay', title: 'My day' } })).toEqual({ kind: 'Screen', name: 'My day', about: 'page:myDay' });
    expect(pieceOf({ path: 'roles.-', value: { key: 'physio', label: 'Physio' } })).toEqual({ kind: 'Person', name: 'Physio', about: 'role:physio' });
    expect(pieceOf({ path: 'records.-', value: { key: 'invoice', label: 'Invoice' } })).toEqual({ kind: 'Record', name: 'Invoice', about: 'rec:invoice' });
    expect(pieceOf({ path: 'rules.-', value: { text: 'A physio is never booked twice', kind: 'validation' } })).toEqual({ kind: 'Rule', name: 'A physio is never booked twice', about: null });
    expect(pieceOf({ path: 'notifications.-', value: { when: 'A booking is cancelled', to: 'the front desk' } })).toEqual({ kind: 'Notice', name: 'A booking is cancelled', about: null });
    expect(pieceOf({ path: 'reports.-', value: { title: 'Missed visits' } })).toEqual({ kind: 'Report', name: 'Missed visits', about: null });
    expect(pieceOf({ path: 'lifecycles.-', value: { record: 'appointment', states: [], moves: [] } })).toEqual({ kind: 'Journey', name: 'Appointment', about: null });
  });
  test('a website’s page or section', () => {
    expect(pieceOf({ path: 'pages.-', value: { key: 'about', title: 'About' } })).toEqual({ kind: 'Page', name: 'About', about: 'page:about' });
    expect(pieceOf({ path: 'pages.2.sections.-', value: 'Hero with the studio’s line' })).toEqual({ kind: 'Section', name: 'Hero with the studio’s line', about: null });
  });
  test('a piece set at a place counts; a name it has none of is not left empty', () => {
    expect(pieceOf({ path: 'screens.3', value: { title: 'Today' } })).toMatchObject({ kind: 'Screen', name: 'Today' });
    expect(pieceOf({ path: 'screens.-', value: {} })).toEqual({ kind: 'Screen', name: 'New screen', about: null });
  });
  test('the look, the app’s own words, a field of a piece and a removal write none', () => {
    expect(pieceOf({ path: 'design.direction', value: 'Clinical' })).toBeNull();
    expect(pieceOf({ path: 'app.oneLiner', value: 'x' })).toBeNull();
    expect(pieceOf({ path: 'screens.2.title', value: 'x' })).toBeNull();
    expect(pieceOf({ op: 'remove', path: 'screens.2' })).toBeNull();
  });
});

describe('readThread: a question answered in words is a question', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string, suggestions: string[] = [], control?: unknown) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions, label: null, about: null, effects: null, createdAt: '', control } as never);
  test('a number or a words question with no suggestions is the last question, and the line before it leads into it', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'I set the look.'), row('STUDIO', 'How long?', [], { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' })]);
    expect(t.last).toMatchObject({ text: 'How long?', preface: 'I set the look.', control: { kind: 'number' }, options: [] });
    const w = readThread([row('PERSON', 'An app'), row('STUDIO', 'What first?', [], { kind: 'words' }), row('PERSON', 'Today')]);
    expect(w.answered).toEqual([{ id: 'STUDIOWhat first?', q: 'What first?', a: 'Today' }]);
  });
});
