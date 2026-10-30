/**
 * STUDIO Builder — turns an approved Brief into a CodeCraft spec and generates the app, with a Claude Agent SDK
 * session working in the repo under strict guards (src/guard.ts). Contract: docs/superpowers/specs/
 * 2026-10-30-studio-design.md §11 step 3, and studio/builder/README.md.
 *
 *   bun studio/builder/src/builder.ts --job <id> --slug <slug> --brief <file> --web-port <n> --api-port <n>
 *        [--mode build|fix|review] [--resume <sessionId> --feedback <file>] [--max-turns 120] [--max-cost 12] [--dry-run]
 *
 * cwd must be the CodeCraftStarter root. stdout: NDJSON events (src/events.ts). Exit 0 = gates passed (app:check
 * clean and the last app:create/app:gen succeeded with no spec edit after it), 2 = gave up (limits or stopped
 * without passing), 1 = crash or bad invocation.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, type HookCallback, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { briefSchema, type Brief, type GateKey, type PhaseKey } from 'studio-shared';
import { emit, firstSentence, log, parseCheck, parseSeed, responseText } from './events.ts';
import { checkTool, TOOLS, type GuardContext } from './guard.ts';
import { authProblem, claudeAuth, claudeEnv } from './auth.ts';
import { referencePack } from './pack.ts';
import { quality, type Quality } from './quality.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROMPTS = path.join(HERE, '..', 'prompt');
const MODEL = 'claude-opus-5-5'; // the user chose Opus 5.5 (high effort) for complete, well-designed apps
// Opus 5.5 list prices (USD per million tokens), for the running estimate before the final result arrives.
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

type Mode = 'build' | 'fix' | 'review';
type Args = {
  job: string; slug: string; brief: string; webPort: number; apiPort: number;
  mode: Mode; resume?: string; feedback?: string; maxTurns: number; maxCost: number; dryRun: boolean;
};

function fail(msg: string, code = 1): never {
  log(`✗ ${msg}`);
  process.exit(code);
}

function parseArgs(argv: string[]): Args {
  const get = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    if (i !== -1) return argv[i + 1];
    return argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  };
  const dryRun = argv.includes('--dry-run');
  const need = (k: string) => get(k) ?? fail(`missing --${k} (see studio/builder/README.md)`);
  const mode = (get('mode') ?? 'build') as Mode;
  if (!['build', 'fix', 'review'].includes(mode)) fail(`--mode must be build, fix or review (got ${mode})`);
  const slug = need('slug');
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(slug)) fail(`--slug must be lowercase letters, digits and dashes (got ${slug})`);
  const a: Args = {
    job: need('job'), slug, brief: need('brief'),
    webPort: Number(need('web-port')), apiPort: Number(need('api-port')),
    mode, resume: get('resume'), feedback: get('feedback'),
    maxTurns: Number(get('max-turns') ?? 120), maxCost: Number(get('max-cost') ?? 12), dryRun,
  };
  if (!Number.isInteger(a.webPort) || !Number.isInteger(a.apiPort)) fail('--web-port and --api-port must be integers');
  if (a.mode !== 'build' && !a.resume && !dryRun) fail(`--mode ${a.mode} resumes a session: pass --resume <sessionId>`);
  if (a.mode !== 'build' && !a.feedback && !dryRun) fail(`--mode ${a.mode} needs --feedback <file>`);
  return a;
}

function loadBrief(file: string): Brief {
  try {
    return briefSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch (e) {
    return fail(`the brief at ${file} isn't a valid Brief: ${(e as Error).message.slice(0, 300)}`);
  }
}

const prompt = (name: string) => readFileSync(path.join(PROMPTS, name), 'utf8');

/** The instructions, then the reference pack (FORMAT.md, ELEMENTS.md, examples), so the agent never reads to learn. */
function systemAppend(root: string): string {
  const pack = referencePack(root);
  log(`reference pack: ~${pack.tokens.toLocaleString()} tokens`);
  return [...['pipeline.md', 'gotchas.md', 'design.md'].map(prompt), pack.text].join('\n\n---\n\n');
}

