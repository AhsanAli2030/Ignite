/**
 * The two ways an interview turn talks to Claude, behind one call. Both take the same run (a system prompt, the first message, the tools, a limit on
 * model turns) and give back the same result, and both say what the model is thinking as it goes, so the interviewer prints the same lines either way.
 *
 * - `runClaudeApi`: the Claude API through `@anthropic-ai/sdk`, one streamed Messages loop. It starts at once and the first thought reaches the page
 *   while the model is still working. Every token is billed to ANTHROPIC_API_KEY.
 * - `runClaudeCode`: the Agent SDK, which starts a Claude Code process on the Claude subscription logged in on this machine. It is slower to start.
 *
 * Both say what the model is writing as it writes its tool calls (`onWriting`, src/writing.ts), from the raw stream events.
 *
 * `engineFor()` picks one from STUDIO_CLAUDE_AUTH (src/auth.ts). The model and the effort come from the environment (src/models.ts), never from here.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ToolError } from '@anthropic-ai/sdk/lib/tools/ToolError';
import { createSdkMcpServer, query, tool, type Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { THOUGHT_MAX, estimateCost, lastSentence, sayable, spendOf, type ModelSpend } from 'studio-shared';
import { claudeAuth, claudeEnv } from './auth.ts';
import { effort, model } from './models.ts';
import { writingWatch, type Writing } from './writing.ts';

/** What a tool says back to the model: text, and whether the call failed. */
export type ToolReply = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** A tool the model may call, written once for both engines: each one adapts it. */
export type EngineTool = { name: string; description: string; schema: z.ZodObject<z.ZodRawShape>; handler: (input: never) => Promise<ToolReply> };

/** Defines a tool whose handler reads its input as the schema's shape says. */
export function engineTool<Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, handler: (input: z.infer<z.ZodObject<Shape>>) => Promise<ToolReply>): EngineTool {
  return { name, description, schema: z.object(shape) as z.ZodObject<z.ZodRawShape>, handler };
}

/**
 * `onWriting`: what the model is writing, said as it writes it: each patch of `update_brief` once its object is whole in the streamed input, and the question when `ask`
 * starts (see src/writing.ts). Always before the tool runs: it says nothing of what the tool will do.
 * `done`: the run has what it came for (the question was asked and previewed), checked after each model turn once its tools have run.
 */
export type EngineRun = {
  system: string;
  prompt: string;
  tools: EngineTool[];
  maxTurns: number;
  signal: AbortSignal;
  onThinking: (sentence: string) => void;
  onWriting: (writing: Writing) => void;
  done: () => boolean;
};

/** `ok` is false exactly when `stopped` says why the run ended early. `costUsd` is null for a model with no price. */
export type EngineResult = { ok: boolean; turns: number; spend: ModelSpend[]; costUsd: number | null; stopped?: 'refusal' | 'turns' | 'auth' | 'error'; message?: string };

/** The most that is said of the model's thinking: one whole sentence, this often. */
const THOUGHT_EVERY_MS = 900;

/**
 * What to do with the thinking summary so far (the text of the thinking block that is still arriving): say its newest whole sentence when it is
 * new, fit to show (see `sayable`) and the last one said is at least `THOUGHT_EVERY_MS` ago.
 * A sentence that ends inside that window is not held back for later: the next piece of thinking says whichever is newest then.
 */
function thinkingRelay(say: (sentence: string) => void, now: () => number) {
  let said = '';
  let at = -Infinity;
  return (thinking: string) => {
    const sentence = lastSentence(thinking);
    const t = now();
    if (!sentence || sentence === said || t - at < THOUGHT_EVERY_MS || !sayable(sentence, THOUGHT_MAX)) return;
    said = sentence;
    at = t;
    say(sentence);
  };
}

/** Most the model may write in one reply: an interview turn writes a few hundred tokens, so this is only a ceiling. */
const MAX_OUTPUT = 32_000;

