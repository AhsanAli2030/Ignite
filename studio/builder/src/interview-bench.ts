/**
 * The interview bench: our interviewer (interviewer.ts) end to end on one request, at the builder level (no API server, no database). Each turn is one
 * run of interviewer.ts as the API spawns it (`--input`, NDJSON out). Each question is answered by a fixed policy (`answerFor`): what Studio proposes
 * (a multi's ticked answers, a scale's pick, a number's value), else the first suggestion, else "You decide". A pick is applied as the API applies one:
 * its previewed patches go into the Brief first and the next turn is told (`picked`). It stops at the wrap-up (the "Review the brief" answer is offered),
 * at a turn with no question, or at --max questions, and prints the questions asked, the tokens and the cost per turn and in total, whether the Brief
 * has `skeleton: 1`, what checkSkeleton and the generator's schemas refuse, whether compileSchema and compileWorkflows run, the counts (roles, tables,
 * workflows, screens) and the coverage (`report`).
 *
 *   bun studio/builder/src/interview-bench.ts [--case=<id> | --request="<one paragraph>"] [--depth=quick|standard|thorough] [--max=30] [--out=<dir>]
 *   bun studio/builder/src/interview-bench.ts --report=<brief.json>      the end report alone, on a saved Brief (no Claude)
 *
 * It runs on Claude the way the interview does (STUDIO_CLAUDE_AUTH, the INTERVIEW model and effort in models.ts), so a run costs what an interview costs.
 * Those are in studio/api/.env: from the repo root, `bun --env-file=studio/api/.env studio/builder/src/interview-bench.ts --case=property`.
 * --out writes brief.json (the Brief it ended with) and turns.json (each turn's question, answer and usage) there.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  answerText, applyPatch, briefReady, briefSchema, checkSkeleton, compileSchema, compileWorkflows, coverage, emptyBrief, lint, patchOfEvent, readEffects,
  type AnswerEffects, type AskControl, type Brief, type BriefPatch, type ModelSpend,
} from 'studio-shared';
import { claudeEnv } from './auth.ts';
import { wrapsUp } from './interviewer.ts';
import { compileBrief } from './skeleton-check.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(HERE, 'interviewer.ts');
const ROOT = path.resolve(HERE, '..', '..', '..');

/** Requests to run, by id (`--case`): one-paragraph descriptions of the kind people type, and a long one. */
const CASES: Record<string, string> = {
  property: 'Maintenance portal for our rental flats: tenants report repairs with photos, we assign contractors, contractors update the job, tenants see progress.',
  walkers: 'A marketplace where dog owners find and book local dog walkers',
  purchasing: 'Purchase requests and approvals for our company. Anyone can raise a request with items and amounts; their manager approves, anything over £5,000 also needs finance. Finance then raises the PO.',
  legalaid: 'An intake and case tool for a small legal-aid clinic: volunteers take enquiries, a solicitor reviews eligibility and opens a case, cases have deadlines and documents, and clients must never see each other’s information.',
  clinic: 'Booking system for our physiotherapy clinic',
  gym: 'an app for my gym',
  todo: 'I wanted to create a simple to do applicaiton in which i can keep my notes, manage them etc',
  tailor: 'i need app for my tailor shop where custmers give measurment and order dress and i track whch order is ready and payments also',
  plumbing: 'A job management app for my plumbing company, FlowRight Plumbing in Leeds. We have 6 plumbers and 2 office staff. Customers phone or email us; the office staff create a job with the customer’s name, address, phone, the problem and how urgent it is. The office assigns each job to a plumber and books a time slot. A job goes: new, assigned, on site, completed, invoiced, paid. Only the office can assign or invoice. Invoices: hours at £65/hour plus parts at cost plus 20%, VAT 20%.',
};

