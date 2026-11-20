import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { answerText, answersKept, choiceFault, controlFault, controlOf, controlSaid, isQuestion, looseControl, maxAnswers, parseControl, readAskControl, readControl, readFocus, readPick, repairControl, type AskControl, type AskKind } from '../src/ask-control';

const abc = ['A', 'B', 'C'];
const number: AskControl = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };

describe('a control and the answers it goes with', () => {
  test('each kind, valid', () => {
    expect(controlFault({ kind: 'choice' }, abc)).toBeNull();
    expect(controlFault({ kind: 'choice' }, [...abc, 'D', 'Decide for me'])).toBeNull();   // "Decide for me" is not counted as an answer
    expect(controlFault({ kind: 'confirm' }, ['Yes', 'No'])).toBeNull();
    expect(controlFault({ kind: 'multi', on: [0, 2] }, abc)).toBeNull();
    expect(controlFault({ kind: 'scale', at: 1 }, abc)).toBeNull();
    expect(controlFault(number, [])).toBeNull();
    expect(controlFault({ ...number, marks: [{ at: 30, label: 'Short' }] }, [])).toBeNull();
    expect(controlFault({ kind: 'words' }, [])).toBeNull();
    expect(controlFault({ kind: 'words' }, ['One', 'Two'])).toBeNull();
  });
  test('each kind, faulty, named so the model can fix it', () => {
    expect(controlFault(null, abc)).toContain('kind is one of');
    expect(controlFault({ kind: 'slider' }, abc)).toContain('kind is one of');
    expect(controlFault({ kind: 'choice' }, ['A'])).toBe('A choice has 2 to 4 answers; this has 1.');
    expect(controlFault({ kind: 'confirm' }, abc)).toContain('exactly 2');
    expect(controlFault({ kind: 'multi', on: [3] }, abc)).toContain('`on`');
    expect(controlFault({ kind: 'multi', on: [0, 0] }, abc)).toContain('`on`');
    expect(controlFault({ kind: 'multi', on: [] }, ['A', 'Decide for me'])).toContain('no "Decide for me"');
    expect(controlFault({ kind: 'scale', at: 3 }, abc)).toContain('`at`');
    expect(controlFault({ kind: 'scale', at: 0 }, ['A', 'B'])).toContain('3 to 5 stops');
    expect(controlFault(number, ['A'])).toContain('no answers');
    expect(controlFault({ ...number, value: 47 }, [])).toContain('on a step');
    expect(controlFault({ ...number, step: 7 }, [])).toContain('whole number of steps');
    expect(controlFault({ ...number, unit: 'minutes of the working day' }, [])).toContain('unit');
    expect(controlFault({ ...number, marks: [{ at: 200, label: 'Far' }] }, [])).toContain('Marks');
    expect(controlFault({ kind: 'words' }, ['A', 'B', 'C', 'D'])).toContain('at most 3');
  });
  test('reading keeps only what the type names', () => {
    expect(readAskControl({ kind: 'multi', on: [2, 0], extra: 1 }, abc)).toEqual({ kind: 'multi', on: [0, 2] });
    expect(readAskControl({ kind: 'choice', at: 1 }, abc)).toEqual({ kind: 'choice' });
    expect(readAskControl({ ...number, unit: ' minutes ' }, [])).toEqual(number);
    expect(readAskControl({ kind: 'scale', at: 9 }, abc)).toBeNull();
    expect(readAskControl(undefined, abc)).toBeNull();
  });
});

