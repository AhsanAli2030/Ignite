/**
 * The STUDIO Interviewer for an app, in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md): one run of a senior consultant,
 * spawned by the API. It runs on the Claude API or on Claude Code (src/engine.ts).
 *
 *   bun studio/builder/src/interviewer.ts --input <file.json>               (open or answers: the mode is in the file)
 *   bun studio/builder/src/interviewer.ts --input <file.json> --mode edit
 *
 * Not a chat and not a questionnaire. The person writes what they want, and Studio asks first, then plans, the way Claude Code asks what it needs before it
 * writes a plan:
 * - `open`: read the description once; write a read-back (2 to 4 plain lines, before any tool call, typed in on the page as it is written: what Studio understood);
 *   write only that understanding with update_brief (the app's name, the one-liner in Studio's words, who it is for and the industry, and the modules and the
 *   roles the description makes clear), in the order the person watches the app appear on the canvas (the film: the app and what it is, its modules, its
 *   people); then ask ONE round of at most four questions (ask_batch) about what changes the build and the description leaves open (sign-in and accounts,
 *   the look, roles and what each may do, how the work moves, the rules), Studio's recommended pick already chosen on each. Only when the description truly
 *   settles all of it does the run write the whole Brief and finish instead. Tools: update_brief, ask_batch, finish; at most 20 model turns.
 * - `answers`, round 1: apply the person's answers (a blank answer is that question's Studio pick, which is not in the Brief yet: the run writes it), write the
 *   whole Brief in film order (then the work inside each module, then the rest), and finish; or, only when the answers opened something new that changes the
 *   build, ask ONE short follow-up round (ask_batch, at most four questions, none that round 1 asked). Tools: update_brief, ask_batch, finish; at most 20 turns.
 * - `answers`, round 2 (`MAX_ROUNDS`): apply the follow-up's answers, complete the Brief, and always finish. Tools: update_brief, finish; at most 20 turns.
 * - `edit` (`--mode edit`): a change: words the person sent once the interview was done, or wrote into the Brief. update_brief only, at most 6 model turns.
 *
 * Input, open and answers: { mode, brief, version, description, legacy?, round?, batch?, earlier?, retry? }. `description`: the person's own words, in full.
 * `legacy`: the transcript of an older interview that asked one question a turn and never finished (its lines as an edit's transcript has them), read and
 * wrapped up in one open run. `round` (answers): which round was answered, 1 or 2. `batch` (answers): that round { questions, answers, note }: each question as
 * the questions form holds it, each answer as the person sent it (a question with no answer is blank; a question or an answer that does not read is left out).
 * `earlier` (answers, round 2): the rounds answered before it, oldest first, in the same shape. `retry`: this is the API's second try of the read, and `brief`
 * holds what the first one wrote before it stopped, so the run writes only what is still missing.
 * Input, edit: { brief, version, transcript, edit, open, target? }, as it was before plan mode (`open`: a question on the screen, or null; `target`: what the person
 * pointed at, a `Resolved`).
 *
 * It applies the patches to its own copy of the Brief (studio-shared), so each tool result reports coverage and lint, and prints NDJSON on stdout for the API to
 * save and relay:
 *   {type:'brief.patch', path, value | op:'remove', match?, note?} · {type:'coverage', ...}: each patch update_brief applied, then the coverage, once a call
 *   {type:'thinking', text}: the newest whole sentence of the model's thinking, at most one every 900 ms
 *   {type:'writing', path, name?, remove?}: what the model is writing, before it runs (src/writing.ts): each patch once whole, `ask_batch` and `finish` as they start
 *   {type:'say', text}: the read-back as it is written (each adds to the words before it)
 *   {type:'noted', text}: what a patch notes, in plain words, as it is written ("People: Front desk, Physio": describePatch)
 *   {type:'question', index, header, text}: each question of a round as it is written
 *   {type:'retract'}: the questions shown while a round was written were sent back, or never sent: take them away
 *   {type:'questions', batch, recap, questions}: the round (1, or 2 for a follow-up), read the way the card draws it (batchQuestionSchema), each with Studio's
 *   pick: the run asked. The API counts the rounds itself and writes the form's batch from its own count.
 *   {type:'finish', summary, decided, ready}: the end: two plain sentences, what Studio decided for the person, and whether the Brief can be approved as it stands
 *   {type:'usage', turns, costUsd, spend} · {type:'error', message}
 * None of thinking, writing, say, noted or question is printed once the run has asked or finished, and none of the tools does anything after that.
 * Exit, open and answers: 0 when it finished, 3 when it asked, 2 when it ended with neither, 1 on a crash or bad input. Exit, edit: 0 when the run ends, 2 when it
 * failed having recorded nothing.
 *
 * The guards hold the model to the plan, each bounded so a run always ends. ask_batch is sent back (at most twice, each with a `retract`) for a round that breaks
 * a rule: more than four questions, a bad tab, control or pick, filler, guest or social sign-in answers, two questions alike, a question about the demo data
 * (Studio's to make), or, in a follow-up, one that asks again what round 1 asked; after that the round is repaired, not refused. It is also sent back, each time
 * with a `retract`, for as long as what Studio understood is not written (`understandingGaps`: the app's name and the one-liner in Studio's words), since the
 * page shows it beside the questions; the run's model turns bound it. Sign-in, the look, the roles, the workflows and the rules may all be asked: the Brief need
 * not be whole before a round, because the plan is written after the answers.
 * finish is sent back (at most twice) until the Brief is buildable (`finishGaps`: coverage, blocking lint, the skeleton, every role's way in, the one-liner
 * in Studio's words, the modules) and, when the person neither said how people get in nor answered a question about it, until `decided` names the way in
 * Studio chose; after that a skeleton that still has problems is switched off (`skeletonOff`, printed as {type:'brief.patch', path:'skeleton', value:0}: such
 * a Brief is built in two jobs), a sign-in line is written for it from the Brief's access when the model named none, and it ends.
 * Auth follows STUDIO_CLAUDE_AUTH (src/auth.ts): by default the Claude subscription logged in here, through Claude Code; with a key, the Claude API (src/engine.ts).
 * The model and the effort are the environment's (src/models.ts: STUDIO_MODEL_INTERVIEW and STUDIO_EFFORT_INTERVIEW, which Settings may set): never chosen here.
 */
import { castBlock } from './demo-cast.ts';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  APPROVE_AT, ASK_LIMITS, BATCH_KINDS, BATCH_LIMITS, CONTROL_LIMITS, DIMENSIONS, FORM_LIMITS, MAX_QUESTIONS, MAX_ROUNDS, MODULES, NOTE_MAX, answerWords, applyPatch,
  batchAnswerSchema, batchQuestionSchema, briefReady, briefSchema, choiceFault, componentLines, controlOf, controlSaid, coverage, describePatch, isDecide, keepDepth, lint,
  looseControl, moduleProblems, overLimit, parseControl, readControl, readJsonField, sayable, studioPick, unrecordedComponents,
  type AskControl, type BatchAnswer, type BatchKind, type BatchQuestion, type Brief, type BriefPatch, type DimensionKey, type LintItem, type Resolved, type SignUpHow,
} from 'studio-shared';
import { authProblem } from './auth.ts';
import { engineFor, engineTool, lineList, toolPatch, type ToolReply } from './engine.ts';
import { modelProblem } from './models.ts';
import { supportedFonts } from './fonts.ts';
import { compileBrief, skeletonProblems } from './skeleton-check.ts';
import { appIndustryNotes } from './site/industry.ts';
import { targetBlock } from './target-block.ts';
import type { Writing } from './writing.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// the components coverage dimension (studio-shared): what has to work a particular way on screen, recorded by its catalogue id
const COMPONENTS = '\n\n## Components: what has to work a particular way on screen\nWhenever the person describes something on screen that has to look or work a particular way — a calendar they drag bookings on, a seat map, signing with a finger, a video that remembers where they stopped, a QR code on a ticket — record it in `components` with the catalogue id (listed below), their own words in `ask`, the `screen` it lives on, and the `record` and `field` it works on. Give that field the matching type. If nothing in the catalogue fits, use id "other" and describe it plainly.' +
  `\n\n## The component catalogue (ids for components[].id)\n${componentLines().map((l) => `- ${l}`).join('\n')}\n- other — anything else: say it plainly in ask`;