function userPrompt(a: Args, brief: Brief | null): string {
  const rules = [
    `Your app's slug is \`${a.slug}\`. Write only inside \`specs/${a.slug}/\`; the manifest is \`specs/${a.slug}/${a.slug}.manifest.json\` with \`app.name\` = "${a.slug}".`,
    `Set \`app.dev\` to \`{ "webPort": ${a.webPort}, "apiPort": ${a.apiPort} }\` exactly — STUDIO runs and crawls the app on those ports.`,
    'Give `frontend.auth.demoAccounts` at least one account per role (label, email, password) that the seed actually creates — the crawl signs in with them.',
    `Run the generator only as \`bun run app:fmt|app:check|app:create|app:gen ${a.slug}\`.`,
  ].map((r) => `- ${r}`).join('\n');
  if (a.mode === 'build') {
    return `Build the app for this approved brief (build ${a.job}).\n\n## Rules for this build\n${rules}\n\n## The approved brief\n\`\`\`json\n${JSON.stringify(brief, null, 2)}\n\`\`\`\n\nEverything you need is in the reference pack: don't read docs or examples. Plan the complete product first (expand the brief as the pipeline's \"Complete, then fast\" section says, and meet its targets), then write \`specs/${a.slug}/${a.slug}.manifest.json\` (whole, or in two or three parts), the workflows and the three seed files; then app:fmt, app:check (fix all errors per pass) and app:create until done.`;
  }
  const feedback = readFileSync(a.feedback!, 'utf8');
  if (a.mode === 'fix') {
    return `STUDIO started your app and crawled it. Some checks failed. Fix the spec (not the generated code), then run \`bun run app:gen ${a.slug} --seed\`, and repeat \`app:check\` until it is clean and the generator succeeds. Then stop with a short summary of what you changed.\n\n## Rules\n${rules}\n\n## What failed\n\`\`\`\n${feedback.slice(0, 20000)}\n\`\`\``;
  }
  return `STUDIO crawled your app and took screenshots. Review them against the design rubric (Read each PNG), then polish the spec: hierarchy, density, colour, type, phone layout, empty states, dark mode. Change only what makes it clearly better. Then run \`bun run app:gen ${a.slug} --seed\` until it succeeds, and stop with a short summary of the improvements.\n\n## Rules\n${rules}\n\n## Screenshots\n${feedback.slice(0, 8000)}`;
}

/* ---------- run state: what the gates say ---------- */

const state = {
  seq: 0,
  lastWriteSeq: -1,
  lastCheck: null as null | { ok: boolean; seq: number },
  lastSeed: null as null | { ok: boolean; seq: number },
  phases: new Set<PhaseKey>(),
  turns: 0,
  cost: 0,
  lastNoteAt: 0,
  stopBlocks: 0,
  qualityNudges: 0,
  lastQuality: null as Quality | null,
};

const passed = () => !!state.lastSeed?.ok && state.lastSeed.seq > state.lastWriteSeq && (!state.lastCheck || state.lastCheck.ok || state.lastCheck.seq < state.lastSeed.seq);

function phase(p: PhaseKey, label: string) {
  if (state.phases.has(p)) return;
  state.phases.add(p);
  emit({ type: 'phase', phase: p, label });
}

function gate(g: GateKey, r: { ok: boolean; errors?: number; warnings?: number; detail?: string }) {
  emit({ type: 'gate', gate: g, ok: r.ok, errors: r.errors ?? (r.ok ? 0 : 1), warnings: r.warnings ?? 0, ...(r.detail ? { detail: r.detail } : {}) });
}

function fileKind(rel: string): 'doc' | 'manifest' | 'workflow' | 'seed' {
  if (rel.startsWith('workflows/')) return 'workflow';
  if (rel.startsWith('seed/')) return 'seed';
  if (rel.endsWith('.manifest.json')) return 'manifest';
  return 'doc';
}

/* ---------- hooks ---------- */

