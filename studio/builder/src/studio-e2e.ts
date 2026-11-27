/**
 * Studio end to end, the way a person uses it: a human prompt, the live interview (plan mode, ask first, then plan: Studio reads
 * the prompt and asks a round of at most four questions, and at most one short follow-up, which a simulated client with a persona
 * answers), the brief approved,
 * the Spec, the Build, the checks — then a rater compares what was asked (the prompt and every answer) with what was
 * delivered (the spec, the pages, the checks, screenshots) and scores it.
 *
 *   bun studio/builder/src/studio-e2e.ts [--only=a,b] [--jobs=3] [--out=studio-data/e2e/<date>] [--api=http://localhost:3201/apis/v1]
 *
 * Needs Studio running (bun run dev:studio). Writes <out>/<case>.json as each app finishes (so a stopped run loses
 * nothing: a case with a result file is skipped next time), <out>/shots/<case>/*.png and <out>/report.md.
 */
process.env.STUDIO_EVENTS = 'off'; // the rater runs through agent.ts: its usage lines are not this tool's output
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { answerWords, studioPick, type BatchAnswer, type BatchQuestion } from 'studio-shared';
import { def, reply, run, type Agent } from './agent.ts';
import { claudeEnv } from './auth.ts';
import { model } from './models.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const API = flag('api') ?? 'http://localhost:3201/apis/v1';
const OUT = flag('out') ?? path.join(ROOT, 'studio-data', 'e2e', new Date().toISOString().slice(0, 10));
const ONLY = flag('only')?.split(',');
const JOBS = Number(flag('jobs') ?? 3);
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `design`: the look the client asks for in their own words (voiced in the interview, scored by the rater); `expect`: the kit elements the business should get (fit-check.ts). */
type Case = { id: string; size: 'simple' | 'medium' | 'complex'; persona: string; prompt: string; design?: string; expect?: string[] };

