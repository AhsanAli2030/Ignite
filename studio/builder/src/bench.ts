/**
 * Studio's benchmark: one brief through the whole flow against the running Studio (`bun run dev:studio`) — the
 * Spec stage, the Build that follows it, then scripted Preview messages — with each stage's time, each agent's cost
 * and tokens (the project's usage ledger), the moments that matter (the first page ready, the lanes finishing; from
 * the jobs' stored events) and what the job logs say about the prompt cache, refused attempts, the checker and the
 * fixes.
 *
 *   bun studio/builder/src/bench.ts <brief.json> [--changes <file>] [--spec-only] [--keep] [--api <url>]
 *
 * <brief.json>: a whole Brief (studio/builder/bench/*.brief.json). --changes: Preview messages, one per line
 * (# starts a comment). --spec-only: stop after the Spec stage (its data model, demo data and look), no Build. The result goes to studio-data/bench/<date>-<slug>.json, and a table to stdout; progress
 * to stderr. The test project is archived and its preview stopped at the end (--keep leaves both).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const argv = process.argv.slice(2);
const flag = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? undefined : argv[i + 1];
};
const positional = argv.filter((a, i) => !a.startsWith('--') && !['--changes', '--api'].includes(argv[i - 1] ?? ''));
const briefFile = positional[0];
if (!briefFile) {
  console.error('usage: bun studio/builder/src/bench.ts <brief.json> [--changes <file>] [--spec-only] [--keep] [--api <url>]');
  process.exit(1);
}
const API = flag('api') ?? 'http://localhost:3201/apis/v1';
// Studio's seeded admin (studio/api/prisma/seed.ts)
const LOGIN = { email: process.env.STUDIO_BENCH_EMAIL ?? 'admin@studio.dev', password: process.env.STUDIO_BENCH_PASSWORD ?? 'admin123' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const progress = (s: string) => console.error(`[${new Date().toLocaleTimeString()}] ${s}`);

/* ---------- the API ---------- */

let cookie = '';
async function signIn() {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(LOGIN) });
  if (!r.ok) throw new Error(`signing in to Studio failed (${r.status}): is it running on ${API}?`);
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