function hooks(ctx: GuardContext, brief: Brief | null): Options['hooks'] {
  const pre: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const v = checkTool(ctx, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: v.ok ? 'allow' : 'deny',
        permissionDecisionReason: v.ok ? 'Within the Builder guard' : v.reason,
      },
    };
  };

  const post: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PostToolUse') return {};
    const ti = (input.tool_input ?? {}) as Record<string, unknown>;
    const seq = ++state.seq;
    if (['Write', 'Edit', 'MultiEdit'].includes(input.tool_name) && typeof ti.file_path === 'string') {
      const abs = path.resolve(ctx.root, ti.file_path);
      const rel = path.relative(path.join(ctx.root, 'specs', ctx.slug), abs);
      if (!rel.startsWith('..')) {
        state.lastWriteSeq = seq;
        const kind = fileKind(rel);
        if (kind !== 'doc') phase('manifest', 'Writing manifest, workflows and seed');
        emit({ type: 'file', path: rel, kind, bytes: existsSync(abs) ? statSync(abs).size : 0 });
      }
    }
    if (input.tool_name === 'Bash' && typeof ti.command === 'string') {
      const cmd = /bun run (app:(?:check|create|gen|fmt))\b/.exec(ti.command)?.[1];
      const out = responseText(input.tool_response);
      if (cmd === 'app:check') {
        phase('check', 'Checking');
        const r = parseCheck(out);
        if (r) {
          state.lastCheck = { ok: r.ok, seq };
          gate('check', r);
          if (r.ok) {
            const q = (state.lastQuality = quality(ctx.root, ctx.slug, brief));
            emit({ type: 'note', text: `Quality: ${q.summary}${q.ok ? ' — meets the bar' : ` — ${q.missing.length} thing${q.missing.length === 1 ? '' : 's'} still to expand`}` });
          }
        }
      } else if (cmd === 'app:create' || cmd === 'app:gen') {
        phase('seed', 'Generating and seeding');
        // app:create/app:gen run the check first; a failed check shows up as "fix the spec first".
        const check = parseCheck(out);
        if (check) { state.lastCheck = { ok: check.ok, seq }; if (!check.ok) gate('check', check); }
        const r = parseSeed(out, cmd);
        state.lastSeed = { ok: r.ok, seq };
        gate('seed', { ok: r.ok, detail: r.detail });
      }
    }
    return {};
  };

  // Keep going until the gates pass and the app is a complete product (bounded by maxTurns /
  // maxBudgetUsd and three nudges of each kind).
  const stop: HookCallback = async (input) => {
    if (input.hook_event_name !== 'Stop') return {};
    if (passed()) {
      const q = (state.lastQuality = quality(ctx.root, ctx.slug, brief));
      if (q.ok || state.qualityNudges >= 3) return {};
      state.qualityNudges++;
      emit({ type: 'note', text: `The app works but is thin (${q.summary}); expanding it` });
      return {
        decision: 'block',
        reason: `The app generates, but it isn't the complete product yet (${q.summary}). Expand it to the golden standard:\n${q.missing.map((m) => `- ${m}`).join('\n')}\n` +
          `Then \`bun run app:fmt ${ctx.slug}\`, \`bun run app:check ${ctx.slug}\` and \`bun run app:gen ${ctx.slug} --seed\` again, and stop.`,
      };
    }
    if (state.stopBlocks >= 3) return {};
    state.stopBlocks++;
    const why = !state.lastCheck ? 'You haven\'t run `bun run app:check` yet.'
      : !state.lastCheck.ok ? 'The last `app:check` still reports errors.'
      : !state.lastSeed ? 'You haven\'t generated the app yet (`bun run app:create` or `app:gen --seed`).'
      : !state.lastSeed.ok ? 'The last `app:create` / `app:gen --seed` did not succeed.'
      : 'You edited the spec after the last successful generation; run `app:gen --seed` again.';
    return { decision: 'block', reason: `Not done yet: ${why} Continue until app:check is clean and the generator succeeds.` };
  };

  return {
    PreToolUse: [{ hooks: [pre] }],
    PostToolUse: [{ hooks: [post] }],
    Stop: [{ hooks: [stop] }],
  };
}

/* ---------- messages → events ---------- */

/* ---------- live activity: what Claude is doing between turns ---------- */

