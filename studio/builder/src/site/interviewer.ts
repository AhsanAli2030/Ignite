/**
 * The website Interviewer: the same run as the app Interviewer (../interviewer.ts), over the site Brief.
 *
 *   bun studio/builder/src/site/interviewer.ts --input <file.json> [--mode edit]
 *
 * The input file is { brief, version, transcript: [{role, text, dimension?, lead?, detail?, suggestions?, details?, control?}], answer, answerDetail?, picked? } (see
 * ../interviewer.ts for `lead`, `detail`, `answerDetail`, `suggestions`, `details`, `control` and `picked`). The model gets two tools,
 * update_brief and ask; this script applies patches to its own copy of the Brief (studio-shared) so
 * the tool result can report coverage and lint, and prints NDJSON on stdout for the API to persist
 * and relay:
 *   {type:'brief.patch', path, value | op:'remove', match?, note?} · {type:'coverage', ...}
 *   {type:'ask', question, lead, dimension, suggestions, details, label, about, control?, focus?}
 *   {type:'usage', turns, costUsd, spend} · {type:'error', message}
 * A question comes in pieces, with a control and a focus, and a patch may carry a note, as for the app Interviewer (../interviewer.ts): the model's `on` and `at` are moved
 * to the answers that were kept, a control may come as JSON text (`parseControl`), and a control that breaks a rule is sent back once, then dropped. The closing line (a finished interview) prints one suggestion and no control.
 * After `ask` the model calls preview_answers once (see ../interviewer.ts): {type:'effects', effects: (BriefPatch[] | null)[]}, what each suggestion
 * would do to the brief, checked here against the brief as it stands; after a `multi` all of them must stand alone, or {type:'effects', effects: []}. Nothing is
 * previewed after a `number` or a `words` question with no answers. update_brief is closed once ask has been called.
 * Exit 0 when ask was called, 2 when the turn ended without a question, 1 on a crash or bad input.
 *
 * `--mode edit` (see ../interviewer.ts): the person wrote something into the brief. The input is { brief, version, transcript, edit, open, target? };
 * the model gets update_brief only and asks nothing, so the question on the screen stays unanswered. Exit 0 when the run ends, 2 when it failed having
 * recorded nothing.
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
import { ASK_KINDS, ASK_LIMITS, CONTROL_LIMITS, NOTE_MAX, SITE_DEPTH_QUESTIONS, SITE_DIMENSIONS, answersKept, choiceFault, applySitePatch, controlFault, controlOf, controlSaid, heldTwins, keepDepth, maxAnswers, overLimit, parseControl, previewEffects, readAskControl, readFocus, readJsonField, sayable, siteBriefSchema, siteCoverage, siteLint, siteQuestionsLeft, siteReady, siteStageOf, type AskControl, type AskKind, type BriefPatch, type Resolved, type SiteBrief, type SiteDimensionKey } from 'studio-shared';
import { authProblem } from '../auth.ts';
import { engineFor, engineTool, toolPatch } from '../engine.ts';
import { modelProblem } from '../models.ts';
import { supportedFonts } from '../fonts.ts';
import { targetBlock } from '../target-block.ts';
import type { Writing } from '../writing.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') +
  `\n\n## Fonts\nOnly these typefaces exist; when the person names one, record the closest key as written here in design.typeface: ${supportedFonts(process.cwd()).join(', ')}.`;
const DIMENSION_KEYS = SITE_DIMENSIONS.map((d) => d.key) as [SiteDimensionKey, ...SiteDimensionKey[]];

const modeAt = process.argv.indexOf('--mode');
/** `--mode edit`: the person wrote into the brief; see the header. */
const edit = modeAt !== -1 && process.argv[modeAt + 1] === 'edit';
const AGAIN = edit ? 'Try the change again.' : 'Send your answer again.';

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[site-interviewer] ${m}\n`);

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

/** Questions before a finished interview may hand over. Only someone who chose a thorough interview gets more. */
const DEPTH_FLOOR = { quick: 2, standard: 3, thorough: 12 } as const;
/** Past this the interview hands over, whatever is still open. */
const DEPTH_CAP = { quick: 5, standard: 9, thorough: 18 } as const;
const REVIEW_CHIP = 'Review the brief';

type Earlier = { dimension?: string | null }[];
const dimsOf = (earlier: Earlier) => earlier.map((m) => m.dimension);

/**
 * The interview is over when every topic has had its one question and the Brief page can open. Decided here, not by the
 * model, so it never circles: a judgement it has asked about is decided, and a fact waits for the Brief page.
 */
function finished(b: SiteBrief, earlier: Earlier) {
  const cov = siteCoverage(b);
  if (!siteReady(b, cov)) return false;
  if (earlier.length >= DEPTH_CAP[b.context.depth]) return true;
  return earlier.length >= DEPTH_FLOOR[b.context.depth] && siteStageOf(b, cov, dimsOf(earlier)).key === 'review';
}

/** A button must be a real answer: not a template to fill in, nor a promise of one that records nothing. */
const NOT_AN_ANSWER = /\[[^\]]*\]|\b(?:i'?ll|i will|let me)\b.*\b(?:now|next|below|in a (?:moment|second|minute))\b|\b(?:below|here it is|pasted)\b/i;
/** The suggestions that can be shown, each with its second line (or null) and its index in the model's own list: preview_answers names a suggestion by that index. The caller cuts them to what the kind keeps. */
function cleanSuggestions(list: { label: string; detail?: string }[], b: SiteBrief) {
  const ready = siteReady(b);
  return list.flatMap((s, i) => { const t = s.label.trim(); return t && !NOT_AN_ANSWER.test(t) && (ready || t !== REVIEW_CHIP) ? [{ t, d: s.detail?.trim() || null, i }] : []; });
}

/** The kind of control the model named (as an object, or as JSON text of one): one of the six, else a choice (what the page draws when it cannot read a control). */
const kindOf = (raw: unknown): AskKind => ASK_KINDS.find((k) => k === (parseControl(raw).value as { kind?: unknown } | null)?.kind) ?? 'choice';

/**
 * The control the model sent, read against the answers that were kept (`kept`: each with its index in the model's own list of `given` answers). The model gives `on` and
 * `at` as indexes into that list; they are moved to the places of the kept answers. An `on` entry whose answer was dropped goes; an `at` whose answer was dropped is a fault.
 * `fault`: the first rule it breaks, in words for the model; `control`: what the page gets when it breaks none.
 */
function readControl(sent: unknown, given: number, kept: { t: string; i: number }[]): { control: AskControl | null; fault: string | null } {
  const { value: raw, fault: unreadable } = parseControl(sent);   // a control sent as JSON text is read as the object it holds; text that is no JSON is a fault
  if (unreadable) return { control: null, fault: unreadable };
  const c = raw as { kind?: unknown; on?: unknown; at?: unknown } | null;
  // -1: the answer was dropped; NaN: not an index of the model's list (controlFault refuses it)
  const place = (i: unknown) => (typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < given ? kept.findIndex((k) => k.i === i) : NaN);
  let moved: unknown = raw;
  if (c?.kind === 'multi' && Array.isArray(c.on)) moved = { ...c, on: c.on.map((i) => place(i)).filter((p) => p !== -1) };
  else if (c?.kind === 'scale') {
    const at = place(c.at);
    if (at === -1) return { control: null, fault: '`at` is a stop that was left out (it was blank, or past the limit): name one that stays.' };
    moved = { ...c, at };
  }
  const labels = kept.map((k) => k.t), fault = controlFault(moved, labels);
  return { control: fault ? null : readAskControl(moved, labels), fault };
}

/** A patch of a `multi` answer's preview that holds whatever the other answers are: an append, or a removal by its words. */
const standsAlone = (p: BriefPatch) => (p.op === 'remove' ? p.match !== undefined : p.path.endsWith('.-'));

/** What an `update_brief` note may say to the person: plain words, at most `ASK_LIMITS.noteWords` of them and `NOTE_MAX` characters; `null` for one that is not. */
const noteOf = (note: string | undefined) => { const n = sayable(note, NOTE_MAX); return n && n.split(/\s+/).length <= ASK_LIMITS.noteWords ? n : null; };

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

const WRAP = '<interview_finished>Studio has what it needs: do not ask anything new. Record the latest answer, then call ask with one short lead line saying what you just recorded or what the site will be, and as the question one plain sentence with no question mark saying it is ready to review, naming any facts still to add there.</interview_finished>';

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

export function context(brief: SiteBrief, version: number, transcript: Line[], answer: string, picked?: Picked, answerDetail?: string | null) {
  const cov = siteCoverage(brief);
  const items = siteLint(brief);
  const asked = transcript.filter((m) => m.role === 'STUDIO');
  const stage = siteStageOf(brief, cov, dimsOf(asked));
  const dims = SITE_DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const recent = asked.slice(-3).map((m) => m.dimension ?? '?').join(', ') || 'none yet';
  const c = brief.context;
  const [lo, hi] = SITE_DEPTH_QUESTIONS[c.depth];
  // every question asked so far has its answer by now: the latest answer is the last one's
  const left = siteQuestionsLeft(brief, asked.length, dimsOf(asked));
  const togo = left ? `about ${left} more question${left === 1 ? '' : 's'} to go (the person sees this estimate)` : 'none left: the brief is ready to review';
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}" depth="${c.depth}" depthChosenByPerson="${c.depthLocked}">industry: ${c.industry || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    `<stage number="${stage.number}" of="${stage.of}">${stage.label}${stage.focus ? ` — focus: ${stage.focus}` : ''}</stage>`,
    `<progress>${asked.length} question${asked.length === 1 ? '' : 's'} asked so far; ${togo}; target for ${c.depth} depth${c.depthLocked ? ' (chosen by the person — keep it)' : ''} is ${lo}–${hi}. Last asked about: ${recent}.</progress>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<already_asked>${[...new Set(dimsOf(asked).filter(Boolean))].join(', ') || 'nothing yet'}. One question per topic: never go back to these. Decide what is a judgement; a missing fact waits for the Brief page.</already_asked>`,
    asked.length >= DEPTH_CAP[c.depth] && !finished(brief, asked) ? `<limit>${asked.length} questions is already too many. Decide everything that is a judgement yourself now.</limit>` : '',
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<latest_answer>\n${said(answer, answerDetail)}\n</latest_answer>`,
    picked ? pickedTag(picked) : '',
    finished(brief, asked) ? WRAP : '',
    'Record what the latest answer tells you with update_brief, then call ask with the next question, then preview_answers.',
  ].filter(Boolean).join('\n\n');
}