async function api<T>(p: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${API}${p}`, {
      method: init.method ?? 'GET',
      headers: { cookie, ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (r.status === 401 && attempt === 0) {
      await signIn();
      continue;
    }
    const text = await r.text();
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${p}: ${r.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : null) as T;
  }
}

type Job = {
  id: string; number: number; kind: string; status: string; phase: string; costUsd: number; turns: number;
  error: string | null; startedAt: string | null; endedAt: string | null; createdAt: string; reply?: string | null; unchanged?: boolean; needsSpec?: string | null;
};
type Ev = { seq: number; at: string; type: string } & Record<string, unknown>;
type Qa = { status: string; visits?: number; seconds?: number; issues?: { level: string; who: string; page: string; what: string }[] };
type Entry = { at: string; stage: string; label: string; model: string; jobId: string | null; turns: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number; tokensKnown: boolean };

/** A finished job's stored events: the stream replays them and ends at `done`. */
async function eventsOf(jobId: string): Promise<Ev[]> {
  await signIn();
  const r = await fetch(`${API}/studio/jobs/${jobId}/events`, { headers: { cookie } });
  const text = await r.text();
  return text.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)) as Ev).filter((e) => typeof e.seq === 'number');
}

async function until(jobId: string, label: string): Promise<Job> {
  let last = '';
  for (;;) {
    const j = await api<Job>(`/studio/jobs/${jobId}`);
    const line = `${label}: ${j.status} · ${j.phase} · $${j.costUsd}`;
    if (line !== last) progress(line);
    last = line;
    if (!['QUEUED', 'RUNNING'].includes(j.status)) return j;
    await sleep(3000);
  }
}

/**
 * The build of a passed plan. A plan is built without an approval: beside it for a Brief with its skeleton, else the moment it
 * passes. Only a Studio run with STUDIO_THROUGH=off still waits, and there the plan is approved here.
 */
async function buildOf(slug: string, specId: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const b = (await api<(Job & { ref?: string | null })[]>(`/studio/projects/${slug}/jobs`)).find((j) => j.kind === 'BUILD' && j.ref === specId);
    if (b) return b.id;
    await sleep(2000);
  }
  return (await api<{ job: Job }>(`/studio/projects/${slug}/spec/approve`, { method: 'POST' })).job.id;
}

/* ---------- what a job did ---------- */

const secs = (from: string | null | undefined, to: string | null | undefined) => (from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 100) / 10 : null);

/** The job's own log (stdout of the runner, NDJSON events and plain lines; builder.log's lines start with the time they came). */
function logOf(jobId: string): string[] {
  for (const f of ['spec.log', 'builder.log']) {
    const p = path.join(ROOT, 'studio-data', 'jobs', jobId, f);
    if (existsSync(p)) return readFileSync(p, 'utf8').split('\n').map((l) => l.replace(/^\d\d:\d\d:\d\d\.\d{3} /, ''));
  }
  return [];
}

/** The plain lines the runners log for the benchmark (agent.ts, pages-run.ts): cache, refusals, checker, autofix. */
function fromLog(lines: string[]) {
  const cache: Record<string, { w5m: number; w1h: number }> = {};
  const refused: Record<string, number> = {};
  const checker: Record<string, number> = {};
  const autofix: Record<string, number> = {};
  /** design notes (distinct.ts rules) and look rounds sent back, by rule */
  const distinct: Record<string, number> = {};
  /** the visual check (pages-run layout passes): found by rule, then fixed, left, reverted and given up */
  const layout = { found: {} as Record<string, number>, fixed: 0, left: 0, reverted: 0, gaveUp: 0, rounds: 0 };
  let route: string | null = null;
  for (const l of lines) {
    const r = /^route: (\w+)/.exec(l);
    if (r) route = r[1];
    let m = /^cache (.+?) 5m=(\d+) 1h=(\d+)$/.exec(l);
    if (m) {
      const k = m[1].replace(/\d+$/, 'N');
      cache[k] = { w5m: (cache[k]?.w5m ?? 0) + Number(m[2]), w1h: (cache[k]?.w1h ?? 0) + Number(m[3]) };
      continue;
    }
    m = /^refused (.+?)\/(\S+): /.exec(l);
    if (m) {
      const k = `${m[1].replace(/\d+$/, 'N')}/${m[2]}`;
      refused[k] = (refused[k] ?? 0) + 1;
      continue;
    }
    m = /^checker \S+: (.*)$/.exec(l);
    if (m) {
      // the kind of error, without the page, the indexes and the quoted values
      const kind = m[1].replace(/^[\w/-]+?: /, '').replace(/"[^"]*"/g, '"…"').replace(/\d+/g, 'N').slice(0, 110);
      checker[kind] = (checker[kind] ?? 0) + 1;
      continue;
    }
    m = /^autofix \S+: (.*)$/.exec(l);
    if (m) autofix[m[1].slice(0, 80)] = (autofix[m[1].slice(0, 80)] ?? 0) + 1;
    m = /^distinct (?:look|\S+): (\w+):/.exec(l);
    if (m) distinct[m[1]] = (distinct[m[1]] ?? 0) + 1;
    m = /^layout (L\d|badText) \S+: error /.exec(l);
    if (m) layout.found[m[1]] = (layout.found[m[1]] ?? 0) + 1;
    if (/^layout fixed /.test(l)) layout.fixed++;
    if (/^layout left /.test(l)) layout.left++;
    if (/^layout revert /.test(l)) layout.reverted++;
    if (/^layout gave up /.test(l)) layout.gaveUp++;
    if (/^layout round \d+:/.test(l)) layout.rounds++;
  }
  return { cache, refused, checker, autofix, distinct, layout, route };
}

/** The ledger's rows for a job, by agent (the part of the label after "#N · ") and model. */
function agentsOf(entries: Entry[], jobId: string) {
  const by = new Map<string, { agent: string; model: string; calls: number; turns: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number }>();
  for (const e of entries.filter((x) => x.jobId === jobId)) {
    const agent = (/#\d+ · (.+)$/.exec(e.label)?.[1] ?? e.label).replace(/ \d+$/, ' N');
    const k = `${agent}|${e.model}`;
    const a = by.get(k) ?? { agent, model: e.model.replace(/^claude-/, ''), calls: 0, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 };
    a.calls++;
    a.turns += e.turns;
    a.input += e.input;
    a.output += e.output;
    a.cacheRead += e.cacheRead;
    a.cacheWrite += e.cacheWrite;
    a.costUsd += e.costUsd;
    by.set(k, a);
  }
  return [...by.values()].map((a) => ({ ...a, costUsd: Math.round(a.costUsd * 10000) / 10000 })).sort((x, y) => y.costUsd - x.costUsd);
}

/** The moments of a job: when each lane or writer finished, the first and last page ready, each phase. */
function momentsOf(job: Job, events: Ev[]) {
  const start = job.startedAt ?? events[0]?.at ?? null;
  const t = (e: Ev | undefined) => (e ? secs(start, e.at) : null);
  const moments: Record<string, number | null> = {};
  for (const e of events) {
    if (e.type === 'phase') moments[`phase ${e.phase}`] ??= t(e);
    if (e.type === 'lane' && e.state === 'done') moments[`${e.lane} done`] = t(e);
    if (e.type === 'build.agent' && e.state === 'done') moments[`${e.id} done`] = t(e);
  }
  const ready = events.filter((e) => e.type === 'build.page' && e.state === 'ready');
  if (ready.length) {
    moments['first page ready'] = t(ready[0]);
    moments['last page ready'] = t(ready[ready.length - 1]);
  }
  const quality = events.filter((e) => e.type === 'note' && String(e.text).startsWith('Quality:')).pop();
  return { moments, quality: quality ? String(quality.text) : null, pages: new Set(ready.map((e) => String(e.id))).size };
}

async function report(job: Job, label: string) {
  const events = await eventsOf(job.id);
  const log = fromLog(logOf(job.id));
  return { label, id: job.id, kind: job.kind, status: job.status, error: job.error, seconds: secs(job.startedAt, job.endedAt), costUsd: job.costUsd, turns: job.turns, reply: job.reply ?? null, unchanged: job.unchanged ?? null, needsSpec: job.needsSpec ?? null, ...momentsOf(job, events), ...log };
}

/* ---------- the run ---------- */

async function main() {
  await signIn();
  const brief = JSON.parse(readFileSync(briefFile, 'utf8'));
  const changes = flag('changes') ? readFileSync(flag('changes')!, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : [];
  const t0 = Date.now();

  // the brief is supplied whole: no interview is run (an app's interview would read the description and write its own)
  const project = await api<{ slug: string; name: string }>('/studio/projects', { method: 'POST', body: { line: `${brief.app?.oneLiner ?? brief.app?.name} (Studio benchmark)`, interview: false } });
  const slug = project.slug;
  progress(`project ${slug}`);
  await api(`/studio/projects/${slug}`, { method: 'PATCH', body: { name: `${brief.app?.name ?? slug} · bench` } });
  // an older API still opens an interview as the project is made: the brief is put in place after it
  for (let i = 0; i < 60; i++) {
    const p = await api<{ thinking?: boolean }>(`/studio/projects/${slug}`);
    if (!p.thinking) break;
    await sleep(2000);
  }
  await api(`/studio/projects/${slug}/brief`, { method: 'PATCH', body: { data: { ...brief, app: { ...brief.app, slug } } } });

  const stages: Awaited<ReturnType<typeof report>>[] = [];
  let qa: Qa | null = null;
  const specJob = await until((await api<{ job: Job }>(`/studio/projects/${slug}/brief/approve`, { method: 'POST' })).job.id, 'spec');
  stages.push(await report(specJob, 'Spec'));
  if (specJob.status === 'PASSED' && !argv.includes('--spec-only')) {
    const buildJob = await until(await buildOf(slug, specJob.id), 'build');
    stages.push(await report(buildJob, 'Build'));
    if (buildJob.status === 'PASSED') {
      // the check of every page as every role runs after Ready: waited for, so the changes don't race it
      for (let i = 0; i < 100; i++) {
        qa = await api<Qa>(`/studio/jobs/${buildJob.id}/qa`);
        if (qa.status !== 'running' && (qa.status !== 'none' || i > 10)) break;
        if (i % 10 === 0) progress(`page check: ${qa.status}`);
        await sleep(3000);
      }
      progress(`page check: ${qa?.status} · ${qa?.visits ?? 0} visits · ${(qa?.issues ?? []).filter((x) => x.level === 'error').length} errors`);
      for (const [i, prompt] of changes.entries()) {
        const c = await until((await api<Job>(`/studio/projects/${slug}/changes`, { method: 'POST', body: { prompt } })).id, `change ${i + 1}`);
        stages.push(await report(c, `Change ${i + 1}: ${prompt}`));
      }
    }
  }

  const usage = await api<{ entries: Entry[]; total: { costUsd: number } }>(`/studio/projects/${slug}/usage`);
  const result = {
    date: new Date().toISOString(), brief: path.basename(briefFile), slug, minutes: Math.round((Date.now() - t0) / 6000) / 10,
    stages: stages.map((s) => ({ ...s, agents: agentsOf(usage.entries, s.id) })),
    qa,
    interviewUsd: Math.round(usage.entries.filter((e) => e.stage === 'INTERVIEW').reduce((a, e) => a + e.costUsd, 0) * 10000) / 10000,
  };
  const dir = path.join(ROOT, 'studio-data', 'bench');
  mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${result.date.slice(0, 16).replace(/[:T]/g, '-')}-${slug}.json`);
  writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  print(result);
  console.log(`\n${out}`);

  if (!argv.includes('--keep')) {
    await api(`/studio/admin/containers/${slug}/stop`, { method: 'POST' }).catch(() => undefined);
    await api(`/studio/projects/${slug}`, { method: 'PATCH', body: { archived: true } });
    progress(`archived ${slug} (its spec stays in specs/${slug}, its app in gen-projects/${slug})`);
  }
}