/** A transcript line as interviewer.ts reads it (its input schema). */
export type Line = { role: 'STUDIO' | 'PERSON'; text: string; dimension?: string; lead?: string[]; detail?: string; suggestions?: string[]; details?: (string | null)[]; control?: AskControl };
/** A pick the API applied before the turn: the option (or a multi's options) and the patches it wrote. */
export type Picked = { option: number; applied: BriefPatch[] } | { options: number[]; applied: BriefPatch[] };
export type TurnInput = { brief: Brief; version: number; transcript: Line[]; answer: string; answerDetail?: string; picked?: Picked };
/** A question as the `ask` line prints it. */
export type Asked = { question: string; lead: string[]; dimension: string; suggestions: string[]; details: (string | null)[]; control?: AskControl };
/** What one run of the interviewer said. */
export type Turn = { asked: Asked | null; effects: AnswerEffects | null; patches: BriefPatch[]; spend: ModelSpend[]; costUsd: number; modelTurns: number; error: string | null; exit: number; seconds: number };
/** The answer the policy sends: its words, the second line of the suggestion it is, and the pick with the patches it applies (none when nothing was previewed). */
export type Reply = { text: string; detail?: string; picked?: Picked };

/** One run of interviewer.ts on `input`, as the API runs it: what it printed, gathered. */
export function runTurn(input: TurnInput): Promise<Turn> {
  const dir = mkdtempSync(path.join(tmpdir(), 'interview-bench-'));
  const file = path.join(dir, 'input.json');
  writeFileSync(file, JSON.stringify(input));
  const started = Date.now();
  const t: Turn = { asked: null, effects: null, patches: [], spend: [], costUsd: 0, modelTurns: 0, error: null, exit: 0, seconds: 0 };
  return new Promise((resolve) => {
    const child = spawn('bun', [RUNNER, '--input', file], { cwd: ROOT, env: { ...process.env, ...claudeEnv() } });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += String(d);
      for (let i = buf.indexOf('\n'); i !== -1; i = buf.indexOf('\n')) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { continue; }
        const patch = e.type === 'brief.patch' ? patchOfEvent(e) : null;
        if (patch) t.patches.push(patch);
        else if (e.type === 'ask' && typeof e.question === 'string' && !t.asked) {
          const suggestions = Array.isArray(e.suggestions) ? (e.suggestions as string[]) : [];
          t.asked = { question: e.question, lead: Array.isArray(e.lead) ? (e.lead as string[]) : [], dimension: String(e.dimension), suggestions, details: Array.isArray(e.details) ? (e.details as (string | null)[]) : suggestions.map(() => null), ...(e.control ? { control: e.control as AskControl } : {}) };
        } else if (e.type === 'effects') t.effects = readEffects(e.effects, t.asked?.suggestions.length ?? 0);
        else if (e.type === 'usage') { t.costUsd += Number(e.costUsd) || 0; t.modelTurns += Number(e.turns) || 0; if (Array.isArray(e.spend)) t.spend.push(...(e.spend as ModelSpend[])); }
        else if (e.type === 'error' && typeof e.message === 'string') t.error = e.message;
      }
    });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('close', (code) => {
      rmSync(dir, { recursive: true, force: true });
      resolve({ ...t, exit: code ?? 1, seconds: Math.round((Date.now() - started) / 1000) });
    });
  });
}

/**
 * The fixed policy: what Studio proposes (a multi's `on`, a scale's `at`, a number's `value`), else the first suggestion, else "You decide". A suggestion
 * whose previewed patches came is a pick (applied before the next turn, as the API does); a multi is a pick only when every option it ticks has its set.
 */
export function answerFor(a: Asked, effects: AnswerEffects | null): Reply {
  const c: AskControl = a.control ?? (a.suggestions.length ? { kind: 'choice' } : { kind: 'words' });
  if (c.kind === 'number') return { text: answerText(c, [], { value: c.value }) ?? String(c.value) };
  if (c.kind === 'multi') {
    const options = [...new Set(c.on)].filter((i) => i >= 0 && i < a.suggestions.length).sort((x, y) => x - y);
    const sets = options.map((i) => effects?.[i]);
    const text = answerText(c, a.suggestions, { options }) ?? 'None of these';
    return sets.every(Boolean) ? { text, picked: { options, applied: sets.flat() as BriefPatch[] } } : { text };
  }
  if (!a.suggestions.length) return { text: 'You decide' };
  const i = c.kind === 'scale' && c.at >= 0 && c.at < a.suggestions.length ? c.at : 0;
  const set = effects?.[i], detail = a.details[i] ?? undefined;
  return { text: a.suggestions[i], ...(detail ? { detail } : {}), ...(set ? { picked: { option: i, applied: set } } : {}) };
}

