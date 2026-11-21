/**
 * The website Interviewer: the same run as the app Interviewer (../interviewer.ts), over the site Brief.
 *
 *   bun studio/builder/src/site/interviewer.ts --input <file.json>
 *
 * Not a chat. Each run reads everything so far (the person's description, any older one-question-at-a-time transcript,
 * every round of questions with its answers), writes the whole site Brief with professional defaults for every
 * judgement, and then either finishes or asks ONE form with the few things only the person can say (ask_batch). At most
 * SITE_MAX_ROUNDS rounds; a detailed description may need none.
 *
 * It also chooses the site's kit: which of film, depth and live 3D serve this organisation (`experience`) and why
 * (`kit.why`), generously, from the usual parts for its kind (kitFit). The person's own words win: code hears them
 * (studio-shared kit-choice.ts) and the API settles the parts each time a form is shown or the interview ends.
 *
 * Input file: { mode: 'open'|'answers', brief, version, opening, legacy?, batches: [{batch, questions, answers, note}] }.
 * stdout (NDJSON): brief.patch · coverage · say · noted · question · retract · questions · finish · usage · error.
 * Exit 0 when it finished, 3 when it asked, 2 when it ended with neither, 1 on a crash or bad input.
 *
 *   bun studio/builder/src/site/interviewer.ts --self-test    the kit's word rules, the usual parts and the late asks
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  MAX_QUESTIONS, NEED_IDS, SITE_DIMENSIONS, SITE_MAX_ROUNDS, SITE_REVIEW_AT, addedUtterances, answerUtterances, applyNeeded, applySitePatch, emptySiteBrief, hearKit, interviewAnswerSchema, neededFacts,
  interviewQuestionSchema, kitFit, kitWords, lateAsk, normaliseExperience, partsLabel, settleKit, siteBriefSchema, siteCoverage, siteLint,
  type InterviewQuestion, type KitUtterance, type SiteBrief, type Style,
} from 'studio-shared';
import { def, reply, run, type Agent } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { supportedFonts } from '../fonts.ts';
import { partialJson } from '../partial-json.ts';
import { industryNotes } from './industry.ts';

const MODEL = 'claude-sonnet-5-5'; // fast runs: the user chose Sonnet 5.5 for speed
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') +
  `\n\n## Fonts\nOnly these typefaces exist; when the person names one, record the closest key as written here in design.typeface: ${supportedFonts(process.cwd()).join(', ')}.`;

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[site-interviewer] ${m}\n`);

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
  /** The account's email: the forms' email question is prefilled with it. */
  accountEmail: z.string().optional(),
});
type Input = z.infer<typeof inputSchema>;
type Batch = z.infer<typeof batchSchema>;

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes pick all apply choose several one more each'.split(' '));
const words = (t: string) => new Set(t.replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
function overlap(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (Math.min(x.size, y.size) < 4) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size);
}