// While Claude streams a turn, the SDK's partial messages show what it is writing. Each turn can run
// for many minutes (a whole manifest), so this keeps the build page alive ("Writing the manifest —
// 48 KB so far") and gives the API's stall watchdog a heartbeat on stderr.
const live = { tool: '', input: '', lastEmit: 0, lastBeat: 0 };

function onStream(ev: any) {
  const now = Date.now();
  if (now - live.lastBeat > 20_000) {
    live.lastBeat = now;
    log('· streaming');
  }
  if (ev?.type === 'content_block_start') {
    live.tool = ev.content_block?.type === 'tool_use' ? String(ev.content_block.name ?? '') : ev.content_block?.type === 'thinking' ? '(thinking)' : '';
    live.input = '';
  } else if (ev?.type === 'content_block_delta' && ev.delta?.type === 'input_json_delta') {
    live.input += String(ev.delta.partial_json ?? '');
  }
  if (now - live.lastEmit < 8_000) return;
  let text = '';
  if (live.tool === '(thinking)') text = 'Thinking through the next step';
  else if (live.tool === 'Write' || live.tool === 'Edit') {
    const file = /"file_path"\s*:\s*"([^"]+)"/.exec(live.input)?.[1];
    const name = file ? path.basename(file) : 'a spec file';
    text = `${live.tool === 'Write' ? 'Writing' : 'Editing'} ${name} — ${Math.round(live.input.length / 1024)} KB so far`;
  }
  if (!text) return;
  live.lastEmit = now;
  emit({ type: 'activity', text });
}

function onMessage(m: SDKMessage, sessionSeen: { id?: string }) {
  if (m.type === 'stream_event') return onStream((m as { event?: unknown }).event), undefined;
  const sid = (m as { session_id?: string }).session_id;
  if (sid && !sessionSeen.id) {
    sessionSeen.id = sid;
    emit({ type: 'session', id: sid });
  }
  if (m.type === 'assistant' && !m.parent_tool_use_id) {
    state.turns++;
    const u = m.message.usage as unknown as Record<string, number | undefined> | undefined;
    if (u) {
      state.cost += ((u.input_tokens ?? 0) * PRICE.input + (u.output_tokens ?? 0) * PRICE.output
        + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) / 1e6;
    }
    emit({ type: 'usage', turns: state.turns, costUsd: Math.round(state.cost * 10000) / 10000 });
    const text = m.message.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ');
    const note = text && firstSentence(text);
    if (note && Date.now() - state.lastNoteAt > 6000) {
      state.lastNoteAt = Date.now();
      emit({ type: 'note', text: note });
    }
  }
  if (m.type === 'result') {
    const r = m as unknown as { subtype: string; num_turns?: number; total_cost_usd?: number; errors?: string[] };
    if (typeof r.total_cost_usd === 'number') state.cost = r.total_cost_usd;
    if (typeof r.num_turns === 'number') state.turns = r.num_turns;
    emit({ type: 'usage', turns: state.turns, costUsd: Math.round(state.cost * 10000) / 10000 });
    return r.subtype;
  }
  return null;
}

/* ---------- dry run: prove the plumbing without a model ---------- */

