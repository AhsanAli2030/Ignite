/**
 * Agent sessions for Studio's runners (the Spec stage, the page writers and their fixers): a Claude Agent SDK
 * query with only Studio's own MCP tools (no files, no shell). Its usage is counted as it streams, priced with
 * the model that is running, and its tool input and reasoning are reported while still being written, so the
 * Spec and Build pages can show each agent at work.
 */
import { NOT_SIGNED_IN } from './engine.ts';
import { createSdkMcpServer, query, tool, type Options, type SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { estimateCost, priceOf, spendOf, type ModelSpend, type TokenTotals } from 'studio-shared';
import { claudeEnv } from './auth.ts';
import { emit, log } from './events.ts';
import { effort } from './models.ts';

/* ---------- tools ---------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tools of different shapes in one list
export type AnyTool = SdkMcpToolDefinition<any>;
/** `tool()` with its input shape erased, so tools of different shapes share one list. */
export const def = (t: unknown) => t as AnyTool;
export const reply = (v: unknown, isError = false) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v) }], isError });
export const zodWhy = (e: z.ZodError) => e.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; why: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, why: `not valid JSON: ${(e as Error).message.slice(0, 120)}` };
  }
}

const DONE_ASKS = 'Finish: a one-line summary of what you did.';
const FINISHED = () => reply('ok — finished; stop here.');
/**
 * `asks`: what the summary is asked to be, and (when the caller takes one) `say`, for a caller that reads them: the spec editor's summary
 * is the name of its version and its `say` is the sentence the app's owner reads when the change is in.
 */
export const doneTool = (onDone: (summary: string, say?: string) => void, asks?: { summary?: string; say?: string }): AnyTool => {
  const summary = asks?.summary ? z.string().describe(asks.summary) : z.string();
  if (!asks?.say) return def(tool('done', DONE_ASKS, { summary }, async ({ summary }) => { onDone(summary); return FINISHED(); }));
  return def(tool('done', DONE_ASKS, { summary, say: z.string().optional().describe(asks.say) }, async ({ summary, say }) => { onDone(summary, say); return FINISHED(); }));
};

/**
 * A fixer's optional word on why it could not finish its piece: what the person who owns the app reads on the Build page
 * ("appointments don’t keep a room yet"). Never asked for when the fix works.
 */
export const STUCK = z.string().optional().describe('If the checker still refuses it and the cause is outside this piece (something the data model lacks, a role that can’t see it), say why for the app’s owner in at most 12 plain words: no code, no field names.');

/** The fixers' `done`: a summary, and `stuck` when the cause is outside the piece. */
export const fixDoneTool = (onDone: (summary: string, stuck?: string) => void): AnyTool =>
  def(tool('done', 'Finish: a one-line summary of what you did.', { summary: z.string(), stuck: STUCK }, async ({ summary, stuck }) => {
    onDone(summary, stuck);
    return reply('ok — finished; stop here.');
  }));

/* ---------- usage: every query of this process ---------- */

export const abort = new AbortController();
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const totals = {
  /** What finished queries cost, as the SDK reported it. */
  finished: 0,
  /** The running queries' estimates, by run. */
  live: new Map<string, number>(),
  /** Each session's last reported total: a resumed session reports its earlier turns again. */
  sessions: new Map<string, number>(),
  turns: 0,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as TokenTotals,
  maxCost: 8,
  stopped: false,
};

export const setMaxCost = (usd: number) => { totals.maxCost = usd; };
export const costStopped = () => totals.stopped;
/** What this process's queries have cost so far (API-equivalent USD), for the library commands' own reports. */
export const spent = () => round4(totals.finished + [...totals.live.values()].reduce((a, b) => a + b, 0));

/**
 * The running totals as a `usage` event: `pending` is what the queries still running are estimated to have
 * spent; `call` is what a query that just finished spent, for the project's usage.
 */
export function reportUsage(call?: { spend: ModelSpend[]; session?: string; agent: string }) {
  const pending = [...totals.live.values()].reduce((a, b) => a + b, 0);
  const total = totals.finished + pending;
  emit({ type: 'usage', turns: totals.turns, costUsd: round4(total), pending: round4(pending), tokens: { ...totals.tokens }, ...call });
  if (total > totals.maxCost && !totals.stopped) {
    totals.stopped = true;
    log(`cost limit $${totals.maxCost} reached`);
    abort.abort();
  }
}

