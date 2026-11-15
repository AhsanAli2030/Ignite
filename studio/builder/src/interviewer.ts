/**
 * The STUDIO Interviewer as an Agent SDK run: one turn per answer, spawned by the API.
 *
 *   bun studio/builder/src/interviewer.ts --input <file.json>
 *
 * The input file is { brief, version, transcript: [{role, text, dimension?}], answer }. The model gets two tools,
 * update_brief and ask; this script applies patches to its own copy of the Brief (studio-shared) so
 * the tool result can report coverage and lint, and prints NDJSON on stdout for the API to persist
 * and relay:
 *   {type:'brief.patch', path, value} · {type:'coverage', ...} · {type:'ask', question, dimension, suggestions}
 *   {type:'usage', turns, costUsd, spend} · {type:'error', message}
 * Exit 0 when ask was called, 2 when the turn ended without a question, 1 on a crash or bad input.
 * Auth follows STUDIO_CLAUDE_AUTH (src/auth.ts): by default the Claude subscription logged in here.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSdkMcpServer, query, tool, type Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { DIMENSIONS, applyPatch, briefSchema, componentLines, coverage, lint, spendOf, stageOf, unrecordedComponents, type Brief, type DimensionKey } from 'studio-shared';
import { authProblem, claudeEnv } from './auth.ts';
import { supportedFonts } from './fonts.ts';
import { appIndustryNotes } from './site/industry.ts';

const MODEL = 'claude-sonnet-5-5'; // fast chat turns: the user chose Sonnet 5.5 for speed
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(path.join(HERE, '..', 'prompt', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') +
  `\n\n## The component catalogue (ids for components[].id)\n${componentLines().map((l) => `- ${l}`).join('\n')}\n- other — anything else: say it plainly in ask` +
  `\n\n## Fonts\nThe generator supports only these typefaces; propose design.typeface.heading/body only from this list (use the key as written): ${supportedFonts(process.cwd()).join(', ')}.`;
const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as [DimensionKey, ...DimensionKey[]];

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[interviewer] ${m}\n`);

const inputSchema = z.object({
  brief: z.unknown(),
  version: z.number(),
  transcript: z.array(z.object({ role: z.string(), text: z.string(), dimension: z.string().nullable().optional() })),
  answer: z.string(),
});
type Line = z.infer<typeof inputSchema>['transcript'][number];

/** Questions per interview depth: a target for the model, not a quota. */
const DEPTH_TARGET = { quick: '4–6', standard: '8–12', thorough: '15–20' } as const;

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes'.split(' '));
const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

/** Share of the smaller question's words that the other one also has (0–1). */
function overlap(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size);
}

const REPEAT_AT = 0.6;
/** Questions are shown large on the page: past this they read as a wall of text. */
const MAX_WORDS = 60;