function dryRun(a: Args, ctx: GuardContext) {
  emit({ type: 'session', id: 'dry-run' });
  phase('manifest', 'Writing manifest, workflows and seed');
  const cases: [string, Record<string, unknown>][] = [
    ['Bash', { command: `bun run app:check ${a.slug}` }],
    ['Bash', { command: `bun run app:check ${a.slug} 2>&1 | tail -30` }],
    ['Bash', { command: `bun run app:create ${a.slug}` }],
    ['Bash', { command: `bun run app:create ${a.slug} --replace` }],
    ['Bash', { command: `bun run app:gen ${a.slug} --seed` }],
    ['Bash', { command: `bun run app:fmt ${a.slug}` }],
    ['Bash', { command: 'ls specs/tidemark' }],
    ['Bash', { command: "sed -n '1,40p' docs/app-spec/FORMAT.md" }],
    ['Bash', { command: 'grep -n aggregate docs/app-spec/FORMAT.md' }],
    ['Bash', { command: 'head -n 40 specs/tidemark/SPEC.md' }],
    ['Bash', { command: "find specs/tidemark -name '*.json'" }],
    ['Bash', { command: 'rm -rf specs' }],
    ['Bash', { command: 'bun run app:create other' }],
    ['Bash', { command: `bun run app:gen ${a.slug} --reset-db` }],
    ['Bash', { command: 'cat studio/api/.env' }],
    ['Bash', { command: 'cat gen-projects/tidemark/api/.env' }],
    ['Bash', { command: `bun run app:check ${a.slug} && rm -rf specs` }],
    ['Bash', { command: 'echo hi > specs/x.md' }],
    ['Bash', { command: 'ls $(pwd)' }],
    ['Bash', { command: 'cat /etc/passwd' }],
    ['Bash', { command: 'ls studio' }],
    ['Bash', { command: "find specs -name '*.md' -delete" }],
    ['Bash', { command: "sed -n 'w out.txt' specs/tidemark/SPEC.md" }],
    ['Bash', { command: 'curl https://example.com' }],
    ['Bash', { command: 'ls specs | bun run app:check foo' }],
    ['Write', { file_path: `specs/${a.slug}/SPEC.md` }],
    ['Write', { file_path: `specs/${a.slug}/modules/01-x.md` }],
    ['Write', { file_path: `specs/${a.slug}/${a.slug}.manifest.json` }],
    ['Write', { file_path: `specs/${a.slug}/seed/scenarios.json` }],
    ['Write', { file_path: `specs/${a.slug}/seed/notes.json` }],
    ['Write', { file_path: `specs/${a.slug}/workflows/visit.workflow.json` }],
    ['Write', { file_path: 'specs/tidemark/SPEC.md' }],
    ['Write', { file_path: `specs/${a.slug}/../tidemark/x.md` }],
    ['Edit', { file_path: 'studio/web/src/app/page.tsx' }],
    ['Write', { file_path: `/tmp/${a.slug}.md` }],
    ['Read', { file_path: 'docs/app-spec/FORMAT.md' }],
    ['Read', { file_path: 'gen-projects/tidemark/api/.env' }],
    ['Read', { file_path: 'studio/api/.env' }],
    ['Read', { file_path: 'apps/api/src/main.ts' }],
    ['Glob', { pattern: '**/*.json', path: 'specs/tidemark' }],
    ['Grep', { pattern: 'DATABASE_URL', path: '.' }],
    ['Grep', { pattern: 'aggregate', path: 'tools/modctl/src' }],
    ['Grep', { pattern: 'DATABASE_URL', path: 'gen-projects/tidemark' }],
    ['Grep', { pattern: 'useQuery', path: 'gen-projects/tidemark/web/src' }],
    ['Bash', { command: 'grep -rn DATABASE gen-projects/tidemark/api' }],
    ['Bash', { command: 'grep -rn crud gen-projects/tidemark/api/src' }],
    ['WebFetch', { url: 'https://example.com' }],
    ['TodoWrite', { todos: [] }],
  ];
  for (const [tool, input] of cases) {
    const v = checkTool(ctx, tool, input);
    const what = (input.command ?? input.file_path ?? `${input.pattern ?? input.url ?? ''} ${input.path ?? ''}`).toString().trim();
    log(`${v.ok ? 'ALLOW' : 'DENY '}  ${tool.padEnd(9)} ${what}${v.ok ? '' : `\n         → ${v.reason}`}`);
  }
  // The parsers against real-looking generator output.
  log('\nparseCheck:', JSON.stringify(parseCheck('\n✓ TIDEMARK: 22 entities · 3 workflows · 15 procedures · registration · 41 pages · 196 files — 0 error(s), 28 warning(s)')));
  log('parseCheck:', JSON.stringify(parseCheck('  ✗ tidemark.manifest.json#/backend/entities/3: unknown field type "money!"\n\n✗ TIDEMARK: 22 entities · 3 workflows · 15 procedures · 41 pages · 196 files — 1 error(s), 4 warning(s)')));
  log('parseSeed: ', JSON.stringify(parseSeed('…\n    ✓ The team joins (10 steps, 812 ms)\n    ✓ The roadmap (412 steps, 9031 ms)\n\n✓ TIDEMARK ready → gen-projects/tidemark\n', 'app:create')));
  log('parseSeed: ', JSON.stringify(parseSeed("✗ scenario \"The roadmap\" step 14 (logTime): expected 2xx, got 409 {\"message\":\"More than attended\"}", 'app:gen')));
  emit({ type: 'note', text: 'Dry run: the guard and the event plumbing work; no model was called' });
}