/* ---------- one agent ---------- */

export type Agent = {
  name: string;
  system: string;
  tools: AnyTool[];
  session?: string;
  maxTurns: number;
  model: string;
  effort?: Options['effort'];
  /**
   * How long its prompt (tools and system) stays cached: '1h' when a run minutes later reads the same prompt
   * (the writers' is the Preview changes'), '5m' (the default) when only this run does — a 5-minute write costs
   * 1.25× input, an hour's 2×. The conversation is cached for 5 minutes either way: nothing after the run reads it.
   */
  cache?: '5m' | '1h';
  /**
   * Ends the run right after a tool call this returns true for (`text`: what the tool answered, which is not an error):
   * the agent has nothing left to do, so no model call is paid just to hear that its last call worked. The run still
   * ends with its usual result, so the usage is recorded as for any other.
   */
  endAfter?: (tool: string, text: string) => boolean;
  /** Stream a summary of the reasoning (the Look tab shows the look agent deciding). */
  summarize?: boolean;
  /**
   * A tool call still being written: its name (without the MCP prefix), its input so far, and which call it is
   * (`block`, the same for every draft of one call). The SDK may run the call before its last drafts are read.
   */
  onDraft?: (tool: string, input: string, block: string) => void;
  /** Its tool calls' input streams as it is written (not held back an argument at a time): what `onDraft` needs to show a file being typed. */
  eager?: boolean;
  /** The reasoning summary of the current turn so far. */
  onThinking?: (text: string) => void;
  /** What the agent says between its tool calls: each text block once it is whole (never the deltas). */
  onSay?: (text: string) => void;
  /** The same words as they are written: the block's text so far, and which block it is (the interview's read-back types live). */
  onSayDelta?: (text: string, block: string) => void;
  /** The first streamed event: the request was read (its prompt is cached for the next session to reuse). */
  onStart?: () => void;
  /** Pictures sent with the first message (a website's logo and photos), when it should see them. */
  images?: { mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; data: string }[];
  /**
   * Send the prompt as streaming input even without pictures. A plain string makes the SDK treat the query as a single
   * turn and close the CLI's stdin once it thinks the run has ended, and tool results travel on stdin: seen as an agent
   * whose calls never get an answer, with others working beside it.
   */
  stream?: boolean;
};

/**
 * The agent's tools, each refusal logged (`refused <agent>/<tool>: …`): the benchmark counts an agent's refused
 * attempts from these lines.
 */
function logged(a: Agent, gate: { ending: boolean }): AnyTool[] {
  return a.tools.map((t) => ({
    ...t,
    handler: async (args: unknown, extra: unknown) => {
      const r = await t.handler(args as never, extra);
      const said = (r.content?.[0] as { text?: string } | undefined)?.text ?? '';
      if (!r.isError && a.endAfter?.((t as { name: string }).name, said)) gate.ending = true;
      if (r.isError) log(`refused ${a.name}/${t.name}: ${(r.content?.[0] as { text?: string } | undefined)?.text?.replace(/\s+/g, ' ').slice(0, 200) ?? ''}`);
      return r;
    },
  }));
}

/** The models this process has said it cannot price, so each is said once. */
const unpriced = new Set<string>();

type Usage = Record<string, number | undefined> & { cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number } };