const BUILT_IN: Case[] = [
  { id: 'todo', size: 'simple', persona: 'A busy person who keeps it short, picks options mostly, sometimes types a few casual words with typos.', prompt: 'i want a simple to do app for my daily tasks' },
  { id: 'notes', size: 'simple', persona: 'Uses it alone on their laptop and prefers no login at all. Short answers.', prompt: 'a notes app where i can keep my notes and organise them' },
  { id: 'habits', size: 'simple', persona: 'A student who wants to build good habits; friendly, brief, picks the recommended options often.', prompt: 'habit tracker where I tick off my daily habits and see streaks' },
  { id: 'recipes', size: 'simple', persona: 'A parent who wants the family to share recipes; warm, not technical, sometimes unsure.', prompt: 'A recipe book app for my family so we can all add and find our recipes' },
  { id: 'gym', size: 'medium', persona: 'Owner of a small independent gym; practical, answers briefly, sometimes says "you decide".', prompt: 'an app for my gym — members book classes, trainers see who is coming' },
  { id: 'dental', size: 'medium', persona: 'Practice manager of a two-dentist clinic; careful, mentions patient privacy.', prompt: 'Appointment booking for our dental clinic. Patients book online, reception manages the diary, dentists see their day.' },
  { id: 'restaurant', size: 'medium', persona: 'Restaurant owner; busy, very short answers, one typo-ridden note.', prompt: 'online ordering for my pizza place, pickup and delivery' },
  { id: 'homework', size: 'medium', persona: 'A secondary-school teacher; friendly, not technical.', prompt: 'homework tracker for my class: I set homework, students hand it in, I mark it' },
  { id: 'purchasing', size: 'medium', persona: 'Finance operations lead at a 200-person company; precise.', prompt: 'Purchase requests and approvals. Anyone raises a request with items and amounts; their manager approves; anything over £5,000 also needs finance; finance raises the PO.' },
  { id: 'freelance', size: 'medium', persona: 'A freelance designer; practical, short answers.', prompt: 'time tracking and invoices for my freelance clients, I log in with my email' },
  { id: 'library', size: 'medium', persona: 'A volunteer running a small community library; kind, a little unsure about tech.', prompt: 'a small library system: members borrow books, we track loans and late returns' },
  { id: 'plumbing', size: 'complex', persona: 'Owner of a plumbing company; direct, answers only what is asked.', prompt: `A job management app for my plumbing company in Leeds. 6 plumbers, 2 office staff. Customers phone in; the office creates a job (customer, address, problem, urgency), assigns a plumber and a time slot. Plumbers see their day on their phone, mark arrival, add notes and photos, record parts and hours, and get the customer to sign when done. Jobs go new → assigned → on site → completed → invoiced → paid. Only the office assigns or invoices. Invoices: £65/hour + parts at cost +20%, VAT 20%. Monthly revenue and jobs per plumber. Plumber gets a notification when a job is assigned.` },
  { id: 'property', size: 'complex', persona: 'Property manager for 120 flats; organised, answers fully.', prompt: 'Maintenance portal for our rental flats: tenants report repairs with photos, we assign contractors, contractors update the job, tenants see progress.' },
  { id: 'walkers', size: 'complex', persona: 'Startup founder; enthusiastic, rambles, adds ideas in the note.', prompt: 'A marketplace where dog owners find and book local dog walkers' },
  { id: 'tickets', size: 'complex', persona: 'Organiser of small music events; excited, asks for Google login at some point.', prompt: 'ticketing website for my gigs — fans buy tickets, we scan them at the door' },
  { id: 'legalaid', size: 'complex', persona: 'Coordinator at a legal-aid charity; careful about confidentiality, thorough answers.', prompt: 'An intake and case tool for a small legal-aid clinic: volunteers take enquiries, a solicitor reviews eligibility and opens a case, cases have deadlines and documents, and clients must never see each other’s information.' },
  { id: 'coworking', size: 'complex', persona: 'A technical product owner who already wrote a spec; precise, uses technical words.', prompt: `Booking platform for a coworking space (Hive Works, Manchester). Members sign up themselves and pay monthly; front desk staff are invited by the manager. Desks (code, zone, monitor), meeting rooms (name, capacity, hourly price), bookings (requested → confirmed → checked in → completed; cancel up to 2h before; no-show after 15 min). A member holds at most 2 future room bookings; rooms can't be double-booked. Monthly invoices. Members get an email when a booking is confirmed. Manager sees occupancy and revenue. GBP.` },
  { id: 'tailor', size: 'complex', persona: 'Not a native English speaker; writes with typos, answers in fragments.', prompt: 'i need app for my tailor shop where custmers give measurment and order dress and i track whch order is ready and payments also' },
  { id: 'carhire', size: 'complex', persona: 'Operations manager of a small car rental company; direct and practical.', prompt: 'car rental management: our fleet, customer bookings, pick-up and return checks with damage photos, and pricing per day' },
  { id: 'hr', size: 'complex', persona: 'HR manager of a 60-person company; careful, explains a little.', prompt: 'HR tool for leave requests and expense claims with manager approval and a yearly leave allowance' },
];
/** `--cases=<file.json>`: a campaign's own cases (an array of Case) instead of the built-in ones. */
const CASES: Case[] = flag('cases') ? JSON.parse(readFileSync(path.resolve(flag('cases')!), 'utf8')) : BUILT_IN;

/* ---------- the Studio API ---------- */

