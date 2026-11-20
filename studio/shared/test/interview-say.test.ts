import { describe, expect, test } from 'bun:test';
import { ASK_LIMITS, lastSentence, overLimit, readAskDetails, readAskLead, sayable, thoughtSayable } from '../src/interview-say';

const w = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
const ask = (over: Partial<Parameters<typeof overLimit>[0]> = {}) => ({ lead: ['One line.'], question: w(14), suggestions: [{ label: w(8), detail: w(16) }, { label: 'No' }], ...over });

describe('what a thought or note may say', () => {
  test('words about the machinery, markup and code are not said', () => {
    expect(sayable('I will call update_brief now', 120)).toBeNull();
    expect(sayable('Fixing the JSON schema', 120)).toBeNull();
    expect(sayable('<b>hi</b>', 120)).toBeNull();
    expect(sayable('use `x`', 120)).toBeNull();
    expect(sayable(42, 120)).toBeNull();
    expect(sayable('   ', 120)).toBeNull();
  });
  test('plain words are kept trimmed, up to the limit', () => {
    expect(sayable('  Two directors sign above $10,000  ', 120)).toBe('Two directors sign above $10,000');
    expect(sayable('x'.repeat(120), 120)).toBe('x'.repeat(120));
    expect(sayable('x'.repeat(121), 120)).toBeNull();
  });
});

describe('what a thought may say', () => {
  test('the two sentences that gave the model\u2019s workings away are refused', () => {
    expect(thoughtSayable('The ask call did succeed, though, so I can\u2019t redo it.')).toBeNull();
    // seen in real interviews: a write that was sent back, and the person spoken of in the third person on their own screen
    expect(thoughtSayable('The error says it doesn\u2019t exist, so I\u2019ll add the record first.')).toBeNull();
    expect(thoughtSayable('I\u2019ve set Colin aside since the user unticked him.')).toBeNull();
    expect(thoughtSayable('This error means the rule goes on the hire instead.')).toBeNull();
    expect(thoughtSayable('There was an error, so the rule goes on the hire instead.')).toBeNull();
    expect(thoughtSayable('The error message says the record is missing.')).toBeNull();
    expect(thoughtSayable('I\u2019m going to set APPROVED to non-final, since the brief marks it final: true.')).toBeNull();
  });
  test.each([
    ['a word of three capitals', 'The brief is APPROVED by the owner.'],
    ['true', 'That is true for the front desk.'],
    ['false', 'False alarms go to the physio.'],
    ['null', 'The date is null until booked.'],
    ['call', 'I will call the clinic.'],
    ['calls', 'The front desk calls patients.'],
    ['field', 'Add a field for the phone number.'],
    ['flag', 'Flag the patient after two misses.'],
    ['brief marks', 'The brief marks it final.'],
    ['an underscore', 'Use the clinic_id for each booking.'],
    ['braces', 'The role {desk} signs.'],
    ['brackets', 'Roles [desk] sign.'],
    ['an equals sign', 'Limit = 10,000 pounds.'],
    ['a colon with no space after it', 'It is final:yes for now.'],
    ['a colon before a word, after a word', 'The brief marks final:true.'],
    ['a colon before a digit, after a word', 'Set limit:10 for the desk.'],
  ])('%s is refused', (_what, text) => {
    expect(sayable(text, 120)).not.toBeNull();   // it passes the first check: only the second one refuses it
    expect(thoughtSayable(text)).toBeNull();
  });
  test('"error", "errors", "rejected" and "refused" are ordinary words about a person\u2019s app: only the machinery\u2019s own talk of them is refused', () => {
    expect(thoughtSayable('Billing errors go to the manager.')).toBe('Billing errors go to the manager.');
    expect(thoughtSayable('A refused refund goes back to the owner.')).toBe('A refused refund goes back to the owner.');
    expect(thoughtSayable('A rejected booking frees the slot.')).toBe('A rejected booking frees the slot.');
    expect(thoughtSayable('A booking error shows the front desk a warning.')).toBe('A booking error shows the front desk a warning.');
  });
  test('plain thoughts about the app are said, trimmed', () => {
    expect(thoughtSayable('Two directors sign above $10,000.')).toBe('Two directors sign above $10,000.');
    expect(thoughtSayable('  The front desk works from Today, so they see most changes.  ')).toBe('The front desk works from Today, so they see most changes.');
    expect(thoughtSayable('An appointment has a clear start: it is booked')).toBe('An appointment has a clear start: it is booked');
    expect(thoughtSayable('Doors open at 9:00.')).toBe('Doors open at 9:00.');   // a time is not `key:value`: a digit right before the colon is fine
    expect(thoughtSayable('The front desk opens at 7:45, and the last slot is 17:30.')).toBe('The front desk opens at 7:45, and the last slot is 17:30.');
    expect(thoughtSayable('Fieldwork is done at the clinic.')).toBe('Fieldwork is done at the clinic.');
  });
  test('what `sayable` refuses stays refused, and the length is the thought\u2019s', () => {
    expect(thoughtSayable('I will use update_brief now.')).toBeNull();
    expect(thoughtSayable('x'.repeat(121))).toBeNull();
    expect(thoughtSayable(7)).toBeNull();
  });
});

