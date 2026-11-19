/**
 * The STUDIO App Interviewer: one run of a senior consultant, spawned by the API.
 *
 *   bun studio/builder/src/interviewer.ts --input <file.json>
 *
 * Not a chat, and not a fixed questionnaire. Each run reads everything so far — the person's description, any older
 * one-at-a-time transcript, every round of questions with its answers — writes the Brief (with professional defaults
 * for what nobody needs to decide), and then judges, itself, whether anything important is still open: if so it asks
 * ONE form with every question of this round (ask_batch), otherwise it finishes. How many rounds an interview takes is
 * the interviewer's call (a detailed description may need none, a one-line idea two or three); MAX_ROUNDS is only a
 * safety net.
 *
 * It streams as it works, so the page shows a consultant thinking aloud: the read-back as it is written (`say`), a line
 * for each thing it notes (`noted`), each question as soon as it is whole (`question`), then the form (`questions`) or
 * the end (`finish`).
 *
 * Input file: { mode: 'open'|'answers', brief, version, opening, legacy?, batches: [{batch, questions, answers, note}] }.
 * stdout (NDJSON): brief.patch · coverage · say · noted · question · retract · questions · finish · usage · error.
 * Exit 0 when it finished, 3 when it asked, 2 when it ended with neither, 1 on a crash or bad input.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  APPROVE_AT, DIMENSIONS, MAX_QUESTIONS, MAX_ROUNDS, applyPatch, briefSchema, componentLines, coverage, describePatch, interviewAnswerSchema,
  interviewQuestionSchema, isBlocked, lint, unrecordedComponents, type Brief, type InterviewQuestion, type LintItem,
} from 'studio-shared';
import { def, reply, run, type Agent } from './agent.ts';
import { authProblem } from './auth.ts';
import { supportedFonts } from './fonts.ts';
import { partialJson } from './partial-json.ts';
import { compileBrief } from './skeleton-check.ts';
import { appIndustryNotes } from './site/industry.ts';

const MODEL = 'claude-sonnet-5-5'; // fast runs: the user chose Sonnet 5.5 for speed
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(path.join(HERE, '..', 'prompt', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') +
  `\n\n## The component catalogue (ids for components[].id)\n${componentLines().map((l) => `- ${l}`).join('\n')}\n- other — anything else: say it plainly in ask` +
  `\n\n## Fonts\nThe generator supports only these typefaces; propose design.typeface.heading/body only from this list (use the key as written): ${supportedFonts(process.cwd()).join(', ')}.`;

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[interviewer] ${m}\n`);

const batchSchema = z.object({
  batch: z.number(),
  questions: z.array(interviewQuestionSchema),
  answers: z.array(interviewAnswerSchema).default([]),
  note: z.string().default(''),
});
const inputSchema = z.object({
  mode: z.enum(['open', 'answers']),
  brief: z.unknown(),
  version: z.number(),
  /** The person's description, in full. */
  opening: z.string(),
  /** An older one-question-at-a-time interview being wrapped up. */
  legacy: z.array(z.object({ role: z.string(), text: z.string(), dimension: z.string().nullable().optional() })).default([]),
  batches: z.array(batchSchema).default([]),
});
type Input = z.infer<typeof inputSchema>;
type Batch = z.infer<typeof batchSchema>;

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes pick all apply choose several one more each'.split(' '));
// "(pick all that apply)" and the like say how to answer, not what is asked: left out of the comparison
const words = (t: string) => new Set(t.replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

/** Share of the smaller question's words that the other one also has (0–1). */
function overlap(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  // two or three shared nouns ("students", "homework") make two short questions look alike without being the same
  if (Math.min(x.size, y.size) < 4) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size);
}