/* ---------- main ---------- */

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  if (!existsSync(path.join(root, 'specs')) || !existsSync(path.join(root, 'tools', 'modctl'))) {
    fail(`run from the CodeCraftStarter root (cwd ${root} has no specs/ and tools/modctl/)`);
  }
  const ctx: GuardContext = { root, slug: a.slug };
  if (a.dryRun) return dryRun(a, ctx), 0;

  const problem = authProblem();
  if (problem) fail(problem);
  log(`Claude access: ${claudeAuth() === 'subscription' ? 'the Claude subscription logged in on this machine' : 'ANTHROPIC_API_KEY'}`);
  // The brief scales the quality targets in every mode; build mode needs it to exist.
  const brief = a.mode === 'build' ? loadBrief(a.brief) : existsSync(a.brief) ? loadBrief(a.brief) : null;
  if (a.mode === 'build') phase('manifest', 'Writing manifest, workflows and seed');
  if (a.mode === 'review') phase('review', 'Visual review');

  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { log(`received ${sig}, stopping`); abort.abort(); });

  const options: Options = {
    model: MODEL,
    cwd: root,
    settingSources: [], // never load the repo's CLAUDE.md or settings: the Builder's rules are its own
    systemPrompt: { type: 'preset', preset: 'claude_code', append: systemAppend(root) },
    tools: TOOLS,
    allowedTools: [], // nothing is pre-approved: every call goes through the PreToolUse guard
    canUseTool: async (name, input) => {
      const v = checkTool(ctx, name, input);
      return v.ok ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: v.reason };
    },
    permissionMode: 'default',
    hooks: hooks(ctx, brief),
    thinking: { type: 'adaptive' },
    effort: 'high',
    maxTurns: a.maxTurns,
    maxBudgetUsd: a.maxCost,
    abortController: abort,
    includePartialMessages: true, // live activity + a heartbeat for Studio's stall watchdog
    env: claudeEnv(), // on the subscription: no API key, so Claude Code uses the logged-in account
    stderr: (d) => process.stderr.write(d),
    ...(a.resume ? { resume: a.resume } : {}),
  };

  const seen: { id?: string } = {};
  let resultSubtype: string | null = null;
  try {
    for await (const m of query({ prompt: userPrompt(a, brief), options })) {
      resultSubtype = onMessage(m, seen) ?? resultSubtype;
    }
  } catch (e) {
    if (abort.signal.aborted) {
      emit({ type: 'error', message: 'The build was stopped', phase: [...state.phases].pop() ?? 'manifest' });
      return 2;
    }
    log((e as Error).stack ?? String(e));
    emit({ type: 'error', message: `The Builder crashed: ${(e as Error).message.slice(0, 300)}`, phase: [...state.phases].pop() ?? 'manifest' });
    return 1;
  }

  if (passed()) {
    const q = state.lastQuality ?? quality(root, a.slug, brief);
    if (!q.ok) emit({ type: 'note', text: `Built, but short of the quality bar: ${q.missing.slice(0, 3).join('; ')}` });
    return 0;
  }
  const why = resultSubtype === 'error_max_turns' ? `It used all ${a.maxTurns} turns`
    : resultSubtype === 'error_max_budget_usd' ? `It reached the $${a.maxCost} budget`
    : 'It stopped before the gates passed';
  emit({ type: 'error', message: `${why}: ${!state.lastCheck?.ok ? 'app:check still has errors' : 'the app didn’t generate and seed'}.`, phase: [...state.phases].pop() ?? 'manifest' });
  return 2;
}

main().then((code) => process.exit(code), (e) => { log((e as Error).stack ?? String(e)); process.exit(1); });
