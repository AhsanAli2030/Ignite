/**
 * The interview bench: the app interviewer (interviewer.ts) end to end on one request, at the builder level (no API server, no database), in plan mode
 * (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md, section 8): ask first, then plan. The first run reads the request, writes what it
 * understood and asks a round of at most four questions (or, when the request settles everything, writes the whole Brief and finishes); when it asked, an
 * answers run reads the answers, writes the whole Brief and finishes, or asks one short follow-up round, whose answers a last run reads before it always
 * finishes. Each run is one spawn of interviewer.ts as the API makes it (`--input`, NDJSON out). The questions are answered by a fixed policy (`--answers`): `blank` (the default) leaves every one blank, so
 * Studio keeps its picks, as Let Studio decide does; `picks` sends Studio's own pick of each as the person's answer.
 * It prints each run (its seconds, tokens and cost, its update_brief calls with the parts of the Brief each one wrote, so the film's order can be read, and
 * the questions it asked), then the rounds and the questions of each, the totals (seconds and $), how the interview finished (ready, what Studio decided, the modules), and what the build will read of the Brief it
 * ended with (`report`: its skeleton, what checkSkeleton and the generator's schemas refuse, whether compileSchema and compileWorkflows run, the counts and
 * the coverage).
 *
 *   bun studio/builder/src/interview-bench.ts [--case=<id> | --request="<one paragraph>"] [--answers=blank|picks] [--out=<dir>]
 *   bun studio/builder/src/interview-bench.ts --report=<brief.json>      the end report alone, on a saved Brief (no Claude)
 *
 * It runs on Claude the way the interview does (STUDIO_CLAUDE_AUTH, the INTERVIEW model and effort in models.ts), so a run costs what an interview costs.
 * Those are in studio/api/.env: from the repo root, `bun --env-file=studio/api/.env studio/builder/src/interview-bench.ts --case=plumbing`.
 * --out writes brief.json (the Brief it ended with) and runs.json (each run's input mode, questions, end, update_brief calls and usage) there.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_ROUNDS, applyPatch, batchQuestionSchema, briefReady, briefSchema, checkSkeleton, compileSchema, compileWorkflows, coverage, emptyBrief, lint, patchOfEvent,
  type BatchAnswer, type BatchQuestion, type Brief, type BriefPatch, type ModelSpend,
} from 'studio-shared';
import { claudeEnv } from './auth.ts';
import { compileBrief } from './skeleton-check.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(HERE, 'interviewer.ts');
const ROOT = path.resolve(HERE, '..', '..', '..');

/** Requests to run, by id (`--case`): one-paragraph descriptions of the kind people type, and a long one (plumbing: complete, so it should ask nothing). */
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

/** The round an answers run reads, as the API hands it over: the questions as the card drew them, the person's answers, their note. */
export type Batch = { questions: BatchQuestion[]; answers: BatchAnswer[]; note: string };
/**
 * One run's input, as the API writes it for interviewer.ts: open, or answers with the round answered (`round`: 1 or 2), its questions and answers (`batch`),
 * and the rounds answered before it (`earlier`).
 */
export type PlanInput = { mode: 'open' | 'answers'; brief: Brief; version: number; description: string; legacy: { role: string; text: string }[]; round?: number; batch: Batch | null; earlier?: Batch[] };
/** How the interview ended: Studio's summary, what it decided for the person, and whether the Brief can be approved as it stands. */
export type Finish = { summary: string; decided: string[]; ready: boolean };
/**
 * What one run of the interviewer printed, gathered. `calls`: each update_brief call (one `coverage` line each) as the parts of the Brief it wrote, the heads of
 * its patches' paths in the order written: the film's order, when the run kept it. `questions`: the round, when it asked; `finish`: the end, when it finished.
 */
export type Run = {
  patches: BriefPatch[]; calls: string[][]; said: string; noted: string[];
  questions: BatchQuestion[] | null; recap: string; finish: Finish | null;
  spend: ModelSpend[]; costUsd: number; modelTurns: number; error: string | null; exit: number; seconds: number;
};
/** How the questions are answered: left blank (Studio keeps its picks), or with Studio's own picks sent as the person's. */
export type AnswerPolicy = 'blank' | 'picks';

/** A run that has printed nothing yet. */
export const noRun = (): Run => ({ patches: [], calls: [], said: '', noted: [], questions: null, recap: '', finish: null, spend: [], costUsd: 0, modelTurns: 0, error: null, exit: 0, seconds: 0 });

