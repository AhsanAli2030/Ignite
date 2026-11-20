import { describe, expect, test } from 'bun:test';
import { answerText, choiceFault, answersKept, controlFault, controlOf, controlSaid, isQuestion, maxAnswers, parseControl, readAskControl, readFocus, readPick, type AskControl } from '../src/ask-control';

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
  test('a choice and a words take one more for it: the kind\'s most, plus one', () => {
    expect(answersKept('choice', [...abc, 'D', decide])).toBe(5);
    expect(answersKept('words', [...abc, decide])).toBe(4);
    expect(answersKept('choice', [...abc, 'D'])).toBe(4);   // none among the labels: the most
    expect(answersKept('choice', [...abc, 'D', ` ${decide.toUpperCase()} `])).toBe(5);   // however it is cased
    for (const kind of ['confirm', 'multi', 'scale', 'number'] as const) expect(answersKept(kind, [decide])).toBe(maxAnswers(kind));   // the others have none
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
  test('an answer that says both or all means several can be true', () => {
    expect(choiceFault(['Repair jobs', 'Parts orders', 'Both repairs and parts'])).toContain('`multi`');
    expect(choiceFault(['By text', 'By email', 'All of them'])).toContain('`multi`');
    expect(choiceFault(['Either is fine', 'Neither'])).toContain('`multi`');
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

