/**
 * The interview bench: the real App Interviewer (interviewer.ts) on many descriptions, each answered round by round by
 * a simulated client with a persona (terse, rambling, technical, unsure…), to judge the interviewer as a person would.
 *
 *   bun studio/builder/src/interview-bench.ts --out <dir> [--only=a,b] [--jobs=4]
 *
 * Writes <dir>/<case>.md (the read-backs, every question with its options, the answers, the brief it ended with) and
 * <dir>/scorecard.json + a summary on stdout: rounds and questions per case, and the checks a professional interview
 * passes (sign-in decided, no admin out of habit, no boilerplate questions, no repeats, a buildable brief).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '@anthropic-ai/claude-agent-sdk';
import {
  APPROVE_AT, applyPatch, briefSchema, coverage, emptyBrief, isBlocked, lint, type Brief, type InterviewAnswer, type InterviewQuestion,
} from 'studio-shared';
import { claudeEnv } from './auth.ts';
import { model } from './models.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(HERE, 'interviewer.ts');
const ROOT = path.resolve(HERE, '..', '..', '..');

type Case = { id: string; persona: string; prompt: string; vague: boolean; expect?: { signIn?: 'none' | 'accounts' } };

const CASES: Case[] = [
  { id: 'todo', vague: true, persona: 'A busy person, short answers, picks options mostly, sometimes types a few casual words with typos.', prompt: 'I wanted to create a simple to do applicaiton in which i can keep my notes, manage them etc' },
  { id: 'gym', vague: true, persona: 'Owner of a small independent gym, practical, answers briefly, sometimes says "you decide".', prompt: 'an app for my gym' },
  { id: 'clinic', vague: true, persona: 'Practice manager of a 3-physio clinic, careful, explains a little.', prompt: 'Booking system for our physiotherapy clinic' },
  { id: 'walkers', vague: true, persona: 'Founder of a startup, enthusiastic, rambles, adds ideas in the note.', prompt: 'A marketplace where dog owners find and book local dog walkers' },
  { id: 'purchasing', vague: false, persona: 'Finance operations lead at a 200-person company, precise, technical-ish.', prompt: 'Purchase requests and approvals for our company. Anyone can raise a request with items and amounts; their manager approves, anything over £5,000 also needs finance. Finance then raises the PO.' },
  { id: 'homework', vague: true, persona: 'A secondary-school teacher, friendly, not technical, sometimes unsure.', prompt: 'homework tracker for my school' },
  { id: 'plumbing', vague: false, persona: 'Owner of a plumbing company, direct, answers only what is asked.', prompt: `A job management app for my plumbing company, FlowRight Plumbing in Leeds. We have 6 plumbers and 2 office staff.
Customers phone or email us; the office staff create a job with the customer's name, address, phone, the problem and how urgent it is (emergency, same day, routine).
The office assigns each job to a plumber and books a time slot. Plumbers see their jobs for the day on their phone, with the address and a map, mark when they arrive, add notes and photos of the work, record parts used and hours worked, and get the customer to sign on the phone when it's done.
A job goes: new → assigned → on site → completed → invoiced → paid. Only the office can assign or invoice. A plumber can't close a job without a customer signature.
Invoices: hours at £65/hour plus parts at cost plus 20%, VAT 20%. The office wants unassigned jobs and today's board at a glance, and monthly revenue and jobs per plumber. When a job is assigned the plumber should get a notification. No public website.` },
  { id: 'finance', vague: true, persona: 'A young professional, casual, mobile-first, short answers.', prompt: 'personal budget tracker' },
  { id: 'tickets', vague: true, persona: 'Organiser of small music events, excited, mentions extra wishes, sometimes asks for Google login.', prompt: 'ticketing website for my gigs' },
  { id: 'legalaid', vague: false, persona: 'Coordinator at a legal-aid charity, careful about confidentiality, thorough answers.', prompt: 'An intake and case tool for a small legal-aid clinic: volunteers take enquiries, a solicitor reviews eligibility and opens a case, cases have deadlines and documents, and clients must never see each other’s information.' },
  { id: 'restaurant', vague: true, persona: 'Restaurant owner, busy, very short answers, one typo-ridden note.', prompt: 'online ordering for my restaurant' },
  { id: 'property', vague: false, persona: 'Property manager for 120 flats, organised, answers fully.', prompt: 'Maintenance portal for our rental flats: tenants report repairs with photos, we assign contractors, contractors update the job, tenants see progress.' },
  { id: 'spec', vague: false, persona: 'A technical product owner who already wrote a spec; answers precisely using technical words.', prompt: `Studio booking platform for a coworking space (Hive Works, Manchester).
Roles: Member (signs up themselves, pays monthly), Front desk (staff, invited by the manager), Manager (one account, manages staff accounts).
Entities: Desk (code, zone, monitor yes/no), Meeting room (name, capacity, hourly price), Booking (member, resource, start, end, status), Membership plan (name, monthly price, included room hours), Invoice (member, month, lines, total, status).
Booking flow: requested → confirmed → checked in → completed; cancelled allowed until 2 hours before; no-shows after 15 minutes are marked no-show.
Rules: a member can't hold more than 2 future room bookings; rooms can't be double-booked; included room hours are used before paid hours.
Members get an email when a booking is confirmed or cancelled. Manager sees monthly occupancy and revenue. Members can book on a public page after signing in. GBP, Europe/London.` },
  { id: 'notes', vague: true, expect: { signIn: 'none' }, persona: 'Uses it alone on their own laptop; when asked how to get in, prefers no login at all — just open it. Short answers.', prompt: 'a notes app where i can keep my notes and organise them' },
  { id: 'nologin', vague: true, expect: { signIn: 'none' }, persona: 'Private person, wants it simple, answers briefly.', prompt: 'a private journal app for me only, no login please, it stays on my laptop' },
  { id: 'emaillogin', vague: true, expect: { signIn: 'accounts' }, persona: 'Freelancer, practical, short answers.', prompt: 'a time tracker for my freelance projects, I log in with my email and password' },
  { id: 'messy', vague: true, persona: 'Not a native English speaker, writes with typos and mixes ideas, answers in fragments.', prompt: 'i need app for my tailor shop where custmers give measurment and order dress and i track whch order is ready and payments also' },
];

const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const OUT = flag('out') ?? path.join(process.cwd(), 'interview-bench');
const ONLY = flag('only')?.split(',');
const JOBS = Number(flag('jobs') ?? 4);

type Round = { batch: number; recap: string; questions: InterviewQuestion[]; answers: InterviewAnswer[]; note: string };
type Run = { said: string; noted: string[]; asked?: { recap: string; questions: InterviewQuestion[] }; finished?: { summary: string; decided: string[] }; refused: string[]; error?: string; seconds: number; cost: number };

/** One run of the real interviewer: what it said, noted, asked or decided, and its brief changes applied. */
function runOnce(input: unknown, file: string, onPatch: (p: { path: string; value: unknown }) => void): Promise<Run> {
  writeFileSync(file, JSON.stringify(input));
  const started = Date.now();
  return new Promise((resolve) => {
    const r: Run = { said: '', noted: [], refused: [], seconds: 0, cost: 0 };
    const child = spawn('bun', [RUNNER, '--input', file], { cwd: ROOT, env: { ...process.env, ...claudeEnv() } });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += String(d);
      let i: number;
      while ((i = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { continue; }
        if (e.type === 'say') r.said += String(e.text);
        else if (e.type === 'noted') r.noted.push(String(e.text));
        else if (e.type === 'brief.patch') onPatch({ path: String(e.path), value: e.value });
        else if (e.type === 'questions') r.asked = { recap: String(e.recap ?? ''), questions: e.questions as InterviewQuestion[] };
        else if (e.type === 'finish') r.finished = { summary: String(e.summary), decided: e.decided as string[] };
        else if (e.type === 'error') r.error = String(e.message);
        else if (e.type === 'usage' && Array.isArray(e.spend)) r.cost += (e.spend as { costUsd?: number }[]).reduce((s, x) => s + (x.costUsd ?? 0), 0);
      }
    });
    child.stderr.on('data', (d) => { for (const l of String(d).split('\n')) if (/^refused /.test(l)) r.refused.push(l.slice(0, 220)); });
    child.on('close', () => { r.seconds = Math.round((Date.now() - started) / 1000); resolve(r); });
  });
}

