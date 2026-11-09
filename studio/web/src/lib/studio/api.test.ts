import { expect, test } from 'bun:test';
import { StudioError, answerOf, uploadFailure } from './api';
import { whyFailed } from './failure';

const answer = (body: string, status = 200) => new Response(body, { status });
const caught = async (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as StudioError);

test('an ok answer is its JSON; an empty body is an answer too', async () => {
  expect(await answerOf(answer('{"a":1}'), 'x')).toEqual({ a: 1 });
  expect(await answerOf(answer(''), 'x')).toEqual({});
  expect(await answerOf(answer('null'), 'x')).toBeNull();
});

test('an ok answer that is not JSON is unreadable, whatever its status said', async () => {
  const e = await caught(answerOf(answer('<html>Bad gateway</html>'), 'x'));
  expect(e).toBeInstanceOf(StudioError);
  expect(whyFailed(e)).toBe('unreadable');
});

test('a refusal carries the API’s words when it gave some, and ours when it gave none', async () => {
  const said = await caught(answerOf(answer('{"message":"That image is too big."}', 413), 'That image couldn’t be uploaded'));
  expect([said?.status, said?.message]).toEqual([413, 'That image is too big.']);
  const none = await caught(answerOf(answer('<html>proxy</html>', 502), 'That image couldn’t be uploaded'));
  expect([none?.status, none?.message]).toEqual([502, 'That image couldn’t be uploaded']);
  expect(whyFailed(none)).toBe('other');
});

test('a body that breaks off on the way is the server not answering', async () => {
  const broken = new Response(new ReadableStream({ start(c) { c.error(new TypeError('network error')); } }), { status: 200 });
  const e = await caught(answerOf(broken, 'x'));
  expect(whyFailed(e)).toBe('offline');
});

test('an upload that threw: a StudioError stands, a wait that ran out is 408, a bug is a bug and never "not answering"', () => {
  const offline = new StudioError('Studio’s server isn’t answering', 0);
  expect(uploadFailure(offline)).toBe(offline);
  const slow = uploadFailure(new DOMException('timed out', 'TimeoutError')) as StudioError;
  expect([slow.status, whyFailed(slow)]).toEqual([408, 'other']);
  const bug = new TypeError('x is not a function');
  expect(uploadFailure(bug)).toBe(bug);
  expect(whyFailed(uploadFailure(bug))).toBe('other');
});