describe('"Decide for me" is counted one way', () => {
  const decide = 'Decide for me';
  test('the places kept: the kind\'s most real answers in order, then the "Decide for me" when the kind takes one, always last', () => {
    expect(answersKept('choice', [...abc, 'D', decide])).toEqual([0, 1, 2, 3, 4]);
    expect(answersKept('words', [...abc, decide])).toEqual([0, 1, 2, 3]);
    expect(answersKept('choice', [...abc, 'D'])).toEqual([0, 1, 2, 3]);   // none among the labels: the most
    expect(answersKept('choice', [...abc, 'D', ` ${decide.toUpperCase()} `])).toEqual([0, 1, 2, 3, 4]);   // however it is cased
    expect(answersKept('number', ['A'])).toEqual([]);
  });
  test('a "Decide for me" the cut made room for is the one kept, wherever the model put it', () => {
    expect(answersKept('words', ['A', 'B', 'C', 'D', decide])).toEqual([0, 1, 2, 4]);   // four starters and a "Decide for me" on a words: three starters, then it
    expect(answersKept('choice', ['A', 'B', 'C', 'D', 'E', decide])).toEqual([0, 1, 2, 3, 5]);
    expect(answersKept('choice', [decide, 'A', 'B', 'C'])).toEqual([1, 2, 3, 0]);   // first in the model's list, last in the answers
    expect(answersKept('choice', ['A', decide, 'B', 'C', 'D', 'E'])).toEqual([0, 2, 3, 4, 1]);
    expect(answersKept('words', ['A', decide, 'B'])).toEqual([0, 2, 1]);
    expect(answersKept('choice', ['A', 'B', decide, decide])).toEqual([0, 1, 2]);   // one is enough
  });
  test('the other kinds have none: it is left out, and they keep their most', () => {
    for (const kind of ['confirm', 'multi', 'scale', 'number'] as const) expect(answersKept(kind, [decide])).toEqual([]);
    expect(answersKept('confirm', ['Yes', decide, 'No', 'Maybe'])).toEqual([0, 2]);
    expect(answersKept('multi', [...abc, decide])).toEqual([0, 1, 2]);
    expect(answersKept('scale', ['A', 'B', 'C', 'D', 'E', 'F'])).toEqual([0, 1, 2, 3, 4]);
  });
  test('a choice of 4 and a words of 3 are valid with it', () => {
    expect(controlFault({ kind: 'choice' }, ['A', 'B', 'C', 'D', decide])).toBeNull();
    expect(controlFault({ kind: 'words' }, ['A', 'B', 'C', decide])).toBeNull();
    expect(controlFault({ kind: 'choice' }, ['A', 'B', 'C', 'D', 'E', decide])).toBe('A choice has 2 to 4 answers; this has 5.');
    expect(controlFault({ kind: 'words' }, ['A', 'B', 'C', 'D', decide])).toBe('Words has at most 3 answers to start from; this has 4.');
  });
  test('a confirm, a multi and a scale say why they have none, in words and not in a count', () => {
    for (const [control, answers] of [[{ kind: 'confirm' }, ['Yes', 'No', decide]], [{ kind: 'multi', on: [] }, [...abc, decide]], [{ kind: 'scale', at: 1 }, [...abc, decide]], [{ kind: 'scale', at: 1 }, ['A', 'B', 'C', 'D', 'E', decide]]] as const) {
      const fault = controlFault(control, [...answers]);
      expect(fault).toBe(`A ${control.kind} has no "Decide for me": your own proposal is what it would pick, so leave it out.`);
      expect(fault).not.toMatch(/\d/);
    }
  });
});

describe('a control sent as JSON text', () => {
  test('text that holds JSON is the value it holds; anything that is not text is left alone', () => {
    expect(parseControl('{"kind":"multi","on":[0,1]}')).toEqual({ value: { kind: 'multi', on: [0, 1] }, fault: null });
    expect(parseControl({ kind: 'words' })).toEqual({ value: { kind: 'words' }, fault: null });
    expect(parseControl(undefined)).toEqual({ value: undefined, fault: null });
    expect(parseControl('"words"')).toEqual({ value: 'words', fault: null });   // JSON, though not a control: `controlFault` judges it
  });
  test('text that is not JSON is a fault that says so', () => {
    for (const bad of ['multi', '{"kind":', '', "{kind: 'choice'}"]) {
      const r = parseControl(bad);
      expect(r.fault).toContain('not JSON');
      expect(controlFault(r.value, abc)).toContain('kind is one of');   // and what is read of it is no control
    }
  });
});

