import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { engineFor, engineTool, runClaudeApi, runClaudeCode, type EngineRun, type ToolReply } from '../../builder/src/engine';
import { interviewTools as appTools } from '../../builder/src/interviewer';
import { interviewTools as siteTools } from '../../builder/src/site/interviewer';
import { emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { writingOf, writingWatch } from '../../builder/src/writing';

/**
 * The interview on the Claude API, with no network: a real client whose `fetch` is a stub that answers with streamed replies as the API sends
 * them, so the SDK's own stream reader, tool runner and error classes are what run. A thought's pieces carry a clock step between them.
 */
const saved = { ...process.env };
beforeEach(() => Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'model-interview', STUDIO_EFFORT_INTERVIEW: 'medium' }));
afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

type Step = Record<string, unknown> | (() => void);
/** `pieces`: the tool's input as the JSON text the API streams, in the parts it arrives in (a function between two is a step of the test's own). */
type Block = { tool: string; input: unknown } | { tool: string; pieces: (string | (() => void))[] } | { think: (string | (() => void))[] } | { text: string };
type Tokens = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };

/** One reply of the model, as the events of a streamed response. */
function reply(blocks: Block[], stop: string, t: Tokens = {}): Step[] {
  const steps: Step[] = [{ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'model-interview', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: t.input ?? 0, output_tokens: 1, cache_read_input_tokens: t.cacheRead ?? 0, cache_creation_input_tokens: t.cacheWrite ?? 0 } } }];
  blocks.forEach((b, index) => {
    if ('think' in b) {
      steps.push({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      for (const p of b.think) steps.push(typeof p === 'function' ? p : { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: p } });
    } else if ('tool' in b) {
      steps.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: `toolu_${index + 1}`, name: b.tool, input: {} } });
      if ('pieces' in b) for (const p of b.pieces) steps.push(typeof p === 'function' ? p : { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: p } });
      else steps.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    } else {
      steps.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
      steps.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } });
    }
    steps.push({ type: 'content_block_stop', index });
  });
  steps.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: t.output ?? 0 } }, { type: 'message_stop' });
  return steps;
}

/** A streamed response that gives one step each time the reader asks (so a clock step runs between two events, not before the first is handled). */
function streamed(steps: Step[]): Response {
  const enc = new TextEncoder();
  let i = 0;
  return new Response(new ReadableStream({
    pull(c) {
      while (i < steps.length) {
        const s = steps[i++];
        if (typeof s === 'function') { s(); continue; }
        c.enqueue(enc.encode(`event: ${s.type}\ndata: ${JSON.stringify(s)}\n\n`));
        return;
      }
      c.close();
    },
  }, { highWaterMark: 0 }), { headers: { 'content-type': 'text/event-stream' } });
}

const failure = (status: number, type: string, message: string) => new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status, headers: { 'content-type': 'application/json' } });

/** A client that answers the nth request with the nth reply (the last one again after that), and the requests it was sent. */
function stub(replies: (() => Response)[], retries = 0) {
  const sent: any[] = [];
  const fetch = async (_url: unknown, init?: { body?: unknown }) => { sent.push(JSON.parse(String(init?.body))); return (replies[sent.length - 1] ?? replies.at(-1)!)(); };
  return { sent, client: new Anthropic({ apiKey: 'test-key', fetch: fetch as never, maxRetries: retries }) };
}
const say = (steps: Step[]) => () => streamed(steps);

const note = (seen: string[], over: Partial<ToolReply> = {}) => engineTool('note', 'Writes a note.', { text: z.string() }, async ({ text }) => { seen.push(text); return { content: [{ type: 'text', text: `noted ${text}` }], ...over }; });
const run = (over: Partial<EngineRun> = {}): EngineRun => ({ system: 'Be brief.', prompt: 'Hello', tools: [], maxTurns: 10, signal: new AbortController().signal, onThinking: () => undefined, onWriting: () => undefined, done: () => false, ...over });

