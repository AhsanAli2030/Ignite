/**
 * The two ways an interview turn talks to Claude, behind one call. Both take the same run (a system prompt, the first message, the tools, a limit on
 * model turns) and give back the same result, and both say what the model is thinking as it goes, so the interviewer prints the same lines either way.
 *
 * - `runClaudeApi`: the Claude API through `@anthropic-ai/sdk`, one streamed Messages loop. It starts at once and the first thought reaches the page
 *   while the model is still working. Every token is billed to ANTHROPIC_API_KEY.
 * - `runClaudeCode`: the Agent SDK, which starts a Claude Code process on the Claude subscription logged in on this machine. It is slower to start.
 *
 * Both say what the model is writing as it writes its tool calls (`onWriting`, src/writing.ts), from the raw stream events, and, for a run that asks for
 * them, the rest of what streams (`onSay`, `onTool`, `onPatch`, `onQuestion`: the app interview's read-back, the start of each call, each whole patch and
 * each whole question of a round). The Claude API engine ends a run as soon as it has what it came for (`done`); Claude Code does too for a run that asks for
 * it (`endOnDone`, the app's interview), so no model turn is paid only to hear that its last call worked.
 *
 * `engineFor()` picks one from STUDIO_CLAUDE_AUTH (src/auth.ts). The model and the effort come from the environment (src/models.ts), never from here.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ToolError } from '@anthropic-ai/sdk/lib/tools/ToolError';
import { createSdkMcpServer, query, tool, type Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { estimateCost, lastSentence, spendOf, thoughtSayable, type ModelSpend } from 'studio-shared';
import { claudeAuth, claudeEnv } from './auth.ts';
import { effort, model } from './models.ts';
import { writingWatch, type WatchMore, type Writing } from './writing.ts';

/** What a tool says back to the model: text, and whether the call failed. */
export type ToolReply = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** A tool the model may call, written once for both engines: each one adapts it. */
export type EngineTool = { name: string; description: string; schema: z.ZodObject<z.ZodRawShape>; handler: (input: never) => Promise<ToolReply> };

/**
 * A field that holds a value as JSON text (`value_json`). The model sometimes writes the value itself there, the array or the object, and a tool whose input streams as it is
 * written (see `runClaudeApi`) gets it as written: it is turned into the text it should have been, so the handler reads one thing. The schema the model is sent still says string.
 */
export const jsonText = z.preprocess((v) => (v === undefined || typeof v === 'string' ? v : JSON.stringify(v)), z.string());

/**
 * A list of short lines (`lead`). Where the limit is one line the model often writes the line itself, not a list of one: it is read as that list, so a slip of the shape
 * is not a question refused and a model turn spent sending it again (seen in two turns of five). The schema the model is sent still says a list.
 */
export const lineList = z.preprocess((v) => (typeof v === 'string' ? [v] : v), z.array(z.string()));

/**
 * One patch as `update_brief` and `preview_answers` take it. The model sometimes names the field `value` and writes the value itself there (never JSON text): that is
 * read as `value_json`, so a slip of the name is not a patch refused and a whole reply sent again. The schema the model is sent still says `value_json`.
 */
export const toolPatch = z.preprocess(
  (p) => {
    const o = p && typeof p === 'object' ? (p as { value_json?: unknown; value?: unknown }) : null;
    return o && o.value_json === undefined && o.value !== undefined ? { ...o, value_json: JSON.stringify(o.value) } : p;
  },
  z.object({ path: z.string().min(1), op: z.enum(['set', 'remove']).optional(), value_json: jsonText.optional(), match: z.string().optional() }),
);

/** Defines a tool whose handler reads its input as the schema's shape says. */
export function engineTool<Shape extends z.ZodRawShape>(name: string, description: string, shape: Shape, handler: (input: z.infer<z.ZodObject<Shape>>) => Promise<ToolReply>): EngineTool {
  return { name, description, schema: z.object(shape) as z.ZodObject<z.ZodRawShape>, handler };
}