const SYSTEM = readFileSync(path.join(HERE, '..', 'prompt', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') + COMPONENTS +
  `\n\n## Fonts\nThe generator supports only these typefaces; propose design.typeface.heading/body only from this list (use the key as written): ${supportedFonts(process.cwd()).join(', ')}.`;
const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as [DimensionKey, ...DimensionKey[]];

const modeAt = process.argv.indexOf('--mode');
/** `--mode edit`: a change the person asked for, or wrote into the brief; see the header. */
const edit = modeAt !== -1 && process.argv[modeAt + 1] === 'edit';

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[interviewer] ${m}\n`);

/** What the person is told when a read stops without the questions or the end: the API tries once more, then offers Try again. */
const STOPPED = 'Studio stopped before it finished the brief. Try again.';

/**
 * A line of a transcript: an edit's, or an older interview's (`legacy`). `suggestions`, `details` and `control` are what a question of Studio's offered, which `told`
 * prints beside it; `control` is read, never trusted (`controlOf`). `lead`: the lines it said before its question; `detail`: the second line of the answer it is.
 */
export const lineSchema = z.object({ role: z.string(), text: z.string(), dimension: z.string().nullable().optional(), lead: z.array(z.string()).nullish(), detail: z.string().nullish(), suggestions: z.array(z.string()).nullish(), details: z.array(z.string().nullable()).nullish(), control: z.unknown().optional() });
export type Line = z.infer<typeof lineSchema>;

/** A round as the API writes it: its questions as the form holds them, the person's answers, and their note (read one by one below). */
export const roundInSchema = z.object({ questions: z.array(z.unknown()), answers: z.array(z.unknown()).default([]), note: z.string().default('') });
/**
 * The input of an open or an answers run, as the API writes it (see the header): the rounds' questions and answers are read below, one by one. `round`: which
 * round an answers run reads the answers of (1, or 2 for the follow-up), held to `MAX_ROUNDS`.
 */
export const planInputSchema = z.object({
  mode: z.enum(['open', 'answers']),
  brief: z.unknown(),
  version: z.number(),
  description: z.string(),
  legacy: z.array(lineSchema).default([]),
  round: z.number().int().min(1).max(MAX_ROUNDS).nullish(),
  batch: roundInSchema.nullish(),
  earlier: z.array(roundInSchema).default([]),
  retry: z.boolean().default(false),
});
/** `target`: what the person pointed at, resolved by the API (a `Resolved`); read by `targetBlock`, which drops what is not one. */
export const editInputSchema = z.object({ brief: z.unknown(), version: z.number(), transcript: z.array(lineSchema), edit: z.string().min(1), open: z.string().nullable(), target: z.unknown().optional() });

/** A round an answers run reads: its questions as the card drew them, the person's answers (none for a question left blank), and their note. */
export type Round = { questions: BatchQuestion[]; answers: BatchAnswer[]; note: string };
/**
 * What an open or an answers run reads besides the Brief: the description, an older interview, the round just answered (`round`) and the rounds answered
 * before it (`earlier`, oldest first), and how many rounds have been asked (`asked`: 0 in an open run; by default 1 in an answers run). `retry`: an earlier try
 * of the same read wrote part of the Brief, then stopped.
 */
export type PlanRead = { mode: 'open' | 'answers'; description: string; legacy: Line[]; round: Round | null; earlier?: Round[]; asked?: number; retry?: boolean };

/** How many rounds a read has been asked: none in an open run; in an answers run the round it reads, 1 when the input does not say. */
export const askedOf = (read: Pick<PlanRead, 'mode' | 'asked'>) => (read.mode === 'answers' ? Math.min(MAX_ROUNDS, Math.max(1, read.asked ?? 1)) : 0);

/**
 * The input of an open or an answers run, read: each question of the round as the card drew it (`batchQuestionSchema`) and each answer to one of them
 * (`batchAnswerSchema`). One that does not read is left out, never a reason to stop: a question that does not read was never on the card, and an answer to no
 * question answers nothing.
 */
export function readPlanInput(raw: unknown): PlanRead & { brief: unknown; version: number } {
  const i = planInputSchema.parse(raw);
  const roundOf = (b: z.infer<typeof roundInSchema> | null | undefined): Round | null => {
    const questions = (b?.questions ?? []).flatMap((q) => { const r = batchQuestionSchema.safeParse(q); return r.success ? [r.data] : []; });
    const ids = new Set(questions.map((q) => q.id));
    const answers = (b?.answers ?? []).flatMap((a) => { const r = batchAnswerSchema.safeParse(a); return r.success && ids.has(r.data.id) ? [r.data] : []; });
    return b && questions.length ? { questions, answers, note: b.note } : null;
  };
  // an earlier round is only read in an answers run of a later one: the follow-up's run reads round 1 beside it
  const earlier = i.mode === 'answers' ? i.earlier.map(roundOf).filter((r): r is Round => !!r) : [];
  const asked = i.mode === 'answers' ? i.round ?? earlier.length + 1 : 0;
  return { mode: i.mode, brief: i.brief, version: i.version, description: i.description, legacy: i.legacy, round: roundOf(i.batch), earlier, asked, retry: i.retry };
}

/** The system prompt's addendum for a change (`--mode edit`): the words are a change the person wants, not the interview. */
const EDIT_ADDENDUM = '\n\n## This run\nThis run is a change, not the interview: the person asked for it once the interview was done, or wrote it into the brief (a sentence of their own, "Take out: …"). Write no read-back. Record the change with update_brief, and keep the rest of the Brief in step with it: a new record goes in the module that keeps it (or in a new module), a role taken out leaves every module, screen and sign-up it was in, and the skeleton stays whole. Don’t ask anything; any questions on the screen stay unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it. If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing. Use only update_brief: there is no ask_batch and no finish this run.';

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes'.split(' '));
const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

/** Share of the smaller question's words that the other one also has (0–1); 0 when the smaller has too few words to tell a repeat from a short question. */
export function overlap(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (Math.min(x.size, y.size) < REPEAT_MIN_WORDS) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size);
}

export const REPEAT_AT = 0.6;
/** A question with fewer content words than this is never a repeat: "Is that the right set?" is not "Is that the right set of roles?". */
const REPEAT_MIN_WORDS = 4;

/** What an `update_brief` note may say to the person: plain words, at most `ASK_LIMITS.noteWords` of them and `NOTE_MAX` characters; `null` for one that is not. */
export const noteOf = (note: string | undefined) => { const n = sayable(note, NOTE_MAX); return n && n.split(/\s+/).length <= ASK_LIMITS.noteWords ? n : null; };

/** The Brief as the interview judges what blocks: its skeleton set aside, so what the data model still lacks is said once, whole (`skeletonLeft`), and is never a question for the person. */
const withoutSkeleton = (b: Brief): Brief => (b.skeleton === 1 ? { ...b, skeleton: 0 } : b);

/** Everything wrong with a skeleton Brief's skeleton (`skeleton: 1`): its own checks, then the generator's schemas (`compileBrief`), whatever else blocks; none for any other Brief. */
export const skeletonLeft = (b: Brief): string[] => (b.skeleton === 1 ? compileBrief(b).problems.map((p) => `Data model: ${p}`) : []);

/**
 * The fallback: a skeleton Brief that only its skeleton keeps from review, written with `skeleton: 0` (the data model and the workflows are then
 * designed after Approve, in two jobs, as before the skeleton); null when that is not the case.
 */
export function skeletonOff(b: Brief): Brief | null {
  if (!skeletonLeft(b).length) return null;
  const off = applyPatch(b, { path: 'skeleton', value: 0 });
  return briefReady(off) ? off : null;
}

// ponytail: word lists, so a description that says "they log in" or an older question "who has access…" counts; tighten them if a real run shows a miss
/** Words of a line of Studio's own `decided` that say how it decided people get in: broad on purpose, any line about accounts or invitations names it. */
const SAYS_SIGN_IN = /\b(sign(s|ed|ing)?[- ]?(in|up|on)|log(s|ged|ging)?[- ]?in|login|accounts?|password|invit(e[sd]?|ations?|ing)|register(s|ed)?|registration|no (login|sign[- ]?in)|without (a )?(login|sign[- ]?in))\b/i;
/**
 * Words of the person's own that say how people get in. Narrow on purpose: when they match, finish need not name Studio's choice, so "members register for
 * classes", "our customer accounts", "overdue accounts" and "couples send invitations to guests" must not.
 */
const SAID_SIGN_IN = /\b(sign(s|ed|ing)?[- ]?(in|up)|log(s|ged|ging)?[- ]?in|logins?|passwords?|(creat(e|es|ed|ing)|gets?|getting|got|mak(e|es|ing)|made) (an |a |their (own )?)?accounts?|invited by|without (an |any )?accounts?)\b/i;
/** A question of an older interview about how people get in: broad on purpose, it only tells whether that was asked. */
const ASKS_SIGN_IN = /\b(sign[- ]?(in|up)|log[- ]?in|login|accounts?|password|access|invite|get in|join)\b/i;
/**
 * A question of a round about how people get in: once the person has answered one, the way in is theirs, and finish need not name it among what Studio
 * decided. Narrow on purpose, so "Who should have access to invoices?" or "Should members join a waitlist?" is not one, nor "How do customers get in touch?".
 */
const SIGN_IN_QUESTION = /\b(sign[- ]?(in|up)|log[- ]?in|login|password|(create|get|make) (an |their )?accounts?|how \w+ \w+ get in(?!\s+touch))\b/i;

/**
 * Whether the person said how people get in: in their own words (`texts`: the description, their own answers and their note; `SAID_SIGN_IN`), or in an
 * older interview (`legacy`), where a question of Studio's about it counts too (`ASKS_SIGN_IN`: its answer followed it). When they did not, the way in is
 * Studio's call, and finish names it.
 */
export const saysSignIn = (texts: string | readonly string[], legacy: readonly Line[] = []) =>
  (typeof texts === 'string' ? [texts] : texts).some((t) => SAID_SIGN_IN.test(t))
  || legacy.some((m) => (m.role === 'STUDIO' ? ASKS_SIGN_IN.test([...(m.lead ?? []), m.text, ...(m.suggestions ?? [])].join(' ')) : SAID_SIGN_IN.test(m.text)));

/** Whether a round asked how people get in (`SIGN_IN_QUESTION`, by a question's tab and words): its answer, or a blank that keeps Studio's pick, settled it. */
export const asksSignIn = (questions: readonly Pick<BatchQuestion, 'header' | 'question'>[]) => questions.some((q) => SIGN_IN_QUESTION.test(`${q.header} ${q.question}`));

/** Whether `app.oneLiner` is still the person's request as typed (`request`: their own words), or no sentence of Studio's (empty, too long, "I want…"). */
export function rawOneLiner(b: Brief, request: string) {
  const one = b.app.oneLiner.trim();
  return !one || request.trim().startsWith(one.replace(/…$/, '')) || one.split(/\s+/).length > 30 || /^(i|we)\b/i.test(one);
}

/** How people get in, as one line for the person ("Sign-in: Operations manager has an account from the start; Front desk and Physio are invited by Operations manager; Patient signs up themselves"); null when the Brief says nothing of it. */
export function signInWords(b: Brief): string | null {
  if (b.access.signIn === 'none') return 'Sign-in: none, the app opens straight away';
  const label = (k: string) => b.roles.find((r) => r.key === k)?.label ?? k;
  const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
  const of = (how: SignUpHow) => b.access.signUp.filter((s) => s.how === how).map((s) => label(s.role));
  const [created, invited, self, by] = [of('created'), of('invite'), of('self'), b.access.inviteBy.map(label)];
  const parts = [
    ...(created.length ? [`${and(created)} ${created.length === 1 ? 'has' : 'have'} an account from the start`] : []),
    ...(invited.length ? [`${and(invited)} ${invited.length === 1 ? 'is' : 'are'} invited${by.length ? ` by ${and(by)}` : ''}`] : []),
    ...(self.length ? [`${and(self)} ${self.length === 1 ? 'signs' : 'sign'} up themselves`] : []),
  ];
  return parts.length ? `Sign-in: ${parts.join('; ')}` : null;
}

const ONE_LINER_GAP = 'app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does';
const MODULES_GAP = `Modules: name ${MODULES.min} to ${MODULES.max} areas of the app the way the business talks ("Bookings", "Check-in", "Billing"), each with the roles who work in it and the records it keeps`;
/** The one gap that is about finish's own words, not the Brief: the way in Studio chose, named among what it decided. */
const SIGN_IN_DECIDED = 'decided: how people get in was your call, so name it';

/**
 * What keeps the Brief from being finished, each a line that says what to put right (none: it can be): coverage under `APPROVE_AT` (naming each part under
 * 100%), what blocks in the lint (the skeleton set aside, whose problems come whole from `skeletonLeft`), a role with no way in, a one-liner that is still the
 * person's request (`description`), modules missing once the app keeps two kinds of thing or more, and what is wrong with them (`moduleProblems`, said once).
 * finish holds the end to it, with `end`: what finish decided, which names how people get in when the person neither said it nor answered a question about it
 * (`signInSaid`; by default, whether the description says). A round is not held to it: Studio asks first and writes the plan after the answers.
 */
export function finishGaps(b: Brief, description: string, end?: { decided: readonly string[]; signInSaid?: boolean }): string[] {
  const cov = coverage(b);
  const gaps = [
    ...(cov.total < APPROVE_AT ? [`Coverage: ${cov.total}%, and a buildable brief needs ${APPROVE_AT}% (${DIMENSIONS.filter((d) => cov.byDimension[d.key] < 100).map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(', ')}; an optional part the app doesn't need goes in notNeeded)`] : []),
    ...lint(withoutSkeleton(b)).filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
    ...skeletonLeft(b),
    // in the lint's own words (it says them once a role has its way in), so a gap told both is told once
    ...b.roles.filter((r) => !b.access.signUp.some((s) => s.role === r.key)).map((r) => `Sign-in: Say how ${r.label} gets an account`),
    ...(rawOneLiner(b, description) ? [ONE_LINER_GAP] : []),
    ...(b.records.length >= 2 && !b.modules.length ? [MODULES_GAP] : []),
    ...moduleProblems(b).map((p) => `Modules: ${p}`),
    ...(end && !(end.signInSaid ?? saysSignIn(description)) && !end.decided.some((d) => SAYS_SIGN_IN.test(d)) ? [SIGN_IN_DECIDED] : []),
  ];
  return [...new Set(gaps)];
}

/**
 * What a round is held to instead (`ask_batch`): what Studio understood is written, so the page shows it beside the questions: the app's name and the one-liner
 * in Studio's own words. None: the round may go.
 */
export function understandingGaps(b: Brief, description: string): string[] {
  return [...(!b.app.name.trim() ? ['app.name: name the app (theirs if they gave one, else a short fitting name)'] : []), ...(rawOneLiner(b, description) ? [ONE_LINER_GAP] : [])];
}

/** Whether what an open run writes before it asks is written: the app (its name and one-liner), its industry, and the people who use it. */
const understood = (b: Brief, description: string) => !understandingGaps(b, description).length && !!b.context.industry.trim() && b.roles.length > 0;

/**
 * The part of the Brief the film shows next, for the next update_brief (the person watches the app appear in this order, so the Brief is written in it, one
 * part a reply): the app and its people (what is still missing of the app, its context, its modules, its roles and their way in), then each module's records,
 * lifecycles and actions in the modules' order, then the rest (screens, alerts, reports, the look's direction, the demo people). Null once every part is written.
 * An app that keeps one kind of thing has no modules: until a record is written nobody knows yet whether it is one, so the modules are named with that choice
 * beside them (finish holds the app to them only once it keeps two kinds of thing or more, `finishGaps`).
 */
export function nextInFilm(b: Brief): string | null {
  const signed = (k: string) => b.access.signUp.some((s) => s.role === k);
  const app = [
    ...(!b.app.name.trim() ? ['app.name'] : []),
    ...(!b.app.oneLiner.trim() ? ['app.oneLiner'] : []),
    ...(!b.context.industry.trim() ? ['context'] : []),
    ...(!b.modules.length && b.records.length !== 1 ? [b.records.length ? 'modules' : `modules (${MODULES.min} to ${MODULES.max} areas, or none for an app that keeps one kind of thing)`] : []),
    ...(!b.roles.length ? ['roles'] : []),
    ...(!b.roles.length || b.roles.some((r) => !signed(r.key)) ? ['access'] : []),
  ];
  if (app.length) return `the app and its people (still to write: ${app.join(', ')})`;
  const have = new Set(b.records.map((r) => r.key));
  if (!b.records.length) return 'the records, their lifecycles and actions, with the skeleton';
  const module = b.modules.find((m) => m.records.some((k) => !have.has(k)));
  if (module) return `the records, lifecycles and actions of ${module.label} (${module.records.join(', ')}), with the skeleton`;
  const rest = [
    ...(!b.screens.length || b.roles.some((r) => !r.landsOn) ? ['screens and each role’s landsOn'] : []),
    ...(!b.notifications.length && !b.notNeeded.includes('notifications') ? ['notifications (or notNeeded)'] : []),
    ...(!b.reports.length && !b.notNeeded.includes('reports') ? ['reports (or notNeeded)'] : []),
    ...(!b.design.direction.trim() ? ['design.direction'] : []),
    ...(b.roles.some((r) => !b.demo.personas.some((p) => p.role === r.key)) ? ['one demo persona per role, with demo.names'] : []),
  ];
  return rest.length ? `the rest: ${rest.join(', ')}` : null;
}

/** The lint as the model reads it, with what the generator's schemas refuse in a skeleton Brief (`skeletonProblems`, once the lint has no blocking item). */
const lintSaid = (b: Brief, items: LintItem[]) => {
  const lines = [...items.map((i) => `${i.level}: ${i.section} — ${i.message}`), ...skeletonProblems(b, items).map((p) => `blocking: ${p}`)];
  return lines.length ? lines.join('\n') : 'none';
};

/** An answer as the model reads it: its words, and the second line of the suggestion it is, when it had one. */
const said = (text: string, detail?: string | null) => (detail ? `${text} (${detail})` : text);

/** What a question said as a whole: the lines before it, then the question. */
const whole = (lead: string[] | null | undefined, question: string) => [...(lead ?? []), question].join(' ');

/**
 * A transcript as the model reads it (an edit's, an older interview's): each question with the lines it said before it and, on its own line, what it offered
 * (`controlSaid`: the answers with their second lines, and the ones proposed, Studio's own pick or the range), each answer with its second line. So words typed
 * in place of a control can be read.
 */
export const told = (transcript: Line[]) => transcript.flatMap((m) => {
  if (m.role !== 'STUDIO') return [`Person: ${said(m.text, m.detail)}`];
  const suggestions = m.suggestions ?? [], control = controlOf({ control: m.control, suggestions });
  return [`Studio [${m.dimension ?? '?'}]: ${whole(m.lead, m.text)}`, ...(control ? [controlSaid(control, suggestions, m.details)] : [])];
}).join('\n');

/** What the person did with a question of the round, in words for the model: what they picked, the number they set, their own words; or a blank that keeps the pick. */
function answerSaid(q: BatchQuestion, a: BatchAnswer | undefined): string {
  const { words: pick, studio } = answerWords(q, a);
  if (studio || !a) return `left blank — your pick stands (${pick})`;
  const own = [
    ...(a.selected.length ? [`picked ${a.selected.map((s) => `“${s}”`).join(', ')}`] : []),
    ...(q.control.kind === 'number' && typeof a.value === 'number' ? [`set ${a.value} ${q.control.unit}`] : []),
    ...(a.other.trim() ? [`wrote “${a.other.trim()}”`] : []),
  ];
  return own.join(' · ') || 'picked none of them';
}

/**
 * A round and its answers, as an answers run reads them (`n`: which round, from 1): each question with what it offered and Studio's pick, then what the person
 * did with it, then their note.
 */
export function answersSaid(round: Round, n = 1): string {
  const lines = round.questions.map((q) => {
    const labels = q.suggestions.map((s) => s.label);
    const offered = controlSaid(q.control, labels, q.suggestions.map((s) => s.detail || null));
    const pick = q.control.kind === 'choice' || q.control.kind === 'confirm' ? ` (your pick: ${studioPick(q)})` : '';
    return `- [${q.id} · ${q.dimension}] ${q.header}: ${q.question}\n  ${offered}${pick}\n  answer: ${answerSaid(q, round.answers.find((x) => x.id === q.id))}`;
  });
  const note = round.note.trim();
  return `<answers round="${n}">\n${lines.join('\n')}${note ? `\nAnything else they added: “${note}”` : ''}\n</answers>`;
}

/** What a second try of a read is told first: the first try's patches are in the Brief it reads, and an append written again would be there twice. */
export const RETRY = 'An earlier try of this run stopped before it ended, and what it wrote is already in <brief>: write only what is still missing, and append nothing that is already there. ';

/** What a round is about: what changes the build and has no default Studio would bet on, in the person's terms. */
const TOPICS = 'how people sign in and get their accounts, the look and the brand, the roles and what each may do, how the work moves, and the rules';

/**
 * What a run is asked to do, by its stage (`next`: the part of the Brief the film shows next, `nextInFilm`), after `RETRY` on a second try:
 * - open: read back, write only what was understood, then ask a round (or, when the description settles everything, write the whole plan and finish);
 * - answers, round 1: apply the answers, write the whole plan in film order, then finish, or ask one short follow-up only for what the answers opened;
 * - answers, the last round: apply them, complete the plan, and finish.
 * An older interview of one question a turn is read as an open run that has its answers so far.
 */
function taskOf(read: PlanRead, next: string | null): string {
  const then = next ? ` Next in the film: ${next}.` : ' Every part of the Brief is written: check it against <lint> and <coverage> before you end.';
  const again = read.retry ? RETRY : '';
  const asked = askedOf(read);
  if (read.mode === 'answers') {
    const apply = `Write a short read-back of what their answers settle, 2 to 4 plain lines, before any tool call. Apply them with update_brief: a blank answer is your pick, which is not in the Brief yet, so write it; their own words are read the sensible way for this business; a role they did not pick is removed; an answer beats the description.`;
    if (asked >= MAX_ROUNDS) {
      return `${again}The person answered your follow-up round (<answers round="${asked}">; their first round's answers stand too). ${apply} Then complete the whole Brief with update_brief in film order, one update_brief per reply, deciding with professional defaults anything still open, and call finish. This was the last round: there is no ask_batch now.${then}`;
    }
    return `${again}The person answered your round (<answers round="1">). ${apply} Then write the whole Brief with update_brief in film order, one update_brief per reply, deciding with professional defaults what nobody said, and call finish. Only when their answers opened something new that changes the build, and that you can't decide yourself, ask ONE short follow-up round with ask_batch instead of finish (at most ${MAX_QUESTIONS} questions, your pick chosen on each, nothing round 1 asked); it is the last round.${then}`;
  }
  const ask = `Then ask ONE round with ask_batch: at most ${MAX_QUESTIONS} questions, usually 2 to 4, about what changes the build and the description leaves open (${TOPICS}), your recommended pick chosen on each. Only when the description settles every one of these, write the whole Brief instead, in film order, and call finish.`;
  if (read.legacy.length) {
    return `${again}This is an older interview that asked one question at a time and never finished (<earlier_interview>). Read the description and every answer in it, write your read-back (2 to 4 plain lines) before any tool call, then write what you understood with update_brief in film order, one update_brief per reply: app.name, app.oneLiner in your own words, the audience, the context and industry, and the modules and roles the answers make clear. ${ask} Never ask again what it already answered.${then}`;
  }
  return `${again}Read the whole description. Write your read-back (2 to 4 plain lines) before any tool call: what you understood, and that you have a few questions before you write the plan. Then write only what you understood with update_brief in film order, one update_brief per reply: skeleton 1, app.name, app.oneLiner in your own words, the audience, the context and industry, and the modules and roles the description makes clear. Nothing else yet: the plan is written once the person has answered. ${ask}${then}`;
}

/** What an open or an answers run reads: the Brief, the profile, the industry's notes, coverage and lint, the description, an older interview, the rounds asked and their answers, and the task. */
export function context(brief: Brief, version: number, read: PlanRead) {
  const cov = coverage(brief);
  const items = lint(brief);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    appIndustryNotes(c.industry, brief.app.oneLiner || read.description.slice(0, 400)),
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${lintSaid(brief, items)}</lint>`,
    `<description chars="${read.description.length}">\n${read.description}\n</description>`,
    read.legacy.length ? `<earlier_interview>\n${told(read.legacy)}\n</earlier_interview>` : '',
    `<round asked="${askedOf(read)}" of="${MAX_ROUNDS}" />`,
    // every round answered so far, oldest first: the follow-up's run reads round 1's answers too
    ...(read.mode === 'answers' ? [...(read.earlier ?? []), ...(read.round ? [read.round] : [])].map((r, i, all) => answersSaid(r, askedOf(read) - all.length + i + 1)) : []),
    castBlock(read.description.slice(0, 300)),
    `<task>${taskOf(read, nextInFilm(brief))}</task>`,
  ].filter(Boolean).join('\n\n');
}

/** What a change reads: the brief as it stands, a question on the screen (which this change does not answer), and the person's words. */
function editContext(brief: Brief, version: number, transcript: Line[], change: string, open: string | null, target?: Resolved) {
  const cov = coverage(brief);
  const items = lint(brief);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${lintSaid(brief, items)}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<open_question>${open ?? 'none'}</open_question>`,
    `<edit>\n${change}\n</edit>`,
    targetBlock({ target }),
    'Record what the edit tells you with update_brief, then stop. “Take out: …” means remove that sentence: a patch with op "remove", its path and its words as match. Don’t ask anything.',
  ].filter(Boolean).join('\n\n');
}

