/**
 * The STUDIO Interviewer for a website, in plan mode (2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md): the app's
 * interview (../interviewer.ts, docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md) over a website's Brief. One run of a senior creative
 * strategist, spawned by the API (studio/api InterviewService through its website adapter). It runs on the Claude API or on Claude Code (src/engine.ts).
 *
 *   bun studio/builder/src/site/interviewer.ts --input <file.json>               (open or answers: the mode is in the file)
 *   bun studio/builder/src/site/interviewer.ts --input <file.json> --mode edit
 *
 * Ask first, then plan, as for an app:
 * - `open`: read the description once; write a read-back (2 to 4 plain lines before any tool call: what Studio understood); write only that understanding
 *   with update_brief, in the order the person watches the site appear on the canvas (the film: the site, its pages); then ask ONE round (ask_batch) of what
 *   changes the site and the description leaves open (what visitors should do first, the pages, the look and the brand, how it moves and whether it uses
 *   film, depth or live 3D, the voice), Studio's pick chosen on each. Studio adds to the round, itself, the facts a site can't work without and nobody may
 *   invent (studio-shared site/needs.ts `neededBatch`: the email the forms send to, prefilled with the account's; the address of a place people visit; a
 *   venue's opening hours), as typed tabs; they count toward its four questions. Only when the description settles everything is the whole Brief written and
 *   the run finished; a finish with facts still to ask, while a round is left, is turned into a round of those facts.
 * - `answers`, round 1: the typed facts are written by code first (`applyNeeded`); then the model applies the other answers, writes the whole Brief in film
 *   order (the pages and their sections, what visitors do, how it feels) and finishes, or asks ONE short follow-up round.
 * - `answers`, round 2 (`MAX_ROUNDS`): apply, complete, always finish (no ask_batch).
 * - `edit` (`--mode edit`): a change: words the person sent once the interview was done, or wrote into the Brief. update_brief only, at most 6 model turns.
 *
 * Input, open and answers: the app's ({ mode, brief, version, description, legacy?, round?, batch?, earlier?, retry? }, ../interviewer.ts `readPlanInput`) and
 * `accountEmail`: the project owner's email, which the email tab is prefilled with. Input, edit: { brief, version, transcript, edit, open, target? }.
 * NDJSON out, exit codes and the stop after the round or the end are the app's (see ../interviewer.ts): brief.patch · coverage · thinking · writing · say ·
 * noted (describeSitePatch) · question · retract · questions{batch, recap, questions} · finish{summary, decided, ready} · usage · error; open and answers exit
 * 0 when finished, 3 when asked, 2 with neither, 1 on a crash; edit 0, or 2 when it recorded nothing.
 *
 * The guards: ask_batch is held to what Studio understood (`siteUnderstandingGaps`: the name, the one-liner in Studio's words), sent back for the round's
 * rules (../interviewer.ts `checkRound`, a website's rules: it has no accounts, so no answer is refused for sign-in), and for more questions than the room left
 * beside Studio's facts; past two send-backs it is repaired. finish is held (at most twice) to `siteFinishGaps` (coverage at the approve bar, nothing blocking,
 * a home page, two sections a page, the main action, the voice, the look's direction). The kit (film, depth, live 3D) is settled by code from the person's
 * words (the API's `settleKit`); the interviewer is told the usual parts for this kind of organisation, and writes `experience` only when the person asked.
 * Uploads, the kit's own record, the prepared design and a URL source are the server's: patches to them are refused.
 * What the person asked for (STUDIO_ASKS, on unless `off`; docs/superpowers/specs/2026-11-30-website-asks-design.md): the run writes the description into the
 * Brief as typed (`said`, by code); the system prompt gains prompt/site/interviewer-asks.md and the kit's catalog (./asks.ts `askCatalog`); a patch to `asks` is
 * checked whole (`checkAsks`: a piece of the catalog, a page of the Brief) and saved tidied; finish is held while a described site has no asks, and moves an
 * ask whose page is gone to the home page.
 * Auth follows STUDIO_CLAUDE_AUTH (src/auth.ts); the model and the effort are the environment's (src/models.ts: STUDIO_MODEL_INTERVIEW, STUDIO_EFFORT_INTERVIEW).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  ASK_LIMITS, BATCH_LIMITS, FORM_LIMITS, MAX_QUESTIONS, MAX_ROUNDS, NEED_IDS, NOTE_MAX, SITE_APPROVE_AT, SITE_DIMENSIONS, answerUtterances, applyNeeded, applySitePatch,
  describeSitePatch, hearKit, keepDepth, kitFit, neededBatch, normaliseExperience, partsLabel, readJsonField, siteBriefReady, siteBriefSchema, siteCoverage,
  saysEnough, settledAsks, siteDecidedOf, siteFinishGaps, siteLint, siteUnderstandingGaps, walkPatch, type BatchQuestion, type BriefPatch, type KitUtterance, type Resolved, type SiteBrief, type SiteDimensionKey,
} from 'studio-shared';
import { authProblem } from '../auth.ts';
import { engineFor, engineTool, lineList, toolPatch, type ToolReply } from '../engine.ts';
import {
  OVER, RETRY, answersSaid, askedOf, checkRound, editInputSchema, fromText, noteOf, ok, questionInFor, readPlanInput, refuse, repairRound, textOf, told,
  type Line, type PlanRead, type QuestionIn, type Round, type RoundRules,
} from '../interviewer.ts';
import { modelProblem } from '../models.ts';
import { supportedFonts } from '../fonts.ts';
import { targetBlock } from '../target-block.ts';
import type { Writing } from '../writing.ts';
import { askCatalog, asksOn, checkAsks } from './asks.ts';
import { industryNotes } from './industry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', 'interviewer.md'), 'utf8').replace(/^<!--.*?-->\n/, '') +
  `\n\n## Fonts\nOnly these typefaces exist; when the person names one, record the closest key as written here in design.typeface: ${supportedFonts(process.cwd()).join(', ')}.` +
  // what the person asked for, and the kit's pieces to choose from (STUDIO_ASKS): the same for every site, so it is part of the cached system prompt
  (asksOn() ? `\n\n${readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', 'interviewer-asks.md'), 'utf8').replace(/^<!--.*?-->\n/, '')}\n<kit_catalog>\n${askCatalog().text}\n</kit_catalog>` : '');
const SITE_KEYS = SITE_DIMENSIONS.map((d) => d.key) as [SiteDimensionKey, ...SiteDimensionKey[]];
/** A website's question as the model sends it: the app's, over a website's dimensions. */
const questionIn = questionInFor(SITE_KEYS);

