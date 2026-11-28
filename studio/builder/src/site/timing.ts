/**
 * How long a website's run took, from Approve, read from Studio's database (no model, nothing changed). For every
 * website Build asked for: when the design was ready, when the first writer started, the first section ready, the
 * site live, the first page checked, the last section written, the final checks, each gate, done; how long a section
 * spends being written (model) against being checked (the tool), the most writers at once, and the longest stretch
 * with no writer at work.
 *
 *   bun studio/builder/src/site/timing.ts [--last=5] [--slug=<slug>] [--job=<build id>] [--db=<schema>] [--json]
 *
 * The schema is the one studio/api/.env points at (this checkout's Studio), unless --db says otherwise.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');

type Job = { id: string; kind: string; status: string; ref: string | null; projectId: string; slug: string; createdAt: string; startedAt: string | null; endedAt: string | null; approvedAt: string | null; costUsd: number; fixRounds: number; error: string | null };
type Ev = { jobId: string; seq: number; type: string; at: string; data: Record<string, any> };

function db(): { schema: string; password: string } {
  const env = readFileSync(path.join(ROOT, 'studio', 'api', '.env'), 'utf8');
  const url = /^DATABASE_URL="?([^"\n]+)"?/m.exec(env)?.[1] ?? '';
  const m = /\/\/([^:]+):([^@]*)@[^/]+\/([^?]+)/.exec(url);
  if (!m) throw new Error('no DATABASE_URL in studio/api/.env');
  return { schema: flag('db') ?? m[3], password: decodeURIComponent(m[2]) };
}

/** Rows of a query whose one column is JSON_OBJECT(...): one JSON object a line. */
function rows<T>(sql: string): T[] {
  const { schema, password } = db();
  const r = spawnSync('docker', ['exec', '-i', '-e', `MYSQL_PWD=${password}`, process.env.STUDIO_DB_CONTAINER ?? 'mysql-db', 'mysql', '-uroot', '--batch', '--raw', '--skip-column-names', schema], { input: sql, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr || 'mysql failed');
  return r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l) as T);
}

const JOB_COLS = `JSON_OBJECT('id', j.id, 'kind', j.kind, 'status', j.status, 'ref', j.ref, 'projectId', j.projectId, 'slug', p.slug, 'createdAt', j.createdAt, 'startedAt', j.startedAt, 'endedAt', j.endedAt, 'approvedAt', j.approvedAt, 'costUsd', j.costUsd, 'fixRounds', j.fixRounds, 'error', LEFT(j.error, 200))`;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const ms = (s: string | null) => (s ? Date.parse(s.replace(' ', 'T') + (/[Z+]/.test(s.slice(19)) ? '' : 'Z')) : NaN);

function builds(): Job[] {
  const job = flag('job');
  const slug = flag('slug');
  const where = job ? `j.id = ${q(job)}` : `j.kind = 'BUILD' AND p.kind = 'SITE' AND j.ref IS NOT NULL${slug ? ` AND p.slug = ${q(slug)}` : ''}`;
  return rows<Job>(`SELECT ${JOB_COLS} FROM BuildJob j JOIN Project p ON p.id = j.projectId WHERE ${where} ORDER BY j.createdAt DESC LIMIT ${Number(flag('last') ?? 5)};`);
}

const jobsById = (ids: string[]) => (ids.length ? rows<Job>(`SELECT ${JOB_COLS} FROM BuildJob j JOIN Project p ON p.id = j.projectId WHERE j.id IN (${ids.map(q).join(',')});`) : []);
const looksOf = (projectId: string, before: string) => rows<Job>(`SELECT ${JOB_COLS} FROM BuildJob j JOIN Project p ON p.id = j.projectId WHERE j.projectId = ${q(projectId)} AND j.kind = 'LOOK' AND j.createdAt <= ${q(before)} ORDER BY j.createdAt;`);
const eventsOf = (ids: string[]) => rows<Ev>(`SELECT JSON_OBJECT('jobId', jobId, 'seq', seq, 'type', type, 'at', at, 'data', data) FROM JobEvent WHERE jobId IN (${ids.map(q).join(',')}) ORDER BY at, seq;`);

const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const sec = (x: number) => (Number.isFinite(x) ? Math.round(x / 100) / 10 : null);

export type Timeline = Record<string, number | string | null>;