/** What an edit turn reads: the brief as it stands, the open question (which this edit does not answer) and the person's words. */
function editContext(brief: SiteBrief, version: number, transcript: Line[], change: string, open: string | null, target?: Resolved) {
  const cov = siteCoverage(brief);
  const items = siteLint(brief);
  const dims = SITE_DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}" depth="${c.depth}">industry: ${c.industry || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<open_question>${open ?? 'none'}</open_question>`,
    `<edit>\n${change}\n</edit>`,
    targetBlock({ target }),
    'Record what the edit tells you with update_brief, then stop. “Take out: …” means remove that sentence: a patch with op "remove", its path and its words as match. Don’t ask anything.',
  ].filter(Boolean).join('\n\n');
}

/** What the model is told when it patches an upload: they are the person's. */
const UPLOADS = 'uploads are the person\'s: read them, never change them';

/**
 * The three tools of a website interview turn over `o.brief`, with the state they share (see `../interviewer.ts`). Exported so a test can call the
 * handlers; `main` hands them to the model. `out` prints an event, `log` a line on stderr.
 */
export function interviewTools(o: { brief: SiteBrief; transcript: Line[]; out: (e: Record<string, unknown>) => void; log: (m: string) => void }) {
  const { out, log } = o;
  let brief = o.brief;
  // A depth the person picked is theirs: patches may not change it.
  const lockedDepth = brief.context.depthLocked ? brief.context.depth : null;
  let asked = false;
  let shown: string[] = [];   // the labels of the suggestions ask sent
  let given = 0, shownAt: number[] = [];   // the list the model gave ask (its length) and where each shown one stood in it: preview_answers names a suggestion by that index
  let shownKind: AskKind | null = null;   // the kind of control ask printed (none: null)
  let recorded = 0;
  let updateRefused = false, updateSentBack = false;   // the last update_brief applied nothing and has not been redone since; ask was sent back for it

  const updateBrief = engineTool(
    'update_brief',
    `Apply changes to the site Brief. A patch sets the value at a dot path ("-" appends to an array; value_json is the new value as JSON text), or with op "remove" takes out the list item at the path whose words are \`match\` (a question, a motion idea, a page’s section), or an object key; with no match it takes out the item at that index. Also an optional \`note\`: at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters, in the person’s words, saying what you just wrote down ("Home, Work and Contact are planned"); the person sees it. Returns the new coverage, the current interview stage and its focus, and any lint problems.`,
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
        if (p.path.split('.')[0] === 'assets') { rejected.push({ path: p.path, reason: UPLOADS }); continue; }
        const kept = keepDepth(removing ? { op: 'remove', path: p.path, ...(p.match === undefined ? {} : { match: p.match }) } : { path: p.path, value }, lockedDepth);
        if (typeof kept === 'string') { rejected.push({ path: p.path, reason: kept }); continue; }
        const patch: BriefPatch = kept;
        try {
          brief = applySitePatch(brief, patch);
          applied++;
          recorded++;
          out({ type: 'brief.patch', ...patch, ...(owed ? { note: owed } : {}) });
          owed = null;
        } catch (e) {
          const why = e instanceof z.ZodError ? e.issues.slice(0, 3).map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : (e as Error).message;
          rejected.push({ path: p.path, reason: why.slice(0, 300) });
        }
      }
      const cov = siteCoverage(brief);
      out({ type: 'coverage', ...cov });
      const items = siteLint(brief);
      const soFar = o.transcript.filter((m) => m.role === 'STUDIO');
      const stage = siteStageOf(brief, cov, dimsOf(soFar));
      const report = {
        ...(finished(brief, soFar) ? { interview: `finished. ${WRAP}` } : {}),
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        stage: `${stage.number} of ${stage.of}: ${stage.label}`, focus: stage.focus,
        blocking: items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
      };
      updateRefused = applied === 0 && rejected.length > 0;
      return { content: [{ type: 'text', text: JSON.stringify(report) }], isError: updateRefused };
    },
  );

  const earlier = o.transcript.filter((m) => m.role === 'STUDIO');
  let repeatsRejected = 0;
  let tooLongRejected = false;
  let wrapRejected = false;
  let topicRejected = false;
  let controlRejected = false;
  let previewed = false, previewSentBack = false;   // preview_answers ended the turn; its multi previews were sent back

  const ask = engineTool(
    'ask',
    `Finish the turn: the one next question, written in pieces. \`lead\` (optional): ${ASK_LIMITS.leadLines} short line of at most ${ASK_LIMITS.leadWords} words, said before the question (what you just wrote down, the case, or what you propose). \`question\`: one sentence of at most ${ASK_LIMITS.questionWords} words, about one topic. The \`dimension\` it is about. \`control\`, always: how the person answers, an object with a \`kind\`: {"kind":"choice"} pick one of 2–${ASK_LIMITS.suggestionsMax} answers; {"kind":"confirm"} yes or no, exactly 2 answers, the yes first; {"kind":"multi","on":[0,2]} any of 2–${maxAnswers('multi')} answers, \`on\` the indexes (from 0) of the ones you propose; {"kind":"scale","at":1} ${CONTROL_LIMITS.scaleMin}–${maxAnswers('scale')} answers in order, least to most, \`at\` the index of the one you would pick; {"kind":"number","min":15,"max":90,"step":5,"value":45,"unit":"minutes","marks":[{"at":30,"label":"Half hour"}]} a quantity, no answers, \`value\` on a step, \`unit\` at most ${CONTROL_LIMITS.unitWords} words, \`marks\` optional (at most ${CONTROL_LIMITS.marksMax}, each label at most ${CONTROL_LIMITS.markWords} words); {"kind":"words"} the person types, 0–${maxAnswers('words')} answers to start from. A choice or words may also end with a "Decide for me", one more than its most. \`suggestions\`: the answers, ready to send, each a \`label\` of at most ${ASK_LIMITS.labelWords} words and, only when it helps, a \`detail\` (a second line of at most ${ASK_LIMITS.detailWords} words saying what the answer means). \`focus\` (optional): 1–${CONTROL_LIMITS.focusWords} words that occur in the question, the ones it turns on. Plain words, no preamble. Also its \`label\`: 2–5 words ending in "?", what the map says beside the page it is about ("The address for Visit?"), and what it is \`about\`: page:<page key> (leave it out when it is about no page).`,
    // `control` is loose on purpose: a call that fails its schema is refused whole, which would skip "sent back once, then accepted"; the handler checks it (`readControl`).
    // What a model may leave out it may also send as null: `suggestions` (a number has none), `lead`, `label`, `about`, `focus`, a `detail`. A call that fails its schema is refused whole.
    { lead: z.array(z.string()).nullish(), question: z.string(), dimension: z.enum(DIMENSION_KEYS), suggestions: z.array(z.object({ label: z.string(), detail: z.string().nullish() })).nullish(), label: z.string().nullish(), about: z.string().nullish(), control: z.unknown().optional(), focus: z.string().nullish() },
    async ({ lead: leadIn, question, dimension, suggestions: suggestionsIn, label: labelIn, about: aboutIn, control, focus }) => {
      const suggestions = (suggestionsIn ?? []).map((s) => ({ label: s.label, ...(s.detail ? { detail: s.detail } : {}) })), label = labelIn ?? undefined, about = aboutIn ?? undefined;
      // The last update_brief changed nothing (every patch refused): the question closes the brief, so asked now it would leave what the answer told us unrecorded. Sent back
      // once, so the model corrects update_brief first; a second ask goes through whatever happened, because a turn always ends.
      if (!asked && updateRefused && !updateSentBack) {
        updateSentBack = true;
        return { content: [{ type: 'text', text: 'Your last update_brief changed nothing: every patch in it was refused, so what the answer told you is not in the Brief yet, and asking now closes the Brief. Call update_brief again with the patches corrected, then call ask again.' }], isError: true };
      }
      const lead = (leadIn ?? []).map((l) => l.trim()).filter(Boolean);
      const over = finished(brief, earlier);
      if (over && !asked) {
        if (question.includes('?') && !wrapRejected) {
          wrapRejected = true;
          return { content: [{ type: 'text', text: 'The interview is finished, so don\'t ask anything. Say what you recorded in the lead line, and in the question, with no question mark, that it is ready to review, then call ask again.' }], isError: true };
        }
        asked = true;
        shown = [REVIEW_CHIP];
        previewed = true;   // the closing line offers only "Review the brief": nothing to preview
        out({ type: 'ask', question: question.trim(), lead, dimension, suggestions: shown, details: [null] });
        return { content: [{ type: 'text', text: 'ok — the turn is over; stop here.' }] };
      }
      // One question per topic: going back to one is sent back once, naming what is next.
      if (!asked && !topicRejected && earlier.some((m) => m.dimension === dimension)) {
        topicRejected = true;
        const next = siteStageOf(brief, siteCoverage(brief), dimsOf(earlier));
        return { content: [{ type: 'text', text: `You already asked about ${dimension}. If that was a judgement, decide it yourself with update_brief; if it was a fact, add it to openQuestions. ${next.focus ? `Ask about ${next.focus} instead (${next.label}).` : 'Nothing else needs asking, so say what you recorded in the lead line, and in the question, with no question mark, that it is ready to review.'} Then call ask again.` }], isError: true };
      }
      // A question that mostly repeats an earlier one is sent back (twice at most, so a turn always ends).
      const twin = earlier.find((m) => overlap(whole(lead, question), whole(m.lead, m.text)) >= REPEAT_AT);
      if (!asked && twin && repeatsRejected < 2) {
        repeatsRejected++;
        return { content: [{ type: 'text', text: `That repeats an earlier question ("${twin.text.slice(0, 160)}"), which is already answered. Ask about something else, then call ask again.` }], isError: true };
      }
      // A piece over its limit is sent back once, with which and by how much; the next ask goes through whatever it says, so a turn always ends.
      const kind = kindOf(control);
      const broken = overLimit({ lead, question, suggestions }, kind);
      if (!asked && broken && !tooLongRejected) {
        tooLongRejected = true;
        return { content: [{ type: 'text', text: broken }], isError: true };
      }
      // The answers that are kept (what the kind allows) and the control that goes with them. A control that breaks a rule is sent back once, naming it, before anything is
      // recorded; a second one is dropped (the page guesses), so a turn always ends. No control and no answers is `words`: the composer is the control.
      const listed = cleanSuggestions(suggestions, brief);
      let kept = listed.slice(0, answersKept(kind, listed.map((k) => k.t)));
      const read = control == null ? null : readControl(control, suggestions.length, kept);
      if (!asked && read?.fault && !controlRejected) {
        controlRejected = true;
        return { content: [{ type: 'text', text: `${read.fault} Call ask again with a control that keeps that rule.` }], isError: true };
      }
      let sent = read?.control ?? null;
      if (read && !sent) kept = kept.slice(0, answersKept('choice', kept.map((k) => k.t)));   // dropped: the page draws a choice, which keeps what a choice keeps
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
        // The question asked now is the map's open note: one held under the same label and subject would be drawn twice (see ../interviewer.ts), so it goes, and the model is told.
        for (const held of heldTwins(brief.openQuestions, { label, about })) {
          const patch: BriefPatch = { op: 'remove', path: 'openQuestions', match: held.text };
          try { brief = applySitePatch(brief, patch); recorded++; took.push(held.text); out({ type: 'brief.patch', ...patch }); } catch { /* it is gone already */ }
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
      // checked against the brief as it stands now, with the refusals update_brief has (the person's depth, their uploads), so each set is applied as written when its suggestion is picked
      const guard = (p: BriefPatch) => (p.path.split('.')[0] === 'assets' ? UPLOADS : keepDepth(p, lockedDepth));
      const { effects: list, dropped } = previewEffects(brief, applySitePatch, guard, given, effects);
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

  return { updateBrief, ask, previewAnswers, writing, get asked() { return asked; }, get recorded() { return recorded; }, get previewed() { return previewed; }, get brief() { return brief; } };
}

async function main() {
  const i = process.argv.indexOf('--input');
  if (i === -1 || !process.argv[i + 1]) { log('usage: site/interviewer.ts --input <file.json>'); process.exit(1); }
  if (modeAt !== -1 && !edit) { log('usage: site/interviewer.ts --input <file.json> [--mode edit]'); process.exit(1); }
  const problem = authProblem() ?? modelProblem(['INTERVIEW'], ['INTERVIEW']);
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }

  const raw = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'));
  const input = edit ? { ...editInputSchema.parse(raw), answer: '', answerDetail: undefined, picked: undefined } : { ...inputSchema.parse(raw), edit: '', open: null, target: undefined };
  const initial = siteBriefSchema.parse(input.brief);
  const tools = interviewTools({ brief: initial, transcript: input.transcript, out, log });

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