/* ---------- the table ---------- */

const usd = (n: number) => `$${n.toFixed(2)}`;
const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

function print(r: { brief: string; slug: string; date: string; minutes: number; interviewUsd: number; qa: Qa | null; stages: (Awaited<ReturnType<typeof report>> & { agents: ReturnType<typeof agentsOf> })[] }) {
  const o: string[] = [`## Bench · ${r.brief} → ${r.slug} · ${r.date.slice(0, 16)} · ${r.minutes} min`, ''];
  o.push('| Stage | Status | Time | Cost | Notes |', '|---|---|---|---|---|');
  for (const s of r.stages) {
    const m = s.moments;
    const notes = s.kind === 'BUILD'
      ? [`first page ${m['first page ready'] ?? '–'} s`, `last page ${m['last page ready'] ?? '–'} s`, `${s.pages} pages`, s.quality?.replace(/^Quality: /, '')].filter(Boolean)
      : s.kind === 'SPEC'
        ? Object.entries(m).filter(([x]) => x.endsWith(' done') && !x.startsWith('phase')).map(([x, v]) => `${x.replace(' done', '')} ${v} s`)
        : [`route ${s.route ?? 'builder'}`, s.needsSpec ? `needs the spec: ${s.needsSpec.slice(0, 60)}` : s.unchanged ? 'nothing changed' : 'changed', (s.reply ?? s.error ?? '').replace(/\s+/g, ' ').slice(0, 90)];
    o.push(`| ${s.label.slice(0, 60)} | ${s.status} | ${s.seconds ?? '–'} s | ${usd(s.costUsd)} | ${notes.join(' · ')} |`);
  }
  o.push('', '| Stage | Agent | Model | Calls | Turns | Output | Cache read | Cache write | Cost |', '|---|---|---|---|---|---|---|---|---|');
  for (const s of r.stages) for (const a of s.agents) o.push(`| ${s.label.slice(0, 18)} | ${a.agent} | ${a.model} | ${a.calls} | ${a.turns} | ${k(a.output)} | ${k(a.cacheRead)} | ${k(a.cacheWrite)} | ${usd(a.costUsd)} |`);
  for (const s of r.stages) {
    const parts = [
      Object.keys(s.cache).length ? `cache writes by TTL: ${Object.entries(s.cache).map(([a, c]) => `${a} 5m ${k(c.w5m)} / 1h ${k(c.w1h)}`).join(' · ')}` : '',
      Object.keys(s.refused).length ? `refused: ${Object.entries(s.refused).map(([a, n]) => `${a} ×${n}`).join(' · ')}` : '',
      Object.keys(s.autofix).length ? `autofixes: ${Object.entries(s.autofix).map(([a, n]) => `${a} ×${n}`).join(' · ')}` : '',
      Object.keys(s.checker).length ? `checker errors:\n${Object.entries(s.checker).sort((x, y) => y[1] - x[1]).map(([a, n]) => `  - ×${n} ${a}`).join('\n')}` : '',
      s.layout && (Object.keys(s.layout.found).length || s.layout.rounds)
        ? `visual check: found ${Object.entries(s.layout.found).map(([r, n]) => `${r} ×${n}`).join(' · ') || 'nothing'} → ${s.layout.fixed} fixed, ${s.layout.left} left${s.layout.reverted ? `, ${s.layout.reverted} reverted` : ''}${s.layout.gaveUp ? `, ${s.layout.gaveUp} given up` : ''} in ${s.layout.rounds} round(s)`
        : '',
    ].filter(Boolean);
    if (parts.length) o.push('', `**${s.label.slice(0, 60)}**`, ...parts);
  }
  if (r.qa && r.qa.status !== 'none') {
    const errors = (r.qa.issues ?? []).filter((i) => i.level === 'error');
    const warns = (r.qa.issues ?? []).filter((i) => i.level !== 'error');
    o.push('', `**Page check after Ready**: ${r.qa.status} · ${r.qa.visits ?? 0} visits in ${r.qa.seconds ?? '–'} s · ${errors.length} error(s), ${warns.length} warning(s)`, ...[...errors, ...warns].slice(0, 12).map((i) => `  - ${i.level === 'error' ? '✗' : '!'} ${i.page} as ${i.who}: ${i.what.slice(0, 140)}`));
  }
  o.push('', `Interview (naming and the opening question): ${usd(r.interviewUsd)}`);
  console.log(o.join('\n'));
}

main().catch((e) => {
  console.error(`bench: ${(e as Error).message}`);
  process.exit(1);
});