/** One query of an agent; resumes its session when it has one. Throws a readable error when stopped. */
export async function run(a: Agent, text: string, runId: string) {
  const gate = { ending: false };
  const options: Options = {
    model: a.model,
    cwd: process.cwd(),
    settingSources: [],
    systemPrompt: a.system,
    tools: [],
    mcpServers: { studio: createSdkMcpServer({ name: 'studio', version: '1.0.0', tools: logged(a, gate) }) },
    allowedTools: a.tools.map((t) => `mcp__studio__${(t as { name: string }).name}`),
    // `continue: false` ends the loop after the tool's answer, with the result message (and its usage) as usual
    ...(a.endAfter ? { hooks: { PostToolUse: [{ hooks: [async () => (gate.ending ? { continue: false, stopReason: 'finished' } : {})] }] } } : {}),
    strictMcpConfig: true,
    permissionMode: 'default',
    thinking: a.summarize ? { type: 'adaptive', display: 'summarized' } : { type: 'adaptive' },
    effort: a.effort ?? effort('GENERATE'),
    maxTurns: a.maxTurns,
    abortController: abort,
    includePartialMessages: true, // live drafts, and a heartbeat for Studio's stall watchdog
    // the prompt for as long as another run may read it; the conversation for 5 minutes (probed: the API then
    // writes the tools and system as ephemeral_1h and the messages as ephemeral_5m)
    env: { ...claudeEnv(), CLAUDE_CODE_PROMPT_CACHE_TTL: a.cache ?? '5m', CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL: '5m', ...(a.eager ? { CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: '1' } : {}) },
    ...(a.session ? { resume: a.session } : {}),
  };
  // a message's usage arrives in pieces — its input and cache figures first, its output as it is written (the
  // stream's last event has the final count), the assistant message once or more per content block — so each
  // message counts once, at the largest figures seen for it
  const priced = new Map<string, { cost: number; w5m: number; w1h: number } & TokenTotals>();
  let estimate = 0;
  let streaming = '';
  const account = (id: string, u: Usage) => {
    const before = priced.get(id);
    if (!before) totals.turns++;
    const tokens = {
      input: Math.max(before?.input ?? 0, u.input_tokens ?? 0),
      output: Math.max(before?.output ?? 0, u.output_tokens ?? 0),
      cacheRead: Math.max(before?.cacheRead ?? 0, u.cache_read_input_tokens ?? 0),
      cacheWrite: Math.max(before?.cacheWrite ?? 0, u.cache_creation_input_tokens ?? 0),
    };
    const ttl = {
      w5m: Math.max(before?.w5m ?? 0, u.cache_creation?.ephemeral_5m_input_tokens ?? 0),
      w1h: Math.max(before?.w1h ?? 0, u.cache_creation?.ephemeral_1h_input_tokens ?? 0),
    };
    // the prices have the hour's write rate (2× input); a 5-minute write costs 1.25× input. A model with no price
    // adds nothing to the running estimate: the SDK's own total, when the query ends, is what the project is charged.
    const price = priceOf(a.model);
    if (!price && !unpriced.has(a.model)) {
      unpriced.add(a.model);
      log(`cost unknown: no price for ${a.model}`);
    }
    const now = {
      ...tokens, ...ttl,
      cost: price ? (estimateCost(a.model, { input_tokens: tokens.input, output_tokens: tokens.output, cache_read_input_tokens: tokens.cacheRead, cache_creation_input_tokens: tokens.cacheWrite }) ?? 0) - (ttl.w5m * (price.cacheWrite - 1.25 * price.input)) / 1e6 : 0,
    };
    priced.set(id, now);
    estimate += now.cost - (before?.cost ?? 0);
    for (const k of ['input', 'output', 'cacheRead', 'cacheWrite'] as const) totals.tokens[k] += now[k] - (before?.[k] ?? 0);
    totals.live.set(runId, estimate);
    reportUsage();
  };
  const stream = { kind: '', name: '', input: '', thinking: '', text: '', msg: '', block: '', draftAt: 0, thinkAt: 0, beatAt: Date.now() };
  try {
    for await (const m of query({ prompt: a.stream || (a.images?.length && !a.session) ? withImages(text, a.session ? [] : a.images ?? []) : text, options })) {
      const sid = (m as { session_id?: string }).session_id;
      if (sid) a.session = sid;
      if (m.type === 'stream_event') {
        if (a.onStart) {
          a.onStart();
          a.onStart = undefined;
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the SDK's raw stream events
        const ev = (m as { event?: any }).event;
        if (ev?.type === 'message_start' && ev.message?.id) {
          streaming = ev.message.id;
          if (ev.message.usage && !m.parent_tool_use_id) account(streaming, ev.message.usage);
        } else if (ev?.type === 'message_delta' && ev.usage && streaming && !m.parent_tool_use_id) account(streaming, ev.usage);
        onStream(a, stream, ev);
        continue;
      }
      if (m.type === 'assistant' && !m.parent_tool_use_id) {
        account((m.message as { id?: string }).id ?? `${runId}:${priced.size}`, (m.message.usage ?? {}) as unknown as Usage);
      }
      if (m.type === 'result') {
        const r = m as unknown as { subtype: string; total_cost_usd?: number; modelUsage?: Parameters<typeof spendOf>[0] };
        totals.live.delete(runId);
        // the cache writes by how long they live, for the benchmark
        const w = [...priced.values()].reduce((s, p) => ({ w5m: s.w5m + p.w5m, w1h: s.w1h + p.w1h }), { w5m: 0, w1h: 0 });
        log(`cache ${a.name} 5m=${w.w5m} 1h=${w.w1h}`);
        // a resumed session's total includes its earlier queries: only what is new counts
        const reported = typeof r.total_cost_usd === 'number' ? r.total_cost_usd : null;
        const seen = a.session ? totals.sessions.get(a.session) ?? 0 : 0;
        totals.finished += reported === null ? estimate : Math.max(0, reported - seen);
        if (a.session && reported !== null) totals.sessions.set(a.session, Math.max(seen, reported));
        reportUsage({ spend: spendOf(r.modelUsage), session: a.session, agent: a.name });
        if (r.subtype !== 'success') log(`${a.name}: ended with ${r.subtype}`);
      }
    }
  } catch (e) {
    totals.live.delete(runId);
    if (abort.signal.aborted) throw new Error(totals.stopped ? `Stopped at the $${totals.maxCost} cost limit` : 'Stopped');
    const msg = (e as Error).message ?? String(e);
    throw new Error(/login|auth|credential|401|403/i.test(msg) ? NOT_SIGNED_IN : `The ${a.name} stopped: ${msg.slice(0, 200)}`);
  }
}

/** The first message with pictures in it: the SDK's streaming input, one user message. */
async function* withImages(text: string, images: NonNullable<Agent['images']>) {
  yield {
    type: 'user' as const,
    session_id: '',
    parent_tool_use_id: null,
    message: {
      role: 'user' as const,
      content: [
        ...images.map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mediaType, data: i.data } })),
        { type: 'text' as const, text },
      ],
    },
  };
}