/* ---------- the round: one card, a tab per question ---------- */

/** Answers the card makes itself ("Other", the Let Studio decide button), or that only mean "Studio decides" (a blank answer already does). The whole label, not its first word: "Other staff" is an answer. */
const FILLER = /^(other|something else|decide for me|you decide|let studio decide|studio decides|not sure|unsure|i don'?t know|skip( this| it)?|none of (the|these|them)( above)?|no preference)(\s*\(.*\))?[\s.!…]*$/i;
/**
 * Sign-in Studio can't build: the generator signs people in with an email and a password (and a link by email). Only as sign-in ("Google login", "Sign in with
 * your Google account", "Social login", "SSO"): "Social media accounts" is an answer.
 */
const SOCIAL = /\b(oauth|sso|saml|single sign[- ]?on)\b|\b(google|apple|facebook|microsoft|github|linkedin)\b[^.]{0,30}\b(sign[- ]?(in|on|up)|log[- ]?in|login|accounts?)\b|\bsocial (sign[- ]?(in|on|up)|log[- ]?in|login)\b|\b(sign[- ]?(in|on|up)|log[- ]?in|login)\b[^.]{0,20}\b(google|apple|facebook|microsoft|github|linkedin|social)\b/i;
/** Answers that promise anonymous writes, which the apps can't do (a visitor only browses and signs up). */
const GUEST = /\b(as (a )?guests?|guest (checkout|order|ordering|booking|access)|without (an |any )?account|no account needed|order without signing|book without signing)\b/i;
/** Words of a question about the demo data, besides its dimension: Studio makes it, and the person changes it later by asking. (The look may be asked.) */
const DEMO = /\b(demo (data|people|persons?|accounts?|users?)|sample (data|people)|seed data)\b/i;
/** A question's id: camelCase, as the answers name their question by it. */
const ID = /^[a-z][a-zA-Z0-9]*$/;
/** How many answers a question of each kind of a round has, least and most (the card's: tighter than a question of one a turn). */
const ANSWERS: Record<BatchKind, readonly [number, number]> = {
  choice: [BATCH_LIMITS.optionsMin, BATCH_LIMITS.optionsMax],
  confirm: [2, 2],
  multi: [BATCH_LIMITS.optionsMin, BATCH_LIMITS.optionsMax],
  scale: [BATCH_LIMITS.scaleMin, BATCH_LIMITS.scaleMax],
  number: [0, 0],
};
const isBatchKind = (k: unknown): k is BatchKind => (BATCH_KINDS as readonly unknown[]).includes(k);

/** JSON text read as the value it holds, for a field the model may send as text; anything else, and text that is not JSON, as it is. */
export const fromText = (v: unknown) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
/** A number the model may send as numeric text ("0"): read as the number. */
const numberText = (v: unknown) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
/** One line: a list of lines (the website's `lead` is one) is read as the line they make. */
const oneLine = z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ') : v), z.string());
/** Text, or the line a list of lines makes; '' for anything else (a handler may be called with what no schema read: a test does). */
export const textOf = (v: unknown) => (typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ').trim() : '');

/**
 * One question of a round as the model sends it. Loose on purpose, as the website's ask is: a reply whose call fails its schema is refused whole (a model turn
 * spent), so what the handler can check and say in its own words (a tab, a control, a pick) it checks, and what the model may leave out it may also send as null.
 */
export const questionInFor = (keys: readonly [string, ...string[]]) => z.object({
  id: z.string().nullish(),
  header: z.string().nullish(),
  question: z.string(),
  lead: oneLine.nullish(),
  dimension: z.enum(keys as [string, ...string[]]),
  about: z.string().nullish(),
  control: z.unknown().optional(),
  suggestions: z.array(z.object({ label: z.string(), detail: z.string().nullish() })).nullish(),
  pick: z.preprocess(numberText, z.number()).nullish(),
});
/** An app's question (its dimensions); a website's interviewer makes its own with `questionInFor` and the website's dimensions. */
const questionIn = questionInFor(DIMENSION_KEYS);
export type QuestionIn = z.infer<ReturnType<typeof questionInFor>>;

/**
 * One question of a round as the model sent it, read: its words trimmed, the answers it listed (blank ones left out, each with its place `i` in the model's own
 * list of `given`, which its `pick`, `on` and `at` name), the kind its control names (null when that is not a kind of a round; `named`: what it named), and its pick.
 */
function readQuestion(q: QuestionIn) {
  const listed = (q.suggestions ?? []).flatMap((s, i) => { const t = textOf(s?.label); return t ? [{ t, d: textOf(s?.detail), i }] : []; });
  const kind = (looseControl(parseControl(q.control).value) as { kind?: unknown } | null)?.kind;
  const pick = numberText(q.pick);
  return {
    id: textOf(q.id), header: textOf(q.header), question: textOf(q.question), lead: textOf(q.lead), about: textOf(q.about), dimension: q.dimension, control: q.control,
    listed, given: (q.suggestions ?? []).length, kind: isBatchKind(kind) ? kind : null, named: typeof kind === 'string' ? kind : '',
    pick: typeof pick === 'number' && Number.isInteger(pick) && pick >= 0 ? pick : null,
  };
}
type ReadQuestion = ReturnType<typeof readQuestion>;
type Kept = ReadQuestion['listed'];

/**
 * What a round's answers may not offer, by the kind of project: an app's may not promise anonymous writes or social sign-in (`APP_ROUND`); a website has no
 * accounts at all, so nothing of the sort is refused there. `fault`: the first answer of `listed` that breaks it, as a sentence for the model (`name`: "Question 2");
 * `keeps`: whether a repaired round keeps an answer.
 */
export type RoundRules = { fault: (name: string, listed: Kept) => string | null; keeps: (k: { t: string; d: string }) => boolean };
export const APP_ROUND: RoundRules = {
  fault: (name, listed) => {
    const guest = listed.find((k) => GUEST.test(`${k.t} ${k.d}`));
    if (guest) return `${name}: "${guest.t}": visitors who aren't signed in can only browse and sign up, so anything they place, book or send needs an account. Offer a quick sign-up instead.`;
    const social = listed.find((k) => SOCIAL.test(`${k.t} ${k.d}`));
    if (social) return `${name}: "${social.t}": Studio's apps sign people in with an email and a password (and, if wanted, a link by email); Google, Apple and other social sign-in can't be built. Offer only what can.`;
    return null;
  },
  keeps: (k) => !GUEST.test(`${k.t} ${k.d}`) && !SOCIAL.test(`${k.t} ${k.d}`),
};

/** A question about the demo data, by its dimension or its words. */
const aboutDemo = (r: ReadQuestion) => r.dimension === 'demo' || DEMO.test(`${r.header} ${r.question}`);
/** The first question of an earlier round (`asked`) that this one asks again, by its words (`overlap`); -1 for none. */
const askedBefore = (r: ReadQuestion, asked: readonly BatchQuestion[]) => asked.findIndex((x) => overlap(x.question, r.question) >= REPEAT_AT);

/**
 * The question as the card draws it (`batchQuestionSchema`), from what was read, the control it reads as and the answers kept (`kept`, whose places `i` the pick
 * is moved by); or why it still breaks one of the card's rules.
 */
function cardOf(r: ReadQuestion, control: AskControl, kept: Kept): { q: BatchQuestion } | { why: string } {
  const at = kept.findIndex((k) => k.i === r.pick);
  const parsed = batchQuestionSchema.safeParse({
    id: r.id, header: r.header, question: r.question, lead: r.lead, dimension: r.dimension, about: r.about, control,
    suggestions: kept.map((k) => ({ label: k.t, detail: k.d })),
    pick: control.kind === 'choice' || control.kind === 'confirm' ? (at >= 0 ? at : null) : null,
  });
  return parsed.success ? { q: parsed.data } : { why: parsed.error.issues.slice(0, 2).map((x) => `${x.path.join('.') || 'the question'}: ${x.message}`).join('; ') };
}

/**
 * The first rule a question of a round breaks, as a sentence the model can act on (`n`: its place, from 0; `before`: the questions ahead of it, read; `asked`:
 * the questions of the rounds already answered), or the question as the card draws it. In the order it is put right: what the question is (its id, its tab,
 * whether it is one to ask at all: never the demo data, never again what an earlier round asked), then its answers (their kind and count, filler, guest and
 * social sign-in), then its words, its control, its pick, a lazy choice, and a question that repeats another.
 */
export function checkQuestion(r: ReadQuestion, n: number, before: ReadQuestion[], asked: readonly BatchQuestion[], rules: RoundRules = APP_ROUND): { fault: string } | { q: BatchQuestion } {
  const name = `Question ${n + 1}`;
  if (!ID.test(r.id) || r.id.length > 40) return { fault: `${name}: its \`id\` ${r.id ? `"${r.id}" ` : ''}must be camelCase, a small letter then letters and digits ("missedVisits").` };
  const twin = before.findIndex((x) => x.id === r.id);
  if (twin >= 0) return { fault: `Questions ${twin + 1} and ${n + 1} share the id "${r.id}": give each its own.` };
  if (!r.header || r.header.length > BATCH_LIMITS.headerChars) return { fault: `${name}: its \`header\` is the tab's label, 1 to ${BATCH_LIMITS.headerChars} characters ("Payments", "Missed visits")${r.header ? `; "${r.header}" is ${r.header.length}` : ''}.` };
  if (aboutDemo(r)) return { fault: `${name} is about the demo data: Studio makes it (the person changes it later by asking for a change), so leave it out of the round.` };
  const again = askedBefore(r, asked);
  if (again >= 0) return { fault: `${name} asks again what your first round asked ("${asked[again].question}"), and the person has answered it: read their answer in <answers>, and ask only what the answers opened.` };
  if (!r.kind) return { fault: `${name}: its \`control\` is an object whose \`kind\` is one of ${BATCH_KINDS.join(', ')}${r.named === 'words' ? ' (there is no `words` in a round: every tab has an Other box for the person’s own words)' : ''}.` };
  const [least, most] = ANSWERS[r.kind];
  if (r.listed.length < least || r.listed.length > most) return { fault: `${name} is a ${r.kind}: it has ${least === most ? `exactly ${least}` : `${least} to ${most}`} answers, and this has ${r.listed.length}.` };
  const filler = r.listed.find((k) => FILLER.test(k.t) || isDecide(k.t));
  if (filler) return { fault: `${name}: leave out the answer "${filler.t}": the card has its own Other box and Let Studio decide, and a blank answer keeps your pick.` };
  const refused = rules.fault(name, r.listed);
  if (refused) return { fault: refused };
  const over = overLimit({ lead: r.lead ? [r.lead] : [], question: r.question, suggestions: r.listed.map((k) => ({ label: k.t, ...(k.d ? { detail: k.d } : {}) })) }, r.kind);
  if (over) return { fault: `${name}: ${over}` };
  // the control read against the answers kept: its `on` and `at` are places in the model's own list
  const { control, fault } = readControl(r.control, r.given, r.listed);
  if (fault) return { fault: `${name}: ${fault}` };
  if ((r.kind === 'choice' || r.kind === 'confirm') && !r.listed.some((k) => k.i === r.pick)) return { fault: `${name}: \`pick\` is the index (from 0) of the answer you would choose, which starts selected on the card.` };
  const lazy = r.kind === 'choice' ? choiceFault(r.listed.map((k) => k.t)) : null;
  if (lazy) return { fault: `${name}: ${lazy}` };
  const same = before.findIndex((x) => overlap(x.question, r.question) >= REPEAT_AT);
  if (same >= 0) return { fault: `Questions ${same + 1} and ${n + 1} ask the same thing: ask each thing once.` };
  const card = cardOf(r, control, r.listed);
  return 'q' in card ? card : { fault: `${name}: ${card.why}` };
}

/** A round as the model sent it (`asked`: the questions of the rounds already answered): the first rule it breaks (`fault`), or its questions as the card draws them. */
export function checkRound(sent: QuestionIn[], asked: readonly BatchQuestion[], rules: RoundRules = APP_ROUND): { fault: string } | { round: BatchQuestion[] } {
  if (!sent.length) return { fault: 'A round needs at least one question. With nothing to ask, call finish instead.' };
  if (sent.length > MAX_QUESTIONS) return { fault: `A round has at most ${MAX_QUESTIONS} questions, and this has ${sent.length}: keep the ones that change the build most, and decide the rest yourself.` };
  const read = sent.map(readQuestion);
  const round: BatchQuestion[] = [];
  for (const [n, r] of read.entries()) {
    const got = checkQuestion(r, n, read.slice(0, n), asked, rules);
    if ('fault' in got) return got;
    round.push(got.q);
  }
  return { round };
}

/**
 * A question repaired past the round's two send-backs, keeping all it can: none when it is not one to ask (the demo data, what an earlier round asked (`asked`),
 * no words). Else its answers without filler, guest or social ones, cut to what its kind takes; its control read against them (a kind
 * that is not a round's is a choice; a control that breaks a rule is repaired, keeping its kind where it can, and one with nothing left to pick from goes); its
 * pick the first answer when it named none that was kept; its tab, its id and its words cut to fit.
 */
function repairQuestion(r: ReadQuestion, n: number, asked: readonly BatchQuestion[], rules: RoundRules = APP_ROUND): BatchQuestion | null {
  if (!r.question || aboutDemo(r) || askedBefore(r, asked) >= 0) return null;
  const fit = r.listed.filter((k) => !FILLER.test(k.t) && !isDecide(k.t) && rules.keeps(k));
  const kept = fit.slice(0, ANSWERS[r.kind ?? 'choice'][1]).map((k) => ({ ...k, t: k.t.slice(0, 60), d: k.d.slice(0, 160) }));
  const { control } = readControl(r.kind ? r.control : { kind: 'choice' }, r.given, kept);
  if (!isBatchKind(control.kind)) return null;
  const card = cardOf({
    ...r,
    id: ID.test(r.id) && r.id.length <= 40 ? r.id : `question${n + 1}`,
    header: (r.header || r.question).slice(0, BATCH_LIMITS.headerChars).trim(),
    question: r.question.slice(0, 240), lead: r.lead.slice(0, 240),
    pick: kept.some((k) => k.i === r.pick) ? r.pick : kept[0]?.i ?? null,
  }, control, kept);
  return 'q' in card ? card.q : null;
}

/** A round repaired past its two send-backs (`repairQuestion`): the first four questions left, none repeating one before it, each with an id of its own. */
export function repairRound(sent: QuestionIn[], asked: readonly BatchQuestion[], rules: RoundRules = APP_ROUND, max = MAX_QUESTIONS): BatchQuestion[] {
  const round: BatchQuestion[] = [];
  for (const [n, r] of sent.map(readQuestion).entries()) {
    if (round.length >= max) break;
    const q = repairQuestion(r, n, asked, rules);
    if (!q || round.some((x) => overlap(x.question, q.question) >= REPEAT_AT)) continue;
    let id = q.id;
    for (let k = 2; round.some((x) => x.id === id); k++) id = `${q.id.slice(0, 36)}${k}`;
    round.push({ ...q, id });
  }
  return round;
}

/* ---------- the tools ---------- */

const ASK_BATCH = `End this run by showing the person ONE round of questions, all at once on one card (a tab each, and a Review tab). Ask first, then plan: after the description, write what you understood (app.name and app.oneLiner in your own words, the context, the modules and roles it makes clear), then ask what changes what gets built and the description leaves open: how people sign in and get their accounts, the look and the brand, the roles and what each may do, how the work moves, the rules. Usually 2 to 4 questions, at most ${MAX_QUESTIONS}; none only when the description settles every one of these (then write the whole Brief and call finish instead). After the first round's answers, ask a second, short round only for something new the answers opened, never again what the first asked; there is no third. ask_batch is sent back until app.name and app.oneLiner are written. \`recap\` (optional): your read-back; the words you wrote before your first tool call are used when you leave it out. Each question: \`id\` (camelCase: "missedVisits"), \`header\` (the tab, at most ${BATCH_LIMITS.headerChars} characters: "Missed visits"), \`question\` (one sentence of at most ${ASK_LIMITS.questionWords} words), \`lead\` (optional: one line of at most ${ASK_LIMITS.leadWords} words saying why it matters), the \`dimension\` it settles, \`about\` (optional: page:<screen key>, role:<role key> or rec:<record key>), \`control\` (how the person answers: an object with a \`kind\`, below), \`suggestions\` (the answers: each a \`label\` of at most ${ASK_LIMITS.labelWords} words in the person's voice and a \`detail\` of at most ${ASK_LIMITS.detailWords} words saying what Studio builds when it is picked), and your recommended pick, which starts selected (a blank answer keeps it). The kinds: {"kind":"choice"} one of ${BATCH_LIMITS.optionsMin}–${BATCH_LIMITS.optionsMax} answers, \`pick\` the index (from 0) of yours; {"kind":"confirm"} exactly 2 answers, the yes first, \`pick\` yours; {"kind":"multi","on":[0,2]} any of ${BATCH_LIMITS.optionsMin}–${BATCH_LIMITS.optionsMax} answers, \`on\` the indexes of the ones you propose; {"kind":"scale","at":1} ${BATCH_LIMITS.scaleMin}–${BATCH_LIMITS.scaleMax} answers in order, least to most, \`at\` yours; {"kind":"number","min":15,"max":90,"step":5,"value":45,"unit":"minutes","marks":[{"at":30,"label":"Half hour"}]} a quantity with no answers, \`value\` yours, on a step, \`unit\` at most ${CONTROL_LIMITS.unitWords} words, \`marks\` optional. Never an answer "Other", "Decide for me" or "Not sure" (the card has an Other box and Let Studio decide), never Google, Apple or other social sign-in (people sign in with an email and a password), and never a question about the demo data: Studio makes it.`;

const FINISH = `End the interview: the Brief is whole and buildable, and nothing that changes the build is a guess. \`summary\`: two plain sentences on what the app will do, for the person. \`decided\`: up to ${FORM_LIMITS.decided} short lines naming the notable decisions you made that the person may want to check ("Staff are invited by the owner; customers sign up themselves", "No alerts: nothing in the work needs them"), not a list of everything; when the person neither said how people get in nor answered a question about it, how they get in is one of them. finish checks the Brief first and sends back what still needs writing.`;

/** What a tool answers: words for the model, and whether the call did nothing. */
export const ok = (text: string): ToolReply => ({ content: [{ type: 'text', text }] });
export const refuse = (text: string): ToolReply => ({ content: [{ type: 'text', text }], isError: true });
export const OVER = 'The run is over; stop here.';

export type ToolsIn = {
  brief: Brief;
  /**
   * open (the default): all three tools work; answers: ask_batch works for a follow-up round until `MAX_ROUNDS` have been asked (`round`), and is refused
   * after; edit: only update_brief works.
   */
  mode?: 'open' | 'answers' | 'edit';
  /** An answers run's round (1 or 2): how many rounds have been asked (by default 1). None in an open run. */
  round?: number;
  /** The questions of the rounds already answered: a follow-up never asks one again. */
  asked?: readonly BatchQuestion[];
  /** The person's own words: the one-liner must not be them as typed (`rawOneLiner`). */
  description?: string;
  /** Whether the person said how people get in (`saysSignIn`) or answered a round's question about it (`asksSignIn`); by default, whether the description says or `asked` asked it. */
  signInSaid?: boolean;
  out: (e: Record<string, unknown>) => void;
  log: (m: string) => void;
};

/**
 * The tools of a run over `o.brief` (update_brief, ask_batch, finish), the handlers of what streams (`writing`, `say`, `tool`, `question`, `patch`), and the state
 * they share: the run's Brief as patches change it, how it ended (`ended`: asked, finished, or not yet), how many patches it recorded, and its read-back (`said`).
 * Exported so a test can call the handlers; `main` hands them to the engine. `out` prints an event, `log` a line on stderr.
 */
export function interviewTools(o: ToolsIn) {
  const { out, log } = o;
  const mode = o.mode ?? 'open';
  const description = o.description ?? '';
  const asked = o.asked ?? [];
  const signInSaid = o.signInSaid ?? (saysSignIn(description) || asksSignIn(asked));
  // whether this run may ask a round: an open run, and an answers run until the last round has been asked
  const asks = mode === 'open' || (mode === 'answers' && askedOf({ mode, asked: o.round }) < MAX_ROUNDS);
  const batch = mode === 'open' ? 1 : askedOf({ mode: 'answers', asked: o.round }) + 1;
  let brief = o.brief;
  // A depth the person picked is theirs: patches may not change it.
  const lockedDepth = brief.context.depthLocked ? brief.context.depth : null;
  let ended: 'asked' | 'finished' | null = null;
  let recorded = 0;
  let updateRefused = false, updateSentBack = false;   // the last update_brief applied nothing and has not been redone since; a call that ends the run was sent back for it
  let askRejected = 0, finishRejected = 0;
  let started = false;   // a tool call has started: only the words written before it are the read-back
  let said = '', saidIn: string | null = null;   // the read-back so far, and the block its last words were written in
  let shown = 0;   // questions printed while a round was written, since the last retract

  const retract = () => { out({ type: 'retract' }); shown = 0; };
  /** A skeleton that still has problems past the send-backs, switched off when that makes the Brief approvable (the data model and workflows are then designed after Approve). */
  const switchOff = (by: string) => {
    const off = skeletonOff(brief);
    if (!off) return;
    brief = off;
    recorded++;
    out({ type: 'brief.patch', path: 'skeleton', value: 0 });
    log(`${by}: the skeleton still had problems after two send-backs, so the brief is written with skeleton 0`);
  };
  /**
   * The send-back for an update_brief that applied nothing (once a run): what it meant to write is not in the Brief, and the call that ends the run would leave
   * it out. A second such call goes on, whatever happened, because a run always ends.
   */
  const notWritten = (call: 'ask_batch' | 'finish'): ToolReply | null => {
    if (!updateRefused || updateSentBack) return null;
    updateSentBack = true;
    return refuse(`Your last update_brief changed nothing: every patch in it was refused, so what you meant to write is not in the Brief yet, and ${call} ends the run without it. Call update_brief again with the patches corrected, then call ${call} again.`);
  };

  const updateBrief = engineTool(
    'update_brief',
    `Apply changes to the Brief. A patch sets the value at a dot path ("-" appends to an array; value_json is the new value as JSON text), or with op "remove" takes out the list item at the path whose words are \`match\` (a rule’s text, a notification’s trigger, a question), or an object key; with no match it takes out the item at that index. Also an optional \`note\`: at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters, in the person’s words, saying what you just wrote down ("Noted as a rule"); the person sees it. Returns the new coverage and any lint problems, and, while the Brief is still being written, \`next\`: the part the person watches appear next, for your next update_brief.`,
    { patches: z.array(toolPatch), note: z.string().optional() },
    async ({ patches, note }) => {
      if (ended) return refuse(OVER);
      const rejected: { path: string; reason: string }[] = [];
      let applied = 0;
      // A note that is too long or is not plain words is left out (the patches are not): it is never a reason to send the call back.
      let owed = noteOf(note);
      for (const p of patches) {
        const removing = p.op === 'remove';
        let value: unknown;
        if (!removing) {
          if (p.value_json === undefined) { rejected.push({ path: p.path, reason: 'value_json is needed to set a value' }); continue; }
          try { value = readJsonField(p.value_json); } catch { rejected.push({ path: p.path, reason: 'value_json is not valid JSON' }); continue; }
        }
        const kept = keepDepth(removing ? { op: 'remove', path: p.path, ...(p.match === undefined ? {} : { match: p.match }) } : { path: p.path, value }, lockedDepth);
        if (typeof kept === 'string') { rejected.push({ path: p.path, reason: kept }); continue; }
        const patch: BriefPatch = kept;
        try {
          brief = applyPatch(brief, patch);
          applied++;
          recorded++;
          out({ type: 'brief.patch', ...patch, ...(owed ? { note: owed } : {}) });
          owed = null;
        } catch (e) {
          const why = e instanceof z.ZodError ? e.issues.slice(0, 3).map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : (e as Error).message;
          rejected.push({ path: p.path, reason: why.slice(0, 300) });
        }
      }
      const cov = coverage(brief);
      out({ type: 'coverage', ...cov });
      const items = lint(brief);
      // the part the film shows next, while the Brief is written in its order (a change records what it was asked, and has none). An open run asks first:
      // once what it understood is written, the round comes before the rest of the plan
      const film = mode === 'edit' ? null : nextInFilm(brief);
      const next = film && mode === 'open' && understood(brief, description)
        ? `ask_batch: what you understood is written, so ask your round now; only when the description settles everything material, go on with ${film}`
        : film;
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        // a skeleton Brief (skeleton: 1) is also held to the generator's own schemas, once its own checks pass
        blocking: [...items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`), ...skeletonProblems(brief, items)],
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        ...(unrecordedComponents(brief).length ? { unrecordedComponents: unrecordedComponents(brief) } : {}),
        ...(next ? { next } : {}),
      };
      updateRefused = applied === 0 && rejected.length > 0;
      return { content: [{ type: 'text', text: JSON.stringify(report) }], isError: updateRefused };
    },
  );

  const askBatch = engineTool(
    'ask_batch',
    ASK_BATCH,
    // `questions` may come as JSON text, as `value_json` does; each question is loose (see `questionIn`)
    { recap: z.string().nullish(), questions: z.preprocess(fromText, z.array(questionIn)) },
    async ({ recap, questions }) => {
      if (ended) return refuse(OVER);
      if (!asks) return refuse(mode === 'answers' ? 'This was the last round: decide what is still open yourself, then call finish.' : 'This run is a change: record it with update_brief, then stop.');
      const back = notWritten('ask_batch');
      if (back) { retract(); return back; }
      const sent = Array.isArray(questions) ? questions : [];
      // what Studio understood is on the page beside the questions, so it is written first; the rest of the plan comes after the answers
      const unwritten = (gaps: string[]) => `Write what you understood first, so the person sees it beside the questions: ${gaps.join('; ')}. Put these right with update_brief (none of them is a question for the person).`;
      const gaps = sent.length ? understandingGaps(brief, description) : [];
      let round: BatchQuestion[];
      if (askRejected < 2) {
        const got = gaps.length ? { fault: unwritten(gaps) } : checkRound(sent, asked);
        if ('fault' in got) {
          askRejected++;
          retract();   // the questions shown while it was written are taken away
          return refuse(`${got.fault} Then call ask_batch again.`);
        }
        round = got.round;
      } else {
        // Past two send-backs the round is repaired, not refused again, so a run always ends. What Studio understood is still sent back for as long as it is
        // not written: the page shows it beside the questions, and the run's model turns bound it.
        if (gaps.length) { retract(); return refuse(`${unwritten(gaps)} Then call ask_batch again.`); }
        round = repairRound(sent, asked);
        if (!round.length) { retract(); return refuse('Nothing is left to ask: call finish.'); }
      }
      ended = 'asked';
      out({ type: 'questions', batch, recap: (textOf(recap) || said.trim()).slice(0, FORM_LIMITS.recapChars), questions: round });
      return ok('ok — the questions are shown; the run is over. Stop here.');
    },
  );

  const finish = engineTool(
    'finish',
    FINISH,
    { summary: z.string(), decided: lineList.nullish() },
    async ({ summary, decided }) => {
      if (ended) return refuse(OVER);
      if (mode === 'edit') return refuse('This run is a change: record it with update_brief, then stop.');
      const back = notWritten('finish');
      if (back) return back;
      const lines = [...new Set((Array.isArray(decided) ? decided : [decided]).map(textOf).filter(Boolean))];
      const gaps = finishGaps(brief, description, { decided: lines, signInSaid });
      // sent back twice at most, so a run always ends
      if (gaps.length && finishRejected < 2) {
        finishRejected++;
        const fix = gaps.filter((g) => g !== SIGN_IN_DECIDED);
        return refuse([
          fix.length ? `The brief isn’t finished yet: ${fix.join('; ')}. Put these right with update_brief, deciding what the person did not say (none of them is a question).` : '',
          gaps.includes(SIGN_IN_DECIDED) ? 'The person didn’t say how people get in, so that was your call: name it in `decided` ("Staff are invited by the owner; customers sign up themselves").' : '',
          'Then call finish again.',
        ].filter(Boolean).join(' '));
      }
      if (skeletonLeft(brief).length) switchOff('finish');
      if (shown) retract();   // questions shown while a round was written that was never sent
      // the way in Studio chose is always among what it decided, when the person never said it: written from the Brief when the model named none
      const signIn = signInSaid || lines.some((d) => SAYS_SIGN_IN.test(d)) ? null : signInWords(brief);
      const told = signIn ? [...lines.slice(0, FORM_LIMITS.decided - 1), signIn] : lines.slice(0, FORM_LIMITS.decided);
      ended = 'finished';
      out({ type: 'finish', summary: (textOf(summary) || brief.app.oneLiner.trim()).slice(0, FORM_LIMITS.summaryChars), decided: told, ready: briefReady(brief) });
      return ok('ok — the interview is done. Stop here.');
    },
  );

  /** What the model is writing, as the engine says it (src/writing.ts): printed until the run has asked or finished, and not after. */
  const writing = (w: Writing) => { if (!ended) out({ type: 'writing', ...w }); };
  /** The read-back as it is written: only the words before the first tool call, a blank line between two blocks of them; never in a change. */
  const say = (delta: string, block: string) => {
    if (ended || started || mode === 'edit' || !delta) return;
    if (saidIn !== null && block !== saidIn && said.trim()) { said += '\n\n'; out({ type: 'say', text: '\n\n' }); }
    saidIn = block;
    said += delta;
    out({ type: 'say', text: delta });
  };
  /** A tool call started: the read-back is over. */
  const tool = (_name: string) => { started = true; };
  /** A question of a round as it is written, when it has its tab and its words: the card fills in before the round is checked (never in a run that can't ask). */
  const question = (index: number, raw: unknown) => {
    if (ended || !asks) return;
    const q = (raw && typeof raw === 'object' ? raw : {}) as { header?: unknown; question?: unknown };
    const header = textOf(q.header), text = textOf(q.question);
    if (typeof q.header !== 'string' || typeof q.question !== 'string' || !header || !text) return;
    shown++;
    out({ type: 'question', index, header: header.slice(0, BATCH_LIMITS.headerChars), text });
  };
  /** What a patch notes, in plain words, as it is written (`describePatch`); nothing for a removal, or a patch whose words say nothing worth a line. */
  const patch = (raw: unknown) => {
    if (ended) return;
    const p = (raw && typeof raw === 'object' ? raw : {}) as { path?: unknown; op?: unknown; value_json?: unknown; value?: unknown };
    if (typeof p.path !== 'string' || !p.path || p.op === 'remove') return;
    let value: unknown;
    try { value = readJsonField(p.value_json ?? p.value); } catch { return; }
    const text = describePatch(p.path, value);
    if (text) out({ type: 'noted', text });
  };

  return {
    updateBrief, askBatch, finish, writing, say, tool, question, patch,
    get ended() { return ended; }, get recorded() { return recorded; }, get brief() { return brief; }, get said() { return said; },
  };
}

/* ---------- the run ---------- */

/** An open or an answers run: the read, the Brief, then the round or the end (see the header). */
async function runPlan(input: ReturnType<typeof readPlanInput>, signal: AbortSignal) {
  const initial = briefSchema.parse(input.brief);
  const answered = [...(input.earlier ?? []), ...(input.round ? [input.round] : [])];
  const asked = answered.flatMap((r) => r.questions);
  const round = askedOf(input);
  // how people get in is the person's when they said it themselves (the description, their own words in the answers, their notes, an older interview) or
  // answered a round's question about it
  const signInSaid = saysSignIn([input.description, ...answered.flatMap((r) => [...r.answers.map((a) => a.other), r.note])], input.legacy) || asksSignIn(asked);
  const tools = interviewTools({ brief: initial, mode: input.mode, round, asked, description: input.description, signInSaid, out, log });
  const res = await engineFor()({
    system: SYSTEM,
    prompt: context(initial, input.version, input),
    // the last round's answers have no ask_batch: there is no third round
    tools: input.mode === 'open' || round < MAX_ROUNDS ? [tools.updateBrief, tools.askBatch, tools.finish] : [tools.updateBrief, tools.finish],
    // an answers run writes the whole plan now, as an open run that asks nothing does
    maxTurns: 20,
    signal,
    onThinking: (text) => out({ type: 'thinking', text }),
    onWriting: tools.writing,
    onSay: tools.say,
    onTool: tools.tool,
    onPatch: tools.patch,
    onQuestion: tools.question,
    done: () => tools.ended !== null,
    // on Claude Code the query ends right after the round or the end is printed: the model is not woken to read "the run is over"
    endOnDone: true,
  });
  if (signal.aborted) process.exit(2);
  if (res.turns > 0) out({ type: 'usage', turns: res.turns, costUsd: res.costUsd, spend: res.spend });
  // what the run came for stands, however its engine ended
  if (tools.ended) process.exit(tools.ended === 'finished' ? 0 : 3);
  if (res.stopped === 'auth' || res.stopped === 'error') {
    log(res.message ?? res.stopped);
    out({ type: 'error', message: res.stopped === 'auth' && res.message ? res.message : STOPPED });
    process.exit(1);
  }
  log(`the run ended with neither questions nor a finish${res.stopped ? ` (${res.message ?? res.stopped})` : ''}`);
  out({ type: 'error', message: STOPPED });
  process.exit(2);
}

/** A change (`--mode edit`): update_brief only. It is never "done" early: it ends when the model stops, so a second update_brief (for a problem the first reports) is not lost. */
async function runEdit(input: z.infer<typeof editInputSchema>, signal: AbortSignal) {
  const initial = briefSchema.parse(input.brief);
  const tools = interviewTools({ brief: initial, mode: 'edit', out, log });
  const res = await engineFor()({
    system: SYSTEM + EDIT_ADDENDUM,
    prompt: editContext(initial, input.version, input.transcript, input.edit, input.open, input.target as Resolved | undefined),
    tools: [tools.updateBrief],
    maxTurns: 6,
    signal,
    onThinking: (text) => out({ type: 'thinking', text }),
    onWriting: tools.writing,
    onPatch: tools.patch,
    done: () => false,
  });
  if (signal.aborted) process.exit(2);
  if (res.turns > 0) out({ type: 'usage', turns: res.turns, costUsd: res.costUsd, spend: res.spend });
  if (res.stopped === 'auth' || res.stopped === 'error') {
    log(res.message ?? res.stopped);
    out({ type: 'error', message: res.stopped === 'auth' ? res.message : 'The interview stopped unexpectedly. Try the change again.' });
    process.exit(1);
  }
  const failed = !res.ok && !tools.recorded;
  if (failed) out({ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' });
  process.exit(failed ? 2 : 0);
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1] || (modeAt !== -1 && !edit)) { log('usage: interviewer.ts --input <file.json> [--mode edit]'); process.exit(1); }
  const problem = authProblem() ?? modelProblem(['INTERVIEW'], ['INTERVIEW']);
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }
  const raw = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'));
  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());
  if (edit) await runEdit(editInputSchema.parse(raw), abort.signal);
  else await runPlan(readPlanInput(raw), abort.signal);
}

if (import.meta.main) main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: edit ? 'The interview stopped unexpectedly. Try the change again.' : STOPPED }); process.exit(1); });