const REPEAT_AT = 0.7;
const MAX_WORDS = 45;
/** Options the form adds itself ("Other"), or that only mean "Studio decides" (a blank answer already does). */
const FILLER = /^(other|something else|decide for me|you decide|not sure|unsure|i don'?t know|skip|none of (the|these))\b/i;

/** A change to the site Brief in plain words, for the live feed. Null when it is not worth a line. */
function describeSitePatch(p: string, value: unknown): string | null {
  const head = p.split('.');
  const label = (v: unknown) => (v && typeof v === 'object' ? String((v as { title?: unknown; label?: unknown; name?: unknown }).title ?? (v as { label?: unknown }).label ?? (v as { name?: unknown }).name ?? '') : '');
  const names = (xs: unknown) => (Array.isArray(xs) ? xs.map(label).filter(Boolean) : []);
  const one = head[head.length - 1] === '-' || /^\d+$/.test(head[head.length - 1] ?? '');
  switch (head[0]) {
    case 'site':
      if (head[1] === 'name' && typeof value === 'string') return `Named it ${value}`;
      if (head[1] === 'oneLiner' && typeof value === 'string') return `In short: ${value}`;
      if (head[1] === 'primaryAction') return 'The one thing a visitor should do is settled';
      return null;
    case 'pages': {
      const ps = one ? [label(value)] : names(value);
      return ps.length ? `Pages: ${ps.slice(0, 6).join(', ')}${ps.length > 6 ? ` +${ps.length - 6}` : ''}` : null;
    }
    case 'content':
      return head[1] ? `Content: ${head[1]}` : 'Content noted';
    case 'contact':
      return head[1] === 'forms' ? 'Contact forms planned' : head[1] === 'email' && value ? 'Contact email noted' : null;
    case 'design':
      return head[1] === 'direction' && typeof value === 'string' ? (value.startsWith('Studio designs') ? 'The look: an original design, made for this site' : `The look: ${value}`) : null;
    case 'motion':
      return head[1] === 'level' && typeof value === 'string' ? `Motion: ${value}` : null;
    case 'voice':
      return head[1] === 'tone' && typeof value === 'string' ? `Voice: ${value}` : null;
    // the kit is told once it is settled (the API's "The kit: …" line), never the draft
    default:
      return null;
  }
}

function batchText(b: Batch) {
  const lines = b.questions.map((q) => {
    const a = b.answers.find((x) => x.id === q.id);
    const picked = a?.selected.length ? a.selected.join('; ') : '';
    const other = a?.other.trim() ?? '';
    const answer = [picked && `picked: ${picked}`, other && `wrote: "${other}"`].filter(Boolean).join(' · ') || (q.input ? 'left blank — the site goes without it' : 'left blank — Studio decides (keep your default; a fact stays in openQuestions)');
    // Studio's own questions (the facts a site needs) are recorded in the Brief by Studio, before this run
    if (q.input) return `- [${q.id} · asked by Studio, already recorded] ${q.question}\n  answer: ${answer}`;
    return `- [${q.id} · ${q.dimension}] ${q.question}\n  options: ${q.options.map((o) => o.label).join(' | ')}${q.recommended ? ` (recommended: ${q.recommended})` : ''}\n  answer: ${answer}`;
  });
  return `<round number="${b.batch}">\n${lines.join('\n')}${b.note.trim() ? `\nAnything else they added: "${b.note.trim()}"` : ''}\n</round>`;
}

/** What the person said in the run at hand, for the kit: the description (and an older transcript), or the latest round's answers. */
function personWords(input: Input): KitUtterance[] {
  if (input.mode === 'answers') {
    const b = input.batches[input.batches.length - 1];
    return b ? answerUtterances(b.questions, b.answers, b.note) : [];
  }
  return [{ text: input.opening }, ...input.legacy.filter((m) => m.role === 'PERSON').map((m) => ({ text: m.text }))];
}

const names = (parts: readonly Style[]) => (parts.length ? partsLabel(parts) : 'none');

/** The kit as this run starts: the usual parts for this kind of organisation, and what the person's words say. */
function kitContext(brief: SiteBrief, input: Input) {
  const fit = kitFit(brief, input.opening);
  const heard = hearKit(brief.kit, personWords(input));
  const quotes = heard.said.slice(-4).map((x) => `“${x.text}”`).join(' ');
  return [
    `<kit_default kind="${fit.kind}" parts="${fit.parts.join(', ')}">${fit.why}</kit_default>`,
    `<kit_now parts="${brief.experience.join(', ')}" chosen="${brief.kit.decided ? 'yes' : 'not yet'}">${brief.kit.why || ''}</kit_now>`,
    `<kit_words asked="${heard.asked.join(', ')}" ruled_out="${heard.refused.join(', ')}" plain="${heard.plain ? 'yes' : 'no'}">${quotes || 'Nothing said about film, depth or 3D.'} Studio enforces these after you: put them in experience and kit.why.</kit_words>`,
  ].join('\n');
}

/** The facts a site needs that Studio asks itself, in the same form as the interviewer's questions. */
function neededContext(brief: SiteBrief, input: Input) {
  const asked = new Set(input.batches.flatMap((b) => b.questions.map((q) => q.id)));
  const open = neededFacts(brief).filter((q) => !asked.has(q.id));
  return `<needed_facts>${open.length ? `Studio adds these to your form itself, typed answers (never ask them, never invent them): ${open.map((q) => q.question).join(' · ')}` : 'none open'}</needed_facts>`;
}

function context(brief: SiteBrief, version: number, input: Input, canAsk: boolean) {
  const cov = siteCoverage(brief);
  const items = siteLint(brief);
  const dims = SITE_DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  const rounds = input.batches.length;
  const task = input.legacy.length && input.mode === 'open'
    ? 'This is an older interview that asked one question at a time and never finished. Read the description and the whole transcript, record everything in the Brief, fill professional defaults for every judgement, then finish (or ask one short round only if something that changes the site is still truly open).'
    : input.mode === 'open'
      ? `Read the whole description and judge what it settles, what it implies and what it leaves open. Write your read-back, record the whole site in the Brief with professional defaults (pages and their sections, voice, look direction, motion, SEO, a contact form with sensible fields), then ${canAsk ? 'ask one round (ask_batch) of only what the site truly can\'t be planned without and you can\'t decide — or finish if the description settles it' : 'finish'}.`
      : `The person answered round ${rounds}. Write a short read-back, record the answers (interpret typed answers professionally; a blank answer keeps your default, and a fact they didn't give goes to openQuestions), then ${canAsk ? 'finish unless the answers opened something that changes the site' : 'finish'}.`;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}">industry: ${c.industry || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    industryNotes(brief),
    `<coverage total="${cov.total}%" reviewAt="${SITE_REVIEW_AT}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<description chars="${input.opening.length}">\n${input.opening}\n</description>`,
    input.legacy.length ? `<earlier_interview>\n${input.legacy.map((m) => (m.role === 'STUDIO' ? `Studio: ${m.text}` : `Person: ${m.text}`)).join('\n')}\n</earlier_interview>` : '',
    ...input.batches.map(batchText),
    kitContext(brief, input),
    neededContext(brief, input),
    `<rounds asked="${rounds}" max="${SITE_MAX_ROUNDS}" />`,
    `<task>${task}</task>`,
  ].filter(Boolean).join('\n\n');
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1]) { log('usage: site/interviewer.ts --input <file.json>'); process.exit(1); }
  const problem = authProblem();
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }

  const input = inputSchema.parse(JSON.parse(readFileSync(process.argv[i + 1], 'utf8')));
  let brief = siteBriefSchema.parse(input.brief);
  const asked = input.batches.length;
  const round = asked + 1;
  const canAsk = asked < SITE_MAX_ROUNDS;
  let ended: 'asked' | 'finished' | null = null;
  // the facts Studio asked itself (an email, an address, opening hours): written into the Brief by code, never a model
  if (input.mode === 'answers') {
    const last = input.batches[input.batches.length - 1];
    for (const p of applyNeeded(brief, last?.answers ?? [])) {
      try {
        brief = applySitePatch(brief, p);
        out({ type: 'brief.patch', path: p.path, value: p.value });
      } catch (e) {
        log(`a needed fact wasn't recorded (${p.path}): ${(e as Error).message}`);
      }
    }
  }
  const askedIds = new Set(input.batches.flatMap((b) => b.questions.map((q) => q.id)));
  /** The facts still to ask, each asked once in the whole interview. */
  const needsNow = () => neededFacts(brief, { accountEmail: input.accountEmail }).filter((q) => !askedIds.has(q.id));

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
        const text = describeSitePatch(p.path, value);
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

  /* ---------- tools ---------- */

  const updateBrief = tool(
    'update_brief',
    'Apply changes to the site Brief. Each patch sets the value at a dot path ("-" appends to an array); value_json is the new value as JSON text. Returns the new coverage and any lint problems.',
    { patches: z.array(z.object({ path: z.string().min(1), value_json: z.string() })) },
    async ({ patches }) => {
      const rejected: { path: string; reason: string }[] = [];
      let applied = 0;
      for (const p of patches) {
        let value: unknown;
        try { value = JSON.parse(p.value_json); } catch { rejected.push({ path: p.path, reason: 'value_json is not valid JSON' }); continue; }
        const top = p.path.split('.')[0];
        if (top === 'assets') { rejected.push({ path: p.path, reason: 'uploads are the person\'s: read them, never change them' }); continue; }
        if (top === 'cinematic') { rejected.push({ path: p.path, reason: 'gone: the kit is `experience` (a list of cinematic, depth, webgl)' }); continue; }
        // of the kit's record only its reason is the interviewer's: what the person's words asked for is code's to hear
        let path = p.path;
        if (path === 'kit') {
          const why = (value as { why?: unknown } | null)?.why;
          if (typeof why !== 'string') { rejected.push({ path: p.path, reason: 'write only kit.why (a string)' }); continue; }
          path = 'kit.why';
          value = why;
        } else if (top === 'kit' && path !== 'kit.why') { rejected.push({ path: p.path, reason: 'only kit.why is yours: what the person asked for is recorded by Studio' }); continue; }
        if (top === 'experience') kitChosen = true;
        try {
          brief = applySitePatch(brief, { path, value });
          applied++;
          out({ type: 'brief.patch', path, value });
        } catch (e) {
          const why = e instanceof z.ZodError ? e.issues.slice(0, 3).map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : (e as Error).message;
          rejected.push({ path: p.path, reason: why.slice(0, 300) });
        }
      }
      const cov = siteCoverage(brief);
      out({ type: 'coverage', ...cov });
      const items = siteLint(brief);
      const fit = kitFit(brief, input.opening);
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        blocking: items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        kit: { experience: brief.experience, usualForThisKind: fit.parts, personAsked: heard.asked, personRuledOut: heard.refused, personWantsPlain: heard.plain },
      };
      return { content: [{ type: 'text' as const, text: JSON.stringify(report) }], isError: applied === 0 && rejected.length > 0 };
    },
  );

  const earlier = input.batches.flatMap((b) => b.questions);
  let askRejected = 0;

  /* ---------- the kit: chosen here, the person's words enforced by the API after ---------- */

  const heard = hearKit(brief.kit, personWords(input));
  let kitChosen = false;
  let kitRejected = false;
  /** Why the kit as written would be overruled or left unexplained, or null. Asked once, at finish. */
  function kitProblem(): string | null {
    if (!kitChosen && !brief.kit.decided) {
      const usual = settleKit(normaliseExperience([...kitFit(brief, input.opening).parts, ...brief.experience]), heard);
      return `You haven't chosen the kit: set experience (the parts that serve this organisation; the usual ones for its kind give ${names(usual)}) and kit.why, then call finish again.`;
    }
    const final = settleKit(brief.experience, heard);
    if (!brief.experience.length && !heard.plain) {
      return 'experience is empty, which makes a plain site with only the ordinary moves. That is only for a person who asked for a plain site (in any words or language). If they did, say so in kit.why and call finish again; otherwise choose the parts that serve this organisation.';
    }
    if (final.join() !== brief.experience.join()) {
      return `The person's own words win: they asked for ${heard.asked.length ? names(heard.asked) : 'no part'}${heard.refused.length ? `, ruled out ${names(heard.refused)}` : ''}${heard.plain ? ' and asked for a plain site' : ''}. Set experience to ${final.length ? `[${final.map((x) => `"${x}"`).join(', ')}]` : '[]'} and say why in kit.why, then call finish again.`;
    }
    if (final.length && !brief.kit.why.trim()) return `kit.why is empty: say in one or two plain sentences what each part (${names(final)}) is for on this site, then call finish again.`;
    return null;
  }

  /** Why a form can't be shown as it is, or null. */
  function formProblem(questions: InterviewQuestion[], reason: string | undefined): string | null {
    if (!questions.length) return 'A round needs at least one question; with nothing to ask, call finish instead.';
    if (questions.length > MAX_QUESTIONS) return `At most ${MAX_QUESTIONS} questions in one round; keep the ones the site can't be planned without, and decide or defer the rest.`;
    if (asked > 0 && !reason?.trim()) return 'A further round needs a reason: what the answers opened that changes the site. If nothing did, call finish.';
    const ids = new Set<string>();
    for (const q of questions) {
      if (ids.has(q.id)) return `Two questions share the id "${q.id}".`;
      ids.add(q.id);
      if (q.header.length > 16) return `The header "${q.header}" is ${q.header.length} characters; keep it to 16 or fewer (a noun: "Contact", "Look").`;
      const filler = q.options.find((o) => FILLER.test(o.label.trim()));
      if (filler) return `Drop the option "${filler.label}": the form adds "Other" itself, and leaving a question blank already means Studio decides.`;
      const n = q.question.trim().split(/\s+/).length;
      if (n > MAX_WORDS) return `"${q.question.slice(0, 80)}…" is ${n} words; keep each question under ${MAX_WORDS} (one sentence).`;
      const twin = [...earlier, ...questions.filter((x) => x !== q)].find((x) => overlap(q.question, x.question) >= REPEAT_AT);
      if (twin) return `"${q.question.slice(0, 80)}" repeats "${twin.question.slice(0, 80)}". Ask each thing once.`;
    }
    return null;
  }

  const askBatch = tool(
    'ask_batch',
    `End this run by showing the person ONE round: only what the site can't be planned without and you can't decide yourself (1–${MAX_QUESTIONS}, usually 2–4), all at once. Never ask about facts you may not invent only to raise coverage; ask for the ones that matter (the organisation's real name, where the contact form should send, what they offer) and put the rest in openQuestions. Each: a camelCase id, a header (≤ 16 characters), one specific sentence, the brief dimension it settles, 2–4 options (label ≤ 5 words; description = what the site does if chosen; your default first and named in recommended), multiSelect when several can apply. The form adds "Other" itself, where the person types a fact or a preference. Record your defaults in the Brief BEFORE asking, so a blank answer keeps them. recap: your read-back (what you understood / what the last answers settled), 2–3 plain sentences.`,
    {
      recap: z.string().optional(),
      questions: z.array(interviewQuestionSchema),
      reason: z.string().optional().describe('For a round after the first: what the answers opened that changes the site.'),
    },
    async ({ recap, questions, reason }) => {
      if (ended) return reply('The run is over; stop here.');
      if (!canAsk) return reply('No more rounds can be asked: decide the rest yourself, then call finish.', true);
      const why = formProblem(questions, reason);
      if (why && askRejected < 2) {
        askRejected++;
        out({ type: 'retract' }); // the questions shown while it was written are taken back
        askedIn.clear();
        return reply(`${why} Fix it and call ask_batch again.`, true);
      }
      const keep = questions.slice(0, MAX_QUESTIONS)
        .map((q) => {
          const options = q.options.filter((o) => !FILLER.test(o.label.trim()));
          const recommended = q.recommended && options.some((o) => o.label === q.recommended) ? q.recommended : options[0]?.label;
          return { ...q, options, recommended };
        })
        .filter((q) => q.input || q.options.length >= 2);
      // the facts the site needs go in the same form, asked by Studio (the interviewer's own version of one is dropped)
      const needs = needsNow();
      // the interviewer's own version of a needed fact is dropped: Studio's typed question asks it
      const sameFact = (q: InterviewQuestion, n: InterviewQuestion) => n.id === q.id || overlap(q.question, n.question) >= 0.5
        || (n.id === NEED_IDS.email && /\be-?mail\b/i.test(q.question))
        || (n.id === NEED_IDS.address && /\b(street )?address\b|\bwhere (are you|do visitors|to find)\b/i.test(q.question))
        || (n.id === NEED_IDS.hours && /\b(opening )?hours\b|\bwhen are you open\b/i.test(q.question));
      const own = keep.filter((q) => !needs.some((n) => sameFact(q, n)));
      const all = [...own.slice(0, Math.max(0, MAX_QUESTIONS - needs.length)), ...needs];
      if (!all.length) return reply('Nothing left to ask: call finish.', true);
      ended = 'asked';
      out({ type: 'questions', recap: (recap?.trim() || said.trim()).slice(0, 1200), questions: all });
      return reply('ok — the round is shown; the run is over. Stop here.');
    },
  );

  let finishRejected = 0;
  const finish = tool(
    'finish',
    'End the interview: the Brief is complete and plannable, and nothing that changes the site is a guess. summary: two plain sentences on what the site will be. decided: up to 6 short lines naming the notable decisions you made that the person may want to check ("Five pages: Home, Work, Studio, Journal, Contact").',
    { summary: z.string(), decided: z.array(z.string()).default([]) },
    async ({ summary, decided }) => {
      if (ended) return reply('The run is over; stop here.');
      const one = brief.site.oneLiner.trim();
      const raw = input.opening.trim();
      if ((!one || raw.startsWith(one.replace(/…$/, '')) || one.split(/\s+/).length > 30 || /^(a website|a site|i|we)\b/i.test(one)) && finishRejected < 2) {
        finishRejected++;
        return reply('site.oneLiner is still the person\'s request (or too long). Rewrite it with update_brief as one line a visitor would read about the organisation (never "A website for…"), then call finish again.', true);
      }
      const kit = kitRejected ? null : kitProblem();
      if (kit) {
        kitRejected = true;
        return reply(kit, true);
      }
      const cov = siteCoverage(brief);
      if (cov.total < SITE_REVIEW_AT && finishRejected < 2) {
        finishRejected++;
        const gaps = SITE_DIMENSIONS.filter((d) => cov.byDimension[d.key] < 100).map((d) => `${d.label} ${cov.byDimension[d.key]}%`);
        return reply(`The Brief isn't plannable yet (coverage ${cov.total}%, needs ${SITE_REVIEW_AT}%): ${gaps.join('; ')}. Fill these with professional defaults via update_brief (never invent facts: those go in openQuestions), then call finish again.`, true);
      }
      // facts the site can't work without are asked before it is done: one short form, by Studio
      const needs = canAsk ? needsNow() : [];
      if (needs.length) {
        ended = 'asked';
        out({ type: 'questions', recap: (said.trim() || summary.trim()).slice(0, 1200), questions: needs });
        return reply('ok — Studio shows the person a short form for the facts the site needs; the run is over. Stop here.');
      }
      ended = 'finished';
      out({ type: 'finish', summary: summary.trim(), decided: decided.map((d) => d.trim()).filter(Boolean).slice(0, 6), coverage: cov.total });
      return reply('ok — the interview is done. Stop here.');
    },
  );

  const tools = canAsk ? [updateBrief, askBatch, finish] : [updateBrief, finish];
  const agent: Agent = {
    name: 'site-interviewer',
    model: MODEL,
    system: SYSTEM,
    tools: tools.map(def),
    maxTurns: 20,
    effort: input.mode === 'open' ? 'high' : 'medium',
    endAfter: (name) => name === 'ask_batch' || name === 'finish',
    onSayDelta,
    onDraft,
    stream: true,
  };

  try {
    await run(agent, context(brief, input.version, input, canAsk), `site-interview-${round}`);
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    log(msg);
    if (!ended) out({ type: 'error', message: /signed in|login/i.test(msg) ? msg : 'Studio stopped unexpectedly while writing the brief. Try again.' });
    process.exit(ended ? (ended === 'finished' ? 0 : 3) : 1);
  }
  process.exit(ended === 'finished' ? 0 : ended === 'asked' ? 3 : 2);
}