describe('what the page draws', () => {
  test('the stored control, else a guess for a message with answers, else a plain line', () => {
    expect(controlOf({ control: { kind: 'scale', at: 0 }, suggestions: abc })).toEqual({ kind: 'scale', at: 0 });
    expect(controlOf({ suggestions: ['Yes, that is right', 'No, something else'] })).toEqual({ kind: 'confirm' });
    expect(controlOf({ suggestions: abc })).toEqual({ kind: 'choice' });
    expect(controlOf({ control: { kind: 'scale', at: 9 }, suggestions: abc })).toEqual({ kind: 'choice' });   // one that does not read is a guess, not a broken question
    expect(controlOf({ suggestions: [] })).toBeNull();
  });
  test('a question is a message with answers, or one whose control needs none', () => {
    expect(isQuestion({ suggestions: abc })).toBe(true);
    expect(isQuestion({ control: number, suggestions: [] })).toBe(true);
    expect(isQuestion({ control: { kind: 'words' }, suggestions: [] })).toBe(true);
    expect(isQuestion({ suggestions: [] })).toBe(false);
    expect(isQuestion({ control: { kind: 'choice' }, suggestions: [] })).toBe(false);
  });
  test('the focus is 1 to 4 words that occur in the question', () => {
    expect(readFocus('first appointment', 'How long is a first appointment?')).toBe('first appointment');
    expect(readFocus('second visit', 'How long is a first appointment?')).toBeNull();
    expect(readFocus('How long is a first', 'How long is a first appointment?')).toBeNull();
    expect(readFocus(3, 'x')).toBeNull();
  });
});

describe('the words of an answer', () => {
  test('each kind', () => {
    expect(answerText({ kind: 'choice' }, abc, { option: 1 })).toBe('B');
    expect(answerText({ kind: 'scale', at: 0 }, abc, { option: 2 })).toBe('C');
    expect(answerText({ kind: 'multi', on: [] }, abc, { options: [2, 0] })).toBe('A, C');
    expect(answerText({ kind: 'multi', on: [0] }, abc, { options: [] })).toBe('None of these');
    expect(answerText(number, [], { value: 45 })).toBe('45 minutes');
  });
  test('a pick the control cannot make has no words', () => {
    expect(answerText({ kind: 'choice' }, abc, { options: [0] })).toBeNull();
    expect(answerText({ kind: 'multi', on: [] }, abc, { option: 0 })).toBeNull();
    expect(answerText({ kind: 'multi', on: [] }, abc, { options: [0, 0] })).toBeNull();
    expect(answerText({ kind: 'multi', on: [] }, abc, { options: [3] })).toBeNull();
    expect(answerText({ kind: 'choice' }, abc, { option: 3 })).toBeNull();
    expect(answerText({ kind: 'choice' }, abc, { value: 1 })).toBeNull();
  });
});

describe('a pick as a page sent it', () => {
  test('the three shapes; several options come back in order', () => {
    expect(readPick({ message: 'm', option: 0 })).toEqual({ message: 'm', option: 0 });
    expect(readPick({ message: 'm', options: [2, 0] })).toEqual({ message: 'm', options: [0, 2] });
    expect(readPick({ message: 'm', options: [] })).toEqual({ message: 'm', options: [] });
    expect(readPick({ message: 'm', value: 45 })).toEqual({ message: 'm', value: 45 });
  });
  test('anything else is read as typed', () => {
    for (const bad of [null, 'x', {}, { option: 0 }, { message: '', option: 0 }, { message: 'm' }, { message: 'm', option: -1 }, { message: 'm', option: 1.5 }, { message: 'm', option: '1' },
      { message: 'm', options: [1, 1] }, { message: 'm', options: [-1] }, { message: 'm', options: [1.5] }, { message: 'm', options: 'x' }, { message: 'm', options: [0, 1, 2, 3, 4, 5, 6] },
      { message: 'm', value: Infinity }, { message: 'm', value: '45' }, { message: 'm', option: 0, options: [0] }]) expect(readPick(bad)).toBeNull();
  });
});