/** The run's NDJSON, line by line, into what it printed (`r`): `current` holds the parts the update_brief being written has touched, until its coverage line. */
export function readLine(r: Run, current: string[], line: string) {
  let e: Record<string, unknown>;
  try { e = JSON.parse(line); } catch { return; }
  const patch = e.type === 'brief.patch' ? patchOfEvent(e) : null;
  if (patch) { r.patches.push(patch); current.push(patch.path.split('.')[0]); }
  else if (e.type === 'coverage') r.calls.push([...new Set(current.splice(0))]);
  else if (e.type === 'say' && typeof e.text === 'string') r.said += e.text;
  else if (e.type === 'noted' && typeof e.text === 'string') r.noted.push(e.text);
  else if (e.type === 'questions') {
    const q = batchQuestionSchema.array().safeParse(e.questions);
    r.questions = q.success ? q.data : [];
    r.recap = typeof e.recap === 'string' ? e.recap : '';
  } else if (e.type === 'finish') {
    r.finish = { summary: typeof e.summary === 'string' ? e.summary : '', decided: Array.isArray(e.decided) ? e.decided.filter((d): d is string => typeof d === 'string') : [], ready: e.ready === true };
  } else if (e.type === 'usage') { r.costUsd += Number(e.costUsd) || 0; r.modelTurns += Number(e.turns) || 0; if (Array.isArray(e.spend)) r.spend.push(...(e.spend as ModelSpend[])); }
  else if (e.type === 'error' && typeof e.message === 'string') r.error = e.message;
}