/**
 * `onWriting`: what the model is writing, said as it writes it: each patch of `update_brief` once its object is whole in the streamed input, and a call that ends
 * a run when it starts (`ask`, `ask_batch`, `finish`; see src/writing.ts). Always before the tool runs: it says nothing of what the tool will do.
 * The four below are for a run that wants more of the stream (the app's interview in plan mode); a run that leaves them out is told what it always was:
 * `onSay`: a piece of text the model writes outside its tool calls, as it is written (`block` keeps two blocks apart, of one reply or of two);
 * `onTool`: a tool call starts (every call, by its name);
 * `onPatch`: one patch of `update_brief`, the moment it is whole (as written, not yet checked);
 * `onQuestion`: one question of `ask_batch`, the moment it is whole (its place in the round, and the question as written, not yet checked).
 * `done`: the run has what it came for (the interviewer's round of questions or its finish; the website's question asked and previewed), checked after each
 * model turn once its tools have run: the run then ends there.
 * `endOnDone`: on Claude Code, `done` is also checked after each tool call, and the query ends right after the call that made it true (`endWhenDone`), instead
 * of the model reading that call's answer and closing with a word of its own. The app's interview asks for it; the website's leaves it out and runs as it
 * always did (the Claude API engine ends after the model turn either way).
 */
export type EngineRun = {
  system: string;
  prompt: string;
  tools: EngineTool[];
  maxTurns: number;
  signal: AbortSignal;
  onThinking: (sentence: string) => void;
  onWriting: (writing: Writing) => void;
  onSay?: (delta: string, block: string) => void;
  onTool?: (name: string) => void;
  onPatch?: (raw: unknown) => void;
  onQuestion?: (index: number, raw: unknown) => void;
  done: () => boolean;
  endOnDone?: boolean;
};

/** The rest of the stream a run asked for (see `EngineRun`), as the reader of the stream takes it. */
const moreOf = (r: EngineRun): WatchMore => ({ tool: r.onTool, text: r.onSay, patch: r.onPatch, question: r.onQuestion });

/** `ok` is false exactly when `stopped` says why the run ended early. `costUsd` is null for a model with no price. */
export type EngineResult = { ok: boolean; turns: number; spend: ModelSpend[]; costUsd: number | null; stopped?: 'refusal' | 'turns' | 'auth' | 'error'; message?: string };

/** The most that is said of the model's thinking: one whole sentence, this often. */
const THOUGHT_EVERY_MS = 900;

/**
 * What to do with the thinking summary so far (the text of the thinking block that is still arriving): say its newest whole sentence when it is
 * new, fit to show (see `thoughtSayable`) and the last one said is at least `THOUGHT_EVERY_MS` ago.
 * A sentence that ends inside that window is not held back for later: the next piece of thinking says whichever is newest then.
 */
function thinkingRelay(say: (sentence: string) => void, now: () => number) {
  let said = '';
  let at = -Infinity;
  return (thinking: string) => {
    const sentence = lastSentence(thinking);
    const t = now();
    if (!sentence || sentence === said || t - at < THOUGHT_EVERY_MS || !thoughtSayable(sentence)) return;
    said = sentence;
    at = t;
    say(sentence);
  };
}

