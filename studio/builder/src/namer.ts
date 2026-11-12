/**
 * Names a new project from the person's first line: a short product name the way a founder would name it,
 * not the first words of their sentence ("I wanted a scholarship guidance website…" is not "Wanted"). One
 * quick model call, no tools. Spawned by the API when a project is created.
 *
 *   bun studio/builder/src/namer.ts --line "<the first line>" [--kind site]
 *
 * Prints NDJSON on stdout: {type:'name', name} · {type:'usage', turns, costUsd, spend}. Exit 0 with a name.
 */
import { query } from '@anthropic-ai/claude-agent-sdk';
import { spendOf } from 'studio-shared';
import { authProblem, claudeEnv } from './auth.ts';
import { effort, model, modelProblem } from './models.ts';

const SYSTEM = `You name software products. Given what someone wants to build, reply with one product name and nothing else.
- One to three words, easy to say and remember, and specific to what it does or who it serves.
- Never the first words of their sentence, never a bare "App", "Website", "Platform", "System" or "Portal".
- No quotes, no punctuation at the end, no explanation.`;

/** A website is usually for something that already has a name: that name, or a plain working title, never a coined brand. */
const SITE_SYSTEM = `You title a website project. Given what someone wants a website for, reply with one short title and nothing else.
- If they name the organisation, business or person, use exactly that name.
- Otherwise a plain working title that describes it ("Ceramics Studio Porto", "School of Architecture"). Never invent a brand name.
- At most four words. No quotes, no punctuation at the end, no explanation.`;

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);

/** The name in the model's reply: its first line, without quotes, labels or trailing punctuation. */
export function cleanName(text: string): string | null {
  const first = text.trim().split('\n')[0]?.replace(/^(?:name|product name)\s*:\s*/i, '').replace(/^["'“‘*_`]+|["'”’*_`.!?,;:]+$/g, '').trim() ?? '';
  return /\p{L}/u.test(first) && first.length <= 40 && first.split(/\s+/).length <= 4 ? first : null;
}

async function main() {
  const i = process.argv.indexOf('--line');
  const line = i > -1 ? process.argv[i + 1]?.trim() : '';
  if (!line) process.exit(1);
  if (authProblem()) process.exit(1);
  const unset = modelProblem(['PLAN'], ['GENERATE']);
  if (unset) { out({ type: 'error', message: unset }); process.exit(1); }
  for await (const m of query({
    prompt: line.slice(0, 1200),
    options: { model: model('PLAN'), systemPrompt: process.argv.indexOf('--kind') > -1 && process.argv[process.argv.indexOf('--kind') + 1] === 'site' ? SITE_SYSTEM : SYSTEM, tools: [], settingSources: [], maxTurns: 1, effort: effort('GENERATE'), env: claudeEnv() },
  })) {
    if (m.type !== 'result') continue;
    out({ type: 'usage', turns: m.num_turns, costUsd: m.total_cost_usd, spend: spendOf(m.modelUsage) });
    const name = m.subtype === 'success' ? cleanName(m.result) : null;
    if (!name) process.exit(1);
    out({ type: 'name', name });
    process.exit(0);
  }
  process.exit(1);
}

main().catch(() => process.exit(1));