describe('the Claude API engine', () => {
  test('a reply that calls a tool and one that ends: the handler runs once, the turns and tokens are summed under the model, and the request is what was asked for', async () => {
    const seen: string[] = [];
    const { sent, client } = stub([
      say(reply([{ tool: 'note', input: { text: 'a' } }], 'tool_use', { input: 100, output: 30, cacheRead: 50, cacheWrite: 20 })),
      say(reply([{ text: 'Done.' }], 'end_turn', { input: 150, output: 10 })),
    ]);
    const res = await runClaudeApi(run({ tools: [note(seen)] }), client);
    expect(seen).toEqual(['a']);
    expect(res).toEqual({ ok: true, turns: 2, spend: [{ model: 'model-interview', input: 250, output: 40, cacheRead: 50, cacheWrite: 20, costUsd: 0 }], costUsd: null });
    expect(sent).toHaveLength(2);
    const [first, second] = sent;
    expect(first).toMatchObject({ model: 'model-interview', stream: true, thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: 'medium' }, messages: [{ role: 'user', content: 'Hello' }] });
    expect(first.system).toEqual([{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral', ttl: '1h' } }]);
    expect(first.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });   // the conversation so far is cached too, not only the system prompt and the tools
    expect(second.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });   // on the turn that carries the tool's result as well
    expect(first.tools).toMatchObject([{ name: 'note', description: 'Writes a note.', input_schema: { type: 'object', properties: { text: { type: 'string' } } } }]);
    expect(first.tools[0].eager_input_streaming).toBe(true);   // the input streams as it is written, which is what lets a patch be said when it is whole
    expect(first.tool_choice).toBeUndefined();   // the model chooses
    expect(first.thread).toBeUndefined();
    expect(second.messages.at(-1)).toMatchObject({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'noted a' }] });
  });

  test('a handler that says it failed is told to the model as a failed call, with its words', async () => {
    const { sent, client } = stub([say(reply([{ tool: 'note', input: { text: 'a' } }], 'tool_use')), say(reply([{ text: 'Done.' }], 'end_turn'))]);
    await runClaudeApi(run({ tools: [note([], { isError: true })] }), client);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain('"is_error":true');
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain('noted a');
  });

  test('the cost is the price table applied to the summed tokens, and null for a model with no price', async () => {
    process.env.STUDIO_MODEL_INTERVIEW = 'claude-sonnet-5-5';
    const { client } = stub([say(reply([{ text: 'Done.' }], 'end_turn', { input: 1_000_000, output: 100_000, cacheRead: 1_000_000, cacheWrite: 500_000 }))]);
    const res = await runClaudeApi(run(), client);
    expect(res.costUsd).toBeCloseTo(2 + 1 + 0.1 + 2, 6);   // input $2, output $10, cache read $0.10, cache write $4, per million
    expect(res.spend[0].costUsd).toBeCloseTo(5.1, 6);
  });

  describe('thoughts', () => {
    test('the newest whole sentence is said, and the one after it when 900 ms have passed', async () => {
      let t = 0;
      const said: [string, number][] = [];
      const { client } = stub([say(reply([{ think: ['One. Two', () => { t = 900; }, '. Three.'] }], 'end_turn'))]);
      await runClaudeApi(run({ onThinking: (s) => said.push([s, t]) }), client, () => t);
      expect(said).toEqual([['One.', 0], ['Three.', 900]]);
    });

    test('a sentence that ends sooner than 900 ms after the last is not said then, but the newest is, once the time has passed', async () => {
      let t = 0;
      const said: [string, number][] = [];
      const { client } = stub([say(reply([{ think: ['One. Two', () => { t = 300; }, '. Three.', () => { t = 1000; }, ' Four'] }], 'end_turn'))]);
      await runClaudeApi(run({ onThinking: (s) => said.push([s, t]) }), client, () => t);
      expect(said).toEqual([['One.', 0], ['Three.', 1000]]);
    });

    test('a sentence about the tools is not said', async () => {
      let t = 0;
      const said: string[] = [];
      const { client } = stub([say(reply([{ think: ['I will call update_brief now. ', () => { t = 1000; }, 'The shop opens daily. '] }], 'end_turn'))]);
      await runClaudeApi(run({ onThinking: (s) => said.push(s) }), client, () => t);
      expect(said).toEqual(['The shop opens daily.']);
    });
  });

  describe('what is being written', () => {
    const J = JSON.stringify;
    const roleP = { path: 'roles.-', value_json: J({ key: 'desk', label: 'Front desk', description: 'Books patients in', staff: true }) };
    const ruleP = { path: 'rules.-', value_json: J({ text: 'No double bookings', kind: 'validation' }) };
    const takeP = { op: 'remove', path: 'rules.0', match: 'No double bookings' };
    const [r, u, t] = [J(roleP), J(ruleP), J(takeP)];
    const line = (w: { path: string; name?: string; remove?: true }) => `writing ${w.path}${w.name ? ` ${w.name}` : ''}${w.remove ? ' remove' : ''}`;

    test('each patch is said once, in order, as its object is whole in the streamed input, and not before', async () => {
      const lines: string[] = [];
      const mark = (label: string) => () => lines.push(`-- ${label}`);
      const { client } = stub([say(reply([{ tool: 'update_brief', pieces: [
        `{"patches":[${r.slice(0, 20)}`, mark('inside the first'),
        r.slice(20), mark('the first is whole'),
        `,${u.slice(0, 15)}`, mark('inside the second'),
        `${u.slice(15)},${t}`, mark('the third is whole'),
        '],"note":"Noted as a rule"}',
      ] }], 'end_turn'))]);
      await runClaudeApi(run({ onWriting: (w) => lines.push(line(w)) }), client);
      expect(lines).toEqual(['-- inside the first', 'writing roles.- Front desk', '-- the first is whole', '-- inside the second', 'writing rules.-', 'writing rules.0 remove', '-- the third is whole']);
    });

    test('a call to any other tool says nothing', async () => {
      const lines: string[] = [];
      const { client } = stub([say(reply([{ tool: 'preview_answers', pieces: [`{"patches":[${r}]}`] }], 'end_turn'))]);
      await runClaudeApi(run({ onWriting: (w) => lines.push(line(w)) }), client);
      expect(lines).toEqual([]);
    });

    test('a turn through the real tools says the patches, then runs them, then says the question, then runs it', async () => {
      const lines: string[] = [];
      const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { lines.push(String(e.type)); }, log: () => undefined });
      const asking = { lead: ['Noted.'], question: 'Who may cancel a booking?', dimension: 'rules', suggestions: [{ label: 'Only staff' }, { label: 'The guest too' }] };
      const { client } = stub([
        say(reply([{ tool: 'update_brief', pieces: [`{"patches":[${r},${u}]}`] }], 'tool_use')),
        say(reply([{ tool: 'ask', pieces: [J(asking).slice(0, 12), J(asking).slice(12)] }, { tool: 'preview_answers', input: { effects: [] } }], 'tool_use')),
      ]);
      const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed, onWriting: (w) => lines.push(line(w)) }), client);
      expect(res).toMatchObject({ ok: true, turns: 2 });
      expect(lines).toEqual(['writing roles.- Front desk', 'writing rules.-', 'brief.patch', 'brief.patch', 'coverage', 'writing ask', 'ask', 'effects']);
    });

    test('the question is said once, when ask starts, before any of its input has come', async () => {
      const lines: string[] = [];
      const { client } = stub([say(reply([{ tool: 'ask', pieces: [() => lines.push('-- start'), '{"question":"Who?"', () => lines.push('-- more'), '}'] }], 'end_turn'))]);
      await runClaudeApi(run({ onWriting: (w) => lines.push(line(w)) }), client);
      expect(lines).toEqual(['writing ask', '-- start', '-- more']);
    });

    test('a patch that is not whole when the reply is cut off is not said, and no tool of that reply runs', async () => {
      const lines: string[] = [];
      const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { lines.push(String(e.type)); }, log: () => undefined });
      const { client } = stub([say(reply([{ tool: 'update_brief', pieces: [`{"patches":[${r},${u.slice(0, 30)}`] }], 'max_tokens'))]);
      const res = await runClaudeApi(run({ tools: [tools.updateBrief], onWriting: (w) => lines.push(line(w)) }), client);
      expect(res).toMatchObject({ ok: false, stopped: 'error' });
      expect(lines).toEqual(['writing roles.- Front desk']);   // the second patch never became whole: nothing said of it, nothing written
    });

    test('a call whose input is not whole JSON is not run, even when the SDK can read part of it: it is answered, and the model sends it again', async () => {
      const seen: string[] = [];
      const { sent, client } = stub([
        say(reply([{ tool: 'note', pieces: ['{"text":"a "b" c"}'] }], 'tool_use')),   // the SDK reads that as { text: 'a ' }, which the schema takes
        say(reply([{ tool: 'note', input: { text: 'a b c' } }], 'tool_use')),
        say(reply([{ text: 'Done.' }], 'end_turn')),
      ]);
      const res = await runClaudeApi(run({ tools: [note(seen)] }), client);
      expect(res).toMatchObject({ ok: true, turns: 3 });
      expect(seen).toEqual(['a b c']);   // the torn call never ran, the corrected one did
      const answer = sent[1].messages.at(-1).content[0];
      expect(answer).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_1', is_error: true });
      expect(answer.content).toContain('the note call (1 of 1) failed its input check: its input is cut off or is not valid JSON');
      expect(answer.content).toContain('Send all of this reply’s calls again, corrected, in the same order.');
    });

    test('a call whose input does not fit the tool’s schema is not run: the model is told which call and why, and the others of its reply are not run either', async () => {
      const seen: string[] = [];
      const { sent, client } = stub([
        say(reply([{ tool: 'note', pieces: ['{"text":', '5}'] }, { tool: 'note', input: { text: 'good' } }], 'tool_use')),
        say(reply([{ text: 'Done.' }], 'end_turn')),
      ]);
      const res = await runClaudeApi(run({ tools: [note(seen)] }), client);
      expect(seen).toEqual([]);   // the good call beside the bad one did not run
      expect(res).toMatchObject({ ok: true, turns: 2 });
      const [bad, good] = sent[1].messages.at(-1).content;
      expect(bad).toMatchObject({ tool_use_id: 'toolu_1', is_error: true });
      expect(bad.content).toContain('the note call (1 of 2) failed its input check: text: ');
      expect(good).toMatchObject({ tool_use_id: 'toolu_2', is_error: true });
      expect(good.content).toContain('the note call (1 of 2) of this reply failed its input check (text: ');
    });

    test('an update_brief that fails its schema beside a good ask: neither runs, both are told so, and the corrected calls of the next reply run in order', async () => {
      const lines: string[] = [];
      const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { lines.push(String(e.type)); }, log: () => undefined });
      const asking = { question: 'Who may cancel a booking?', dimension: 'rules', suggestions: [{ label: 'Only staff' }, { label: 'The guest too' }] };
      const { sent, client } = stub([
        say(reply([{ tool: 'update_brief', input: { patches: [{ ...ruleP, op: 'upsert' }] } }, { tool: 'ask', input: asking }, { tool: 'preview_answers', input: { effects: [] } }], 'tool_use')),
        say(reply([{ tool: 'update_brief', input: { patches: [ruleP] } }, { tool: 'ask', input: asking }, { tool: 'preview_answers', input: { effects: [] } }], 'tool_use')),
      ]);
      const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed }), client);
      expect(res).toMatchObject({ ok: true, turns: 2 });
      expect(sent).toHaveLength(2);
      const answers = sent[1].messages.at(-1).content;
      expect(answers.map((a: { tool_use_id: string; is_error?: boolean }) => [a.tool_use_id, a.is_error])).toEqual([['toolu_1', true], ['toolu_2', true], ['toolu_3', true]]);
      expect(answers[0].content).toContain('the update_brief call (1 of 3) failed its input check: patches.0.op: ');
      expect(answers[1].content).toContain('the update_brief call (1 of 3) of this reply failed its input check (patches.0.op: ');
      expect(answers[2].content).toContain('Send all of this reply’s calls again, corrected, in the same order.');
      expect(lines).toEqual(['brief.patch', 'coverage', 'ask', 'effects']);   // nothing ran for the first reply; the second ran in order, the patch before the question
    });

    test('a reply that keeps failing ends at maxTurns, with no tool run', async () => {
      const seen: string[] = [];
      const { sent, client } = stub([say(reply([{ tool: 'note', input: { text: 5 } }], 'tool_use'))]);
      const res = await runClaudeApi(run({ tools: [note(seen)], maxTurns: 3 }), client);
      expect(res).toMatchObject({ ok: false, stopped: 'turns', turns: 3 });
      expect(seen).toEqual([]);
      expect(sent).toHaveLength(3);
    });

    test('value_json may be text, or the value itself (an object, an array): the same patch is applied; a bare word is that word, and text that starts as JSON and is not is still refused', async () => {
      const applied = async (path: string, valueJson: unknown) => {
        const events: Record<string, unknown>[] = [];
        const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
        const { client } = stub([say(reply([{ tool: 'update_brief', input: { patches: [{ path, value_json: valueJson }] } }], 'tool_use')), say(reply([{ text: 'Done.' }], 'end_turn'))]);
        await runClaudeApi(run({ tools: [tools.updateBrief] }), client);
        return { patches: events.filter((e) => e.type === 'brief.patch'), brief: tools.brief };
      };
      const rule = { text: 'No double bookings', kind: 'validation' };
      const asText = await applied('rules.-', J(rule));
      expect(asText.patches).toEqual([{ type: 'brief.patch', path: 'rules.-', value: rule }]);
      expect(await applied('rules.-', rule)).toEqual(asText);   // the object itself
      const listText = await applied('rules', J([rule]));
      expect(listText.patches).toEqual([{ type: 'brief.patch', path: 'rules', value: [rule] }]);
      expect(await applied('rules', [rule])).toEqual(listText);   // the array itself
      expect((await applied('app.name', 'Physio Slot')).patches).toEqual([{ type: 'brief.patch', path: 'app.name', value: 'Physio Slot' }]);   // a bare word where a JSON string is asked for
      expect((await applied('app.name', '{not json')).patches).toEqual([]);   // starts as JSON and is not: refused
    });

    test('a patch that names the field `value` and holds the value itself is applied as written: an object, and a plain string', async () => {
      const events: Record<string, unknown>[] = [];
      const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
      const rule = { text: 'No double bookings', kind: 'validation' };
      const patches = [{ op: 'set', path: 'rules.-', value: rule }, { path: 'app.name', value: 'Physio Slot' }];
      const { client, sent } = stub([say(reply([{ tool: 'update_brief', input: { patches } }], 'tool_use')), say(reply([{ text: 'Done.' }], 'end_turn'))]);
      await runClaudeApi(run({ tools: [tools.updateBrief] }), client);
      expect(events.filter((e) => e.type === 'brief.patch')).toEqual([{ type: 'brief.patch', path: 'rules.-', value: rule }, { type: 'brief.patch', path: 'app.name', value: 'Physio Slot' }]);
      expect(JSON.stringify(sent[1].messages.at(-1))).toContain('\\"applied\\":2');
      expect(writingOf({ path: 'screens.-', value: { title: 'Today' } })).toEqual({ path: 'screens.-', name: 'Today' });
    });

    test('the schema the model is sent still says value_json is a string', async () => {
      const tools = appTools({ brief: emptyBrief(), transcript: [], out: () => undefined, log: () => undefined });
      const { sent, client } = stub([say(reply([{ text: 'Done.' }], 'end_turn'))]);
      await runClaudeApi(run({ tools: [tools.updateBrief, tools.previewAnswers] }), client);
      expect(sent[0].tools[0].input_schema.properties.patches.items.properties.value_json.type).toBe('string');
      expect(sent[0].tools[1].input_schema.properties.effects.items.properties.patches.items.properties.value_json.type).toBe('string');
    });

    test('the Claude Code engine’s names for the tools are read the same, and a patch with no path is not said', () => {
      const lines: string[] = [];
      const watch = writingWatch((w) => lines.push(line(w)));
      const block = (index: number, name: string, ...pieces: string[]) => [{ type: 'content_block_start', index, content_block: { type: 'tool_use', name } }, ...pieces.map((p) => ({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: p } })), { type: 'content_block_stop', index }];
      for (const e of [...block(0, 'mcp__studio__update_brief', `{"patches":[${r},{"value_json":"1"},${t}]}`), ...block(1, 'mcp__studio__ask', '{}'), ...block(2, 'mcp__other__ask', '{}')]) watch.feed(e);
      expect(lines).toEqual(['writing roles.- Front desk', 'writing rules.0 remove', 'writing ask']);
      expect(watch.torn.size).toBe(0);
    });

    test('what a patch is called: its title or label when it is words, else nothing; a removal says so', () => {
      expect(writingOf({ path: 'screens.-', value_json: J({ title: ' Today ', label: 'x' }) })).toEqual({ path: 'screens.-', name: 'Today' });
      expect(writingOf({ path: 'roles.2', value_json: J({ label: 'Physio' }) })).toEqual({ path: 'roles.2', name: 'Physio' });
      expect(writingOf({ path: 'rules.-', value_json: J({ title: 7, label: '  ' }) })).toEqual({ path: 'rules.-' });
      expect(writingOf({ path: 'design.palette', value_json: '"calm"' })).toEqual({ path: 'design.palette' });
      expect(writingOf({ path: 'design.palette', value_json: 'not json' })).toEqual({ path: 'design.palette' });
      expect(writingOf({ op: 'remove', path: 'rules.0', match: 'x', value_json: J({ title: 'Ignored' }) })).toEqual({ path: 'rules.0', remove: true });
      expect(writingOf({ value_json: '{}' })).toBeNull();
      expect(writingOf(null)).toBeNull();
    });
  });

  test('a reply that stops with a refusal ends the run before any tool in it runs', async () => {
    const seen: string[] = [];
    const { sent, client } = stub([say(reply([{ tool: 'note', input: { text: 'half' } }], 'refusal', { input: 10, output: 2 }))]);
    const res = await runClaudeApi(run({ tools: [note(seen)] }), client);
    expect(res).toMatchObject({ ok: false, stopped: 'refusal', turns: 1 });
    expect(seen).toEqual([]);
    expect(sent).toHaveLength(1);
  });

  test('a reply that was cut short runs no tool and is an error', async () => {
    const seen: string[] = [];
    const { client } = stub([say(reply([{ tool: 'note', input: { text: 'half' } }], 'max_tokens'))]);
    expect(await runClaudeApi(run({ tools: [note(seen)] }), client)).toMatchObject({ ok: false, stopped: 'error' });
    expect(seen).toEqual([]);
  });

  test('a refused key ends the run with what to do, and is asked once, never again', async () => {
    const { sent, client } = stub([() => failure(401, 'authentication_error', 'invalid x-api-key')], 2);
    const res = await runClaudeApi(run(), client);
    expect(res).toMatchObject({ ok: false, stopped: 'auth', turns: 0, message: 'The Claude API key was refused. Check ANTHROPIC_API_KEY in studio/api/.env.' });
    expect(sent).toHaveLength(1);
  });

  test('any other error from the API ends the run as an error, with its words', async () => {
    const { client } = stub([() => failure(400, 'invalid_request_error', 'the request was no good')]);
    const res = await runClaudeApi(run(), client);
    expect(res).toMatchObject({ ok: false, stopped: 'error' });
    expect(res.message).toContain('the request was no good');
  });

  test('a run that is stopped ends quietly as an error, and never reaches a model turn', async () => {
    const stop = new AbortController();
    const { sent, client } = stub([() => { stop.abort(); throw new DOMException('aborted', 'AbortError'); }]);
    const res = await runClaudeApi(run({ signal: stop.signal }), client);
    expect(res).toMatchObject({ ok: false, stopped: 'error', turns: 0 });
    expect(sent).toHaveLength(1);
  });

  test('it ends when done is true after a turn: no model turn is wasted on a closing word', async () => {
    const seen: string[] = [];
    const { sent, client } = stub([say(reply([{ tool: 'note', input: { text: 'a' } }], 'tool_use')), say(reply([{ text: 'Done.' }], 'end_turn'))]);
    const res = await runClaudeApi(run({ tools: [note(seen)], done: () => seen.length > 0 }), client);
    expect(res).toMatchObject({ ok: true, turns: 1 });
    expect(seen).toEqual(['a']);
    expect(sent).toHaveLength(1);
  });

  test('it ends at maxTurns with stopped turns when done is still false, and sends no turn past it', async () => {
    const seen: string[] = [];
    const { sent, client } = stub([say(reply([{ tool: 'note', input: { text: 'a' } }], 'tool_use'))]);
    const res = await runClaudeApi(run({ tools: [note(seen)], maxTurns: 2 }), client);
    expect(res).toMatchObject({ ok: false, stopped: 'turns', turns: 2 });
    expect(seen).toEqual(['a', 'a']);
    expect(sent).toHaveLength(2);
  });

  test('a model that stops without a tool call ends the run, ok', async () => {
    const { client } = stub([say(reply([{ text: 'Nothing to do.' }], 'end_turn'))]);
    expect(await runClaudeApi(run(), client)).toMatchObject({ ok: true, turns: 1 });
  });
});