const modeAt = process.argv.indexOf('--mode');
/** `--mode edit`: a change the person asked for, or wrote into the brief; see the header. */
const edit = modeAt !== -1 && process.argv[modeAt + 1] === 'edit';

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);
const log = (m: string) => process.stderr.write(`[site-interviewer] ${m}\n`);

/** What the person is told when a read stops without the questions or the end: the API tries once more, then offers Try again. */
const STOPPED = 'Studio stopped before it finished the brief. Try again.';

/** A website's round: nothing is refused for sign-in or accounts (a website has neither); the round's other rules are the app's. */
const SITE_ROUND: RoundRules = { fault: () => null, keeps: () => true };

/** The input of an open or an answers run: the app's, and the owner's email that the email tab is prefilled with. */
export function readSiteInput(raw: unknown): ReturnType<typeof readPlanInput> & { accountEmail: string } {
  const accountEmail = z.object({ accountEmail: z.string().default('') }).passthrough().parse(raw ?? {}).accountEmail;
  return { ...readPlanInput(raw), accountEmail };
}

/** The system prompt's addendum for a change (`--mode edit`): the words are a change the person wants, not the interview. */
const EDIT_ADDENDUM = '\n\n## This run\nThis run is a change, not the interview: the person asked for it once the interview was done, or wrote it into the brief (a sentence of their own, "Take out: …"). Write no read-back. Record the change with update_brief, and keep the rest of the Brief in step with it: a page taken out leaves the forms that were only on it, a new page gets its purpose and sections. Don’t ask anything; any questions on the screen stay unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it. If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing. Use only update_brief: there is no ask_batch and no finish this run.';

/** What a run may not change: what the person uploaded, the kit's own record (settled by Studio from their words), the design made in the background, a URL's source. */
const SERVER_OWNED: [RegExp, string][] = [
  [/^assets(\.|$)/, 'uploads are the person’s: read them, never change them'],
  [/^kit\.(?!why$)|^kit$/, 'the kit is settled by Studio from the person’s words: write `experience` when they asked for film, depth or live 3D, and `kit.why` for why'],
  [/^prepared(\.|$)/, 'the design made in the background is Studio’s: never write it'],
  [/^source(\.|$)/, 'only a site rebuilt from a URL has a source'],
  [/^said(\.|$)/, 'the description as the person typed it is kept by Studio: never write it'],
];

/** The asks are to be recorded: STUDIO_ASKS is on, the description says more than a few words, and the Brief has none yet. */
const asksOwed = (b: SiteBrief, description: string) => asksOn() && !b.source && saysEnough(description) && !b.asks?.length;

/* ---------- what the run reads ---------- */

/**
 * The part of the Brief the film shows next, for the next update_brief (the person watches the site appear in this order): the site and its visitors (the
 * name, the one-liner, who it is for, the field, the one thing a visitor should do), the pages, each page's sections, then what visitors do (forms, a way to
 * reach them), then how it feels (voice, the look's direction, motion) and the rest. Null once every part is written.
 */
