/**
 * The STUDIO Interviewer: one turn per answer, spawned by the API. It runs on the Claude API or on Claude Code (src/engine.ts).
 *
 *   bun studio/builder/src/interviewer.ts --input <file.json> [--mode edit]
 *
 * The input file is { brief, version, transcript: [{role, text, dimension?, lead?, detail?, suggestions?, details?, control?}], answer, answerDetail?, picked? } (`lead`: the lines a question
 * said before it; `detail` and `answerDetail`: the second line of the suggestion an answer is, for a past answer and for the latest; `suggestions`, `details` and `control`: what
 * a question of Studio's offered, which `told` prints beside it; `picked`: { option, applied } or, for a `multi`, { options, applied }). The model gets two tools,
 * update_brief and ask; this script applies patches to its own copy of the Brief (studio-shared) so
 * the tool result can report coverage and lint, and prints NDJSON on stdout for the API to persist
 * and relay:
 *   {type:'brief.patch', path, value | op:'remove', match?, note?} · {type:'coverage', ...}
 *   {type:'ask', question, lead, dimension, suggestions, details, label, about, control?, focus?}
 *   {type:'usage', turns, costUsd, spend} · {type:'error', message}
 * `note` is on the first patch of an update_brief that gave one: a few words saying what was written down. A question comes in pieces (`lead`:
 * short lines before it; `suggestions`: the labels of the answers, and `details` their second lines, null for none; `control`: how the person answers, one of the six
 * kinds of studio-shared `ask-control`, and `focus`: the words of the question it turns on, each only when there is one). The model gives `on` and `at` as indexes into its own
 * list of answers: they are moved to the answers that were kept (`answersKept`: the kind's most, then a "Decide for me" last, on a choice or a words). A control comes as an
 * object, or as JSON text of one (`parseControl`; text that is not JSON is a fault); a `null` or text sub-field is read as what it holds (`looseControl`). A control that breaks a rule is sent back
 * once, then repaired and printed, keeping its kind where it can (`repairControl`; with no answers it is `words`).
 * After `ask` the model calls preview_answers once: for each suggestion, the patches it would make if the person sent that suggestion as written
 * (checked here against the brief as it stands, so each is applied as written when the suggestion is picked): {type:'effects', effects: (BriefPatch[] | null)[]}.
 * After a `multi` every answer needs its set and each patch must stand alone (an append, or a removal by its words): sent back once, then {type:'effects', effects: []}.
 * There is nothing to preview after a `number` or a `words` question with no answers: the turn ends with ask. update_brief is closed once ask has been called.
 * The Brief is written as a skeleton (`skeleton: 1`, prompt/interviewer.md), turn by turn and paced as if it had none (its problems are never a question). A wrap-up
 * goes only for a brief that is ready to review and has what the build needs (`wrapGaps`); sent back twice with skeleton problems left, the skeleton is switched off
 * (`skeletonOff`, printed as {type:'brief.patch', path:'skeleton', value:0}) and the wrap-up goes: such a Brief is built in two jobs.
 * Exit 0 when ask was called, 2 when the turn ended without a question, 1 on a crash or bad input.
 *
 * `--mode edit`: the person wrote something into the brief (a sentence of their own, "Take out: …"). The input is
 * { brief, version, transcript, edit, open, target? } (`open`: the open question's words, or null; `target`: what the person pointed at, a `Resolved`); the model gets update_brief only and asks
 * nothing, so the question on the screen stays unanswered. Exit 0 when the run ends, 2 when it failed having recorded nothing.
 * Auth follows STUDIO_CLAUDE_AUTH (src/auth.ts): by default the Claude subscription logged in here, through Claude Code; with a key, the Claude API (src/engine.ts).
 * Besides those lines it prints {type:'thinking', text}: the newest whole sentence of the model's thinking, at most one every 900 ms.
 * And {type:'writing', path, name?, remove?} while the model is still writing its calls (src/writing.ts): one for each patch of update_brief once its object is whole in the
 * streamed input (`path` as written, `name` the title or label of what it adds, `remove: true` for a removal), and {type:'writing', path:'ask'} when ask starts.
 * They come before the tool runs and change nothing in the brief: the patches are still validated and printed as brief.patch by the tool. None is printed once ask has run.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { APPROVE_AT, ASK_KINDS, componentLines, unrecordedComponents, ASK_LIMITS, CONTROL_LIMITS, DEPTH_QUESTIONS, DIMENSIONS, NOTE_MAX, answersKept, choiceFault, applyPatch, briefReady, controlOf, controlSaid, isDecide, heldTwins, briefSchema, coverage, keepDepth, lint, maxAnswers, overLimit, parseControl, previewEffects, isBlocked, questionsLeft, readControl, readFocus, readJsonField, sayable, stageOf, type AskControl, type AskKind, type Brief, type BriefPatch, type DimensionKey, type LintItem, type Resolved } from 'studio-shared';
import { authProblem } from './auth.ts';
import { engineFor, engineTool, toolPatch, lineList } from './engine.ts';
import { modelProblem } from './models.ts';
import { supportedFonts } from './fonts.ts';
import { compileBrief, skeletonProblems } from './skeleton-check.ts';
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
/** `--mode edit`: the person wrote into the brief; see the header. */
const edit = modeAt !== -1 && process.argv[modeAt + 1] === 'edit';
const AGAIN = edit ? 'Try the change again.' : 'Send your answer again.';

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[interviewer] ${m}\n`);

const baseInput = z.object({
  brief: z.unknown(),
  version: z.number(),
  // `suggestions`, `details` and `control` are what a question of Studio's offered; `control` is read, never trusted (`controlOf`)
  transcript: z.array(z.object({ role: z.string(), text: z.string(), dimension: z.string().nullable().optional(), lead: z.array(z.string()).nullish(), detail: z.string().nullish(), suggestions: z.array(z.string()).nullish(), details: z.array(z.string().nullable()).nullish(), control: z.unknown().optional() })),
});
/**
 * `picked`: the answer is a suggestion the person picked (`option`), or the answers of a `multi` (`options`, none for "None of these"), and its effect (these patches) is
 * already in `brief` (the API applied it before this run).
 * `answerDetail`: the second line of the suggestion the answer is, when it had one (picked or not).
 */
const pickedSchema = z.union([z.object({ option: z.number(), applied: z.array(z.unknown()) }), z.object({ options: z.array(z.number()), applied: z.array(z.unknown()) })]);
type Picked = z.infer<typeof pickedSchema>;
const inputSchema = baseInput.extend({ answer: z.string(), answerDetail: z.string().nullish(), picked: pickedSchema.optional() });
/** `target`: what the person pointed at, resolved by the API (a `Resolved`); read by `targetBlock`, which drops what is not one. */
const editInputSchema = baseInput.extend({ edit: z.string().min(1), open: z.string().nullable(), target: z.unknown().optional() });
type Line = z.infer<typeof inputSchema>['transcript'][number];

/** The system prompt's addendum for an edit (`--mode edit`): the words are the person's own change to the brief, not an answer. */
const EDIT_ADDENDUM = '\n\n## This turn\nThis turn is an edit the person wrote into the brief. Record it. Don’t ask anything; the question on the screen stays unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it. If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing. Use only update_brief: there is no ask and no preview_answers this turn.';

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes'.split(' '));
const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

/** Share of the smaller turn's words that the other one also has (0–1); 0 when the smaller has too few words to tell a repeat from a short question. */
function overlap(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (Math.min(x.size, y.size) < REPEAT_MIN_WORDS) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size);
}

const REPEAT_AT = 0.6;
/** A turn with fewer content words than this is never a repeat: "Is that the right set?" is not "Is that the right set of roles?". */
const REPEAT_MIN_WORDS = 4;
const REVIEW_CHIP = 'Review the brief';

/** What an `update_brief` note may say to the person: plain words, at most `ASK_LIMITS.noteWords` of them and `NOTE_MAX` characters; `null` for one that is not. */
const noteOf = (note: string | undefined) => { const n = sayable(note, NOTE_MAX); return n && n.split(/\s+/).length <= ASK_LIMITS.noteWords ? n : null; };

/** The closing line: the chip the prompt asks for ("Review the brief", exactly), or words (in the lead or the question) that say the brief is ready to review or approve. */
export const wrapsUp = (question: string, suggestions: readonly string[]) =>
  suggestions.some((s) => s.trim().toLowerCase() === REVIEW_CHIP.toLowerCase()) || /\bready to (review|approve)\b/i.test(question);

/** The Brief as the interview paces it: its skeleton set aside, so what the data model still lacks is never a question for the person (the skeleton costs them nothing). */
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

// ponytail: word lists (his interviewer's), so a question "who has access…" counts as asked; tighten them if a real run shows a miss
/** Words that show the person said how people get in. */
const SAYS_SIGN_IN = /\b(sign[- ]?(in|up|on)|log[- ]?in|login|logs? in|accounts?|password|invite[sd]?|register|no (login|sign[- ]?in)|without (a )?(login|sign[- ]?in))\b/i;
/** A question about how people get in. */
const ASKS_SIGN_IN = /\b(sign[- ]?(in|up)|log[- ]?in|login|accounts?|password|access|invite|get in|join)\b/i;

/** Whether sign-in was asked (a question of Studio's about how people get in, its answers included) or said in the person's own words (`answer`: the latest). */
export const signInSettled = (transcript: Line[], answer: string) =>
  SAYS_SIGN_IN.test(answer) || transcript.some((m) => (m.role === 'STUDIO' ? ASKS_SIGN_IN.test([...(m.lead ?? []), m.text, ...(m.suggestions ?? [])].join(' ')) : SAYS_SIGN_IN.test(m.text)));

/** Whether `app.oneLiner` is still the person's request as typed (`request`: their first words), or no sentence of Studio's (empty, too long, "I want…"). */
export function rawOneLiner(b: Brief, request: string) {
  const one = b.app.oneLiner.trim();
  return !one || request.trim().startsWith(one.replace(/…$/, '')) || one.split(/\s+/).length > 30 || /^(i|we)\b/i.test(one);
}

const SIGN_IN_GAP = 'Sign-in: nobody has said how people get in and no question asked it';

/**
 * What the build needs that keeps a wrap-up at the approval line from going through (besides the lint): the skeleton's problems, a role with no way
 * in, sign-in never asked or said, a one-liner that is the request as typed. Each a line that says what to put right; none: it goes. `answer`: the latest answer;
 * the person's request is the transcript's first line of theirs, or the answer on the opening turn.
 */
export function wrapGaps(b: Brief, transcript: Line[], answer: string): string[] {
  const request = transcript.find((m) => m.role !== 'STUDIO')?.text ?? answer;
  return [
    ...skeletonLeft(b),
    // in the lint's own words (it says them once a role has its way in), so a wrap-up told both is told once
    ...b.roles.filter((r) => !b.access.signUp.some((s) => s.role === r.key)).map((r) => `Sign-in: Say how ${r.label} gets an account`),
    ...(signInSettled(transcript, answer) ? [] : [SIGN_IN_GAP]),
    ...(rawOneLiner(b, request) ? ['app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does'] : []),
  ];
}

/** What a refused wrap-up is told: what to put right without asking, or that this turn's question is the sign-in one (whose answer says how each role gets in). */
function gapsSaid(gaps: string[]) {
  const signIn = gaps.includes(SIGN_IN_GAP);
  const fixes = gaps.filter((g) => g !== SIGN_IN_GAP && !(signIn && g.startsWith('Sign-in: Say how')));
  const fix = fixes.length ? ` Put these right with update_brief, deciding what the person did not say (none of them is a question for the person): ${fixes.join('; ')}.` : '';
  const next = signIn
    ? ` ${SIGN_IN_GAP}: instead of the wrap-up, ask the sign-in question now (see "Sign-in and accounts"); the wrap-up comes the turn after.`
    : ' Then call ask again with the wrap-up.';
  return `The brief is not ready to wrap up yet.${fix}${next} Until then, do not say it is ready or offer "${REVIEW_CHIP}".`;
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
 * The transcript as the model reads it: each question with the lines it said before it and, on its own line, what it offered (`controlSaid`: the answers with their second
 * lines, and the ones proposed, Studio's own pick or the range), each answer with its second line. So words typed in place of a control can be read.
 */
const told = (transcript: Line[]) => transcript.flatMap((m) => {
  if (m.role !== 'STUDIO') return [`Person: ${said(m.text, m.detail)}`];
  const suggestions = m.suggestions ?? [], control = controlOf({ control: m.control, suggestions });
  return [`Studio [${m.dimension ?? '?'}]: ${whole(m.lead, m.text)}`, ...(control ? [controlSaid(control, suggestions, m.details)] : [])];
}).join('\n');

/** What the model is told of a pick: a suggestion (1-based, as it numbers them), several of a `multi`, or none of them. */
const pickedTag = (p: Picked) => 'option' in p
  ? `<picked option="${p.option + 1}">The person picked this suggestion; its effect is already in the brief (${JSON.stringify(p.applied)}); record only what it implies beyond that.</picked>`
  : p.options.length
    ? `<picked options="${p.options.map((i) => i + 1).join(', ')}">The person picked these suggestions; their effects are already in the brief (${JSON.stringify(p.applied)}); record only what they imply beyond that.</picked>`
    : '<picked options="">The person wants none of them (none of the suggestions you offered): nothing was applied to the brief; record what that tells you.</picked>';

export function context(brief: Brief, version: number, transcript: Line[], answer: string, picked?: Picked, answerDetail?: string | null) {
  const cov = coverage(brief);
  const items = lint(brief);
  const stage = stageOf(brief, cov);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const asked = transcript.filter((m) => m.role === 'STUDIO');
  const recent = asked.slice(-3).map((m) => m.dimension ?? '?').join(', ') || 'none yet';
  const c = brief.context;
  const [lo, hi] = DEPTH_QUESTIONS[c.depth];
  // every question asked so far has its answer by now: the latest answer is the last one's. Paced with the skeleton set aside: its problems are the model's to fix, never a question
  const left = questionsLeft(withoutSkeleton(brief), asked.length);
  const togo = left
    ? `about ${left} more question${left === 1 ? '' : 's'} to go (the person sees this estimate); the brief is NOT ready to review yet (coverage ${cov.total}% of the ${APPROVE_AT}% it needs), so keep asking and do not wrap up, whatever the target is${cov.total >= APPROVE_AT && isBlocked(items) ? '; the blocking lines in <lint> are yours to put right with update_brief, never a question' : ''}`
    : skeletonLeft(brief).length
      ? 'none left: the brief is ready to review once its skeleton checks: first fix every "Data model:" line in <lint> with update_brief (none of them is a question for the person), then wrap up'
      : 'none left: the brief is ready to review';
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}" depth="${c.depth}" depthChosenByPerson="${c.depthLocked}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    `<stage number="${stage.number}" of="${stage.of}">${stage.label}${stage.focus ? ` — focus: ${stage.focus}` : ''}</stage>`,
    `<progress>${asked.length} question${asked.length === 1 ? '' : 's'} asked so far; ${togo}; target for ${c.depth} depth${c.depthLocked ? ' (chosen by the person — keep it)' : ''} is ${lo}–${hi}. Last asked about: ${recent}.</progress>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${lintSaid(brief, items)}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<latest_answer>\n${said(answer, answerDetail)}\n</latest_answer>`,
    ...(picked ? [pickedTag(picked)] : []),
    'Record what the latest answer tells you with update_brief, then call ask with the next question, then preview_answers.',
  ].join('\n\n');
}

/** What an edit turn reads: the brief as it stands, the open question (which this edit does not answer) and the person's words. */
function editContext(brief: Brief, version: number, transcript: Line[], change: string, open: string | null, target?: Resolved) {
  const cov = coverage(brief);
  const items = lint(brief);
  const dims = DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}" depth="${c.depth}">industry: ${c.industry || '?'} · scale: ${c.scale || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${lintSaid(brief, items)}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<open_question>${open ?? 'none'}</open_question>`,
    `<edit>\n${change}\n</edit>`,
    targetBlock({ target }),
    'Record what the edit tells you with update_brief, then stop. “Take out: …” means remove that sentence: a patch with op "remove", its path and its words as match. Don’t ask anything.',
  ].filter(Boolean).join('\n\n');
}