/** The simulated client: answers a round in character, with realistic gaps, vagueness and asides. */
async function answer(c: Case, history: string, questions: InterviewQuestion[]): Promise<{ answers: InterviewAnswer[]; note: string }> {
  const system = `You play a client being interviewed by a software consultant about an app they want. Persona: ${c.persona}
Your original request was: "${c.prompt}"
Answer the form like that real person would: mostly pick options (by their exact label), sometimes type your own words instead ("other"), occasionally leave one blank (empty selected and other) when you don't care, sometimes say "you decide", stay consistent with what you said before. Keep typed answers short and natural for the persona (typos are fine if the persona has them). Return ONLY JSON: {"answers":[{"id":"<question id>","selected":["<exact option label>"],"other":"<free text or empty>"}],"note":"<optional extra remark or empty>"}`;
  const prompt = `${history}\n\nThe consultant now asks:\n${JSON.stringify(questions.map((q) => ({ id: q.id, question: q.question, multiSelect: q.multiSelect, options: q.options.map((o) => o.label) })))}`;
  let text = '';
  for await (const m of query({ prompt, options: { model: model('PLAN'), systemPrompt: system, tools: [], settingSources: [], maxTurns: 1, env: claudeEnv() } })) {
    if (m.type === 'result' && m.subtype === 'success') text = (m as { result?: string }).result ?? '';
  }
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { answers?: InterviewAnswer[]; note?: string };
    return { answers: (j.answers ?? []).map((a) => ({ id: a.id, selected: a.selected ?? [], other: a.other ?? '' })), note: j.note ?? '' };
  } catch {
    return { answers: [], note: '' };
  }
}