describe('the interviewers’ tools on the Claude API', () => {
  const make = { app: (o: Parameters<typeof appTools>[0]) => appTools(o), site: (o: Parameters<typeof siteTools>[0]) => siteTools(o) };
  const briefs = { app: () => emptyBrief(), site: () => emptySiteBrief() } as const;

  test.each(['app', 'site'] as const)('the %s interviewer’s three tools go out as tool definitions, each with an object schema', async (kind) => {
    const tools = make[kind]({ brief: briefs[kind]() as never, transcript: [], out: () => undefined, log: () => undefined });
    const { sent, client } = stub([say(reply([{ text: 'Done.' }], 'end_turn'))]);
    await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers] }), client);
    expect(sent[0].tools.map((t: { name: string }) => t.name)).toEqual(['update_brief', 'ask', 'preview_answers']);
    for (const t of sent[0].tools) expect(t.input_schema.type).toBe('object');
    const ask = sent[0].tools[1].input_schema;
    expect(ask.required).toEqual(['question', 'dimension']);   // a number has no answers to send, so `suggestions` may be left out; nothing else is needed
    expect(ask.properties.dimension.enum.length).toBeGreaterThan(3);
    expect(JSON.stringify(ask.properties.lead)).toContain('"array"');   // an array, or null
    expect(JSON.stringify(ask.properties.focus)).toContain('"null"');   // what may be left out may be null: a reply that sends one is not refused whole
    expect(Object.keys(ask.properties)).toEqual(expect.arrayContaining(['control', 'focus']));   // the control is in the schema, loose, and never required
  });

  test('a turn through the real tools: patches, then the question and its previews, and it ends when they are out', async () => {
    const events: Record<string, unknown>[] = [];
    const tools = appTools({ brief: emptyBrief(), transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
    const patch = { path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) };
    const { sent, client } = stub([
      say(reply([{ tool: 'update_brief', input: { patches: [patch], note: 'Noted as a rule' } }], 'tool_use')),
      say(reply([{ tool: 'ask', input: { lead: ['Noted.'], question: 'Who may cancel a booking?', dimension: 'rules', suggestions: [{ label: 'Only staff' }, { label: 'The guest too', detail: 'Up to a day before' }] } }, { tool: 'preview_answers', input: { effects: [{ suggestion: 0, patches: [patch] }] } }], 'tool_use')),
      say(reply([{ text: 'Done.' }], 'end_turn')),
    ]);
    const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed }), client);
    expect(res).toMatchObject({ ok: true, turns: 2 });
    expect(sent).toHaveLength(2);
    expect(events.map((e) => e.type)).toEqual(['brief.patch', 'coverage', 'ask', 'effects']);
    expect(events[0]).toMatchObject({ note: 'Noted as a rule' });
    expect(events[2]).toMatchObject({ question: 'Who may cancel a booking?', lead: ['Noted.'], suggestions: ['Only staff', 'The guest too'], details: [null, 'Up to a day before'] });
    expect('control' in events[2]).toBe(false);   // the model named none: the page guesses
  });

  test.each(['app', 'site'] as const)('the %s interviewer: a question with a multi and its focus, then a preview of every answer, ends the turn with both printed', async (kind) => {
    const events: Record<string, unknown>[] = [];
    const tools = make[kind]({ brief: briefs[kind]() as never, transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
    const append = (n: number) => (kind === 'app' ? { path: 'rules.-', value_json: JSON.stringify({ text: `Rule ${n}`, kind: 'validation' }) } : { path: 'content.faqs.-', value_json: JSON.stringify({ q: `Question ${n}?`, a: 'An answer.' }) });
    const asking = { question: 'Which of these do you want?', dimension: kind === 'app' ? 'rules' : 'pages', suggestions: [{ label: 'Late jobs' }, { label: 'New bookings' }, { label: 'No shows' }], control: { kind: 'multi', on: [2, 0] }, focus: 'these' };
    const { client } = stub([say(reply([{ tool: 'ask', input: asking }, { tool: 'preview_answers', input: { effects: [0, 1, 2].map((suggestion) => ({ suggestion, patches: [append(suggestion)] })) } }], 'tool_use'))]);
    const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed }), client);
    expect(res).toMatchObject({ ok: true, turns: 1 });
    expect(events.map((e) => e.type)).toEqual(['ask', 'effects']);
    expect(events[0]).toMatchObject({ suggestions: ['Late jobs', 'New bookings', 'No shows'], control: { kind: 'multi', on: [0, 2] }, focus: 'these' });
    expect((events[1].effects as unknown[][]).map((set) => set?.length)).toEqual([1, 1, 1]);
  });

  test.each(['app', 'site'] as const)('the %s interviewer: a control of the wrong shape passes the tool’s schema, is sent back once with its rule, and the same question again goes out with the control repaired', async (kind) => {
    const events: Record<string, unknown>[] = [];
    const tools = make[kind]({ brief: briefs[kind]() as never, transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
    const asking = { question: 'Who may cancel a booking?', dimension: kind === 'app' ? 'rules' : 'pages', suggestions: [{ label: 'Only staff' }, { label: 'The guest too' }], control: { kind: 'dial', at: 'high' } };
    const { sent, client } = stub([
      say(reply([{ tool: 'ask', input: asking }, { tool: 'preview_answers', input: { effects: [] } }], 'tool_use')),
      say(reply([{ tool: 'ask', input: asking }, { tool: 'preview_answers', input: { effects: [] } }], 'tool_use')),
    ]);
    const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed }), client);
    expect(res).toMatchObject({ ok: true, turns: 2 });   // the schema did not refuse the reply: the handler answered the call
    const answers = sent[1].messages.at(-1).content;
    expect(answers[0]).toMatchObject({ tool_use_id: 'toolu_1', is_error: true });
    expect(answers[0].content).toContain('The control\'s kind is one of choice, confirm, multi, scale, number, words.');
    expect(answers[0].content).not.toContain('failed its input check');
    expect(events.filter((e) => e.type === 'ask')).toEqual([expect.objectContaining({ suggestions: ['Only staff', 'The guest too'] })]);
    expect(events.find((e) => e.type === 'ask')).toMatchObject({ control: { kind: 'choice' } });   // its kind was no kind: with two answers it is a choice
  });

  test.each(['app', 'site'] as const)('the %s interviewer: a number question with no `suggestions` and a null `focus`, `lead`, `label` and `about` is not refused whole: it goes out in one turn', async (kind) => {
    const events: Record<string, unknown>[] = [];
    const tools = make[kind]({ brief: briefs[kind]() as never, transcript: [], out: (e) => { events.push(e); }, log: () => undefined });
    const asking = { lead: null, question: 'How long is a visit?', dimension: kind === 'app' ? 'rules' : 'pages', label: null, about: null, focus: null, control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } };
    const { client } = stub([say(reply([{ tool: 'ask', input: asking }], 'tool_use'))]);
    const res = await runClaudeApi(run({ tools: [tools.updateBrief, tools.ask, tools.previewAnswers], done: () => tools.asked && tools.previewed }), client);
    expect(res).toMatchObject({ ok: true, turns: 1 });   // refused whole, it would have been a second turn
    expect(events).toEqual([{ type: 'ask', question: 'How long is a visit?', lead: [], dimension: asking.dimension, suggestions: [], details: [], label: '', about: '', control: expect.objectContaining({ kind: 'number' }) }]);
  });
});

describe('the engine a machine uses', () => {
  test('a key means the Claude API; otherwise Claude Code on the subscription', () => {
    process.env.STUDIO_CLAUDE_AUTH = 'api-key';
    expect(engineFor()).toBe(runClaudeApi);
    process.env.STUDIO_CLAUDE_AUTH = 'subscription';
    expect(engineFor()).toBe(runClaudeCode);
    delete process.env.STUDIO_CLAUDE_AUTH;
    expect(engineFor()).toBe(runClaudeCode);
  });
});