export function nextInSiteFilm(b: SiteBrief, description = ''): string | null {
  const site = [
    ...(!b.site.name.trim() ? ['site.name'] : []),
    ...(!b.site.oneLiner.trim() ? ['site.oneLiner'] : []),
    ...(!b.site.audience.trim() ? ['site.audience'] : []),
    ...(!b.context.industry.trim() ? ['context (persona, industry, today, goals)'] : []),
    ...(!b.site.primaryAction.label.trim() ? ['site.primaryAction'] : []),
  ];
  if (site.length) return `the site and its visitors (still to write: ${site.join(', ')})`;
  if (!b.pages.length) return 'the pages: key, title, path ("/" for home) and purpose of each, home first';
  const thin = b.pages.filter((p) => p.sections.length < 2);
  if (thin.length) return `each page's sections in order, each the job it does for a visitor in a few words, never a layout: no "Hero…", no closing call to action (still to write: ${thin.map((p) => p.title).join(', ')})`;
  const rest = [
    ...(!b.contact.forms.length && !b.contact.email.trim() && !b.contact.phone.trim() ? ['contact: the forms worth having, with their fields'] : []),
    ...(!b.content.story.trim() && !b.content.offerings.length ? ['content: the story and what is offered (facts only from the person)'] : []),
    ...(asksOwed(b, description) ? ['asks: each concrete thing the person asked for, in their words, with its page and the piece that does it'] : []),
    ...(!b.voice.tone.trim() ? ['voice.tone'] : []),
    ...(!b.design.direction.trim() ? ['design.direction (the person’s words, or "Studio designs an original look")'] : []),
    ...(!b.motion.ideas.length ? ['motion (level and ideas)'] : []),
    ...(!b.seo.title.trim() ? ['seo'] : []),
  ];
  return rest.length ? `the rest: ${rest.join(', ')}` : null;
}

/** Whether what an open run writes before it asks is written: the site (its name and one-liner in Studio's words), its field, and the pages it proposes. */
const understood = (b: SiteBrief, description: string) => !siteUnderstandingGaps(b, description).length && !!b.context.industry.trim() && b.pages.length > 0;

/** What the person said in this read, for the kit: the description (and an older interview's answers), or the rounds' answers. */
function personWords(read: PlanRead): KitUtterance[] {
  if (read.mode === 'answers') return [...(read.earlier ?? []), ...(read.round ? [read.round] : [])].flatMap((r) => answerUtterances(r.questions, r.answers, r.note));
  return [{ text: read.description }, ...read.legacy.filter((m) => m.role !== 'STUDIO').map((m) => ({ text: m.text }))];
}

/** The kit as this run starts: the usual parts for this kind of organisation, what the Brief has, and what the person's own words say of film, depth and 3D. */
function kitContext(b: SiteBrief, read: PlanRead) {
  const fit = kitFit(b, read.description);
  const heard = hearKit(b.kit, personWords(read));
  const quotes = heard.said.slice(-4).map((x) => `“${x.text}”`).join(' ');
  const now = normaliseExperience(b.experience);
  return [
    `<kit_default kind="${fit.kind}" parts="${partsLabel(fit.parts) || 'none'}">${fit.why}</kit_default>`,
    `<kit_now parts="${partsLabel(now) || 'none'}" settled="${b.kit.decided ? 'yes' : 'not yet'}">${b.kit.why || ''}</kit_now>`,
    `<kit_words asked="${partsLabel(heard.asked) || 'none'}" ruled_out="${partsLabel(heard.refused) || 'none'}" plain="${heard.plain ? 'yes' : 'no'}">${quotes || 'Nothing said about film, depth or 3D.'} Studio settles the kit from these words after you: write \`experience\` only for what they asked for.</kit_words>`,
  ].join('\n');
}