/** The kind of control the model named (as an object, or as JSON text of one): one of the six, else a choice (what the page draws when it cannot read a control). */
const kindOf = (raw: unknown): AskKind => ASK_KINDS.find((k) => k === (parseControl(raw).value as { kind?: unknown } | null)?.kind) ?? 'choice';

/** A patch of a `multi` answer's preview that holds whatever the other answers are: an append, or a removal by its words. */
const standsAlone = (p: BriefPatch) => (p.op === 'remove' ? p.match !== undefined : p.path.endsWith('.-'));

/**
 * The three tools of an interview turn over `o.brief`, with the state they share (the turn's brief as patches change it, whether `ask` was called, how many
 * patches were recorded). Exported so a test can call the handlers; `main` hands them to the model. `out` prints an event, `log` a line on stderr.
 * `answer`: the latest answer (what a wrap-up's sign-in check reads besides the transcript; none in an edit).
 */
export function interviewTools(o: { brief: Brief; transcript: Line[]; answer?: string; out: (e: Record<string, unknown>) => void; log: (m: string) => void }) {
  const { out, log } = o;
  let brief = o.brief;
  // A depth the person picked is theirs: patches may not change it.
  const lockedDepth = brief.context.depthLocked ? brief.context.depth : null;
  let asked = false;
  let shown: string[] = [];   // the labels of the suggestions ask sent
  let given = 0, shownAt: number[] = [];   // the list the model gave ask (its length) and where each shown one stood in it: preview_answers names a suggestion by that index
  let shownKind: AskKind | null = null;   // the kind of control ask printed (none: null)
  let previewed = false, previewSentBack = false;   // preview_answers ended the turn; its multi previews were sent back
  let recorded = 0;
  let updateRefused = false, updateSentBack = false;   // the last update_brief applied nothing and has not been redone since; ask was sent back for it

  const updateBrief = engineTool(
    'update_brief',
    `Apply changes to the Brief. A patch sets the value at a dot path ("-" appends to an array; value_json is the new value as JSON text), or with op "remove" takes out the list item at the path whose words are \`match\` (a rule’s text, a notification’s trigger, a question), or an object key; with no match it takes out the item at that index. Also an optional \`note\`: at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters, in the person’s words, saying what you just wrote down ("Noted as a rule"); the person sees it. Returns the new coverage, the current interview stage and its focus, and any lint problems.`,
    { patches: z.array(toolPatch), note: z.string().optional() },
    async ({ patches, note }) => {
      if (asked) return { content: [{ type: 'text', text: 'The question is asked, so the Brief is closed for this turn. Call preview_answers, or stop.' }], isError: true };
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
      const stage = stageOf(brief, cov);
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        stage: `${stage.number} of ${stage.of}: ${stage.label}`, focus: stage.focus,
        // a skeleton Brief (skeleton: 1) is also held to the generator's own schemas, once its own checks pass
        blocking: [...items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`), ...skeletonProblems(brief, items)],
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        ...(unrecordedComponents(brief).length ? { unrecordedComponents: unrecordedComponents(brief) } : {}),
      };
      updateRefused = applied === 0 && rejected.length > 0;
      return { content: [{ type: 'text', text: JSON.stringify(report) }], isError: updateRefused };
    },
  );

  const earlier = o.transcript.filter((m) => m.role === 'STUDIO');
  let repeatsRejected = 0;
  let tooLongRejected = false;
  let controlRejected = false;
  let wrapsRejected = 0;

  const ask = engineTool(
    'ask',
    `Finish the turn: the one next question, written in pieces. \`lead\` (optional): ${ASK_LIMITS.leadLines} short line of at most ${ASK_LIMITS.leadWords} words, said before the question (what you just wrote down, the case, or what you propose). \`question\`: one sentence of at most ${ASK_LIMITS.questionWords} words, about one topic. The \`dimension\` it is about. \`control\`, always: how the person answers, an object with a \`kind\`: {"kind":"choice"} pick one of 2–${ASK_LIMITS.suggestionsMax} answers; {"kind":"confirm"} yes or no, exactly 2 answers, the yes first; {"kind":"multi","on":[0,2]} any of 2–${maxAnswers('multi')} answers, \`on\` the indexes (from 0) of the ones you propose; {"kind":"scale","at":1} ${CONTROL_LIMITS.scaleMin}–${maxAnswers('scale')} answers in order, least to most, \`at\` the index of the one you would pick; {"kind":"number","min":15,"max":90,"step":5,"value":45,"unit":"minutes","marks":[{"at":30,"label":"Half hour"}]} a quantity, no answers, \`value\` on a step, \`unit\` at most ${CONTROL_LIMITS.unitWords} words, \`marks\` optional (at most ${CONTROL_LIMITS.marksMax}, each label at most ${CONTROL_LIMITS.markWords} words); {"kind":"words"} the person types, 0–${maxAnswers('words')} answers to start from. A choice or words may also end with a "Decide for me", one more than its most. \`suggestions\`: the answers, ready to send, each a \`label\` of at most ${ASK_LIMITS.labelWords} words and, only when it helps, a \`detail\` (a second line of at most ${ASK_LIMITS.detailWords} words saying what the answer means). \`focus\` (optional): 1–${CONTROL_LIMITS.focusWords} words that occur in the question, the ones it turns on. Plain words, no preamble. Also its \`label\`: 2–5 words ending in "?", what the map says beside the screen it is about ("Who hears about changes?"), and what it is \`about\`: page:<screen key>, role:<role key> or rec:<record key> (leave it out when it is about none of them).`,
    // `control` is loose on purpose: a call that fails its schema is refused whole, which would skip "sent back once, then accepted"; the handler checks it (`readControl`).
    // What a model may leave out it may also send as null: `suggestions` (a number has none), `lead`, `label`, `about`, `focus`, a `detail`. A call that fails its schema is refused whole.
    { lead: lineList.nullish(), question: z.string(), dimension: z.enum(DIMENSION_KEYS), suggestions: z.array(z.object({ label: z.string(), detail: z.string().nullish() })).nullish(), label: z.string().nullish(), about: z.string().nullish(), control: z.unknown().optional(), focus: z.string().nullish() },
    async ({ lead: leadIn, question, dimension, suggestions: suggestionsIn, label: labelIn, about: aboutIn, control, focus }) => {
      const suggestions = (suggestionsIn ?? []).map((s) => ({ label: s.label, ...(s.detail ? { detail: s.detail } : {}) })), label = labelIn ?? undefined, about = aboutIn ?? undefined;
      // The last update_brief changed nothing (every patch refused): the question closes the brief, so asked now it would leave what the answer told us unrecorded. Sent back
      // once, so the model corrects update_brief first; a second ask goes through whatever happened, because a turn always ends.
      if (!asked && updateRefused && !updateSentBack) {
        updateSentBack = true;
        return { content: [{ type: 'text', text: 'Your last update_brief changed nothing: every patch in it was refused, so what the answer told you is not in the Brief yet, and asking now closes the Brief. Call update_brief again with the patches corrected, then call ask again.' }], isError: true };
      }
      const lead = (leadIn ?? []).map((l) => l.trim()).filter(Boolean);
      const kind = kindOf(control);
      // The closing line is for a brief that can be approved (coverage and lint, worked out here, never by the model): below that the interview keeps asking.
      // Ready but for its skeleton, or missing what the build needs (`wrapGaps`), it is sent back saying what to put right, mostly without a question.
      // Sent back twice at most, so a turn always ends; then a skeleton that still has problems is switched off (`skeletonOff`) and the wrap-up goes, or the
      // question goes without the chip, which the page never shows (and never below the bar).
      const wrapping = !asked && wrapsUp([...lead, question].join(' '), suggestions.map((s) => s.label));
      if (wrapping && wrapsRejected < 2) {
        const cov = coverage(brief);
        if (cov.total < APPROVE_AT) {
          wrapsRejected++;
          const stage = stageOf(brief, cov);
          const blocking = lint(brief).filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`);
          return { content: [{ type: 'text', text: `The brief is not ready to review yet: coverage is ${cov.total}% and it needs ${APPROVE_AT}%${blocking.length ? `, and it has blocking problems (${blocking.slice(0, 3).join('; ')})` : ''}. Do not wrap up, say it is ready, or offer "${REVIEW_CHIP}". ${stage.focus ? `Ask about ${stage.focus} (${stage.label}) instead` : 'Ask about what is still missing instead'}, then call ask again.` }], isError: true };
        }
        // at the line, what still blocks is put right, not asked: the lint (its skeleton set aside, which wrapGaps says whole) and what the build needs
        const blocking = lint(withoutSkeleton(brief)).filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`);
        const gaps = [...new Set([...blocking, ...wrapGaps(brief, o.transcript, o.answer ?? '')])];
        if (gaps.length) {
          wrapsRejected++;
          return { content: [{ type: 'text', text: gapsSaid(gaps) }], isError: true };
        }
      }
      const off = wrapping && wrapsRejected >= 2 ? skeletonOff(brief) : null;
      const ready = !!off || briefReady(brief);
      // A question that mostly repeats an earlier one is sent back (twice at most, so a turn always ends).
      const twin = earlier.find((m) => overlap(whole(lead, question), whole(m.lead, m.text)) >= REPEAT_AT);
      if (!asked && twin && repeatsRejected < 2) {
        repeatsRejected++;
        return { content: [{ type: 'text', text: `That repeats an earlier question ("${twin.text.slice(0, 160)}"), which is already answered. Ask about something else, then call ask again.` }], isError: true };
      }
      // A piece over its limit is sent back once, with which and by how much; the next ask goes through whatever it says, so a turn always ends.
      const over = overLimit({ lead, question, suggestions }, kind);
      if (!asked && over && !tooLongRejected) {
        tooLongRejected = true;
        return { content: [{ type: 'text', text: over }], isError: true };
      }
      // The answers that are kept (what the kind allows) and the control that goes with them. A control that breaks a rule is sent back once, naming it, before anything is
      // recorded; a second one is repaired and printed (it keeps its kind where it can), so a turn always ends. No control and no answers is `words`: the composer is the control.
      const listed = suggestions.flatMap((s, i) => { const t = s.label.trim(); return t && (ready || t.toLowerCase() !== REVIEW_CHIP.toLowerCase()) ? [{ t, d: s.detail?.trim() || null, i }] : []; });
      const kept = answersKept(kind, listed.map((k) => k.t)).map((j) => listed[j]);
      const read = control == null ? null : readControl(control, suggestions.length, kept, listed.some((k) => isDecide(k.t)));
      if (!asked && read?.fault && !controlRejected) {
        controlRejected = true;
        return { content: [{ type: 'text', text: `${read.fault} Call ask again with a control that keeps that rule.` }], isError: true };
      }
      let sent: AskControl | null = read?.control ?? null;   // a fault that was sent back once is repaired (`readControl`), not dropped
      if (!sent && !kept.length) sent = { kind: 'words' };
      // A choice whose answers show it is another control ("Both…": several can be true; amounts: a number) is sent back, saying which, on the control's one send-back:
      // a turn still ends, and what comes next is taken as it is.
      const lazy = (sent?.kind ?? 'choice') === 'choice' ? choiceFault(kept.map((k) => k.t)) : null;
      if (!asked && lazy && !controlRejected) {
        controlRejected = true;
        return { content: [{ type: 'text', text: `${lazy} Call ask again.` }], isError: true };
      }
      const took: string[] = [];
      if (!asked && question.trim()) {
        if (off) {
          brief = off;
          recorded++;
          out({ type: 'brief.patch', path: 'skeleton', value: 0 });
          log('wrap-up: the skeleton still had problems after two send-backs, so the brief is written with skeleton 0');
        }
        // The question asked now is the map's open note. The model records what it will ask before it asks (the Brief closes after), so it may
        // hold this one too, in other words: it would be drawn twice and counted twice. What is held under the same label and subject goes, and the model is told.
        for (const held of heldTwins(brief.openQuestions, { label, about })) {
          const patch: BriefPatch = { op: 'remove', path: 'openQuestions', match: held.text };
          try { brief = applyPatch(brief, patch); recorded++; took.push(held.text); out({ type: 'brief.patch', ...patch }); } catch { /* it is gone already */ }
        }
        asked = true;
        shown = kept.map((k) => k.t);
        shownAt = kept.map((k) => k.i);
        given = suggestions.length;
        shownKind = sent?.kind ?? null;
        previewed = !kept.length;   // no answers: nothing to preview, the turn ends with ask
        const focused = readFocus(focus, question.trim());
        out({ type: 'ask', question: question.trim(), lead, dimension, suggestions: shown, details: kept.map((k) => k.d), label: label ?? '', about: about ?? '', ...(sent ? { control: sent } : {}), ...(focused ? { focus: focused } : {}) });
      }
      const lastTwo = earlier.slice(-2).map((m) => m.dimension);
      const note = lastTwo.length === 2 && lastTwo.every((d) => d === dimension) ? ' (Note: that is the third question in a row on this topic; move on next time.)' : '';
      const gone = took.length ? ` Took ${took.map((t) => `“${t}”`).join(' and ')} out of openQuestions: you are asking it now.` : '';
      return { content: [{ type: 'text', text: `${asked && previewed ? 'ok — the turn is over; stop here.' : 'ok — now call preview_answers, then stop.'}${gone}${note}` }] };
    },
  );

  const previewAnswers = engineTool(
    'preview_answers',
    'After ask: for each suggestion you can predict, exactly the update_brief patches you would make if the person sent that suggestion as written (`suggestion` is its index in the list you gave ask, from 0). The person sees each effect on the map when they point at that answer, and picking it applies those patches as written. Skip a suggestion you cannot predict. After a multi, give every suggestion a set, and each patch must stand alone: an append (a path ending in "-") or a removal by its words (op "remove" with a match); the sets of the ones the person ticks are applied together. After a number, or words with no answers, do not call it. Call it once; the turn is over after it.',
    { effects: z.array(z.object({ suggestion: z.number().int(), patches: z.array(toolPatch) })) },
    async ({ effects }) => {
      if (!asked) return { content: [{ type: 'text', text: 'Call ask first.' }], isError: true };
      if (previewed) return { content: [{ type: 'text', text: 'The previews are already sent; stop here.' }], isError: true };
      // checked against the brief as it stands now, with the refusals update_brief has, so each set is applied as written when its suggestion is picked
      const { effects: list, dropped } = previewEffects(brief, applyPatch, (p) => keepDepth(p, lockedDepth), given, effects);
      // A multi's answers are applied together, all or nothing: each needs its set, and each patch must stand alone. Sent back once; a second try previews nothing, so a turn always ends.
      const unfit = shownKind === 'multi' ? shownAt.filter((i) => !list[i]?.every(standsAlone)) : [];
      if (unfit.length && !previewSentBack) {
        previewSentBack = true;
        const why = (i: number) => { const d = dropped.find((x) => x.suggestion === i); return `suggestion ${i}${d ? ` (${d.reason})` : ''}`; };
        return { content: [{ type: 'text', text: `After a multi every suggestion needs a set of patches, and each patch must stand alone: an append (a path ending in "-") or a removal by its words (op "remove" with a match). Not yet right: ${unfit.map(why).join(', ')}. Call preview_answers again with every suggestion.` }], isError: true };
      }
      previewed = true;
      for (const d of dropped) log(`preview: suggestion ${d.suggestion} dropped: ${d.reason}`);
      if (unfit.length) log(`preview: a multi whose previews do not all stand alone (suggestions ${unfit.join(', ')}): none kept`);
      out({ type: 'effects', effects: unfit.length ? [] : shownAt.map((i) => list[i]) });   // by place in `shown`, which is what the page reads
      return { content: [{ type: 'text', text: 'ok — the turn is over; stop here.' }] };
    },
  );

  /** What the model is writing, as the engine says it (src/writing.ts): printed until the question has been asked, and not after. */
  const writing = (w: Writing) => { if (!asked) out({ type: 'writing', ...w }); };

  return { updateBrief, ask, previewAnswers, writing, get asked() { return asked; }, get previewed() { return previewed; }, get recorded() { return recorded; }, get brief() { return brief; } };
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1]) { log('usage: interviewer.ts --input <file.json>'); process.exit(1); }
  if (modeAt !== -1 && !edit) { log('usage: interviewer.ts --input <file.json> [--mode edit]'); process.exit(1); }
  const problem = authProblem() ?? modelProblem(['INTERVIEW'], ['INTERVIEW']);
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }

  const raw = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'));
  const input = edit ? { ...editInputSchema.parse(raw), answer: '', answerDetail: undefined, picked: undefined } : { ...inputSchema.parse(raw), edit: '', open: null, target: undefined };
  const initial = briefSchema.parse(input.brief);
  const tools = interviewTools({ brief: initial, transcript: input.transcript, answer: input.answer, out, log });

  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());

  // An edit gets update_brief only: with no ask to call, it cannot ask anything. Nor is it ever "done" early: it ends when the model stops, so a second update_brief (for a problem the first reports) is not lost.
  const res = await engineFor()({
    system: edit ? SYSTEM + EDIT_ADDENDUM : SYSTEM,
    prompt: edit ? editContext(initial, input.version, input.transcript, input.edit, input.open, input.target as Resolved | undefined) : context(initial, input.version, input.transcript, input.answer, input.picked, input.answerDetail),
    tools: edit ? [tools.updateBrief] : [tools.updateBrief, tools.ask, tools.previewAnswers],
    maxTurns: edit ? 4 : 10,
    signal: abort.signal,
    onThinking: (text) => out({ type: 'thinking', text }),
    onWriting: tools.writing,
    done: () => !edit && tools.asked && tools.previewed,
  });
  if (abort.signal.aborted) process.exit(2);
  if (res.turns > 0) out({ type: 'usage', turns: res.turns, costUsd: res.costUsd, spend: res.spend });
  if (res.stopped === 'auth' || res.stopped === 'error') {
    log(res.message ?? res.stopped);
    out({ type: 'error', message: res.stopped === 'auth' ? res.message : `The interview stopped unexpectedly. ${AGAIN}` });
    process.exit(1);
  }
  const failed = !res.ok && (edit ? !tools.recorded : !tools.asked);
  if (failed) out({ type: 'error', message: `The interviewer stopped before ${edit ? 'it read the change' : 'asking the next question'}. ${AGAIN}` });
  process.exit(edit ? (failed ? 2 : 0) : tools.asked ? 0 : 2);
}

if (import.meta.main) main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: `The interview stopped unexpectedly. ${AGAIN}` }); process.exit(1); });