function context(brief: Brief, version: number, transcript: Line[], answer: string) {
  const cov = coverage(brief);
  const items = lint(brief);
  const stage = stageOf(brief, cov);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const asked = transcript.filter((m) => m.role === 'STUDIO');
  const recent = asked.slice(-3).map((m) => m.dimension ?? '?').join(', ') || 'none yet';
  const c = brief.context;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}" depth="${c.depth}" depthChosenByPerson="${c.depthLocked}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    appIndustryNotes(c.industry, brief.app.oneLiner),
    `<stage number="${stage.number}" of="${stage.of}">${stage.label}${stage.focus ? ` — focus: ${stage.focus}` : ''}</stage>`,
    `<progress>${asked.length} question${asked.length === 1 ? '' : 's'} asked so far; target for ${c.depth} depth${c.depthLocked ? ' (chosen by the person — keep it)' : ''} is ${DEPTH_TARGET[c.depth]}. Last asked about: ${recent}.</progress>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<transcript>\n${transcript.map((m) => (m.role === 'STUDIO' ? `Studio [${m.dimension ?? '?'}]: ${m.text}` : `Person: ${m.text}`)).join('\n')}\n</transcript>`,
    `<latest_answer>\n${answer}\n</latest_answer>`,
    'Record what the latest answer tells you with update_brief, then call ask with the next question.',
  ].filter(Boolean).join('\n\n');
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1]) { log('usage: interviewer.ts --input <file.json>'); process.exit(1); }
  const problem = authProblem();
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }

  const input = inputSchema.parse(JSON.parse(readFileSync(process.argv[i + 1], 'utf8')));
  let brief = briefSchema.parse(input.brief);
  // A depth the person picked is theirs: patches may not change it.
  const lockedDepth = brief.context.depthLocked ? brief.context.depth : null;
  let asked = false;

  const updateBrief = tool(
    'update_brief',
    'Apply changes to the Brief. Each patch sets the value at a dot path ("-" appends to an array); value_json is the new value as JSON text. Returns the new coverage, the current interview stage and its focus, and any lint problems.',
    { patches: z.array(z.object({ path: z.string().min(1), value_json: z.string() })) },
    async ({ patches }) => {
      const rejected: { path: string; reason: string }[] = [];
      let applied = 0;
      for (const p of patches) {
        let value: unknown;
        try { value = JSON.parse(p.value_json); } catch { rejected.push({ path: p.path, reason: 'value_json is not valid JSON' }); continue; }
        if (lockedDepth && /^context\.(depth|depthLocked)$/.test(p.path)) { rejected.push({ path: p.path, reason: 'the person chose this depth; keep it' }); continue; }
        if (lockedDepth && p.path === 'context' && value && typeof value === 'object') value = { ...value, depth: lockedDepth, depthLocked: true };
        try {
          brief = applyPatch(brief, { path: p.path, value });
          applied++;
          out({ type: 'brief.patch', path: p.path, value });
        } catch (e) {
          const why = e instanceof z.ZodError ? e.issues.slice(0, 3).map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : (e as Error).message;
          rejected.push({ path: p.path, reason: why.slice(0, 300) });
        }
      }
      const cov = coverage(brief);
      out({ type: 'coverage', ...cov });
      const items = lint(brief);
      const stage = stageOf(brief, cov);
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        stage: `${stage.number} of ${stage.of}: ${stage.label}`, focus: stage.focus,
        blocking: items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        // asks the Brief's own words hold that `components` doesn't yet: record each
        ...(unrecordedComponents(brief).length ? { unrecordedComponents: unrecordedComponents(brief) } : {}),
      };
      return { content: [{ type: 'text', text: JSON.stringify(report) }], isError: applied === 0 && rejected.length > 0 };
    },
  );

  const earlier = input.transcript.filter((m) => m.role === 'STUDIO');
  let repeatsRejected = 0;
  let tooLongRejected = false;

  const ask = tool(
    'ask',
    'Finish the turn: the one next question (≤ 2 sentences, plus an optional one-sentence recap when the stage changes; plain words, no preamble), the dimension it is about, and 2–4 short ready-to-send answers.',
    { question: z.string(), dimension: z.enum(DIMENSION_KEYS), suggestions: z.array(z.string()) },
    async ({ question, dimension, suggestions }) => {
      // A question that mostly repeats an earlier one is sent back (twice at most, so a turn always ends).
      const twin = earlier.find((m) => overlap(question, m.text) >= REPEAT_AT);
      if (!asked && twin && repeatsRejected < 2) {
        repeatsRejected++;
        return { content: [{ type: 'text', text: `That repeats an earlier question ("${twin.text.slice(0, 160)}"), which is already answered. Ask about something else, then call ask again.` }], isError: true };
      }
      const length = question.trim().split(/\s+/).length;
      if (!asked && length > MAX_WORDS && !tooLongRejected) {
        tooLongRejected = true;
        return { content: [{ type: 'text', text: `That question is ${length} words; keep it under ${MAX_WORDS} (at most three sentences). Drop the details the person doesn't need to decide — the brief already records them — and call ask again.` }], isError: true };
      }
      if (!asked && question.trim()) {
        asked = true;
        out({ type: 'ask', question: question.trim(), dimension, suggestions: suggestions.map((s) => s.trim()).filter(Boolean).slice(0, 4) });
      }
      const lastTwo = earlier.slice(-2).map((m) => m.dimension);
      const note = lastTwo.length === 2 && lastTwo.every((d) => d === dimension) ? ' (Note: that is the third question in a row on this topic; move on next time.)' : '';
      return { content: [{ type: 'text', text: `ok — the turn is over; stop here.${note}` }] };
    },
  );

  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());

  const options: Options = {
    model: MODEL,
    cwd: process.cwd(),
    settingSources: [], // no CLAUDE.md, no project settings: the interviewer's rules are its own
    systemPrompt: SYSTEM,
    tools: [], // no built-in tools at all — only the two below
    mcpServers: { studio: createSdkMcpServer({ name: 'studio', version: '1.0.0', tools: [updateBrief, ask] }) },
    allowedTools: ['mcp__studio__update_brief', 'mcp__studio__ask'],
    strictMcpConfig: true,
    permissionMode: 'default',
    thinking: { type: 'adaptive' },
    effort: 'medium', // sharper, industry-aware questions; a few seconds slower per turn
    maxTurns: 8,
    abortController: abort,
    // the prompt and the conversation are cached for 5 minutes (a write costs 1.25× input, an hour's 2×): the next
    // answer comes within minutes and each read keeps the cache alive (the default on a Claude plan is an hour)
    env: { ...claudeEnv(), CLAUDE_CODE_PROMPT_CACHE_TTL: '5m', CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL: '5m' },
  };

  try {
    for await (const m of query({ prompt: context(brief, input.version, input.transcript, input.answer), options })) {
      if (m.type === 'result') {
        out({ type: 'usage', turns: m.num_turns, costUsd: m.total_cost_usd, spend: spendOf(m.modelUsage) });
        if (m.subtype !== 'success' && !asked) out({ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' });
      }
    }
  } catch (e) {
    if (abort.signal.aborted) process.exit(2);
    const msg = (e as Error).message ?? String(e);
    log(msg);
    out({ type: 'error', message: /login|auth|credential|401|403/i.test(msg)
      ? 'Claude Code isn’t signed in on this machine. Run `claude` in a terminal and /login with your Claude account, then try again.'
      : 'The interview stopped unexpectedly. Send your answer again.' });
    process.exit(1);
  }
  process.exit(asked ? 0 : 2);
}

main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: 'The interview stopped unexpectedly. Send your answer again.' }); process.exit(1); });