/** What a run is asked to do, by its stage (`next`: the part of the Brief the film shows next), after `RETRY` on a second try. See the app's `taskOf`. */
function taskOf(read: PlanRead, next: string | null, room: number, facts: BatchQuestion[]): string {
  const then = next ? ` Next in the film: ${next}.` : ' Every part of the Brief is written: check it against <lint> and <coverage> before you end.';
  const again = read.retry ? RETRY : '';
  const asked = askedOf(read);
  const studioAsks = facts.length ? ` Studio adds ${facts.map((q) => q.header).join(', ')} to your round itself (<needed_facts>; what doesn't fit beside your questions is asked in a short follow-up): never ask them, and ask at most ${room} question${room === 1 ? '' : 's'} of your own.` : '';
  if (read.mode === 'answers') {
    const apply = 'Write a short read-back of what their answers settle, 2 to 4 plain lines, before any tool call. Apply them with update_brief: a blank answer is your pick, which is not in the Brief yet, so write it; their own words are read the sensible way for this organisation; an answer beats the description. The facts they typed (email, address, hours) are already written by Studio. The voice, the look and the motion already in the Brief stay as they are unless an answer changes them: Studio is designing from them.';
    if (asked >= MAX_ROUNDS) return `${again}The person answered your follow-up round (<answers round="${asked}">; their first round's answers stand too). ${apply} Then complete the whole Brief with update_brief in film order, one update_brief per reply, deciding with professional defaults anything still open, and call finish. This was the last round: there is no ask_batch now.${then}`;
    return `${again}The person answered your round (<answers round="1">). ${apply} Then write the whole Brief with update_brief in film order, one update_brief per reply, deciding with professional defaults what nobody said, and call finish. Only when their answers opened something new that changes the site, and that you can't decide yourself, ask ONE short follow-up round with ask_batch instead of finish (your pick chosen on each, nothing round 1 asked); it is the last round.${studioAsks}${then}`;
  }
  const ask = `Then ask ONE round with ask_batch: usually 2 or 3 questions of your own, about what changes the site and the description leaves open (what visitors should do first, the pages, the look and the brand by feel, how it moves and whether it uses film, depth or live 3D, the voice), your recommended pick chosen on each.${studioAsks} Only when the description settles every one of these, write the whole Brief instead, in film order, and call finish.`;
  if (read.legacy.length) return `${again}This is an older interview that asked one question at a time and never finished (<earlier_interview>). Read the description and every answer in it, write your read-back (2 to 4 plain lines) before any tool call, then write what you understood with update_brief in film order, one update_brief per reply. ${ask} Never ask again what it already answered.${then}`;
  return `${again}Read the whole description. Write your read-back (2 to 4 plain lines) before any tool call: what you understood, and that you have a few questions before you write the plan. Then write only what you understood with update_brief in film order, one update_brief per reply: site.name, site.oneLiner in your own words, site.type, site.audience and the main action, context (persona, industry, today, goals), and the pages you propose (key, title, path, purpose; their sections come after the answers). When your round will not ask about the look, the motion or the voice, write those now too (voice.tone, design.direction: the person's words or "Studio designs an original look", motion.level), so Studio can design the site while the person answers. Nothing else yet: the plan is written once the person has answered. ${ask}${then}`;
}

/** What an open or an answers run reads: the Brief, the profile, the field's notes, coverage and lint, the description, an older interview, the kit, the facts Studio asks, the rounds and their answers, and the task. */
export function context(brief: SiteBrief, version: number, read: PlanRead, accountEmail = '') {
  const cov = siteCoverage(brief);
  const items = siteLint(brief);
  const dims = SITE_DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  const c = brief.context;
  const answered = [...(read.earlier ?? []), ...(read.round ? [read.round] : [])];
  const facts = factsFor(brief, accountEmail, answered.flatMap((r) => r.questions));
  const room = roomFor(facts.length);
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<profile persona="${c.persona}">industry: ${c.industry || '?'} · today: ${c.today || '?'} · goals: ${c.goals || '?'}</profile>`,
    industryNotes(brief),
    `<coverage total="${cov.total}%" approveAt="${SITE_APPROVE_AT}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<description chars="${read.description.length}">\n${read.description}\n</description>`,
    read.legacy.length ? `<earlier_interview>\n${told(read.legacy)}\n</earlier_interview>` : '',
    kitContext(brief, read),
    `<needed_facts>${facts.length ? `Studio adds these to your round itself, as typed answers (never ask them, never invent them): ${facts.map((q) => q.question).join(' · ')}` : 'none open'}</needed_facts>`,
    `<round asked="${askedOf(read)}" of="${MAX_ROUNDS}" />`,
    ...(read.mode === 'answers' ? answered.map((r, i, all) => answersSaid(r, askedOf(read) - all.length + i + 1)) : []),
    `<task>${taskOf(read, nextInSiteFilm(brief, read.description), room, facts)}</task>`,
  ].filter(Boolean).join('\n\n');
}

/**
 * How many questions of its own the model may ask in a round beside `facts` of Studio's: what is left of the four, but never fewer than two (the
 * questions that shape the site come first; a fact that does not fit is asked in the follow-up round, `ask`).
 */
export const roomFor = (facts: number) => Math.max(2, MAX_QUESTIONS - facts);

/** The facts a site needs that are still open and were never asked (`asked`: the questions of the rounds so far), as typed questions of a round. */
function factsFor(b: SiteBrief, accountEmail: string, asked: readonly BatchQuestion[]): BatchQuestion[] {
  return neededBatch(b, { accountEmail, asked: asked.map((q) => q.id) });
}

/** What a change reads: the brief as it stands, a question on the screen (which this change does not answer), and the person's words. */
function editContext(brief: SiteBrief, version: number, transcript: Line[], change: string, open: string | null, target?: Resolved) {
  const cov = siteCoverage(brief);
  const items = siteLint(brief);
  const dims = SITE_DIMENSIONS.map((d) => `${d.label} ${cov.byDimension[d.key]}%`).join(' · ');
  return [
    `<brief version="${version}">\n${JSON.stringify(brief)}\n</brief>`,
    `<coverage total="${cov.total}%">${dims}.</coverage>`,
    `<lint>${items.length ? items.map((i) => `${i.level}: ${i.section} — ${i.message}`).join('\n') : 'none'}</lint>`,
    `<transcript>\n${told(transcript)}\n</transcript>`,
    `<open_question>${open ?? 'none'}</open_question>`,
    `<edit>\n${change}\n</edit>`,
    targetBlock({ target }),
    'Record what the edit tells you with update_brief, then stop. “Take out: …” means remove that sentence: a patch with op "remove", its path and its words as match. Don’t ask anything.',
  ].filter(Boolean).join('\n\n');
}