describe('the newest whole sentence', () => {
  test('one still being written is not one yet', () => {
    expect(lastSentence('One. Two is not done')).toBe('One.');
    expect(lastSentence('One. Two? Three')).toBe('Two?');
    expect(lastSentence('It costs $10.50 a month!')).toBe('It costs $10.50 a month!');
    expect(lastSentence('Nothing yet')).toBe('');
    expect(lastSentence('')).toBe('');
  });
});

describe('the pieces of a question', () => {
  test('a stored lead is 1 to 3 non-empty lines (a message from before the limit came down to one still shows its lead)', () => {
    for (const bad of ['x', [1], [], ['a', ''], ['a', 'b', 'c', 'd'], null]) expect(readAskLead(bad)).toBeNull();
    expect(readAskLead(['a', 'b'])).toEqual(['a', 'b']);
    expect(readAskLead(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });
  test('details are one entry per answer, a string or null, with at least one string', () => {
    expect(readAskDetails(['d', null], 2)).toEqual(['d', null]);
    expect(readAskDetails(['d'], 2)).toBeNull();
    expect(readAskDetails([null, null], 2)).toBeNull();
    expect(readAskDetails(['d', ''], 2)).toBeNull();
    expect(readAskDetails('d', 1)).toBeNull();
  });
});

describe('the first limit a question breaks', () => {
  test('a question at exactly the limits is within them', () => {
    expect(overLimit(ask())).toBeNull();
    expect(overLimit({ question: 'Who signs?', suggestions: [] })).toBeNull();
    expect(overLimit(ask({ suggestions: ['a', 'b', 'c', 'd'].map((label) => ({ label })) }))).toBeNull();
    expect(ASK_LIMITS.questionWords).toBe(14);
    expect(ASK_LIMITS.leadLines).toBe(1);
  });
  test('each one is named so the model can fix it', () => {
    expect(overLimit(ask({ question: w(15) }))).toBe('The question is 15 words; ask it in at most 14.');
    expect(overLimit(ask({ suggestions: [{ label: w(9) }] }))).toBe('Answer 1 is 9 words; label it in at most 8.');
    expect(overLimit(ask({ suggestions: [{ label: 'a', detail: w(17) }] }))).toBe('The detail of answer 1 is 17 words; say it in at most 16.');
    expect(overLimit(ask({ suggestions: ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label })) }))).toBe('There are 5 answers; give at most 4.');
    expect(overLimit(ask({ lead: ['a', 'b'] }))).toBe('The lead is 2 lines; say it in at most 1.');
    expect(overLimit(ask({ lead: [w(21)] }))).toBe('Lead line 1 is 21 words; say it in at most 20.');
  });
});

describe('the answers a kind of question may have', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((label) => ({ label }));
  test('a multi keeps 6 and a scale 5; a choice still keeps 4', () => {
    expect(overLimit(ask({ suggestions: six }), 'multi')).toBeNull();
    expect(overLimit(ask({ suggestions: six.slice(0, 5) }), 'scale')).toBeNull();
    expect(overLimit(ask({ suggestions: six.slice(0, 5) }), 'choice')).toBe('There are 5 answers; give at most 4.');
    expect(overLimit(ask({ suggestions: six }), 'scale')).toBe('There are 6 answers; give at most 5.');
    expect(overLimit(ask({ suggestions: six.slice(0, 1) }), 'number')).toBe('There are 1 answers; give at most 0.');
  });

  test('a "Decide for me" is one more on a choice and a words, as the control says: the limit counts it the way the control does', () => {
    const labelled = (...labels: string[]) => labels.map((label) => ({ label }));
    const four = ['a', 'b', 'c', 'd'];
    expect(overLimit(ask({ suggestions: labelled(...four, 'Decide for me') }), 'choice')).toBeNull();
    expect(overLimit(ask({ suggestions: labelled('a', 'b', 'c', 'Decide for me') }), 'words')).toBeNull();
    expect(overLimit(ask({ suggestions: labelled(...four, 'Decide for me') }))).toBeNull();   // no kind is a choice
    expect(overLimit(ask({ suggestions: labelled(...four, 'e', 'Decide for me') }), 'choice')).toBe('There are 6 answers; give at most 4 and a "Decide for me".');
    expect(overLimit(ask({ suggestions: labelled(...four, 'Decide for me') }), 'multi')).toBeNull();   // a multi holds six; its own rule says it has no "Decide for me"
    expect(overLimit(ask({ suggestions: labelled('a', 'b', 'c', 'd', 'e', 'Decide for me') }), 'scale')).toBe('There are 6 answers; give at most 5, and no "Decide for me": this kind has none.');   // a scale takes none
    expect(overLimit(ask({ suggestions: labelled('Yes', 'No', 'Decide for me') }), 'confirm')).toBe('There are 3 answers; give at most 2, and no "Decide for me": this kind has none.');   // the model is not told to drop an answer
  });
});