function timeline(build: Job): Timeline {
  const [spec] = jobsById([build.ref!]);
  if (!spec) return { slug: build.slug, error: 'no spec' };
  const t0 = ms(spec.createdAt);
  const looks = looksOf(spec.projectId, spec.createdAt.replace('T', ' ').replace('Z', ''));
  const look = looks.at(-1) ?? null;
  const ev = eventsOf([spec.id, build.id]);
  const rel = (e: Ev | undefined) => (e ? ms(e.at) - t0 : NaN);
  const of = (job: string, type: string, test: (d: Record<string, any>) => boolean = () => true) => ev.filter((e) => e.jobId === job && e.type === type && test(e.data));
  const firstOf = (job: string, type: string, test?: (d: Record<string, any>) => boolean) => of(job, type, test)[0];

  // sections: writing → checking (the model), checking → ready (the tool), by page#id
  const parts = new Map<string, { writing?: number; checking?: number; ready?: number }>();
  for (const e of of(build.id, 'site.section')) {
    const k = `${e.data.page}#${e.data.id}`;
    const p = parts.get(k) ?? {};
    const t = ms(e.at) - t0;
    if (e.data.state === 'writing' && p.writing === undefined) p.writing = t;
    if (e.data.state === 'checking' && p.checking === undefined) p.checking = t;
    // the first time it was ready (the final pass says every part is ready again at its end)
    if (e.data.state === 'ready' && p.ready === undefined) p.ready = t;
    parts.set(k, p);
  }
  const written = [...parts.values()].filter((p) => p.writing !== undefined && p.ready !== undefined);
  const firstReady = Math.min(...written.map((p) => p.ready!));
  const lastReady = Math.max(...written.map((p) => p.ready!));

  // writers at work over time: the most at once, and the longest stretch with none (first writer → final checks)
  const lanes = new Map<string, boolean>();
  let most = 0;
  let idleFrom: number | null = null;
  let longestIdle = 0;
  const check = rel(firstOf(build.id, 'phase', (d) => d.phase === 'check'));
  const firstWriter = rel(firstOf(build.id, 'build.agent', (d) => /^w\d+$/.test(d.id) && d.state === 'working'));
  for (const e of of(build.id, 'build.agent', (d) => /^w\d+$/.test(d.id))) {
    lanes.set(e.data.id, e.data.state === 'working');
    const busy = [...lanes.values()].filter(Boolean).length;
    most = Math.max(most, busy);
    const t = ms(e.at) - t0;
    if (busy === 0 && idleFrom === null) idleFrom = t;
    if (busy > 0 && idleFrom !== null) { longestIdle = Math.max(longestIdle, t - idleFrom); idleFrom = null; }
  }
  if (idleFrom !== null && Number.isFinite(check)) longestIdle = Math.max(longestIdle, check - idleFrom);

  const gates = Object.fromEntries(of(build.id, 'site.gate').map((e) => [`gate:${e.data.gate}${e.data.ok ? '' : '✗'}`, sec(rel(e))]));
  const pages = new Set(of(build.id, 'site.page').map((e) => e.data.path)).size;
  return {
    slug: build.slug,
    status: build.status,
    pages,
    parts: parts.size,
    lookBefore: look ? sec(ms(look.endedAt ?? look.createdAt) - t0) : null,
    queue: sec(ms(spec.startedAt) - t0),
    design: sec(rel(firstOf(spec.id, 'site.look'))),
    scaffolded: sec(rel(firstOf(build.id, 'phase', (d) => d.phase === 'pages'))),
    firstPageIn: sec(rel(firstOf(build.id, 'site.page', (d) => d.state === 'writing'))),
    firstWriter: sec(firstWriter),
    firstSection: sec(firstReady),
    live: sec(rel(firstOf(build.id, 'site.live'))),
    firstPage: sec(rel(firstOf(build.id, 'site.page', (d) => d.state === 'checked'))),
    lastSection: sec(lastReady),
    check: sec(check),
    ...gates,
    done: sec(ms(build.endedAt) - t0),
    fixRounds: build.fixRounds,
    writeMed: sec(median(written.filter((p) => p.checking !== undefined).map((p) => p.checking! - p.writing!))),
    toolMed: sec(median(written.filter((p) => p.checking !== undefined).map((p) => p.ready! - p.checking!))),
    mostWriters: most,
    longestIdle: sec(longestIdle),
    usd: Math.round((Number(spec.costUsd) + Number(build.costUsd) + Number(look?.costUsd ?? 0)) * 100) / 100,
  };
}

function table(list: Timeline[]): string {
  const keys = [...new Set(list.flatMap((t) => Object.keys(t)))];
  const head = ['milestone (s from Approve)', ...list.map((t) => String(t.slug))];
  const lines = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  for (const k of keys.filter((x) => x !== 'slug')) lines.push(`| ${k} | ${list.map((t) => (t[k] ?? '–')).join(' | ')} |`);
  return lines.join('\n');
}

if (import.meta.main) {
  const list = builds().map(timeline);
  console.log(process.argv.includes('--json') ? JSON.stringify(list, null, 2) : table(list));
}