const SIGN_IN = /\b(sign[- ]?(in|up)|log ?in|accounts?|invite[ds]?|who (uses|else|will use)|just (you|me)|only you|access|join|get onto|get in|register)\b/i;
const SAYS_SIGN_IN = /\b(sign[- ]?(in|up|on)|log[- ]?in|login|logs? in|account|password|invite[sd]?|register|no (login|sign[- ]?in))\b/i;
const BOILER = /\b(notification|alert)s?\b.*\?|do you (want|need) (reports|notifications)|how should it (look|feel)|demo data|anything else|should there be an admin|look and feel/i;

async function interview(c: Case) {
  const dir = path.join(OUT, 'runs');
  mkdirSync(dir, { recursive: true });
  let brief: Brief = emptyBrief();
  brief.app.name = c.id;
  brief.app.slug = c.id;
  brief.app.oneLiner = c.prompt.slice(0, 300);
  const rounds: Round[] = [];
  const runs: Run[] = [];
  let history = '';
  for (let n = 0; n < 7; n++) {
    const input = { mode: rounds.length ? 'answers' : 'open', brief, version: 1, opening: c.prompt, batches: rounds.map((r) => ({ batch: r.batch, questions: r.questions, answers: r.answers, note: r.note })) };
    const r = await runOnce(input, path.join(dir, `${c.id}-${n}.json`), (p) => { try { brief = applyPatch(brief, p); } catch { /* refused in the runner too */ } });
    runs.push(r);
    if (r.finished || r.error) break;
    if (!r.asked) { if (runs.filter((x) => !x.asked && !x.finished).length >= 2) break; continue; }
    const got = await answer(c, history, r.asked.questions);
    rounds.push({ batch: rounds.length + 1, recap: r.asked.recap || r.said, questions: r.asked.questions, answers: got.answers, note: got.note });
    history += `\n\nRound ${rounds.length}: ${r.asked.questions.map((q) => `${q.question} → ${JSON.stringify(got.answers.find((a) => a.id === q.id) ?? {})}`).join(' | ')}${got.note ? ` | note: ${got.note}` : ''}`;
  }
  brief = briefSchema.parse(brief);
  const cov = coverage(brief);
  const items = lint(brief);
  const finished = runs.find((r) => r.finished)?.finished;
  const qs = rounds.flatMap((r) => r.questions);
  const checks = {
    finished: !!finished,
    buildable: cov.total >= APPROVE_AT && !isBlocked(items),
    signInDecided: brief.roles.length > 0 && brief.roles.every((r) => brief.access.signUp.some((s) => s.role === r.key)),
    // asked whenever the description doesn't say how people get in; honoured when it does
    signInAsked: !c.vague || SAYS_SIGN_IN.test(c.prompt) || (rounds[0]?.questions ?? []).some((q) => SIGN_IN.test(`${q.header} ${q.question}`)),
    signInAsExpected: !c.expect?.signIn || brief.access.signIn === c.expect.signIn,
    askedWhenVague: !c.vague || rounds.length > 0,
    // an administrator only when the client described one or chose one when asked
    noAdminByHabit: /admin/i.test(c.prompt) || !brief.roles.some((r) => /^admin/i.test(r.key)) || rounds.some((r) => r.answers.some((a) => {
      const q = r.questions.find((x) => x.id === a.id);
      const chosen = q?.options.filter((o) => a.selected.includes(o.label)).map((o) => `${o.label} ${o.description}`) ?? [];
      return /admin/i.test([...chosen, a.other].join(' '));
    })),
    noBoilerplate: !qs.some((q) => BOILER.test(q.question)),
    noSocialOffered: !qs.some((q) => q.options.some((o) => /google|apple|facebook|social/i.test(o.label))),
  };
  const md = [
    `# ${c.id}${c.vague ? ' (vague)' : ''}`,
    `> ${c.prompt.replace(/\n/g, '\n> ')}`,
    `Persona: ${c.persona}`,
    ...runs.map((r, i) => [
      `## Run ${i + 1} — ${r.seconds}s, $${r.cost.toFixed(2)}${r.refused.length ? ` · ${r.refused.length} refused` : ''}`,
      r.said ? `**Read-back:** ${r.said.trim()}` : '_(no read-back)_',
      r.noted.length ? `Noted: ${r.noted.join(' · ')}` : '',
      ...r.refused.map((x) => `- refused: ${x}`),
      r.asked ? r.asked.questions.map((q) => {
        const a = rounds[i]?.answers.find((x) => x.id === q.id);
        return `- **[${q.header}]** ${q.question}${q.multiSelect ? ' _(any)_' : ''}\n  - options: ${q.options.map((o) => `${o.label}${o.label === q.recommended ? ' ★' : ''} — ${o.description}`).join(' / ')}\n  - answer: ${a ? [...a.selected, a.other && `"${a.other}"`].filter(Boolean).join('; ') || '(blank)' : '(none)'}`;
      }).join('\n') + (rounds[i]?.note ? `\n- note: "${rounds[i].note}"` : '') : '',
      r.finished ? `**Finished:** ${r.finished.summary}\n${r.finished.decided.map((d) => `- ${d}`).join('\n')}` : '',
      r.error ? `**Error:** ${r.error}` : '',
    ].filter(Boolean).join('\n\n')),
    `## Brief`,
    `Coverage ${cov.total}% · ${items.filter((x) => x.level === 'blocking').length} blocking`,
    `Sign-in: ${brief.access.signIn}`,
    `Roles: ${brief.roles.map((r) => `${r.label}${r.staff ? '*' : ''} (${brief.access.signUp.find((s) => s.role === r.key)?.how ?? '?'})`).join(', ')}`,
    `Access: ${JSON.stringify(brief.access)}`,
    `Records: ${brief.records.map((r) => `${r.label} [${r.fields.map((f) => f.key).join(', ')}]`).join(' · ')}`,
    `Lifecycles: ${brief.lifecycles.map((l) => `${l.record}: ${l.states.map((s) => s.key).join('→')}`).join(' · ')}`,
    `Rules: ${brief.rules.map((r) => r.text).join(' | ')}`,
    `Notifications: ${brief.notifications.map((x) => x.when).join(' | ') || '-'} · Reports: ${brief.reports.map((x) => x.title).join(' | ') || '-'} · notNeeded: ${brief.notNeeded.join(',') || '-'}`,
    `Public: ${brief.app.publicSite} · ${brief.app.currency} · ${brief.app.timezone}`,
    `## Checks`,
    Object.entries(checks).map(([k, v]) => `- ${v ? '✓' : '✗'} ${k}`).join('\n'),
  ].join('\n\n');
  writeFileSync(path.join(OUT, `${c.id}.md`), md);
  writeFileSync(path.join(OUT, `${c.id}.brief.json`), `${JSON.stringify(brief, null, 2)}\n`);
  return { id: c.id, vague: c.vague, rounds: rounds.length, questions: rounds.map((r) => r.questions.length), seconds: runs.reduce((s, r) => s + r.seconds, 0), cost: Math.round(runs.reduce((s, r) => s + r.cost, 0) * 100) / 100, refused: runs.reduce((s, r) => s + r.refused.length, 0), coverage: cov.total, checks };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const cases = CASES.filter((c) => !ONLY || ONLY.includes(c.id));
  const results: Awaited<ReturnType<typeof interview>>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(JOBS, cases.length) }, async () => {
    while (next < cases.length) {
      const c = cases[next++];
      try {
        const r = await interview(c);
        results.push(r);
        const bad = Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k);
        console.log(`${bad.length ? '✗' : '✓'} ${c.id.padEnd(11)} rounds ${r.rounds} [${r.questions.join('+') || '0'}] · ${r.seconds}s · $${r.cost} · cov ${r.coverage}%${r.refused ? ` · ${r.refused} refused` : ''}${bad.length ? ` · FAILS: ${bad.join(', ')}` : ''}`);
      } catch (e) {
        console.log(`✗ ${c.id}: crashed — ${(e as Error).message}`);
      }
    }
  }));
  writeFileSync(path.join(OUT, 'scorecard.json'), JSON.stringify(results, null, 2));
  const pass = results.filter((r) => Object.values(r.checks).every(Boolean)).length;
  console.log(`\n${pass}/${cases.length} pass · $${results.reduce((s, r) => s + r.cost, 0).toFixed(2)} · transcripts in ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