describe('what the interviewer reads of a question it asked', () => {
  test('how many answers a kind keeps', () => {
    expect((['choice', 'confirm', 'multi', 'scale', 'words', 'number'] as const).map(maxAnswers)).toEqual([4, 2, 6, 5, 3, 0]);
  });
  test('one line for its transcript', () => {
    const two = ['Ask them to rebook', 'Charge a £20 fee'];
    expect(controlSaid({ kind: 'choice' }, two, ['They get open times that week', null])).toBe('Answers: 1. Ask them to rebook (They get open times that week) | 2. Charge a £20 fee');
    expect(controlSaid({ kind: 'multi', on: [0, 2] }, abc)).toBe('Answers, any number (you proposed 1, 3): 1. A | 2. B | 3. C');
    expect(controlSaid({ kind: 'multi', on: [] }, abc)).toBe('Answers, any number (you proposed none): 1. A | 2. B | 3. C');
    expect(controlSaid({ kind: 'scale', at: 1 }, abc)).toBe('Answers, a scale from least to most (you proposed 2): 1. A | 2. B | 3. C');
    expect(controlSaid(number, [])).toBe('Answer: a number of minutes, 15 to 90 in steps of 5 (you proposed 45)');
    expect(controlSaid({ kind: 'words' }, [])).toBe('Answer: their own words');
  });
});

