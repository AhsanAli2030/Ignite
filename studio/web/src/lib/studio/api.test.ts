import { expect, test } from 'bun:test';
import { StreamDropped, StudioError, answerOf, frames, uploadFailure } from './api';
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

test('a frame that is not JSON is skipped; the frames around it are read, and a stream that breaks is still dropped', async () => {
  const body = (...parts: (string | Error)[]) => new Response(new ReadableStream({ start(c) { for (const p of parts) { if (typeof p === 'string') c.enqueue(new TextEncoder().encode(p)); else c.error(p); } if (!parts.some((p) => p instanceof Error)) c.close(); } }));
  const read = async (res: Response) => { const out: unknown[] = []; for await (const f of frames(res)) out.push(f); return out; };
  const warn = console.warn; console.warn = () => {};
  try {
    expect(await read(body('data: {"type":"a"}\n\n', 'data: {"type":"b",\n\n', 'data: not json\n\n', 'data: {"type":"c"}\n\n'))).toEqual([{ type: 'a' }, { type: 'c' }]);
    const e = await read(body('data: {"type":"a"}\n\n', new TypeError('network error'))).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(StreamDropped);
  } finally { console.warn = warn; }
});