let cookie = '';
async function signIn() {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.STUDIO_BENCH_EMAIL ?? 'admin@studio.dev', password: process.env.STUDIO_BENCH_PASSWORD ?? 'admin123' }) });
  if (!r.ok) throw new Error(`sign-in failed: ${r.status}`);
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
async function api<T = any>(p: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const method = init.method ?? 'GET';
  // a read that meets a busy server (a 5xx, a dropped connection) is asked again: it changes nothing. A write is
  // never repeated, so nothing is approved or created twice
  for (let attempt = 0; ; attempt++) {
    const again = method === 'GET' && attempt < 3;
    let r: Response;
    try {
      r = await fetch(`${API}${p}`, { method, headers: { 'content-type': 'application/json', cookie }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch (e) {
      if (again) { await sleep(3000 * (attempt + 1)); continue; }
      throw e;
    }
    if (r.status === 401 && retry) { await signIn(); return api(p, init, false); }
    const t = await r.text();
    if (r.status >= 500 && again) { await sleep(3000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${t.slice(0, 300)}`);
    return (t ? JSON.parse(t) : null) as T;
  }
}
async function until(jobId: string, label: string) {
  const t0 = Date.now();
  for (;;) {
    const j = await api(`/studio/jobs/${jobId}`);
    if (!['QUEUED', 'RUNNING'].includes(j.status)) return { ...j, seconds: Math.round((Date.now() - t0) / 1000) };
    if (Date.now() - t0 > 60 * 60_000) throw new Error(`${label} still running after an hour`);
    await sleep(5000);
  }
}
/** Did a job stop because the network dropped (the model or the package registry out of reach)? */
function networkStopped(jobId: string, error: string | null | undefined): boolean {
  const dir = path.join(ROOT, 'studio-data', 'jobs', jobId);
  const logs = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.log')).map((f) => readFileSync(path.join(dir, f), 'utf8').slice(-200_000)).join('\n') : '';
  return /ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|Can't reach the API server|socket hang up/i.test(`${error ?? ''}\n${logs}`) || /Cannot find module '[^']+'/.test(error ?? '');
}

/** Waits until the model API and the package registry answer again (a dropped connection comes back). */
async function networkBack() {
  for (let i = 0; i < 120; i++) {
    const ok = await Promise.all(['https://api.anthropic.com/', 'https://registry.npmjs.org/'].map((u) => fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false)));
    if (ok.every(Boolean)) return;
    if (i % 6 === 0) log('  waiting for the network to come back…');
    await sleep(10_000);
  }
}

/** A job that stopped on a dropped connection runs again (a build continues from what it wrote), at most twice. */
async function settle(jobId: string, label: string, slug: string): Promise<any> {
  let job = await until(jobId, label);
  for (let attempt = 0; attempt < 2 && job.status === 'FAILED' && networkStopped(job.id, job.error); attempt++) {
    log(`  ${slug}: ${label} stopped on a dropped connection — running it again`);
    await networkBack();
    const again = label === 'build'
      ? await api(`/studio/jobs/${job.id}/continue`, { method: 'POST' }).catch(() => api(`/studio/jobs/${job.id}/retry`, { method: 'POST' }))
      : await api(`/studio/jobs/${job.id}/retry`, { method: 'POST' });
    job = { ...(await until(again.id, label)), retried: attempt + 1 };
  }
  return job;
}

async function eventsOf(jobId: string): Promise<any[]> {
  const r = await fetch(`${API}/studio/jobs/${jobId}/events`, { headers: { cookie } });
  const text = await r.text();
  return text.split('\n\n').map((f) => f.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('')).filter(Boolean).map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
}

/* ---------- the simulated client ---------- */

/** A question of the round as the simulated client reads it: its words, how it is answered, the answers to pick from (or a number's range), and the consultant's own pick. */
const asked = (q: BatchQuestion) => ({
  id: q.id, question: q.question, kind: q.control.kind,
  ...(q.control.kind === 'number' ? { range: `${q.control.min} to ${q.control.max} ${q.control.unit}, in steps of ${q.control.step}` } : { answers: q.suggestions.map((s) => s.label) }),
  consultantsPick: studioPick(q),
});

async function answer(c: Case, history: string, questions: BatchQuestion[]): Promise<{ answers: BatchAnswer[]; note: string }> {
  const system = `You play a client being interviewed by a software consultant about an app they want. Persona: ${c.persona}
Your original request was: "${c.prompt}"${c.design ? `\nYou care how it looks: "${c.design}". Say so whenever a question touches the look, the feel or the style, in your own words (a note is fine if no question asks).` : ''}
Answer the form like that real person would: mostly pick answers (by their exact label; several only where the kind is "multi"), give a number where the kind is "number", sometimes type your own words instead ("other"), occasionally leave a question out of your answers when you don't care (the consultant keeps their pick), stay consistent with what you said before. Keep typed answers short and natural for the persona (typos are fine if the persona has them). Return ONLY JSON: {"answers":[{"id":"<question id>","selected":["<exact answer label>"],"value":<a number, only for a number question>,"other":"<free text or empty>"}],"note":"<optional extra remark or empty>"}`;
  const prompt = `${history}\n\nThe consultant now asks:\n${JSON.stringify(questions.map(asked))}`;
  let text = '';
  for await (const m of query({ prompt, options: { model: model('PLAN'), systemPrompt: system, tools: [], settingSources: [], maxTurns: 1, env: claudeEnv() } })) {
    if (m.type === 'result' && m.subtype === 'success') text = (m as { result?: string }).result ?? '';
  }
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { answers?: Partial<BatchAnswer>[]; note?: string };
    const answers = (j.answers ?? []).flatMap((a) => (typeof a.id === 'string' ? [{ id: a.id, selected: Array.isArray(a.selected) ? a.selected : [], ...(typeof a.value === 'number' ? { value: a.value } : {}), other: a.other ?? '' }] : []));
    return { answers, note: j.note ?? '' };
  } catch {
    return { answers: [], note: '' };
  }
}

/* ---------- one app ---------- */

/** A round an app interview asks (at most two; none when the prompt says everything): Studio's read-back, its questions, the client's answers and note. */
type Round = { recap: string; questions: BatchQuestion[]; answers: BatchAnswer[]; note: string };

async function interview(c: Case, slug: string): Promise<{ rounds: Round[]; done: { summary: string; decided: string[] } | null; seconds: number }> {
  const t0 = Date.now();
  const rounds: Round[] = [];
  let history = '';
  let retried = false;
  for (let i = 0; i < 400; i++) {
    const p = await api(`/studio/projects/${slug}`);
    if (p.thinking) { await sleep(3000); continue; }
    if (p.interview === 'done') {
      const msgs = await api<any[]>(`/studio/projects/${slug}/messages`);
      const done = [...msgs].reverse().find((m) => m.form?.kind === 'done')?.form ?? null;
      return { rounds, done, seconds: Math.round((Date.now() - t0) / 1000) };
    }
    if (p.interview === 'stalled' || p.interview === 'legacy') {
      if (retried) throw new Error(`interview stalled: ${p.interviewError ?? '?'}`);
      retried = true;
      await api(`/studio/projects/${slug}/interview/retry`, { method: 'POST' });
      continue;
    }
    if (p.interview === 'asking') {
      const msgs = await api<any[]>(`/studio/projects/${slug}/messages`);
      const form = [...msgs].reverse().find((m) => m.form?.kind === 'questions');
      const questions = form.form.questions as BatchQuestion[];
      const got = await answer(c, history, questions);
      log(`  ${c.id}: round ${rounds.length + 1} — ${questions.length} question(s): ${questions.map((q) => q.header).join(', ')}`);
      rounds.push({ recap: form.form.recap ?? '', questions, answers: got.answers, note: got.note });
      history += `\n\nRound ${rounds.length}: ${questions.map((q) => `${q.question} → ${JSON.stringify(got.answers.find((a) => a.id === q.id) ?? {})}`).join(' | ')}${got.note ? ` | note: ${got.note}` : ''}`;
      await api(`/studio/projects/${slug}/answers`, { method: 'POST', body: { questionsId: form.id, answers: got.answers, note: got.note } });
      await sleep(2000);
      continue;
    }
    await sleep(3000);
  }
  throw new Error('the interview never finished');
}

/** Screenshots of every page as each role, desktop and phone (app-quality.ts --shots), on the running preview. */
function shoot(slug: string, web: number, apiPort: number, dir: string): Promise<string> {
  mkdirSync(dir, { recursive: true });
  return new Promise((resolve) => {
    let out = '';
    const child = spawn('bun', [path.join(ROOT, 'studio/builder/src/app-quality.ts'), '--app', slug, '--web', String(web), '--api', String(apiPort), '--shots', dir], { cwd: ROOT, env: process.env });
    child.stdout.on('data', (d) => { out += String(d); });
    child.stderr.on('data', (d) => { out += String(d); });
    const timer = setTimeout(() => child.kill('SIGTERM'), 8 * 60_000);
    child.on('close', () => { clearTimeout(timer); resolve(out.slice(-3000)); });
  });
}

const RateSchema = {
  asks: z.array(z.object({
    ask: z.string().describe('one thing the person asked for or chose, in plain words'),
    from: z.enum(['prompt', 'answer', 'implied']),
    status: z.enum(['delivered', 'partial', 'missing']),
    evidence: z.string().describe('where it is (or is not) in the delivered app: a table, a workflow, a page, a screenshot'),
    score: z.number().min(0).max(10),
  })),
  interview: z.object({ score: z.number().min(0).max(10), notes: z.string() }),
  build: z.object({ score: z.number().min(0).max(10), notes: z.string() }),
  overall: z.number().min(0).max(10),
  strengths: z.array(z.string()),
  problems: z.array(z.string()),
};
type Rating = { asks: { ask: string; from: string; status: string; evidence: string; score: number }[]; interview: { score: number; notes: string }; build: { score: number; notes: string }; overall: number; strengths: string[]; problems: string[] };

async function rate(c: Case, evidence: string, shots: string[]): Promise<Rating | null> {
  let got: Rating | null = null;
  const rateTool = tool('rate', 'Record your rating of this app (call once).', RateSchema, async (r) => { got = r as Rating; return reply('ok — recorded; stop here.'); });
  const agent: Agent = {
    name: 'rater',
    model: model('JUDGE'),
    system: `You are a strict, fair reviewer of apps built by an AI app builder (Studio) from a client's request. You compare what the client asked for — their first message and every answer they gave in the interview — with what was actually delivered: the data model, the workflows, the pages for each role, the sign-in set-up, the checks that ran on the running app, and screenshots of its pages. List every distinct thing they asked for or chose (also what any professional would assume they need, marked "implied"), say for each whether it was delivered, partly delivered or missing, with concrete evidence from the delivered app, and score it 0–10. Score the interview (did it ask what mattered, without boilerplate, and record the answers faithfully) and the build (does the app work and look professional, are the checks clean). Be specific and honest: missing is missing. Then call the rate tool once.`,
    tools: [def(rateTool)],
    maxTurns: 6,
    endAfter: (name) => name === 'rate',
    images: shots.map((f) => ({ mediaType: 'image/png' as const, data: readFileSync(f).toString('base64') })),
  };
  for (let attempt = 0; attempt < 3 && !got; attempt++) {
    try {
      await run(agent, `${evidence}\n\nRate this app now with the rate tool.`, `rate-${c.id}-${attempt}`);
    } catch (e) {
      log(`  ${c.id}: rater failed — ${(e as Error).message.slice(0, 160)}`);
      await networkBack();
      agent.session = undefined;
    }
  }
  return got;
}

const short = (v: unknown, n = 4000) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)}…` : s; };

/** Free space on the disk the apps are built on, in GB. */
const freeGb = () => { const f = statfsSync(ROOT); return (f.bavail * f.bsize) / 1e9; };

async function one(c: Case) {
  // a full disk takes the database down with it: wait for room rather than start an app
  for (let i = 0; freeGb() < 15; i++) {
    if (i % 12 === 0) log(`  only ${freeGb().toFixed(1)} GB free — waiting before ${c.id}`);
    await sleep(10_000);
  }
  const file = path.join(OUT, `${c.id}.json`);
  if (existsSync(file)) { log(`${c.id}: done before — skipped`); return JSON.parse(readFileSync(file, 'utf8')); }
  const t0 = Date.now();
  const result: Record<string, any> = { id: c.id, size: c.size, prompt: c.prompt, persona: c.persona };
  const save = () => writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  try {
    const p = await api('/studio/projects', { method: 'POST', body: { line: c.design ? `${c.prompt} ${c.design}` : c.prompt, kind: 'APP' } });
    result.slug = p.slug;
    log(`${c.id}: project ${p.slug}`);
    const iv = await interview(c, p.slug);
    result.interview = iv;
    const brief = (await api(`/studio/projects/${p.slug}/brief`)).data;
    result.brief = brief;
    log(`${c.id}: interview done in ${iv.seconds}s, ${iv.rounds.length} round(s), ${iv.rounds.reduce((s, r) => s + r.questions.length, 0)} question(s)`);

    const specJob = await settle((await api(`/studio/projects/${p.slug}/brief/approve`, { method: 'POST' })).job.id, 'spec', c.id);
    result.spec = { status: specJob.status, seconds: specJob.seconds, error: specJob.error ?? null };
    log(`${c.id}: spec ${specJob.status} (${specJob.seconds}s)`);
    if (specJob.status === 'PASSED') {
      // a one-run Approve (the default) starts the Build beside the Spec, linked by `ref`; only the two-step path asks for it
      const companion = (await api<any[]>(`/studio/projects/${p.slug}/jobs`)).find((j) => j.kind === 'BUILD' && j.ref === specJob.id)?.id as string | undefined;
      const buildJob = await settle(companion ?? (await api(`/studio/projects/${p.slug}/spec/approve`, { method: 'POST' })).job.id, 'build', c.id);
      const events = await eventsOf(buildJob.id);
      const doneEv = [...events].reverse().find((e) => e.type === 'done');
      const quality = events.filter((e) => e.type === 'note' && /^Quality:/.test(e.text ?? '')).map((e) => e.text).pop() ?? null;
      result.build = { status: buildJob.status, seconds: buildJob.seconds, retried: buildJob.retried ?? 0, error: buildJob.error ?? null, gaps: doneEv?.gaps ?? [], summary: doneEv?.summary ?? null, quality };
      log(`${c.id}: build ${buildJob.status} (${buildJob.seconds}s)`);
      if (buildJob.status === 'PASSED') {
        // the checks of every page as every role
        for (let i = 0; i < 120; i++) {
          const qa = await api(`/studio/jobs/${buildJob.id}/qa`);
          result.qa = qa;
          if (qa.status !== 'running' && !(qa.status === 'none' && i < 15)) break;
          await sleep(5000);
        }
        // screenshots, on the running preview
        const manifest = JSON.parse(readFileSync(path.join(ROOT, 'specs', p.slug, `${p.slug}.manifest.json`), 'utf8'));
        await api(`/studio/projects/${p.slug}/preview/wake`, { method: 'POST' }).catch(() => undefined);
        await sleep(8000);
        const shotsDir = path.join(OUT, 'shots', c.id);
        result.shotsLog = await shoot(p.slug, manifest.app.dev.webPort, manifest.app.dev.apiPort, shotsDir);
      }
    }
    // what was delivered
    const specDir = path.join(ROOT, 'specs', p.slug);
    const m = existsSync(path.join(specDir, `${p.slug}.manifest.json`)) ? JSON.parse(readFileSync(path.join(specDir, `${p.slug}.manifest.json`), 'utf8')) : null;
    const wfDir = path.join(specDir, 'workflows');
    const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(wfDir, f), 'utf8'))) : [];
    const proof = existsSync(path.join(specDir, 'proof.json')) ? JSON.parse(readFileSync(path.join(specDir, 'proof.json'), 'utf8')) : null;
    const users = existsSync(path.join(specDir, 'seed', 'users.json')) ? JSON.parse(readFileSync(path.join(specDir, 'seed', 'users.json'), 'utf8')).users : [];
    result.delivered = m ? {
      roles: (m.backend?.roles ?? []).map((r: any) => r.name),
      signIn: m.frontend?.auth?.auto ? `none (opens as ${m.frontend.auth.auto})` : m.backend?.auth ? `accounts: ${JSON.stringify(m.backend.auth)}` : 'accounts (plain sign-in)',
      registration: workflows.filter((w: any) => w.kind === 'registration').map((w: any) => `${w.role} signs up`),
      entities: (m.backend?.entities ?? []).map((e: any) => `${e.model}(${Object.keys(e.fields ?? {}).join(', ')})`),
      workflows: workflows.filter((w: any) => w.kind === 'stateMachine').map((w: any) => `${w.subject}: ${(w.states ?? []).join('→')} [${(w.transitions ?? []).map((t: any) => `${t.action} by ${t.roles}`).join('; ')}]`),
      procedures: workflows.flatMap((w: any) => (w.procedures ?? []).map((pr: any) => `${pr.name} by ${pr.roles}`)),
      notifies: /"notify"\s*:\s*\{/.test(JSON.stringify(workflows)) || /"notify"\s*:\s*\{/.test(JSON.stringify(m.backend?.entities ?? [])),
      chat: !!m.backend?.chat,
      pages: (m.frontend?.pages ?? []).map((pg: any) => `${pg.id} ${pg.path}${pg.roles ? ` [${pg.roles}]` : ''} — ${pg.title}`),
      landing: m.frontend?.auth?.landing ?? null,
      demoPeople: users.map((u: any) => `${u.role}: ${u.firstName} ${u.lastName}`),
      gaps: proof?.gaps ?? [],
    } : null;
    save();

    // the rating
    const shotsDir = path.join(OUT, 'shots', c.id);
    const shots = existsSync(shotsDir) ? readdirSync(shotsDir).filter((f) => f.endsWith('-desktop.png')).slice(0, 5).map((f) => path.join(shotsDir, f)) : [];
    const qaIssues = (result.qa?.issues ?? []) as { level: string; who: string; page: string; what: string }[];
    const evidence = [
      `# Client request\n${c.prompt}`,
      `# Interview\n${iv.rounds.map((r, i) => `Round ${i + 1} — Studio's read-back: ${r.recap}\n${r.questions.map((q) => { const a = answerWords(q, r.answers.find((x) => x.id === q.id)); return `- ${q.question} (${q.control.kind === 'number' ? `a number, ${q.control.min} to ${q.control.max} ${q.control.unit}` : `answers: ${q.suggestions.map((s) => s.label).join(' | ')}`}; Studio's pick: ${studioPick(q)})\n  answer: ${a.studio ? `(blank — Studio keeps its pick: ${a.words})` : a.words}`; }).join('\n')}${r.note ? `\n- extra note: "${r.note}"` : ''}`).join('\n\n') || '(no questions were asked)'}\nStudio's summary: ${iv.done?.summary ?? '?'}\nDecided for the client: ${(iv.done?.decided ?? []).join(' · ')}`,
      `# Brief (what Studio understood)\n${short({ app: brief.app, access: brief.access, roles: brief.roles.map((r: any) => `${r.label}: ${r.description}`), records: brief.records.map((r: any) => `${r.label}: ${r.fields.map((f: any) => f.label).join(', ')}`), lifecycles: brief.lifecycles.map((l: any) => `${l.record}: ${l.states.map((s: any) => s.label).join('→')}`), rules: brief.rules.map((r: any) => r.text), notifications: brief.notifications, reports: brief.reports, notNeeded: brief.notNeeded }, 6000)}`,
      `# Delivered\nSpec: ${result.spec?.status}${result.spec?.error ? ` (${result.spec.error})` : ''} · Build: ${result.build?.status ?? 'not run'}${result.build?.error ? ` (${result.build.error})` : ''}\nQuality note: ${result.build?.quality ?? '-'}\n${short(result.delivered, 9000)}`,
      `# Checks on the running app (every page, every role, desktop/phone/dark)\n${result.qa ? `${result.qa.visits ?? '?'} page visits, ${qaIssues.filter((x) => x.level === 'error').length} errors, ${qaIssues.filter((x) => x.level !== 'error').length} warnings\n${qaIssues.slice(0, 25).map((x) => `- [${x.level}] ${x.who} ${x.page}: ${x.what}`).join('\n')}` : 'not run'}\nNot built / gaps reported by Studio: ${short(result.build?.gaps ?? [], 1500)}`,
      shots.length ? `# Screenshots attached: ${shots.map((f) => path.basename(f)).join(', ')}` : '# No screenshots (the app did not build or could not be opened)',
    ].join('\n\n');
    result.rating = await rate(c, evidence, shots);
    result.minutes = Math.round((Date.now() - t0) / 6000) / 10;
    result.usd = (await api(`/studio/projects/${p.slug}/usage`).catch(() => null))?.total?.costUsd ?? null;
    save();
    log(`${c.id}: rated ${result.rating?.overall ?? '?'} /10 in ${result.minutes} min`);
    // tidy: the preview stops, the project is archived (its spec and app stay on disk)
    await api(`/studio/admin/containers/${p.slug}/stop`, { method: 'POST' }).catch(() => undefined);
    await api(`/studio/projects/${p.slug}`, { method: 'PATCH', body: { archived: true } }).catch(() => undefined);
    // its Next.js build cache (1–2 GB, made again if the app runs) goes: twenty of them fill a disk
    rmSync(path.join(ROOT, 'gen-projects', p.slug, 'web', '.next'), { recursive: true, force: true });
  } catch (e) {
    result.error = (e as Error).message;
    result.minutes = Math.round((Date.now() - t0) / 6000) / 10;
    save();
    log(`${c.id}: FAILED — ${result.error}`);
  }
  return result;
}