describe('a choice that is really another control', () => {
  test('an answer that combines the others means several can be true', () => {
    for (const labels of [['Email', 'SMS', 'Both'], ['Email the owner', 'Text the owner', 'Both email and text'], ['Baristas prep', 'Kitchen preps', 'Both, depending on the order'],
      ['Only the owner', 'Managers too', 'All of the above'], ['Repair jobs', 'Parts orders', 'Both repairs and parts'], ['By text', 'By email', 'All of them'], ['One', 'Two', 'All three'], ['One', 'Two', 'All 3'], ['A', 'B', 'both.']]) {
      expect(choiceFault(labels)).toContain('`multi`');
    }
  });
  test('"Either" and "Any" are not a tell, and "Both" or "All" that begins a real answer is not one', () => {
    expect(choiceFault(['Either director signs', 'Both directors sign'])).toBeNull();
    expect(choiceFault(['Only managers', 'Managers and the front desk', 'All staff'])).toBeNull();
    expect(choiceFault(['Either is fine', 'Neither'])).toBeNull();
    expect(choiceFault(['Any other director signs', 'The owner signs'])).toBeNull();
    expect(choiceFault(['All-inclusive', 'Pay per night'])).toBeNull();
    expect(choiceFault(['Both clinics', 'One clinic'])).toBeNull();
  });
  test('the examples of a good choice in the prompts are not sent back', () => {
    const prompts = ['interviewer.md', path.join('site', 'interviewer.md')].map((f) => readFileSync(path.resolve(import.meta.dir, '../../builder/prompt', f), 'utf8'));
    const examples = prompts.flatMap((text) => text.split('\n').filter((line) => line.startsWith('- suggestions: [')).map((line) => [...line.matchAll(/label: "([^"]+)"/g)].map((m) => m[1])));
    expect(examples.length).toBeGreaterThanOrEqual(3);
    expect(examples.some((labels) => labels.includes('Any other director signs'))).toBe(true);
    for (const labels of examples) expect(choiceFault(labels)).toBeNull();
    // what the example is turned from: its answers are each a real one too
    expect(choiceFault(['It waits, but the manager gets a reminder after 3 days', 'Any other director can sign as the second one', 'Manager can escalate to the senior director after 3 days'])).toBeNull();
  });
  test('answers that each start with a figure differ only by an amount', () => {
    expect(choiceFault(['15 minutes', '30 minutes', '60 minutes'])).toContain('`number`');
    expect(choiceFault(['£10', '£20', '~£50'])).toContain('`number`');
    expect(choiceFault(['2 hours before', 'The day before'])).toBeNull();
  });
  test('real alternatives are a choice, and "Decide for me" is not looked at', () => {
    expect(choiceFault(['At checkout', 'On collection'])).toBeNull();
    expect(choiceFault(['Block it for everyone', 'Front desk can override', 'Allow it, just warn', 'Decide for me'])).toBeNull();
    expect(choiceFault(['Allow it', 'Bothersome to check'])).toBeNull();
    expect(choiceFault([])).toBeNull();
  });
});

/** A control the model sent, read against these answers (each kept at its own place unless `keep` says which). */
const read = (sent: unknown, labels: string[], keep = labels.map((_, i) => i), given = labels.length) => readControl(sent, given, keep.map((i) => ({ t: labels[i], i })));
const five = ['A', 'B', 'C', 'D', 'E'];

describe('a control the model sent is read before it is judged', () => {
  test('a null sub-field is absent, text that holds JSON is what it holds, numeric text is a number', () => {
    expect(looseControl({ kind: 'number', min: '15', max: '90', step: '5', value: '45', unit: 'minutes', marks: null })).toEqual({ kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' });
    expect(looseControl({ kind: 'multi', on: '[0,2]' })).toEqual({ kind: 'multi', on: [0, 2] });
    expect(looseControl({ kind: 'multi', on: ['0', 2] })).toEqual({ kind: 'multi', on: [0, 2] });
    expect(looseControl({ kind: 'scale', at: '1' })).toEqual({ kind: 'scale', at: 1 });
    expect(looseControl({ kind: 'number', marks: '[{"at":30,"label":"Half"}]' })).toEqual({ kind: 'number', marks: [{ at: 30, label: 'Half' }] });
    expect(looseControl({ kind: 'number', unit: '45' })).toEqual({ kind: 'number', unit: '45' });   // the unit is words, whatever they look like
    expect(looseControl({ kind: 'multi', on: 'not json' })).toEqual({ kind: 'multi', on: 'not json' });   // left for the rule to name
    expect(looseControl('x')).toBe('x');
    expect(looseControl(null)).toBeNull();
  });
  test('a multi with no `on` proposes nothing, which is valid', () => {
    expect(looseControl({ kind: 'multi' })).toEqual({ kind: 'multi', on: [] });
    for (const sent of [{ kind: 'multi' }, { kind: 'multi', on: null }]) expect(read(sent, abc)).toEqual({ control: { kind: 'multi', on: [] }, fault: null });
  });
  test.each([
    ['marks: null', { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes', marks: null }, [], 'number'],
    ['numbers as text', { kind: 'number', min: '15', max: '90', step: '5', value: '45', unit: 'minutes' }, [], 'number'],
    ['on: "[0,2]"', { kind: 'multi', on: '[0,2]' }, abc, 'multi'],
    ['at: "1"', { kind: 'scale', at: '1' }, abc, 'scale'],
    ['on: null', { kind: 'multi', on: null }, abc, 'multi'],
    ['a control as JSON text with text sub-fields', '{"kind":"scale","at":"2"}', abc, 'scale'],
  ])('%s is read, with no rule broken', (_what, sent, labels, kind) => {
    const r = read(sent, labels);
    expect(r.fault).toBeNull();
    expect(controlFault(r.control, labels)).toBeNull();
    expect(r.control.kind).toBe(kind);
  });
  test('what was read keeps its values', () => {
    expect(read({ kind: 'multi', on: '[0,2]' }, abc).control).toEqual({ kind: 'multi', on: [0, 2] });
    expect(read({ kind: 'scale', at: '1' }, abc).control).toEqual({ kind: 'scale', at: 1 });
    expect(read({ kind: 'number', min: '15', max: '90', step: '5', value: '45', unit: 'minutes', marks: null }, []).control).toEqual({ kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' });
  });
  test('`on` and `at` are moved to the places of the answers that were kept', () => {
    // the model's list: A, blank, B, C, D; the blank is not kept, so B is at 1, C at 2, D at 3
    const labels = ['A', 'B', 'C', 'D'], keep = [0, 2, 3, 4], t = (i: number) => ({ t: labels[keep.indexOf(i)], i });
    const placed = (sent: unknown) => readControl(sent, 5, keep.map(t));
    expect(placed({ kind: 'multi', on: [2, 4, 1] }).control).toEqual({ kind: 'multi', on: [1, 3] });   // the one for the blank goes
    expect(placed({ kind: 'scale', at: 3 })).toEqual({ control: { kind: 'scale', at: 2 }, fault: null });
    expect(placed({ kind: 'scale', at: 1 }).fault).toContain('left out');
  });
});

/** Every repair is printable: the control it gives breaks no rule against the answers it was given. */
function repaired(sent: unknown, labels: string[], keep?: number[]) {
  const r = read(sent, labels, keep);
  expect(r.fault).not.toBeNull();
  const kept = (keep ?? labels.map((_, i) => i)).map((i) => labels[i]);
  expect(controlFault(r.control, kept)).toBeNull();
  expect(readAskControl(r.control, kept)).toEqual(r.control);
  return r.control;
}

describe('a control that still breaks a rule is repaired, not dropped', () => {
  test('a multi keeps the `on` that are answers', () => {
    expect(repaired({ kind: 'multi', on: [0, 9, 1.5, 'x', 2, 2] }, abc)).toEqual({ kind: 'multi', on: [0, 2] });
    expect(repaired({ kind: 'multi', on: 5 }, abc)).toEqual({ kind: 'multi', on: [] });
    expect(repaired({ kind: 'multi', on: 'nope' }, abc)).toEqual({ kind: 'multi', on: [] });
  });
  test('a scale with no good `at` rests on its middle stop', () => {
    expect(repaired({ kind: 'scale', at: 7 }, abc)).toEqual({ kind: 'scale', at: 1 });
    expect(repaired({ kind: 'scale' }, five)).toEqual({ kind: 'scale', at: 2 });
    expect(repaired({ kind: 'scale', at: 'high' }, ['A', 'B', 'C', 'D'])).toEqual({ kind: 'scale', at: 1 });
    expect(repaired({ kind: 'scale', at: 1 }, ['A', 'B', 'C', 'D'], [0, 2, 3])).toEqual({ kind: 'scale', at: 1 });   // its stop was left out
  });
  test('a number with bad marks loses them; with a bad range, step, value or unit it is words', () => {
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    expect(repaired({ ...number, marks: [{ at: 500, label: 'Far' }] }, [])).toEqual(number);
    expect(repaired({ ...number, marks: 'x' }, [])).toEqual(number);
    for (const bad of [{ max: 10 }, { step: 0 }, { step: 7 }, { value: 47 }, { value: 500 }, { unit: '' }, { unit: 'minutes of the working day' }, { min: undefined }]) expect(repaired({ ...number, ...bad }, [])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'number' }, [])).toEqual({ kind: 'words' });
  });
  test('a kind with too few answers is a choice when there are 2 or more, else words', () => {
    expect(repaired({ kind: 'scale', at: 0 }, ['A', 'B'])).toEqual({ kind: 'choice' });
    expect(repaired({ kind: 'scale', at: 0 }, ['A'])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'multi', on: [0] }, ['A'])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'confirm' }, ['Yes'])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'choice' }, ['A'])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'choice' }, [])).toEqual({ kind: 'words' });
    expect(repaired({ kind: 'confirm' }, ['Yes', 'No', 'Maybe'], [0])).toEqual({ kind: 'words' });
  });
  test('a control that is not one is a choice or words by its answers', () => {
    expect(repaired({ kind: 'slider' }, abc)).toEqual({ kind: 'choice' });
    expect(repaired('{"kind":', abc)).toEqual({ kind: 'choice' });
    expect(repaired(7, ['A'])).toEqual({ kind: 'words' });
    expect(repaired('multi', [])).toEqual({ kind: 'words' });
  });
  test('whatever is sent, for each kind and each number of answers, what is printed breaks no rule', () => {
    const kinds: AskKind[] = ['choice', 'confirm', 'multi', 'scale', 'number', 'words'];
    const junk = [undefined, null, 'x', 3, -1, [0, 9], { a: 1 }, '[1', '2'];
    for (const kind of kinds) for (let n = 0; n <= 7; n++) for (const a of junk) for (const b of junk) {
      const plain = five.concat('F', 'G').slice(0, n);
      for (const labels of [plain, [...plain.slice(0, 1), 'Decide for me', ...plain.slice(1)]]) for (const sent of [{ kind }, { kind, on: a, at: b }, { kind, min: a, max: b, step: a, value: b, unit: a, marks: b }]) {
        const keep = answersKept(kind, labels), r = readControl(sent, labels.length, keep.map((i) => ({ t: labels[i], i })));
        expect(controlFault(r.control, keep.map((i) => labels[i]))).toBeNull();
      }
    }
  });
});