/** The Brief at the end, as the build will read it: its skeleton, what refuses it, whether the two generators run, the counts and the coverage. */
export function report(b: Brief) {
  const own = checkSkeleton(b).map((i) => `${i.where}: ${i.message}`);
  const run = <T,>(f: () => T): { value: T | null; error: string | null } => { try { return { value: f(), error: null }; } catch (e) { return { value: null, error: (e as Error).message }; } };
  const schema = run(() => compileSchema(b));
  const workflows = run(() => compileWorkflows(b, schema.value?.entities ?? []));
  const cov = coverage(b);
  return {
    skeleton: b.skeleton ?? null,
    checkSkeleton: own,
    // the generator's own schemas, read once the skeleton's own checks pass (`compileBrief`)
    generator: own.length ? null : compileBrief(b).problems,
    compileSchema: schema.error ?? 'ran',
    compileWorkflows: workflows.error ?? 'ran',
    counts: { roles: b.roles.length, tables: schema.value?.entities.length ?? 0, workflows: workflows.value ? Object.keys(workflows.value).length : 0, screens: b.screens.length },
    coverage: cov.total, byDimension: cov.byDimension, ready: briefReady(b),
    blocking: lint(b).filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
  };
}

const tokensOf = (spend: ModelSpend[]) => spend.reduce((s, x) => ({ input: s.input + x.input, output: s.output + x.output, cacheRead: s.cacheRead + x.cacheRead, cacheWrite: s.cacheWrite + x.cacheWrite }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const tokensSaid = (t: ReturnType<typeof tokensOf>) => `${t.input} in · ${t.output} out · ${t.cacheRead} cache read · ${t.cacheWrite} cache write`;

/**
 * The interview from the request to its end, one `run` a turn (`runTurn`, or a stand-in), answered by `answerFor`. The Brief starts as the API makes
 * one (the request as its one-liner, the depth only when given, then the person's to keep); each turn's patches go into it as the API writes them.
 */
export async function bench(request: string, o: { run: (input: TurnInput) => Promise<Turn>; max: number; depth?: Brief['context']['depth']; say?: (line: string) => void }) {
  let brief = emptyBrief();
  brief.app.name = 'Bench';
  brief.app.slug = 'bench';
  brief.app.oneLiner = request;
  if (o.depth) { brief.context.depth = o.depth; brief.context.depthLocked = true; }
  const rows: Line[] = [{ role: 'PERSON', text: request }];
  const turns: { turn: Turn; reply: Reply | null }[] = [];
  let next: Omit<TurnInput, 'brief' | 'version' | 'transcript'> = { answer: request };
  let wrapped = false;
  for (;;) {
    const turn = await o.run({ brief, version: turns.length + 1, transcript: rows.slice(0, -1), ...next });
    // the interviewer checked each patch against the same Brief, so they apply in order, as the API saves them
    for (const p of turn.patches) brief = applyPatch(brief, p);
    const a = turn.asked;
    wrapped = !!a && wrapsUp('', a.suggestions);
    const reply = a && !wrapped && turns.length + 1 < o.max ? answerFor(a, turn.effects) : null;
    turns.push({ turn, reply });
    o.say?.(`turn ${turns.length} · ${a ? `[${a.dimension}] ${a.control?.kind ?? '?'} "${a.question}"` : `no question${turn.error ? ` (${turn.error})` : ''}`}${reply ? ` → "${reply.text}"${reply.picked ? ' (picked)' : ''}` : ''} · ${tokensSaid(tokensOf(turn.spend))} · $${turn.costUsd.toFixed(3)} · ${turn.seconds}s`);
    if (!a || !reply) break;
    rows.push({ role: 'STUDIO', text: a.question, dimension: a.dimension, lead: a.lead, suggestions: a.suggestions, details: a.details, ...(a.control ? { control: a.control } : {}) });
    // a pick's patches are in the Brief before the next turn reads it (the API's applyPick)
    for (const p of reply.picked?.applied ?? []) brief = applyPatch(brief, p);
    rows.push({ role: 'PERSON', text: reply.text, ...(reply.detail ? { detail: reply.detail } : {}) });
    next = { answer: reply.text, ...(reply.detail ? { answerDetail: reply.detail } : {}), ...(reply.picked ? { picked: reply.picked } : {}) };
  }
  const spend = turns.flatMap((t) => t.turn.spend);
  return { brief, turns, questions: turns.filter((t) => t.turn.asked).length, wrapped, tokens: tokensOf(spend), costUsd: turns.reduce((s, t) => s + t.turn.costUsd, 0) };
}

/** The end of a run, printed: the totals (with a run), then `report` of `b`. */
export function said(r: Awaited<ReturnType<typeof bench>> | null, b: Brief): string {
  const x = report(b);
  return [
    ...(r ? [
      `questions asked: ${r.questions}${r.wrapped ? ' (the last one is the wrap-up)' : ' (it did not reach the wrap-up)'}`,
      `total: ${tokensSaid(r.tokens)} · $${r.costUsd.toFixed(3)} over ${r.turns.length} turns`,
    ] : []),
    `skeleton: ${x.skeleton === 1 ? '1' : `not 1 (${x.skeleton ?? 'none'})`}`,
    `checkSkeleton: ${x.checkSkeleton.length ? `${x.checkSkeleton.length} problems\n  ${x.checkSkeleton.join('\n  ')}` : 'no problems'}`,
    `generator schemas: ${x.generator === null ? 'not read (checkSkeleton has problems)' : x.generator.length ? `${x.generator.length} problems\n  ${x.generator.join('\n  ')}` : 'no problems'}`,
    `compileSchema: ${x.compileSchema} · compileWorkflows: ${x.compileWorkflows}`,
    `counts: ${x.counts.roles} roles · ${x.counts.tables} tables · ${x.counts.workflows} workflows · ${x.counts.screens} screens`,
    `coverage: ${x.coverage}% (${Object.entries(x.byDimension).map(([k, v]) => `${k} ${v}`).join(' · ')}) · ready to review: ${x.ready ? 'yes' : 'no'}${x.blocking.length ? `\n  blocking: ${x.blocking.join('\n  blocking: ')}` : ''}`,
  ].join('\n');
}

async function main() {
  const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
  const saved = flag('report');
  if (saved) { console.log(said(null, briefSchema.parse(JSON.parse(readFileSync(saved, 'utf8'))))); return; }
  const id = flag('case') ?? 'property';
  const request = flag('request') ?? CASES[id];
  if (!request) { console.error(`no case "${id}": one of ${Object.keys(CASES).join(', ')}, or --request="…"`); process.exit(1); }
  const depth = flag('depth') as Brief['context']['depth'] | undefined;
  console.log(`request: ${request}\n`);
  const r = await bench(request, { run: runTurn, max: Number(flag('max') ?? 30), ...(depth ? { depth } : {}), say: (l) => console.log(l) });
  console.log(`\n${said(r, r.brief)}`);
  const out = flag('out');
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, 'brief.json'), `${JSON.stringify(r.brief, null, 2)}\n`);
    writeFileSync(path.join(out, 'turns.json'), `${JSON.stringify(r.turns.map(({ turn, reply }) => ({ asked: turn.asked, reply, tokens: tokensOf(turn.spend), costUsd: turn.costUsd, seconds: turn.seconds, error: turn.error })), null, 2)}\n`);
    console.log(`written: ${out}/brief.json, ${out}/turns.json`);
  }
}

if (import.meta.main) main().catch((e) => { console.error(e); process.exit(1); });