/* ---------- the tools ---------- */

/** The Brief's asks as a patch would leave them, before any check: the list itself, an item appended or replaced, or an item taken out. */
function asksAfter(b: SiteBrief, patch: BriefPatch): unknown {
  return (walkPatch({ asks: [...(b.asks ?? [])] } as { asks: unknown[] }, patch) as { asks: unknown }).asks;
}

/** A model question that asks for one of the facts Studio asks itself (the email, an address, opening hours): left out when that fact is on the round. */
const ASKS_FACT: Record<string, RegExp> = {
  [NEED_IDS.email]: /\b(e-?mail|inbox)\b/i,
  [NEED_IDS.address]: /\b(address|where (are you|is it)|located|location)\b/i,
  [NEED_IDS.hours]: /\b(opening hours|hours|open(ing)? times|when are you open)\b/i,
};

const ASK_BATCH = `End this run by showing the person ONE round of questions, all at once on one card (a tab each, and a Review tab). Ask first, then plan: after the description, write what you understood (site.name and site.oneLiner in your own words, the visitors and the main action, the field, the pages you propose), then ask what changes the site and the description leaves open: what visitors should do first, the pages, the look and the brand (by feel, never colours or fonts of your own), how it moves and whether it uses film, depth or live 3D, the voice. Usually 2 or 3 questions of your own; Studio adds the facts a site needs (the forms' email, an address, opening hours) itself, and they count toward the round's ${MAX_QUESTIONS}. After the first round's answers, ask a second, short round only for something new the answers opened, never again what the first asked; there is no third. ask_batch is sent back until site.name and site.oneLiner are written. \`recap\` (optional): your read-back; the words you wrote before your first tool call are used when you leave it out. Each question: \`id\` (camelCase: "firstStep"), \`header\` (the tab, at most ${BATCH_LIMITS.headerChars} characters: "First step"), \`question\` (one sentence of at most ${ASK_LIMITS.questionWords} words), \`lead\` (optional: one line of at most ${ASK_LIMITS.leadWords} words saying why it matters), the \`dimension\` it settles, \`about\` (optional: page:<page key> or rec:<form key>), \`control\` (an object with a \`kind\`, below), \`suggestions\` (the answers: each a \`label\` of at most ${ASK_LIMITS.labelWords} words in the person's voice and a \`detail\` of at most ${ASK_LIMITS.detailWords} words saying what Studio builds when it is picked), and your recommended pick, which starts selected (a blank answer keeps it). The kinds: {"kind":"choice"} one of ${BATCH_LIMITS.optionsMin}–${BATCH_LIMITS.optionsMax} answers, \`pick\` the index (from 0) of yours; {"kind":"confirm"} exactly 2 answers, the yes first, \`pick\` yours; {"kind":"multi","on":[0,2]} any of ${BATCH_LIMITS.optionsMin}–${BATCH_LIMITS.optionsMax} answers, \`on\` the ones you propose; {"kind":"scale","at":1} ${BATCH_LIMITS.scaleMin}–${BATCH_LIMITS.scaleMax} answers in order, least to most, \`at\` yours; {"kind":"number","min":1,"max":10,"step":1,"value":4,"unit":"pages"} a quantity with no answers, \`value\` yours. Never an answer "Other", "Decide for me" or "Not sure" (the card has an Other box and Let Studio decide), and never a fact you made up (an email, a price, a name).`;

const FINISH = `End the interview: the Brief is whole and buildable, and nothing that changes the site is a guess. \`summary\`: two plain sentences on what the site will be and do, for the person. \`decided\`: up to ${FORM_LIMITS.decided} short lines naming the notable decisions you made that the person may want to check ("Five pages, with the menu on its own page", "The look: an original design, calm and warm"), not a list of everything. finish checks the Brief first and sends back what still needs writing. When facts a site needs are still open and a round is left, Studio asks them before the end.`;

export type SiteToolsIn = {
  brief: SiteBrief;
  /** open (the default): all three tools; answers: ask_batch until `MAX_ROUNDS` rounds were asked (`round`); edit: update_brief only. */
  mode?: 'open' | 'answers' | 'edit';
  /** An answers run's round (1 or 2). */
  round?: number;
  /** The questions of the rounds already answered: a follow-up never asks one again, and a fact asked once is never asked again. */
  asked?: readonly BatchQuestion[];
  /** The person's own words: the one-liner must not be them as typed. */
  description?: string;
  /** The owner's email: the email tab is prefilled with it. */
  accountEmail?: string;
  out: (e: Record<string, unknown>) => void;
  log: (m: string) => void;
};