/** One run of interviewer.ts on `input`, as the API runs it: what it printed, gathered. */
export function runRun(input: PlanInput): Promise<Run> {
  const dir = mkdtempSync(path.join(tmpdir(), 'interview-bench-'));
  const file = path.join(dir, 'input.json');
  writeFileSync(file, JSON.stringify(input));
  const started = Date.now();
  const r = noRun(), current: string[] = [];
  return new Promise((resolve) => {
    const child = spawn('bun', [RUNNER, '--input', file], { cwd: ROOT, env: { ...process.env, ...claudeEnv() } });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += String(d);
      for (let i = buf.indexOf('\n'); i !== -1; i = buf.indexOf('\n')) {
        readLine(r, current, buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('close', (code) => {
      rmSync(dir, { recursive: true, force: true });
      resolve({ ...r, exit: code ?? 1, seconds: Math.round((Date.now() - started) / 1000) });
    });
  });
}

/**
 * The answers the policy sends: none for `blank` (each question keeps Studio's pick, as the card's Let Studio decide sends), or Studio's own pick of each as the
 * person's answer for `picks` (a choice's or a confirm's pick, a multi's proposed answers, a scale's stop, a number's value).
 */
export function answersFor(questions: BatchQuestion[], policy: AnswerPolicy): BatchAnswer[] {
  if (policy === 'blank') return [];
  return questions.map((q) => {
    const labels = q.suggestions.map((s) => s.label), c = q.control;
    if (c.kind === 'number') return { id: q.id, selected: [], value: c.value, other: '' };
    const picked = c.kind === 'multi' ? c.on : c.kind === 'scale' ? [c.at] : q.pick !== null ? [q.pick] : [];
    return { id: q.id, selected: picked.map((i) => labels[i]).filter((l): l is string => !!l), other: '' };
  });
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
/** The update_brief calls of a run, each as the parts it wrote: "3 update_brief calls (app,context,modules → records,lifecycles → screens,design)". */
export const callsSaid = (calls: string[][]) => `${calls.length} update_brief call${calls.length === 1 ? '' : 's'}${calls.length ? ` (${calls.map((c) => c.join(',') || 'nothing').join(' → ')})` : ''}`;

/** One run, in a line: its mode (an answers run with its round: "answers 1"), its calls, what it asked or how it ended, its tokens, cost and seconds. */
export function runSaid(mode: string, r: Run): string {
  const end = r.questions
    ? `asked ${r.questions.length}: ${r.questions.map((q) => q.header).join(', ')}`
    : r.finish ? `finished${r.finish.ready ? ', ready' : ', not ready'}` : `neither asked nor finished${r.error ? ` (${r.error})` : ''}`;
  return `${mode} · ${callsSaid(r.calls)} · ${end} · ${tokensSaid(tokensOf(r.spend))} · $${r.costUsd.toFixed(3)} · ${r.seconds}s`;
}

/**
 * The interview from the request to its end (`run`: `runRun`, or a stand-in): the open run, then, for each round it asked (at most `MAX_ROUNDS`), an answers
 * run with the policy's answers (`answers`) and the rounds answered before it. The Brief starts as the API makes one (the request as its one-liner), and each
 * run's patches go into it as the API saves them. `rounds`: each round asked, with the answers sent; `questions` and `answers`: all of them (null when none
 * was asked).
 */
export async function bench(request: string, o: { run: (input: PlanInput) => Promise<Run>; answers: AnswerPolicy; say?: (line: string) => void }) {
  let brief = emptyBrief();
  brief.app.name = 'Bench';
  brief.app.slug = 'bench';
  brief.app.oneLiner = request;
  const runs: { input: PlanInput; run: Run }[] = [];
  const once = async (input: Omit<PlanInput, 'brief' | 'version' | 'description' | 'legacy'>) => {
    const full: PlanInput = { ...input, brief, version: runs.length + 1, description: request, legacy: [] };
    const run = await o.run(full);
    // the interviewer checked each patch against the same Brief, so they apply in order, as the API saves them
    for (const p of run.patches) brief = applyPatch(brief, p);
    runs.push({ input: full, run });
    o.say?.(runSaid(full.mode === 'answers' ? `answers ${full.round}` : full.mode, run));
    return run;
  };
  const rounds: Batch[] = [];
  // the API delivers at most MAX_ROUNDS rounds: a round asked past them is never shown, so it is not answered here either
  for (let last = await once({ mode: 'open', batch: null }); last.questions?.length && rounds.length < MAX_ROUNDS;) {
    const round: Batch = { questions: last.questions, answers: answersFor(last.questions, o.answers), note: '' };
    rounds.push(round);
    last = await once({ mode: 'answers', round: rounds.length, batch: round, earlier: rounds.slice(0, -1) });
  }
  const spend = runs.flatMap((r) => r.run.spend);
  const finish = runs.at(-1)!.run.finish;
  return {
    brief, runs, rounds, questions: rounds.flatMap((r) => r.questions), answers: rounds.length ? rounds.flatMap((r) => r.answers) : null, finish,
    tokens: tokensOf(spend), costUsd: runs.reduce((s, r) => s + r.run.costUsd, 0), seconds: runs.reduce((s, r) => s + r.run.seconds, 0),
  };
}

/** A run by its stage: "open", "answers 1", "answers 2". */
const runName = (input: PlanInput) => (input.mode === 'answers' ? `answers ${input.round ?? 1}` : input.mode);

/** The end of a run, printed: the questions, the calls, the end and the totals (with a run), then `report` of `b`. */
export function said(r: Awaited<ReturnType<typeof bench>> | null, b: Brief): string {
  const x = report(b);
  return [
    ...(r ? [
      `rounds: ${r.rounds.length}${r.rounds.length ? ` (${r.rounds.map((x, i) => `round ${i + 1}: ${x.questions.length}`).join(' · ')})` : ''}`,
      `questions asked: ${r.questions.length}${r.questions.length ? ` (${r.questions.map((q) => q.header).join(', ')}), answered ${r.answers?.length ? `with Studio's picks sent as the person's` : 'blank (Studio keeps its picks)'}` : ''}`,
      `update_brief calls: ${r.runs.map(({ input, run }) => `${runName(input)} ${run.calls.length}`).join(' · ')}`,
      `seconds: ${r.runs.map(({ input, run }) => `${runName(input)} ${run.seconds}s`).join(' · ')} · $: ${r.runs.map(({ input, run }) => `${runName(input)} ${run.costUsd.toFixed(3)}`).join(' · ')}`,
      `finished: ${r.finish ? `yes · ready: ${r.finish.ready ? 'yes' : 'no'}` : 'no'}`,
      ...(r.finish?.decided.length ? [`decided: ${r.finish.decided.join(' · ')}`] : []),
      `modules: ${b.modules.length}${b.modules.length ? ` (${b.modules.map((m) => m.label).join(', ')})` : ''}`,
      `total: ${tokensSaid(r.tokens)} · $${r.costUsd.toFixed(3)} · ${r.seconds}s over ${r.runs.length} run${r.runs.length === 1 ? '' : 's'}`,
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
  const policy = flag('answers') ?? 'blank';
  if (policy !== 'blank' && policy !== 'picks') { console.error(`--answers is blank or picks, not "${policy}"`); process.exit(1); }
  console.log(`request: ${request}\n`);
  const r = await bench(request, { run: runRun, answers: policy, say: (l) => console.log(l) });
  console.log(`\n${said(r, r.brief)}`);
  const out = flag('out');
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, 'brief.json'), `${JSON.stringify(r.brief, null, 2)}\n`);
    writeFileSync(path.join(out, 'runs.json'), `${JSON.stringify(r.runs.map(({ input, run }) => ({ mode: input.mode, round: input.round ?? 0, said: run.said, calls: run.calls, noted: run.noted, questions: run.questions, recap: run.recap, finish: run.finish, tokens: tokensOf(run.spend), costUsd: run.costUsd, seconds: run.seconds, error: run.error, exit: run.exit })), null, 2)}\n`);
    console.log(`written: ${out}/brief.json, ${out}/runs.json`);
  }
}

if (import.meta.main) main().catch((e) => { console.error(e); process.exit(1); });
