import { expect, test } from 'bun:test';
import { applyPatch, coverage, type AnswerEffects, type AskControl, type Brief, type BriefPatch } from 'studio-shared';
import { harbourMid } from './fixtures';
import { scriptEffects, scriptTurn } from './interview-script';
import type { Message } from './schemas';
import { picked, play, recordAnswer, type Kind, type Turn } from './turns';

/** What the mock does with an answer must be what the API does (`projects.answer`, `applyPick`, the interviewer's `preview_answers`): these are the places it differed. */

const question = (over: Partial<Message> = {}): Message => ({ id: 'q', role: 'STUDIO', text: 'Which?', dimension: 'rules', suggestions: ['A', 'B', 'C'], label: null, about: null, effects: null, createdAt: '2026-11-20T10:00:00Z', ...over });
const rule = (text: string): BriefPatch => ({ path: 'rules.-', value: { text, kind: 'validation' } });

/** A kind over a list of messages and the brief; `effects` is what its interviewer would preview. */
function kind(messages: Message[], over: Partial<Kind<Brief>> = {}) {
  const brief = harbourMid().brief, kept: { id: string; effects: AnswerEffects | null }[] = [];
  const k: Kind<Brief> = {
    site: false, messages: () => messages, brief: () => brief, save: () => undefined, add: (m) => { const x = { effects: null, ...m, id: `m${messages.length}`, createdAt: '2026-11-20T10:00:01Z' } as Message; messages.push(x); return x; },
    keep: (id, effects) => { kept.push({ id, effects }); }, apply: applyPatch, coverage, closing: () => false, turn: () => { throw new Error('not played here'); }, effects: () => [], ...over,
  };
  return { k, kept, messages };
}

test('"None of these" on a multi is a pick that applied nothing, whether or not its previews are stored; any other pick with no previews is read as typed', () => {
  const none = { message: 'q', options: [] as number[] };
  const bare = question({ control: { kind: 'multi', on: [] } });   // previews never stored
  expect(picked(kind([bare]).k, bare, 'None of these', none)).toEqual([]);
  const stored = question({ control: { kind: 'multi', on: [] }, effects: [[rule('A')], [rule('B')], null] });
  expect(picked(kind([stored]).k, stored, 'None of these', none)).toEqual([]);
  expect(picked(kind([bare]).k, bare, 'A', { message: 'q', options: [0] })).toBeNull();   // a tick with nothing stored to apply
  expect(picked(kind([question({ control: { kind: 'choice' } })]).k, question({ control: { kind: 'choice' } }), 'A', { message: 'q', option: 0 })).toBeNull();
  expect(picked(kind([bare]).k, bare, 'Something else', none)).toBeNull();   // its words are not the pick's
  expect(picked(kind([bare]).k, bare, 'None of these', { message: 'other', options: [] })).toBeNull();
  const choice = question({ control: { kind: 'choice' } });
  expect(picked(kind([choice]).k, choice, 'None of these', none)).toBeNull();   // a choice cannot make it
});

test('an answer sent after a run was cut off replaces the answer that nothing came back for; the idea, and an answered question’s, are not replaced', () => {
  const idea: Message = { ...question({ id: 'i', role: 'PERSON', text: 'Bookings for six clinics', dimension: null, suggestions: [] }) };
  const alone = kind([idea]);
  recordAnswer(alone.k, 'A second idea');
  expect(alone.messages.map((m) => [m.role, m.text])).toEqual([['PERSON', 'Bookings for six clinics'], ['PERSON', 'A second idea']]);   // the first message is the idea: never replaced

  const open = kind([idea, question()]);
  recordAnswer(open.k, 'A');
  expect(open.messages.map((m) => [m.role, m.text])).toEqual([['PERSON', 'Bookings for six clinics'], ['STUDIO', 'Which?'], ['PERSON', 'A']]);
  recordAnswer(open.k, 'B');   // the run was cut off: nothing came back for 'A'
  expect(open.messages.map((m) => [m.role, m.text])).toEqual([['PERSON', 'Bookings for six clinics'], ['STUDIO', 'Which?'], ['PERSON', 'B']]);
  expect(open.messages).toHaveLength(3);
  open.messages.push(question({ id: 'q2', text: 'And?' }));   // a question came back: the next answer is a new one
  recordAnswer(open.k, 'C');
  expect(open.messages.map((m) => m.text)).toEqual(['Bookings for six clinics', 'Which?', 'B', 'And?', 'C']);
});

/** A turn that asks `control` with these answers, played with an interviewer that previews them. */
async function asking(control: AskControl, suggestions: string[]) {
  const preview: AnswerEffects = suggestions.map(() => [rule('Previewed')]);
  const w = kind([question({ id: 'p', role: 'PERSON', text: 'Bookings', dimension: null, suggestions: [] })], { effects: (_b, _t, s) => s.map((_, i) => preview[i]) });
  const turn: Turn = { patches: [], question: 'Say more?', dimension: 'rules', suggestions, label: '', about: '', control };
  const events: { type: string }[] = [];
  await play(w.k, (e) => events.push(e), { turn, chosen: null });
  return { ...w, events, preview };
}

test('a words question’s starters are previewed, as the real interviewer does and the API applies on a pick; a number has nothing to preview', async () => {
  const words = await asking({ kind: 'words' }, ['No, design an original look', 'Calm and minimal']);
  expect(words.events.map((e) => e.type)).toContain('question.effects');
  expect(words.kept).toEqual([{ id: words.messages.at(-1)!.id, effects: words.preview }]);
  const bare = await asking({ kind: 'words' }, []);   // nothing to start from: nothing to preview
  expect(bare.events.map((e) => e.type)).not.toContain('question.effects');
  const number = await asking({ kind: 'number', min: 1, max: 9, step: 1, value: 3, unit: 'days' }, []);
  expect(number.events.map((e) => e.type)).not.toContain('question.effects');
  const choice = await asking({ kind: 'choice' }, ['A', 'B']);
  expect(choice.events.map((e) => e.type)).toContain('question.effects');
});

test('the scripted words question previews each starter, and a starter that was picked is not written twice', () => {
  const b = harbourMid().brief;
  const effects = scriptEffects(b, 'hello');
  expect(effects).toHaveLength(2);
  expect(effects.every((set) => set && set.length === 1)).toBe(true);
  const asked = { id: 'q', text: 'What should the booking page say first?', suggestions: ['Book a physio in two minutes', 'Find a time near you'] };
  const pick = { message: 'q', option: 0 };
  const applied = effects[0]!.reduce(applyPatch, b);
  const whole = scriptTurn(b, asked, asked.suggestions[0], null, false)!, rest = scriptTurn(applied, asked, asked.suggestions[0], pick, true)!;
  expect(rest.patches).toEqual(whole.patches.slice(1));   // the preview was the first piece; the rest is what the turn writes
  expect(effects[0]![0]).toEqual(whole.patches[0]);
});