const REPEAT_AT = 0.7;
const MAX_WORDS = 45;
/** Options the form adds itself ("Other"), or that only mean "Studio decides" (a blank answer already does). */
const FILLER = /^(other|something else|decide for me|you decide|not sure|unsure|i don'?t know|skip|none of (the|these))\b/i;
/** Sign-in Studio can't build: the generator signs people in with an email and a password (and a link by email). */
const SOCIAL = /\b(google|apple|facebook|microsoft|github|linkedin|social|oauth|sso|saml)\b/i;
/** Options that promise anonymous writes, which the apps can't do (a visitor only browses and signs up). */
const GUEST = /\b(as (a )?guests?|guest (checkout|order|ordering|booking|access)|without (an |any )?account|no account needed|order without signing|book without signing)\b/i;
/** A description this short leaves real decisions open: finishing without a question is checked once. */
const SHORT = 400;
/** Words that show the description already says how people get in. */
const SAYS_SIGN_IN = /\b(sign[- ]?(in|up|on)|log[- ]?in|login|logs? in|account|password|invite[sd]?|register|no (login|sign[- ]?in)|without (a )?(login|sign[- ]?in))\b/i;
/** A question about how people get in. */
const ASKS_SIGN_IN = /\b(sign[- ]?(in|up)|log[- ]?in|login|account|password|access|invite|get in|join)\b/i;

function batchText(b: Batch) {
  const lines = b.questions.map((q) => {
    const a = b.answers.find((x) => x.id === q.id);
    const picked = a?.selected.length ? a.selected.join('; ') : '';
    const other = a?.other.trim() ?? '';
    const answer = [picked && `picked: ${picked}`, other && `wrote: "${other}"`].filter(Boolean).join(' · ') || 'left blank — Studio decides (keep your default)';
    return `- [${q.id} · ${q.dimension}] ${q.question}\n  options: ${q.options.map((o) => o.label).join(' | ')}${q.recommended ? ` (recommended: ${q.recommended})` : ''}\n  answer: ${answer}`;
  });
  return `<round number="${b.batch}">\n${lines.join('\n')}${b.note.trim() ? `\nAnything else they added: "${b.note.trim()}"` : ''}\n</round>`;
}

function context(brief: Brief, version: number, input: Input, canAsk: boolean) {
  const cov = coverage(brief);
  const items = lint(brief);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  const rounds = input.batches.length;
  const task = input.legacy.length && input.mode === 'open'
    ? 'This is an older interview that asked one question at a time and never finished. Read the description and the whole transcript, write the read-back, record everything in the Brief, fill professional defaults, then judge: ask one round of what is still truly open, or finish.'
    : input.mode === 'open'
      ? `Read the whole description and judge what it settles, what it implies and what it leaves open. Write your read-back, record everything in the Brief with professional defaults, then ${canAsk ? 'ask one round (ask_batch) with every essential question still open — or finish if the description truly settles everything that matters' : 'finish'}.`
      : `The person answered round ${rounds}. Write a short read-back of what their answers settle, record them in the Brief (interpret typed answers professionally; a blank answer keeps your default), then judge: ${canAsk ? 'did the answers open new decisions, or leave something that changes the build vague? If so, ask one more round (ask_batch, with a reason). Otherwise finish.' : 'no more rounds can be asked; finish.'}`;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    appIndustryNotes(c.industry, brief.app.oneLiner || input.opening.slice(0, 400)),
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<description chars="${input.opening.length}">\n${input.opening}\n</description>`,
    input.legacy.length ? `<earlier_interview>\n${input.legacy.map((m) => (m.role === 'STUDIO' ? `Studio: ${m.text}` : `Person: ${m.text}`)).join('\n')}\n</earlier_interview>` : '',
    ...input.batches.map(batchText),
    `<rounds asked="${rounds}" />`,
    `<task>${task}</task>`,
  ].filter(Boolean).join('\n\n');
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1]) { log('usage: interviewer.ts --input <file.json>'); process.exit(1); }
  const problem = authProblem();
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }

  const input = inputSchema.parse(JSON.parse(readFileSync(process.argv[i + 1], 'utf8')));
  let brief = briefSchema.parse(input.brief);
  const asked = input.batches.length;
  const round = asked + 1;
  const canAsk = asked < MAX_ROUNDS;
  let ended: 'asked' | 'finished' | null = null;

  /* ---------- live: the read-back as it is written, what is noted, each question as it is written ---------- */

  let said = '';
  const sayBlocks = new Map<string, number>();
  const onSayDelta = (text: string, block: string) => {
    if (ended) return;
    const seen = sayBlocks.get(block);
    if (seen === undefined && said) { said += '\n\n'; out({ type: 'say', text: '\n\n' }); }
    const from = seen ?? 0;
    const add = text.slice(from);
    if (!add) return;
    sayBlocks.set(block, text.length);
    said += add;
    out({ type: 'say', text: add });
  };
  const notedIn = new Map<string, number>();
  const askedIn = new Map<string, number>();
  const onDraft = (name: string, inputText: string, block: string) => {
    if (ended) return;
    const v = partialJson(inputText) as { patches?: { path?: string; value_json?: string }[]; questions?: unknown[] } | undefined;
    if (name === 'update_brief' && Array.isArray(v?.patches)) {
      for (let n = notedIn.get(block) ?? 0; n < v.patches.length; n++) {
        const p = v.patches[n];
        notedIn.set(block, n + 1);
        if (!p?.path || typeof p.value_json !== 'string') continue;
        let value: unknown;
        try { value = JSON.parse(p.value_json); } catch { continue; }
        const text = describePatch(p.path, value);
        if (text) out({ type: 'noted', text });
      }
    }
    if (name === 'ask_batch' && Array.isArray(v?.questions)) {
      for (let n = askedIn.get(block) ?? 0; n < v.questions.length; n++) {
        const q = interviewQuestionSchema.safeParse(v.questions[n]);
        if (!q.success) break; // not whole yet: shown on a later draft
        askedIn.set(block, n + 1);
        out({ type: 'question', round, index: n, question: q.data });
      }
    }
  };

  /** What the generator's own schemas refuse in the compiled skeleton (only once the Brief's own checks pass). */
  const skeletonProblems = (items: LintItem[]) =>
    brief.skeleton === 1 && !isBlocked(items) ? compileBrief(brief).problems.map((p) => `Data model: ${p}`) : [];

  /* ---------- tools ---------- */

  const updateBrief = tool(
    'update_brief',
    'Apply changes to the Brief. Each patch sets the value at a dot path ("-" appends to an array); value_json is the new value as JSON text. Returns the new coverage and any lint problems.',
    { patches: z.array(z.object({ path: z.string().min(1), value_json: z.string() })) },
    async ({ patches }) => {
      const rejected: { path: string; reason: string }[] = [];
      let applied = 0;
      for (const p of patches) {
        let value: unknown;
        try { value = JSON.parse(p.value_json); } catch { rejected.push({ path: p.path, reason: 'value_json is not valid JSON' }); continue; }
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
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        blocking: [...items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`), ...skeletonProblems(items)],
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        ...(unrecordedComponents(brief).length ? { unrecordedComponents: unrecordedComponents(brief) } : {}),
      };
      return { content: [{ type: 'text' as const, text: JSON.stringify(report) }], isError: applied === 0 && rejected.length > 0 };
    },
  );

  const earlier = input.batches.flatMap((b) => b.questions);
  let askRejected = 0;

  /** Why a form can't be shown as it is, or null. */
  function formProblem(questions: InterviewQuestion[], reason: string | undefined): string | null {
    if (!questions.length) return 'A round needs at least one question; with nothing to ask, call finish instead.';
    if (questions.length > MAX_QUESTIONS) return `At most ${MAX_QUESTIONS} questions in one round; keep the ones that change the build most, and decide or defer the rest.`;
    if (asked > 0 && !reason?.trim()) return 'A further round needs a reason: what the answers opened, or what is still vague and changes the build. If nothing is, call finish.';
    const ids = new Set<string>();
    for (const q of questions) {
      if (ids.has(q.id)) return `Two questions share the id "${q.id}".`;
      ids.add(q.id);
      if (q.header.length > 16) return `The header "${q.header}" is ${q.header.length} characters; keep it to 16 or fewer (a noun: "Payments", "Sign-in").`;
      if (q.dimension === 'demo') return 'Never ask about demo data: invent believable people and activity yourself.';
      const filler = q.options.find((o) => FILLER.test(o.label.trim()));
      if (filler) return `Drop the option "${filler.label}": the form adds "Other" itself, and leaving a question blank already means Studio decides.`;
      const guest = q.options.find((o) => GUEST.test(`${o.label} ${o.description}`));
      if (guest) return `"${guest.label}": visitors who aren't signed in can only browse and sign up — anything they place, book or send needs an account. Offer a quick sign-up instead, and keep the question about what can be built.`;
      const social = q.options.find((o) => SOCIAL.test(`${o.label} ${o.description}`));
      if (social) return `"${social.label}": Studio's apps sign people in with an email and a password (and, if wanted, a link by email) — Google, Apple and other social sign-in can't be built. Offer only what can.`;
      const n = q.question.trim().split(/\s+/).length;
      if (n > MAX_WORDS) return `"${q.question.slice(0, 80)}…" is ${n} words; keep each question under ${MAX_WORDS} (one sentence).`;
      const twin = [...earlier, ...questions.filter((x) => x !== q)].find((x) => overlap(q.question, x.question) >= REPEAT_AT);
      if (twin) return `"${q.question.slice(0, 80)}" repeats "${twin.question.slice(0, 80)}". Ask each thing once.`;
    }
    return null;
  }

  const askBatch = tool(
    'ask_batch',
    `End this run by showing the person ONE round: every question still truly open at this point (1–${MAX_QUESTIONS}), all at once. Each: a camelCase id, a header (≤ 16 characters), one specific sentence, the brief dimension it settles, 2–4 options (label ≤ 5 words; description = what Studio builds if chosen; your default first and named in recommended), multiSelect when several can apply. The form adds "Other" itself. Record your defaults in the Brief BEFORE asking, so a blank answer keeps them. recap: your read-back (what you understood / what the last answers settled), 2–3 plain sentences — the words you wrote before your tool calls are used when you leave it out.`,
    {
      recap: z.string().optional(),
      questions: z.array(interviewQuestionSchema),
      reason: z.string().optional().describe('For a round after the first: what the answers opened, or what is still vague and changes the build.'),
    },
    async ({ recap, questions, reason }) => {
      if (ended) return reply('The run is over; stop here.');
      if (!canAsk) return reply('No more rounds can be asked: decide the rest yourself, then call finish.', true);
      // the description doesn't say how anyone gets in: that is asked first, never assumed
      const signInOpen = input.mode === 'open' && !input.legacy.length && asked === 0 && !SAYS_SIGN_IN.test(input.opening);
      const asksSignIn = questions.some((q) => ASKS_SIGN_IN.test(`${q.header} ${q.question}`));
      const why = signInOpen && !asksSignIn
        ? 'The description never says how anyone gets in, so sign-in is not settled: add a "Sign-in" question first (for a one-person tool: No sign-in / Just me, with a password / Me, plus people I invite; for a team: how each kind of person gets an account). Never assume it.'
        : formProblem(questions, reason);
      if (why && askRejected < 2) {
        askRejected++;
        out({ type: 'retract' }); // the questions shown while it was written are taken back
        askedIn.clear();
        return reply(`${why} Fix it and call ask_batch again.`, true);
      }
      const keep = questions.slice(0, MAX_QUESTIONS)
        .map((q) => {
          const options = q.options.filter((o) => !FILLER.test(o.label.trim()));
          // a recommendation that names no option (a reworded label) is the first option, which is where it belongs
          const recommended = q.recommended && options.some((o) => o.label === q.recommended) ? q.recommended : options[0]?.label;
          return { ...q, options, recommended };
        })
        .filter((q) => q.options.length >= 2);
      if (!keep.length) return reply('Nothing left to ask: call finish.', true);
      ended = 'asked';
      out({ type: 'questions', recap: (recap?.trim() || said.trim()).slice(0, 1200), questions: keep });
      return reply('ok — the round is shown; the run is over. Stop here.');
    },
  );

  let finishRejected = 0;
  let shortChecked = false;
  const finish = tool(
    'finish',
    'End the interview: the Brief is complete and buildable, and nothing that changes the build is a guess. summary: two plain sentences on what the app will do. decided: up to 6 short lines naming the notable decisions you made that the person may want to check ("Customers book without an account").',
    { summary: z.string(), decided: z.array(z.string()).default([]) },
    async ({ summary, decided }) => {
      if (ended) return reply('The run is over; stop here.');
      // nobody said how people get in, and nothing was asked: sign-in is a question, never an assumption
      if (input.mode === 'open' && !input.legacy.length && asked === 0 && canAsk && !SAYS_SIGN_IN.test(input.opening) && !shortChecked) {
        shortChecked = true;
        return reply('The description never says how anyone gets in, so sign-in is not settled. Call ask_batch with a "Sign-in" question first (for a one-person tool: No sign-in / Just me, with a password / Me, plus people I invite), plus anything else still open.', true);
      }
      // a short description finished without a single question: once, make sure it truly settles what matters
      if (input.mode === 'open' && !input.legacy.length && asked === 0 && canAsk && input.opening.trim().length < SHORT && !shortChecked) {
        shortChecked = true;
        return reply(`The description is ${input.opening.trim().length} characters. A real consultant would not build from it without asking: who uses it and how they get in, what it keeps and how the work moves are usually open in a description this short. Unless the description truly settles each of them, call ask_batch with the essential questions now (your defaults are already in the Brief). Finish only if it really settles them.`, true);
      }
      // the one-liner is Studio's own sentence, never the person's raw request (typos, "I wanted…") left in place
      const one = brief.app.oneLiner.trim();
      const raw = input.opening.trim();
      if ((!one || raw.startsWith(one.replace(/…$/, '')) || one.split(/\s+/).length > 30 || /^(i|we)\b/i.test(one)) && finishRejected < 2) {
        finishRejected++;
        return reply('app.oneLiner is still the person\'s request (or too long). Rewrite it with update_brief as one plain sentence of at most 25 words saying what the app does, in your words ("A private place to keep your tasks and notes, with due dates and priorities"), then call finish again.', true);
      }
      const cov = coverage(brief);
      const items = lint(brief);
      const skel = skeletonProblems(items);
      const noSignIn = brief.roles.filter((r) => !brief.access.signUp.some((s) => s.role === r.key)).map((r) => r.label);
      if ((cov.total < APPROVE_AT || isBlocked(items) || skel.length || noSignIn.length) && finishRejected < 2) {
        finishRejected++;
        const gaps = [
          ...(noSignIn.length ? [`sign-in: say how ${noSignIn.join(', ')} get${noSignIn.length === 1 ? 's' : ''} an account (access.signUp)`] : []),
          ...items.filter((x) => x.level === 'blocking').map((x) => `blocking — ${x.section}: ${x.message}`),
          ...skel.map((x) => `blocking — ${x}`),
          ...DIMENSIONS.filter((d) => cov.byDimension[d.key] < 100).map((d) => `${d.label} ${cov.byDimension[d.key]}%`),
        ];
        return reply(`The Brief isn't buildable yet (coverage ${cov.total}%, needs ${APPROVE_AT}%): ${gaps.join('; ')}. Fill these with professional defaults via update_brief (an optional part the app doesn't need goes in notNeeded), then call finish again.`, true);
      }
      // a skeleton still wrong after the retries: switched off, so the Brief can be approved and Studio's designers
      // write the data model and workflows from it as before
      if (brief.skeleton === 1 && (skel.length || items.some((x) => x.level === 'blocking' && x.section === 'Data model'))) {
        brief = applyPatch(brief, { path: 'skeleton', value: 0 });
        out({ type: 'brief.patch', path: 'skeleton', value: 0 });
      }
      ended = 'finished';
      out({ type: 'finish', summary: summary.trim(), decided: decided.map((d) => d.trim()).filter(Boolean).slice(0, 6), coverage: cov.total });
      return reply('ok — the interview is done. Stop here.');
    },
  );

  const tools = canAsk ? [updateBrief, askBatch, finish] : [updateBrief, finish];
  const agent: Agent = {
    name: 'interviewer',
    model: MODEL,
    system: SYSTEM,
    tools: tools.map(def),
    maxTurns: 20,
    // reading a whole description and judging what is open deserves more thought than recording answers
    effort: input.mode === 'open' ? 'high' : 'medium',
    endAfter: (name) => name === 'ask_batch' || name === 'finish',
    onSayDelta,
    onDraft,
    stream: true,
  };

  try {
    await run(agent, context(brief, input.version, input, canAsk), `interview-${round}`);
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    log(msg);
    if (!ended) out({ type: 'error', message: /signed in|login/i.test(msg) ? msg : 'Studio stopped unexpectedly while writing the brief. Try again.' });
    process.exit(ended ? (ended === 'finished' ? 0 : 3) : 1);
  }
  process.exit(ended === 'finished' ? 0 : ended === 'asked' ? 3 : 2);
}

main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: 'Studio stopped unexpectedly while writing the brief. Try again.' }); process.exit(1); });