/**
 * The tools of a website run over `o.brief` (update_brief, ask_batch, finish), the handlers of what streams (`writing`, `say`, `tool`, `question`, `patch`), and
 * the state they share; see the app's `interviewTools`. Exported so a test can call the handlers; `main` hands them to the engine.
 */
export function interviewTools(o: SiteToolsIn) {
  const { out, log } = o;
  const mode = o.mode ?? 'open';
  const description = o.description ?? '';
  const asked = o.asked ?? [];
  const asks = mode === 'open' || (mode === 'answers' && askedOf({ mode, asked: o.round }) < MAX_ROUNDS);
  const batch = mode === 'open' ? 1 : askedOf({ mode: 'answers', asked: o.round }) + 1;
  let brief = o.brief;
  const lockedDepth = brief.context.depthLocked ? brief.context.depth : null;
  let ended: 'asked' | 'finished' | null = null;
  let recorded = 0;
  let updateRefused = false, updateSentBack = false;
  let askRejected = 0, finishRejected = 0;
  let started = false;
  let said = '', saidIn: string | null = null;
  let shown = 0;

  const retract = () => { out({ type: 'retract' }); shown = 0; };
  /** The facts still to ask on this run's round, from the Brief as it stands now. */
  const facts = () => factsFor(brief, o.accountEmail ?? '', asked);
  const notWritten = (call: 'ask_batch' | 'finish'): ToolReply | null => {
    if (!updateRefused || updateSentBack) return null;
    updateSentBack = true;
    return refuse(`Your last update_brief changed nothing: every patch in it was refused, so what you meant to write is not in the Brief yet, and ${call} ends the run without it. Call update_brief again with the patches corrected, then call ${call} again.`);
  };
  /**
   * The round as it is shown: the model's questions (less any that ask for a fact Studio asks itself), then as many of those facts as fit in the four,
   * the email first; a fact that does not fit is asked in the follow-up round (a finish while facts are open and a round is left ends on them).
   */
  const ask = (own: BatchQuestion[], recap: string) => {
    const typed = facts();
    const mine = own.filter((q) => !typed.some((f) => ASKS_FACT[f.id]?.test(`${q.header} ${q.question}`))).slice(0, roomFor(typed.length));
    ended = 'asked';
    out({ type: 'questions', batch, recap: (recap || said.trim()).slice(0, FORM_LIMITS.recapChars), questions: [...mine, ...typed.slice(0, Math.max(0, MAX_QUESTIONS - mine.length))] });
  };

  const updateBrief = engineTool(
    'update_brief',
    `Apply changes to the site Brief. A patch sets the value at a dot path ("-" appends to an array; value_json is the new value as JSON text), or with op "remove" takes out the list item at the path whose words are \`match\` (a question, a motion idea, a page’s section), or an object key; with no match it takes out the item at that index. Also an optional \`note\`: at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters, in the person’s words, saying what you just wrote down ("Home, Work and Contact are planned"); the person sees it. Returns the new coverage and any lint problems, and, while the Brief is still being written, \`next\`: the part the person watches appear next.`,
    { patches: z.array(toolPatch), note: z.string().optional() },
    async ({ patches, note }) => {
      if (ended) return refuse(OVER);
      const rejected: { path: string; reason: string }[] = [];
      let applied = 0;
      let owed = noteOf(note);
      for (const p of patches) {
        const removing = p.op === 'remove';
        let value: unknown;
        if (!removing) {
          if (p.value_json === undefined) { rejected.push({ path: p.path, reason: 'value_json is needed to set a value' }); continue; }
          try { value = readJsonField(p.value_json); } catch { rejected.push({ path: p.path, reason: 'value_json is not valid JSON' }); continue; }
        }
        const owned = SERVER_OWNED.find(([re]) => re.test(p.path));
        if (owned) { rejected.push({ path: p.path, reason: owned[1] }); continue; }
        const kept = keepDepth(removing ? { op: 'remove', path: p.path, ...(p.match === undefined ? {} : { match: p.match }) } : { path: p.path, value }, lockedDepth);
        if (typeof kept === 'string') { rejected.push({ path: p.path, reason: kept }); continue; }
        let patch: BriefPatch = kept;
        try {
          if (asksOn() && /^asks(\.|$)/.test(patch.path)) {
            // what the person asked for: the list after this patch, checked against the kit's catalog and the Brief's pages, and saved whole as tidied
            const got = checkAsks(asksAfter(brief, patch), brief.pages);
            if (got.problems.length) { rejected.push({ path: p.path, reason: got.problems.slice(0, 4).join('; ').slice(0, 600) }); continue; }
            patch = { path: 'asks', value: got.asks };
          }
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
      const film = mode === 'edit' ? null : nextInSiteFilm(brief, description);
      const next = film && mode === 'open' && understood(brief, description)
        ? `ask_batch: what you understood is written, so ask your round now; only when the description settles everything material, go on with ${film}`
        : film;
      const report = {
        applied, rejected, coverage: cov.total, byDimension: cov.byDimension,
        blocking: items.filter((x) => x.level === 'blocking').map((x) => `${x.section}: ${x.message}`),
        advisory: items.filter((x) => x.level === 'advisory').map((x) => `${x.section}: ${x.message}`).slice(0, 8),
        ...(next ? { next } : {}),
      };
      updateRefused = applied === 0 && rejected.length > 0;
      return { content: [{ type: 'text', text: JSON.stringify(report) }], isError: updateRefused };
    },
  );

  const askBatch = engineTool(
    'ask_batch',
    ASK_BATCH,
    { recap: z.string().nullish(), questions: z.preprocess(fromText, z.array(questionIn)) },
    async ({ recap, questions }) => {
      if (ended) return refuse(OVER);
      if (!asks) return refuse(mode === 'answers' ? 'This was the last round: decide what is still open yourself, then call finish.' : 'This run is a change: record it with update_brief, then stop.');
      const back = notWritten('ask_batch');
      if (back) { retract(); return back; }
      const sent = (Array.isArray(questions) ? questions : []) as QuestionIn[];
      const unwritten = (gaps: string[]) => `Write what you understood first, so the person sees it beside the questions: ${gaps.join('; ')}. Put these right with update_brief (none of them is a question for the person).`;
      const gaps = siteUnderstandingGaps(brief, description);
      const room = roomFor(facts().length);
      let round: BatchQuestion[];
      if (askRejected < 2) {
        const got = gaps.length ? { fault: unwritten(gaps) }
          : sent.length > room ? { fault: `This round has room for ${room} questions of yours: Studio adds ${facts().map((q) => q.header).join(', ')} itself. Keep the ones that change the site most, and decide the rest yourself.` }
          : checkRound(sent, asked, SITE_ROUND);
        if ('fault' in got) {
          askRejected++;
          retract();
          return refuse(`${got.fault} Then call ask_batch again.`);
        }
        round = got.round;
      } else {
        if (gaps.length) { retract(); return refuse(`${unwritten(gaps)} Then call ask_batch again.`); }
        round = repairRound(sent, asked, SITE_ROUND, room);
        if (!round.length && !facts().length) { retract(); return refuse('Nothing is left to ask: call finish.'); }
      }
      ask(round, textOf(recap));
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
      const gaps = siteFinishGaps(brief, description, { asks: asksOn() });
      if (gaps.length && finishRejected < 2) {
        finishRejected++;
        return refuse(`The brief isn’t finished yet: ${gaps.join('; ')}. Put these right with update_brief, deciding what the person did not say (none of them is a question). Then call finish again.`);
      }
      // the facts a site needs are asked before the end while a round is left: the run ends on a round of them instead
      if (asks && facts().length) {
        if (shown) retract();
        ask([], '');
        log('finish with facts still to ask: the run ends on a round of them');
        return ok('ok — Studio asks the facts the site needs before the end; the run is over. Stop here.');
      }
      if (shown) retract();
      settleAsks();
      const lines = [...new Set((Array.isArray(decided) ? decided : [decided]).map(textOf).filter(Boolean))];
      // where the forms' messages go is always named when the site has forms and the model named none
      const toldWhere = lines.some((d) => /\b(message|e-?mail|enquir|inbox)/i.test(d));
      const extra = !toldWhere ? siteDecidedOf(brief).filter((d) => /^Form messages/.test(d)) : [];
      const all = [...lines.slice(0, FORM_LIMITS.decided - extra.length), ...extra];
      ended = 'finished';
      out({ type: 'finish', summary: (textOf(summary) || brief.site.oneLiner.trim()).slice(0, FORM_LIMITS.summaryChars), decided: all, ready: siteBriefReady(brief) });
      return ok('ok — the interview is done. Stop here.');
    },
  );

  const writing = (w: Writing) => { if (!ended) out({ type: 'writing', ...w }); };
  const say = (delta: string, block: string) => {
    if (ended || started || mode === 'edit' || !delta) return;
    if (saidIn !== null && block !== saidIn && said.trim()) { said += '\n\n'; out({ type: 'say', text: '\n\n' }); }
    saidIn = block;
    said += delta;
    out({ type: 'say', text: delta });
  };
  const tool = (_name: string) => { started = true; };
  const question = (index: number, raw: unknown) => {
    if (ended || !asks) return;
    const q = (raw && typeof raw === 'object' ? raw : {}) as { header?: unknown; question?: unknown };
    const header = textOf(q.header), text = textOf(q.question);
    if (typeof q.header !== 'string' || typeof q.question !== 'string' || !header || !text) return;
    shown++;
    out({ type: 'question', index, header: header.slice(0, BATCH_LIMITS.headerChars), text });
  };
  const patch = (raw: unknown) => {
    if (ended) return;
    const p = (raw && typeof raw === 'object' ? raw : {}) as { path?: unknown; op?: unknown; value_json?: unknown; value?: unknown };
    if (typeof p.path !== 'string' || !p.path || p.op === 'remove') return;
    let value: unknown;
    try { value = readJsonField(p.value_json ?? p.value); } catch { return; }
    const text = describeSitePatch(p.path, value);
    if (text) out({ type: 'noted', text });
  };
  /** The description as the person typed it, kept in the Brief by code (`said`), never by the model: written when it isn't there yet or has changed. */
  const keepSaid = (text: string) => {
    const typed = text.trim();
    if (!asksOn() || !typed || brief.said === typed) return;
    const p: BriefPatch = { path: 'said', value: typed };
    try { brief = applySitePatch(brief, p); out({ type: 'brief.patch', ...p }); } catch (e) { log(`the description was not kept: ${(e as Error).message}`); }
  };
  /** Before the end: an ask whose page was taken out since it was recorded is carried by the home page. */
  const settleAsks = () => {
    if (!asksOn() || !brief.asks?.length) return;
    const { asks: list, moved } = settledAsks(brief.asks, brief.pages);
    if (!moved.length && JSON.stringify(list) === JSON.stringify(brief.asks)) return;
    const p: BriefPatch = { path: 'asks', value: list };
    try { brief = applySitePatch(brief, p); out({ type: 'brief.patch', ...p }); if (moved.length) log(`asks moved to the home page (their page is gone): ${moved.join(', ')}`); } catch (e) { log(`the asks were not settled: ${(e as Error).message}`); }
  };
  /** The typed facts of the round just answered, written by code before the model reads (an answers run): printed as the Brief's patches. */
  const applyTyped = (round: Round | null) => {
    if (!round) return;
    for (const p of applyNeeded(brief, round.answers, round.questions)) {
      try { brief = applySitePatch(brief, p); recorded++; out({ type: 'brief.patch', ...p }); } catch (e) { log(`a typed fact was not written: ${(e as Error).message}`); }
    }
  };

  return {
    updateBrief, askBatch, finish, writing, say, tool, question, patch, applyTyped, keepSaid,
    get ended() { return ended; }, get recorded() { return recorded; }, get brief() { return brief; }, get said() { return said; },
  };
}

/* ---------- the run ---------- */

/** An open or an answers run: the read, the Brief, then the round or the end (see the header). */
async function runPlan(input: ReturnType<typeof readSiteInput>, signal: AbortSignal) {
  const initial = siteBriefSchema.parse(input.brief);
  const answered = [...(input.earlier ?? []), ...(input.round ? [input.round] : [])];
  const asked = answered.flatMap((r) => r.questions);
  const round = askedOf(input);
  const tools = interviewTools({ brief: initial, mode: input.mode, round, asked, description: input.description, accountEmail: input.accountEmail, out, log });
  // the facts the person typed are Studio's to write, before the model reads the Brief
  if (input.mode === 'answers') tools.applyTyped(input.round);
  // their description as typed stays in the Brief (`said`): written here, by code, so no model is trusted to copy it
  tools.keepSaid(input.description);
  const res = await engineFor()({
    system: SYSTEM,
    prompt: context(tools.brief, input.version, input, input.accountEmail),
    tools: input.mode === 'open' || round < MAX_ROUNDS ? [tools.updateBrief, tools.askBatch, tools.finish] : [tools.updateBrief, tools.finish],
    maxTurns: 20,
    signal,
    onThinking: (text) => out({ type: 'thinking', text }),
    onWriting: tools.writing,
    onSay: tools.say,
    onTool: tools.tool,
    onPatch: tools.patch,
    onQuestion: tools.question,
    done: () => tools.ended !== null,
    endOnDone: true,
  });
  if (signal.aborted) process.exit(2);
  if (res.turns > 0) out({ type: 'usage', turns: res.turns, costUsd: res.costUsd, spend: res.spend });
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

/** A change (`--mode edit`): update_brief only; it ends when the model stops. */
async function runEdit(input: z.infer<typeof editInputSchema>, signal: AbortSignal) {
  const initial = siteBriefSchema.parse(input.brief);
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
  if (i === -1 || !process.argv[i + 1] || (modeAt !== -1 && !edit)) { log('usage: site/interviewer.ts --input <file.json> [--mode edit]'); process.exit(1); }
  const problem = authProblem() ?? modelProblem(['INTERVIEW'], ['INTERVIEW']);
  if (problem) { out({ type: 'error', message: problem }); process.exit(1); }
  const raw = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'));
  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());
  if (edit) await runEdit(editInputSchema.parse(raw), abort.signal);
  else await runPlan(readSiteInput(raw), abort.signal);
}

if (import.meta.main) main().catch((e) => { log((e as Error).stack ?? String(e)); out({ type: 'error', message: edit ? 'The interview stopped unexpectedly. Try the change again.' : STOPPED }); process.exit(1); });
