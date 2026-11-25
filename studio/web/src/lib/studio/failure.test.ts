import { expect, test } from 'bun:test';
import { z } from 'zod';
import { BRIEF_ASKING, BRIEF_MOVED, BRIEF_READING, PROJECT_ARCHIVED } from 'studio-shared';
import { NO_WORDS, actionFailed, approveFailed, loadFailed, staleFailed, whyFailed } from './failure';

const err = (status: number, message = 'x', extra: object = {}) => ({ status, message, ...extra });

test('a failure is told by what it says, and a bug in the page is never "not answering"', () => {
  expect(whyFailed(err(0))).toBe('offline');
  expect(whyFailed(new DOMException('timed out', 'TimeoutError'))).toBe('offline');
  expect(whyFailed(err(403))).toBe('forbidden');
  expect(whyFailed(err(404))).toBe('gone');
  expect(whyFailed(err(409))).toBe('conflict');
  expect(whyFailed(err(500))).toBe('other');
  expect(whyFailed(err(200, 'x', { unreadable: true }))).toBe('unreadable');
  expect(whyFailed(z.object({ a: z.string() }).safeParse({}).error)).toBe('unreadable');
  expect(whyFailed(new TypeError('x is not a function'))).toBe('other');
  expect(whyFailed(undefined)).toBe('other');
});

test('an action that failed is one sentence: the API’s own when it refused with a reason, else ours', () => {
  const plain = 'Studio couldn’t start that change.';
  expect(actionFailed(err(0), plain)).toBe('Studio isn’t answering. Try again when it is back.');
  expect(actionFailed(err(403, 'Forbidden resource'), plain)).toBe('You don’t have access to do that.');
  expect(actionFailed(err(404, 'Not Found'), plain)).toBe('This project isn’t here any more.');
  expect(actionFailed(err(404, 'No such job'), plain, 'This change isn’t here any more.')).toBe('This change isn’t here any more.');   // what is gone is said
  expect(actionFailed(err(200, 'x', { unreadable: true }), plain)).toBe('Studio’s answer couldn’t be read, so that may not have gone through.');
  expect(actionFailed(err(400, 'Build #3 is still running'), plain)).toBe('Build #3 is still running.');
  expect(actionFailed(err(409, 'The brief changed while you were approving it.'), plain)).toBe('The brief changed while you were approving it.');
  expect(actionFailed(err(422, 'That doesn’t fit the plan.'), plain)).toBe('That doesn’t fit the plan.');
  expect(actionFailed(err(503, 'Claude isn’t available'), plain)).toBe('Claude isn’t available.');
  // never a framework's words, a machine's, or an essay
  expect(actionFailed(err(500, 'P2002 unique constraint failed on the fields'), plain)).toBe(plain);
  expect(actionFailed(err(400, 'Conflict'), plain)).toBe(plain);
  expect(actionFailed(err(502, `${NO_WORDS} (502)`), plain)).toBe(plain);
  expect(actionFailed(err(400, `${NO_WORDS} (400)`), plain)).toBe(plain);
  expect(actionFailed(err(400, 'word '.repeat(80)), plain)).toBe(plain);
  expect(actionFailed(new TypeError('x is not a function'), plain)).toBe(plain);
});

test('a page that did not load, or a refresh that failed, says which', () => {
  expect(loadFailed(err(0), 'The brief')).toBe('The brief couldn’t be loaded because Studio isn’t answering.');
  expect(loadFailed(err(200, 'x', { unreadable: true }), 'The brief')).toBe('The brief came back in a form Studio can’t read.');
  expect(loadFailed(err(500), 'The brief')).toBe('The brief couldn’t be loaded.');
  expect(staleFailed(err(0), 'The brief')).toBe('Studio isn’t answering, so what’s shown may be out of date.');
  expect(staleFailed(err(500), 'The brief')).toBe('The brief couldn’t be refreshed, so what’s shown may be out of date.');
  expect(staleFailed(err(403), 'Your projects')).toBe('You no longer have access to your projects, so what’s shown may be out of date.');
});

test('approving the brief: a 409 is "the brief changed" unless the server says the project is archived', () => {
  expect(approveFailed(err(409, BRIEF_MOVED))).toBe(BRIEF_MOVED);
  expect(approveFailed(err(409, 'Conflict'))).toBe(BRIEF_MOVED);
  expect(approveFailed(err(409, PROJECT_ARCHIVED))).toBe(PROJECT_ARCHIVED);
  expect(approveFailed(err(409, BRIEF_READING))).toBe(BRIEF_READING);   // Studio is still reading an answer: its own words, not "the brief changed"
  expect(approveFailed(err(409, BRIEF_ASKING))).toBe(BRIEF_ASKING);   // an app's questions wait for their answers: answer them, or let Studio decide
  expect(approveFailed(err(400, 'Resolve the blocking items in the brief first'))).toBe('Resolve the blocking items in the brief first.');
  expect(approveFailed(err(500))).toBe('The brief wasn’t approved.');
  expect(approveFailed(err(0))).toBe('Studio isn’t answering. Try again when it is back.');
});