const KEY_REFUSED = 'The Claude API key was refused. Check ANTHROPIC_API_KEY in studio/api/.env.';

/**
 * One interview turn on the Claude API. `client` is for a test (a real one is made from ANTHROPIC_API_KEY), `now` is its clock.
 * Ends when `done()` is true after a model turn, when the model stops without calling a tool, or after `maxTurns` model turns.
 */
export async function runClaudeApi(r: EngineRun, client: Anthropic = new Anthropic(), now: () => number = Date.now): Promise<EngineResult> {
  const id = model('INTERVIEW');
  const used = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  let turns = 0;
  const end = (stopped?: 'refusal' | 'turns' | 'auth' | 'error', message?: string): EngineResult => ({
    ok: !stopped,
    turns,
    spend: turns ? [{ model: id, input: used.input_tokens, output: used.output_tokens, cacheRead: used.cache_read_input_tokens, cacheWrite: used.cache_creation_input_tokens, costUsd: estimateCost(id, used) ?? 0 }] : [],
    costUsd: estimateCost(id, used),
    ...(stopped ? { stopped } : {}),
    ...(message ? { message } : {}),
  });

  const tools = r.tools.map((t) => betaZodTool({
    name: t.name,
    description: t.description,
    inputSchema: t.schema,
    // Without this the API holds back each argument of a call until it is finished, so a patch could only be said when the whole `patches` list is. With it the input
    // streams as it is written and the API checks none of it: the zod schema of the tool checks it before the handler runs, and `watch.torn` stops a call that is not whole JSON.
    eager_input_streaming: true,
    run: async (input) => {
      const reply = await t.handler(input as never);
      const text = reply.content.map((c) => c.text).join('\n');
      if (reply.isError) throw new ToolError(text);
      return text;
    },
  }));
  const relay = thinkingRelay(r.onThinking, now);

  try {
    const runner = client.beta.messages.toolRunner({
      model: id,
      max_tokens: MAX_OUTPUT,
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: effort('INTERVIEW') },
      // The cache point on the system prompt covers the tools too (they come first in a request), so both are read from the cache on the turns after the
      // first. An hour, not five minutes: a person takes their time between answers, and it is the price the shared table has for a cache write.
      system: [{ type: 'text', text: r.system, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      // The top-level cache point is placed by the API on the last block of the request, and moves on as the run goes: the brief, the transcript and each tool
      // result so far are read from the cache on every model turn after the one that wrote them. The same hour as the system prompt's, which has to be the longer or equal.
      cache_control: { type: 'ephemeral', ttl: '1h' },
      tools,
      messages: [{ role: 'user', content: r.prompt }],
      thread: false,   // the whole conversation goes with each turn: no beta feature the person did not ask for
      stream: true,
    }, { signal: r.signal });

    for await (const stream of runner) {
      const watch = writingWatch(r.onWriting);
      stream.on('thinking', (_piece, thinking) => relay(thinking));
      stream.on('streamEvent', (event) => watch.feed(event));
      const reply = await stream.finalMessage();
      turns++;
      used.input_tokens += reply.usage.input_tokens;
      used.output_tokens += reply.usage.output_tokens;
      used.cache_read_input_tokens += reply.usage.cache_read_input_tokens ?? 0;
      used.cache_creation_input_tokens += reply.usage.cache_creation_input_tokens ?? 0;

      // The reason the model stopped comes before any tool runs: a refused or cut-off reply may hold a call that is only half written.
      if (reply.stop_reason === 'refusal') return end('refusal', reply.stop_details?.explanation ?? 'The model declined to answer.');
      if (reply.stop_reason === 'end_turn' || reply.stop_reason === 'stop_sequence') return end();
      if (reply.stop_reason !== 'tool_use') return end('error', `The model stopped early (${reply.stop_reason}).`);
      // A call whose input the model did not finish writing as JSON is not run, however much of it the SDK could read: it would run on a part of what the model meant.
      if (watch.torn) return end('error', 'The model wrote a tool call that was not complete.');

      await runner.generateToolResponse();   // runs the calls now; the runner sends these results with the next turn
      if (r.done()) return end();
      if (turns >= r.maxTurns) return end('turns', `The model used all ${r.maxTurns} turns.`);
    }
    return end();
  } catch (e) {
    if (r.signal.aborted) return end('error', 'Stopped.');
    if (e instanceof Anthropic.AuthenticationError) return end('auth', KEY_REFUSED);
    if (e instanceof Anthropic.AnthropicError) return end('error', e.message);
    throw e;
  }
}

/** What the person is told when Claude Code has no account to use. */
const NOT_SIGNED_IN = 'Claude Code isn’t signed in on this machine. Run `claude` in a terminal and /login with your Claude account, then try again.';

/** One interview turn on Claude Code (the Agent SDK) and the Claude subscription logged in here: the run as it was before the API engine, with its thinking said as the API engine says it. */
export async function runClaudeCode(r: EngineRun): Promise<EngineResult> {
  const abort = new AbortController();
  r.signal.addEventListener('abort', () => abort.abort(), { once: true });
  if (r.signal.aborted) abort.abort();

  const options: Options = {
    model: model('INTERVIEW'),
    cwd: process.cwd(),
    settingSources: [], // no CLAUDE.md, no project settings: the interviewer's rules are its own
    systemPrompt: r.system,
    tools: [], // no built-in tools at all: only the ones below
    mcpServers: { studio: createSdkMcpServer({ name: 'studio', version: '1.0.0', tools: r.tools.map((t) => tool(t.name, t.description, t.schema.shape, t.handler as never)) }) },
    allowedTools: r.tools.map((t) => `mcp__studio__${t.name}`),
    strictMcpConfig: true,
    permissionMode: 'default',
    thinking: { type: 'adaptive', display: 'summarized' },
    effort: effort('INTERVIEW'),
    includePartialMessages: true,
    maxTurns: r.maxTurns,
    abortController: abort,
    env: claudeEnv(),
  };

  const relay = thinkingRelay(r.onThinking, Date.now);
  const watch = writingWatch(r.onWriting);
  let thinking = '';
  let result: EngineResult | null = null;
  try {
    for await (const m of query({ prompt: r.prompt, options })) {
      if (m.type === 'stream_event' && m.parent_tool_use_id === null) {
        const e = m.event;
        watch.feed(e);
        if (e.type === 'content_block_start' && e.content_block.type === 'thinking') thinking = '';
        else if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') relay((thinking += e.delta.thinking));
      } else if (m.type === 'result') {
        const ok = m.subtype === 'success';
        result = { ok, turns: m.num_turns, spend: spendOf(m.modelUsage), costUsd: m.total_cost_usd, ...(ok ? {} : { stopped: m.subtype === 'error_max_turns' ? 'turns' as const : 'error' as const }) };
      }
    }
  } catch (e) {
    if (r.signal.aborted) return { ok: false, turns: 0, spend: [], costUsd: null, stopped: 'error', message: 'Stopped.' };
    const msg = (e as Error).message ?? String(e);
    process.stderr.write(`[engine] ${msg}\n`);
    const signedOut = /login|auth|credential|401|403/i.test(msg);
    return { ok: false, turns: 0, spend: [], costUsd: null, stopped: signedOut ? 'auth' : 'error', message: signedOut ? NOT_SIGNED_IN : msg };
  }
  return result ?? { ok: false, turns: 0, spend: [], costUsd: null, stopped: 'error', message: 'Claude Code ended without a result.' };
}

/** The engine this machine is set up for: the Claude API when the person bills an API key, else Claude Code on their subscription. */
export const engineFor = (): typeof runClaudeApi => (claudeAuth() === 'api-key' ? runClaudeApi : runClaudeCode);