/* ---------- the report ---------- */

function report(results: any[]) {
  const by = new Map(results.map((r) => [r.id, r]));
  const rows = CASES.filter((c) => by.has(c.id)).map((c) => by.get(c.id));
  const n = (v: unknown) => (typeof v === 'number' ? v.toFixed(1) : '–');
  const lines = [
    `# Studio end to end — ${rows.length} apps`,
    '',
    '| # | App | Size | Rounds · questions | Spec | Build | QA errors | Asked → delivered | Interview | Build | Overall | Minutes | Cost |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r, i) => {
      const asks = r.rating?.asks ?? [];
      const got = asks.filter((a: any) => a.status === 'delivered').length;
      const part = asks.filter((a: any) => a.status === 'partial').length;
      const qs = (r.interview?.rounds ?? []).map((x: any) => x.questions.length);
      return `| ${i + 1} | ${r.id} (${r.slug ?? '–'}) | ${r.size} | ${qs.length} · ${qs.join('+') || 0} | ${r.spec?.status ?? '–'} | ${r.build?.status ?? '–'} | ${(r.qa?.issues ?? []).filter((x: any) => x.level === 'error').length} | ${got}/${asks.length} full, ${part} partial | ${n(r.rating?.interview?.score)} | ${n(r.rating?.build?.score)} | **${n(r.rating?.overall)}** | ${r.minutes ?? '–'} | ${r.usd != null ? `$${Number(r.usd).toFixed(2)}` : '–'} |`;
    }),
    '',
    ...rows.flatMap((r) => [
      `## ${r.id} — ${n(r.rating?.overall)}/10`,
      `> ${String(r.prompt).replace(/\n/g, '\n> ')}`,
      r.error ? `**Stopped:** ${r.error}` : '',
      `**Interview:** ${(r.interview?.rounds ?? []).map((x: any, i: number) => `round ${i + 1}: ${x.questions.map((q: any) => q.header).join(', ')}`).join(' · ') || 'no questions'}${r.interview?.done?.summary ? ` — ${r.interview.done.summary}` : ''}`,
      `**Delivered:** roles ${(r.delivered?.roles ?? []).join(', ') || '–'} · sign-in ${r.delivered?.signIn ?? '–'} · ${(r.delivered?.entities ?? []).length} tables · ${(r.delivered?.workflows ?? []).length} workflows · ${(r.delivered?.pages ?? []).length} pages`,
      '',
      '| Asked | From | Delivered | Score | Evidence |',
      '|---|---|---|---|---|',
      ...(r.rating?.asks ?? []).map((a: any) => `| ${a.ask} | ${a.from} | ${a.status} | ${a.score} | ${String(a.evidence).replace(/\|/g, '/').slice(0, 220)} |`),
      '',
      r.rating ? `**Interview ${r.rating.interview.score}/10:** ${r.rating.interview.notes}\n\n**Build ${r.rating.build.score}/10:** ${r.rating.build.notes}` : '',
      r.rating?.strengths?.length ? `**Strengths:** ${r.rating.strengths.join(' · ')}` : '',
      r.rating?.problems?.length ? `**Problems:** ${r.rating.problems.join(' · ')}` : '',
      '',
    ].filter((x) => x !== '')),
  ];
  writeFileSync(path.join(OUT, 'report.md'), `${lines.join('\n')}\n`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  await signIn();
  const settings = await api('/studio/admin/settings');
  const was = settings.concurrency ?? 1;
  if (was < JOBS) await api('/studio/admin/settings', { method: 'PATCH', body: { concurrency: Math.min(4, JOBS) } });
  log(`Studio concurrency ${was} → ${Math.min(4, Math.max(was, JOBS))}; ${JOBS} apps at a time; out: ${OUT}`);
  const cases = CASES.filter((c) => !ONLY || ONLY.includes(c.id));
  const results: any[] = [];
  let next = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(JOBS, cases.length) }, async () => {
      while (next < cases.length) {
        const c = cases[next++];
        results.push(await one(c));
        report(results);
      }
    }));
  } finally {
    if (was < JOBS) await api('/studio/admin/settings', { method: 'PATCH', body: { concurrency: was } }).catch(() => undefined);
  }
  report(results);
  const scored = results.filter((r) => typeof r.rating?.overall === 'number');
  log(`done: ${results.length} apps, ${scored.length} rated, average ${(scored.reduce((s, r) => s + r.rating.overall, 0) / Math.max(1, scored.length)).toFixed(1)}/10 — ${path.join(OUT, 'report.md')}`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