/** Most the model may write in one reply: a reply writes one part of a Brief (a few thousand tokens at most), so this is only a ceiling. */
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

  // Why each call of the reply being answered is not run (by call id): every call of a reply when any one of them fails its input check, none otherwise.
  let refused = new Map<string, string>();
  const tools = r.tools.map((t) => ({
    ...betaZodTool({
      name: t.name,
      description: t.description,
      inputSchema: t.schema,
      // Without this the API holds back each argument of a call until it is finished, so a patch could only be said when the whole `patches` list is. With it the input
      // streams as it is written and the API checks none of it (it shapes nothing to the schema, and a call may be cut off): every call of a reply is checked below
      // before any of them runs, and the tool's own schema is applied here, to the input of a call that passed.
      eager_input_streaming: true,
      run: async (input, context) => {
        const why = refused.get(context?.toolUse.id ?? '');
        if (why) throw new ToolError(why);
        const reply = await t.handler(t.schema.parse(input) as never);
        const text = reply.content.map((c) => c.text).join('\n');
        if (reply.isError) throw new ToolError(text);
        return text;
      },
    }),
    parse: (input: unknown) => input,   // the runner would refuse a call that fails the schema with its own words: `refusals` says it in ours, for the whole reply
  }));
  const byName = new Map(r.tools.map((t) => [t.name, t]));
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
      // a reader for each reply, numbered by the turns before it, so the blocks of two replies are never taken for one
      const watch = writingWatch(r.onWriting, moreOf(r), turns);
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
      // A reply's calls run together or not at all: the call that ends a run (`ask_batch`, `finish`, the website's `ask`) closes the brief, so a good one must never
      // run beside an `update_brief` that failed. Each call of a reply with a bad one is answered with what failed and how to send them again; the model's next reply
      // does. That costs a model turn, so it is bounded by `maxTurns` like any other.
      refused = refusals(reply.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use'), byName, watch.torn);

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

/** What is wrong with a tool call's input: the words of what its schema refuses; null when it passes (or there is no such tool: the runner answers that). */
function inputProblem(tool: EngineTool | undefined, input: unknown): string | null {
  const r = tool?.schema.safeParse(input);
  return !r || r.success ? null : r.error.issues.slice(0, 3).map((x) => `${x.path.join('.') || 'input'}: ${x.message}`).join('; ');
}

/**
 * The answer to each call of a reply when any one of them cannot run, by call id; empty when every one can. A call can run when its input is whole JSON (`torn`: the ids of
 * calls that closed with input that was cut off or was not) and its tool's schema takes it. Each answer names the call that failed and why, and says to send the reply's calls again.
 */
function refusals(calls: { id: string; name: string; input: unknown }[], tools: Map<string, EngineTool>, torn: Set<string>): Map<string, string> {
  const failed = calls.flatMap((call, at) => {
    const why = torn.has(call.id) ? 'its input is cut off or is not valid JSON' : inputProblem(tools.get(call.name), call.input);
    return why ? [{ call, at, why }] : [];
  });
  const named = (f: (typeof failed)[number]) => `the ${f.call.name} call (${f.at + 1} of ${calls.length})`;
  const again = 'A reply’s calls run together or not at all. Send all of this reply’s calls again, corrected, in the same order.';
  return new Map(failed.length ? calls.map((call) => {
    const own = failed.find((f) => f.call === call);
    return [call.id, own ? `Not run: ${named(own)} failed its input check: ${own.why}. ${again}` : `Not run: ${named(failed[0])} of this reply failed its input check (${failed[0].why}). ${again}`];
  }) : []);
}

/**
 * The prompts name the tools bare (`update_brief`), and Claude Code knows them only as it registers them, `mcp__<server>__<tool>` (the server below is `studio`): a call by the bare name is answered "No such tool available"
 * and the model sends it again, a whole model turn spent (seen in three turns of five). So the system prompt says the names, once.
 */
export const toolNames = (tools: { name: string }[]) =>
  `\n\n## Tool names\nIn this session your tools are registered with a prefix: ${tools.map((t) => `\`${t.name}\` is \`mcp__studio__${t.name}\``).join(', ')}. Always call a tool by its prefixed name: the bare name does not exist here.`;

/** The words of a tool result as the SDK hands it back: text, or blocks of text. */
const resultText = (c: unknown): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => (b && typeof b === 'object' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : '')).join(' ') : '');

/** What the person is told when Claude Code has no account to use. */
export const NOT_SIGNED_IN = process.env.STUDIO_IN_SANDBOX
  // a build in an E2B sandbox (STUDIO_RUNNER=e2b) has no login of its own: the Studio server passes one in
  ? 'Claude isn’t signed in for builds in sandboxes. Set CLAUDE_CODE_OAUTH_TOKEN (from `claude setup-token`) or ANTHROPIC_API_KEY with STUDIO_CLAUDE_AUTH=api-key in the Studio API’s env, then try again.'
  : 'Claude Code isn’t signed in on this machine. Run `claude` in a terminal and /login with your Claude account, then try again.';

/**
 * What ends a Claude Code run once it has what it came for, for a run that asks for it (`endOnDone`): after each tool call (`PostToolUse`), when
 * `done()` is true, the hook answers `continue: false`, and the query ends right after that call's answer instead of sending it back to the model for
 * a closing word (a whole model turn, read from the cache, paid only to hear "ok"). The result still arrives, with its usage, as for any other run
 * (probed 2026-11-05, see agent.ts `endAfter`). A call refused by its handler leaves `done()` false, so the model still gets to send it again.
 */
const endWhenDone = (r: EngineRun): Options['hooks'] => ({
  PostToolUse: [{ hooks: [async () => (r.done() ? { continue: false, stopReason: 'finished' } : {})] }],
});

/** One interview turn on Claude Code (the Agent SDK) and the Claude subscription logged in here: the run as it was before the API engine, with its thinking said as the API engine says it. */
export async function runClaudeCode(r: EngineRun): Promise<EngineResult> {
  const abort = new AbortController();
  r.signal.addEventListener('abort', () => abort.abort(), { once: true });
  if (r.signal.aborted) abort.abort();
  // the run was ended by `endWhenDone` and has what it came for (only a run that asked for that hook: any other ends as it always did)
  const endedDone = () => r.endOnDone === true && r.done();

  const options: Options = {
    model: model('INTERVIEW'),
    cwd: process.cwd(),
    settingSources: [], // no CLAUDE.md, no project settings: the interviewer's rules are its own
    systemPrompt: r.system + toolNames(r.tools),
    tools: [], // no built-in tools at all: only the ones below
    mcpServers: { studio: createSdkMcpServer({ name: 'studio', version: '1.0.0', tools: r.tools.map((t) => tool(t.name, t.description, t.schema.shape, t.handler as never)) }) },
    allowedTools: r.tools.map((t) => `mcp__studio__${t.name}`),
    ...(r.endOnDone ? { hooks: endWhenDone(r) } : {}),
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
  // one reader for the whole run: each reply's `message_start` keeps its blocks apart from the last one's
  const watch = writingWatch(r.onWriting, moreOf(r));
  let thinking = '';
  let result: EngineResult | null = null;
  try {
    for await (const m of query({ prompt: r.prompt, options })) {
      if (m.type === 'stream_event' && m.parent_tool_use_id === null) {
        const e = m.event;
        watch.feed(e);
        if (e.type === 'content_block_start' && e.content_block.type === 'thinking') thinking = '';
        else if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') relay((thinking += e.delta.thinking));
      } else if (m.type === 'user' && m.parent_tool_use_id === null) {
        // A call sent back (a tool that does not exist, input that fails its schema, a rule of the tool's own) is a model turn spent sending it again: said on stderr,
        // which is where a slow turn is looked into. A turn with none of these is four model turns.
        for (const b of (Array.isArray(m.message.content) ? m.message.content : []) as { type: string; is_error?: boolean; content?: unknown }[]) {
          if (b.type === 'tool_result' && b.is_error) process.stderr.write(`[engine] a call was sent back: ${resultText(b.content).replace(/\s+/g, ' ').slice(0, 240)}\n`);
        }
      } else if (m.type === 'result') {
        // a run ended by `endWhenDone` has what it came for, however the SDK names the way it stopped
        const ok = m.subtype === 'success' || endedDone();
        result = { ok, turns: m.num_turns, spend: spendOf(m.modelUsage), costUsd: m.total_cost_usd, ...(ok ? {} : { stopped: m.subtype === 'error_max_turns' ? 'turns' as const : 'error' as const }) };
      }
    }
  } catch (e) {
    if (r.signal.aborted) return { ok: false, turns: 0, spend: [], costUsd: null, stopped: 'error', message: 'Stopped.' };
    const msg = (e as Error).message ?? String(e);
    process.stderr.write(`[engine] ${msg}\n`);
    // a run that already has what it came for is not undone by the way its query ended (`endWhenDone` stopped it)
    if (endedDone()) return result ?? { ok: true, turns: 0, spend: [], costUsd: null };
    const signedOut = /login|auth|credential|401|403/i.test(msg);
    return { ok: false, turns: 0, spend: [], costUsd: null, stopped: signedOut ? 'auth' : 'error', message: signedOut ? NOT_SIGNED_IN : msg };
  }
  return result ?? { ok: false, turns: 0, spend: [], costUsd: null, stopped: 'error', message: 'Claude Code ended without a result.' };
}

/** The engine this machine is set up for: the Claude API when the person bills an API key, else Claude Code on their subscription. */
export const engineFor = (): typeof runClaudeApi => (claudeAuth() === 'api-key' ? runClaudeApi : runClaudeCode);