/** The raw stream: which block is being written, its tool input, reasoning or words so far; a heartbeat on stderr. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the SDK's raw stream events
function onStream(a: Agent, s: { kind: string; name: string; input: string; thinking: string; text: string; msg: string; block: string; draftAt: number; thinkAt: number; beatAt: number }, ev: any) {
  const now = Date.now();
  if (now - s.beatAt > 20_000) {
    s.beatAt = now;
    log(`· ${a.name} streaming`);
  }
  if (ev?.type === 'message_start') s.msg = String(ev.message?.id ?? now);
  if (ev?.type === 'content_block_start') {
    s.block = `${s.msg}:${ev.index ?? ''}`;
    s.kind = String(ev.content_block?.type ?? '');
    s.name = String(ev.content_block?.name ?? '').replace(/^mcp__studio__/, '');
    s.input = '';
    s.thinking = '';
    s.text = '';
    return;
  }
  const stop = ev?.type === 'content_block_stop';
  if (ev?.type === 'content_block_delta') {
    if (ev.delta?.type === 'input_json_delta') s.input += String(ev.delta.partial_json ?? '');
    else if (ev.delta?.type === 'thinking_delta') s.thinking += String(ev.delta.thinking ?? '');
    else if (ev.delta?.type === 'text_delta') {
      s.text += String(ev.delta.text ?? '');
      a.onSayDelta?.(s.text, s.block);
    }
  }
  if (s.kind === 'tool_use' && a.onDraft && (now - s.draftAt > 600 || stop)) {
    s.draftAt = now;
    a.onDraft(s.name, s.input, s.block);
  }
  // the reasoning so far, every second or so, and once more when the block is whole
  if (s.kind === 'thinking' && a.onThinking && s.thinking && (now - s.thinkAt > 900 || stop)) {
    s.thinkAt = now;
    a.onThinking(s.thinking);
  }
  if (s.kind === 'text' && stop && a.onSay && s.text.trim()) a.onSay(s.text.trim());
}