/* ---------------------------------------------------------------- self-test: the kit's word rules */

function selfTest() {
  let bad = 0;
  const check = (name: string, got: string, want: string) => {
    if (got !== want) bad++;
    console.log(`${got === want ? 'ok ' : 'BAD'} ${name}${got === want ? '' : `\n      got:  ${got}\n      want: ${want}`}`);
  };
  const said = (t: string, opts: { firm?: boolean; plain?: boolean; negative?: boolean } = {}) =>
    kitWords(t, opts).map((w) => (w.kind === 'ask' || w.kind === 'refuse' ? `${w.kind} ${w.part}` : w.kind)).join(', ') || '—';
  const words: [string, string][] = [
    ['A website for our vineyard in the Douro', '—'],
    ["We'd love a film of the kitchen during service", 'ask cinematic'],
    ['Show our chairs in 3D so people can turn them', 'ask webgl'],
    ['3D parallax scrolling like the Firewatch site', 'ask depth'],
    ['Some parallax as you scroll would be nice', 'ask depth'],
    ['No video please, it feels like an advert', 'refuse cinematic'],
    ["We don't want any 3D", 'refuse depth, refuse webgl'],
    ['Keep it simple', 'plain'],
    ['A simple website for my bakery', '—'],
    ['Minimal Scandinavian look, lots of white', '—'],
    ['We are a video production company in Leeds', '—'],
    ['Clients can book video calls or come in person', '—'],
    ['In-depth guides to every trail in the Lakes', '—'],
    ["Twenty years' depth of experience in employment law", '—'],
    ['We run a 3D printing service', '—'],
    ['A film photography lab and shop', '—'],
    ['No flashy video, but a film of the kitchen at the end', 'refuse cinematic, ask cinematic'],
    ['No animations, just text and photos', 'plain, plain'],
    ["Don't use any animation", 'plain'],
    ['warm, nothing flashy', '—'],
    ['no flashy animations or video', 'refuse cinematic'],
    ['A static site on Netlify is fine', '—'],
    ['Not too much video', '—'],
    ['No more than one video', '—'],
    ['Use our drone footage of the coast', 'ask cinematic'],
    ['Let visitors spin the bike 360 degrees', 'ask webgl'],
    ['Avoid WebGL, it is slow on old phones', 'refuse webgl'],
    ["We're tired of parallax sites", 'refuse depth'],
    ['No video, but show the speaker in 3D', 'refuse cinematic, ask webgl'],
    ['Keep it simple, but a short film of the vineyard would be lovely', 'plain, ask cinematic'],
    ['Fishing reels and Instagram reels', '—'],
    ['No video on the contact page', '—'],
    ['No video and a 3D model of the chair', 'refuse cinematic, ask webgl'],
    ['No video or 3D', 'refuse cinematic, refuse depth, refuse webgl'],
    ['Remove the photos and add a video', 'ask cinematic'],
    ["I don't mind a short film", 'ask cinematic'],
    ['video is not needed', 'refuse cinematic'],
    ['3D - no thanks', 'refuse depth, refuse webgl'],
    ['Photos instead of video', 'refuse cinematic'],
    ['We want it to feel cinematic', 'ask cinematic'],
    ['make it impressive', 'full'],
    ['Keep it simple: home, menu, contact', 'plain'],
  ];
  for (const [t, want] of words) check(`words: ${t}`, said(t), want);
  check('words: an option picked never makes a plain site', said('Keep it simple', { plain: false }), '—');
  check('words: what to avoid rules out what it names', said('flashy video sites', { negative: true }), 'refuse cinematic');
  check('words: a late ask reads firm words only', said('add some parallax and make it more cinematic', { firm: true }), '—');

  const settle = (choice: Style[], ...texts: string[]) => {
    const h = hearKit({ asked: [], refused: [], plain: false, said: [] }, texts.map((text) => ({ text })));
    return settleKit(choice, h).join(', ') || 'none';
  };
  check('settle: the latest word wins', settle(['depth'], 'A short film of the kitchen would be great.\nActually, no video.'), 'depth');
  check('settle: a plain site keeps only what was asked', settle(['cinematic', 'depth', 'webgl'], 'Keep it simple, but a short film of the vineyard would be lovely'), 'cinematic');
  check('settle: a word in a later message wins', settle(['cinematic', 'depth'], 'Please no video', "Actually we'd love a film of the vines"), 'cinematic, depth');
  check('settle: asks join Studio\'s choice', settle(['depth'], 'show the speaker in 3D'), 'depth, webgl');
  check('settle: "go all out" undoes plain', settle(['cinematic', 'depth'], 'Keep it simple', 'Actually, go all out'), 'cinematic, depth');

  const fit = (industry: string, oneLiner = '', type: SiteBrief['site']['type'] = 'business') => {
    const b = emptySiteBrief();
    b.context.industry = industry;
    b.site.oneLiner = oneLiner;
    b.site.type = type;
    return kitFit(b).parts.join(', ');
  };
  const fits: [string, string, SiteBrief['site']['type'] | undefined, string][] = [
    ['handmade walnut furniture', '', 'product', 'cinematic, depth, webgl'],
    ['boutique hotel in the Cotswolds', '', 'hospitality', 'cinematic, depth'],
    ['neighbourhood Italian restaurant', '', undefined, 'cinematic, webgl'],
    ['specialty coffee roaster and café', '', undefined, 'cinematic, webgl'],
    ['residential architecture practice', '', undefined, 'cinematic, depth'],
    ['B2B SaaS for freight logistics', '', undefined, 'depth, webgl'],
    ['employment law firm', '', undefined, 'depth'],
    ['family dental practice', '', undefined, 'depth'],
    ['audio equipment maker', '', undefined, 'cinematic, depth, webgl'],
    ['physiotherapy clinic', 'Book through our app', undefined, 'depth'],
    ['', '', 'portfolio', 'cinematic, depth'],
    ['', '', 'business', 'cinematic, depth'],
  ];
  for (const [i, o, t, want] of fits) check(`fit: ${i || `(a ${t} site)`}${o ? ` / ${o}` : ''}`, fit(i, o, t), want);

  const late = (r: string, have: Style[]) => lateAsk(r, have)?.missing.join(', ') ?? 'ok';
  check('late: a film on a site without film', late('add a film of the vines at dusk', ['depth']), 'cinematic');
  check('late: the Plan page\'s section prefix is not the ask', late('On Home → films: add two more lines', []), 'ok');
  check('late: "3D" is answered by depth', late('show the chair in 3D', ['depth']), 'ok');
  check('late: "3D" on a film-only site', late('show the chair in 3D', ['cinematic']), 'webgl');
  check('late: "more cinematic" is the ordinary moves', late('make the hero more cinematic', []), 'ok');
  check('late: a video in the Preview', late('add a video of the bakery', []), 'cinematic');
  check('late: taking a part away is always fine', late('remove the video from the home page', []), 'ok');

  const before = emptySiteBrief();
  before.motion.ideas = ['Calm reveals'];
  before.design.avoid = 'Nothing flashy';
  const after = structuredClone(before);
  after.motion.ideas = ['Calm reveals', 'A short film of the vines at dusk'];
  after.design.avoid = 'Nothing flashy. Flashy video sites';
  check('brief: only what the person added is heard', addedUtterances(before, after).map((u) => `${u.negative ? 'avoid' : 'want'} ${u.text}`).join(' | '), 'want A short film of the vines at dusk | avoid Flashy video sites');

  console.log(bad ? `\n${bad} failed` : '\nall passed');
  process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
else main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: 'Studio stopped unexpectedly while writing the brief. Try again.' }); process.exit(1); });
