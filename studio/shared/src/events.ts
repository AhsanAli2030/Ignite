/**
 * Events. The Builder writes JobEvents as NDJSON on stdout; the API stores and relays them over SSE.
 * The interview stream carries InterviewEvents.
 */
import type { DimensionKey } from './coverage';
import { batchQuestionSchema, type BatchQuestion } from './interview';
import type { Sketch } from './page-sketch';
import type { AnswerEffects, BriefPatch } from './patch';
import type { AskControl } from './ask-control';
import type { PageState, ScreensPlan } from './screens';
import type { ErdDoc, RawEntity, RawRole, RawWorkflow } from './spec-graph';
import type { SiteLook } from './site/look';
import type { SitePlan } from './site/plan';

/** A build's phases, in the words people read on the Build page (never the generator's commands). */
export const PHASES = [
  { key: 'queued', label: 'Waiting to start' },
  { key: 'manifest', label: 'Designing the screens' },
  { key: 'check', label: 'Reviewing every page' },
  { key: 'seed', label: 'Assembling the app' },
  { key: 'start', label: 'Starting the app' },
  { key: 'tour', label: 'Taking a tour of the app' },
  { key: 'review', label: 'Visual review' },
  { key: 'done', label: 'Ready' },
] as const;

/** A Spec job: the data model and workflows, written in parallel, then checked. */
export const SPEC_PHASES = [
  { key: 'queued', label: 'Queued' },
  { key: 'plan', label: 'Reading the brief' },
  { key: 'design', label: 'Designing the data and workflows' },
  { key: 'check', label: 'Checking' },
  { key: 'done', label: 'Done' },
] as const;

/**
 * Why a build stopped before Ready. `user`: the person's Stop; `time` / `cost`: the limits they set; `stall`: Claude
 * stopped answering; `restart`: the Studio API restarted under it; `unresolved`: something Studio couldn't fix (named
 * in the detail); `generator`: the generator refused the app; `crash`: Studio itself failed; `setup`: Claude access
 * isn't set up; `spec`: the spec lacks what a build needs; `start`: a website's own server wouldn't start (a build had made it, or
 * was making it). Studio resolves everything else as it goes.
 */
export type StopKind = 'user' | 'time' | 'cost' | 'stall' | 'restart' | 'unresolved' | 'generator' | 'crash' | 'setup' | 'spec' | 'start';
/**
 * `reason`: why, in a clause that finishes "The build stopped: …" ("it reached its $12 limit"); `page`: the page it was stuck on
 * (an app's page id, a website's path), when it was one page.
 */
export type StopInfo = { kind: StopKind; resumable: boolean; ready?: number; total?: number; detail?: string; reason?: string; page?: string };

/** The longest a reason runs (a fixer's words are asked to stay far under it); a longer one is cut at a word. */
export const REASON_MAX = 140;
/** A website's plan line (`plan.say`) is cut here. */
export const SAY_MAX = 280;
/** What a spec edit calls itself in the version list ("Added an emergency contact"): asked for at 3–6 words, cut here. */
export const SPEC_TITLE_MAX = 80;

/** Cuts `text` to at most `max` characters, at a word when it can. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max), at = cut.lastIndexOf(' ');
  return (at > max / 2 ? cut.slice(0, at) : cut).trimEnd();
}

/**
 * A reason as the sentences carry it ("appointments don’t keep a room yet"): whitespace folded, no closing `.!…:;,` (the
 * sentence adds its own), at most REASON_MAX characters. `undefined` when it is not a string or says nothing.
 */
export function cleanReason(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const folded = raw.replace(/\s+/g, ' ').trim();
  const out = clip(folded, REASON_MAX).replace(/[\s.!…:;,]+$/, '');
  return out || undefined;
}

/**
 * A `build.lead` as the page may use it: `page` must be a string with something in it (else there is no lead), `because` is read
 * as a reason is. Anything else about it is left out.
 */
export function cleanLead(raw: { page?: unknown; because?: unknown } | null | undefined): { page: string; because?: string } | undefined {
  if (!raw || typeof raw.page !== 'string' || !raw.page) return undefined;
  const because = cleanReason(raw.because);
  return { page: raw.page, ...(because ? { because } : {}) };
}

/** A spec edit's name for what it changed, as the version list carries it: whitespace folded, no closing `.!…:;,`, at most SPEC_TITLE_MAX characters. `undefined` when empty or not a string. */
export function cleanSpecTitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const out = clip(raw.replace(/\s+/g, ' ').trim(), SPEC_TITLE_MAX).replace(/[\s.!…:;,]+$/, '');
  return out || undefined;
}

/** A website's plan line: whitespace folded, at most SAY_MAX characters (a cut one ends “…”). `undefined` when empty or not a string. */
export function cleanSay(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const folded = raw.replace(/\s+/g, ' ').trim();
  if (!folded) return undefined;
  return folded.length <= SAY_MAX ? folded : `${clip(folded, SAY_MAX - 1).replace(/[\s,;:]+$/, '')}…`;
}

/** A website's Plan job: the pages, their words and the look, written in parallel, then checked. */
export const SITE_PLAN_PHASES = [
  { key: 'queued', label: 'Queued' },
  { key: 'plan', label: 'Reading the brief' },
  { key: 'design', label: 'Planning the pages and the look' },
  { key: 'check', label: 'Checking' },
  { key: 'done', label: 'Done' },
] as const;

/** A website's Build: set up in a second, written in parallel, then the final checks. */
export const SITE_BUILD_PHASES = [
  { key: 'queued', label: 'Waiting to start' },
  { key: 'scaffold', label: 'Setting up the site' },
  { key: 'pages', label: 'Writing the site' },
  { key: 'check', label: 'Final checks' },
  { key: 'done', label: 'Ready' },
] as const;

/** A website started from a URL: Studio visits the site, collects its pictures, then reads it into a brief. */
export const SITE_EXPLORE_PHASES = [
  { key: 'queued', label: 'Queued' },
  { key: 'visit', label: 'Visiting the site' },
  { key: 'collect', label: 'Collecting the logo and images' },
  { key: 'read', label: 'Reading what it says' },
  { key: 'done', label: 'Done' },
] as const;

export type PhaseKey = (typeof PHASES)[number]['key'] | (typeof SPEC_PHASES)[number]['key'] | (typeof SITE_BUILD_PHASES)[number]['key'] | (typeof SITE_EXPLORE_PHASES)[number]['key'];

/** A website page as it is built: planned, being written, checked, being fixed, failed, or visited (with pictures). */
export type SitePageState = 'planned' | 'writing' | 'checked' | 'fixing' | 'failed' | 'visited';
/** One section (or the header or footer) as it is built: each has its own writer, and is checked as it lands. */
export type SiteSectionState = 'queued' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed';
/** types: the code type-checks; bundle: the production build; pages: every page opens cleanly; forms: every form sends. */
export type SiteGateKey = 'types' | 'bundle' | 'pages' | 'forms';
export type JobKind = 'SPEC' | 'BUILD' | 'CHANGE' | 'EXPLORE' | 'LOOK';
/** A page of a site being explored. */
export type SiteVisitState = 'visiting' | 'read' | 'skipped' | 'failed';
/** What exploring found, as it lands in the page's tray. */
export type SiteFoundKind = 'logo' | 'image' | 'colour' | 'font' | 'form' | 'contact';

/** What a Spec job does at once, each shown as a lane on the Spec page. */
export type LaneKey = 'schema' | 'workflows' | 'screens' | 'look' | 'seed' | 'check';
export type LaneState = 'waiting' | 'working' | 'done' | 'failed';
/**
 * The app's database as the Spec makes it (`spec.db`), each a real moment of `app:data`: `creating` (it begins: the project's
 * shell when there is none, its schema, the push), `pushed` (the tables are in the database; the demo rows go in next), `loaded`
 * (the demo rows are in), `ready` (the hand-over to the Build is written: a one run only), `failed` (the database refused the
 * data; a round that fixes the data model then begins again with `creating`).
 */
export type DbStep = 'creating' | 'pushed' | 'loaded' | 'ready' | 'failed';
/** `run`: the generated app answers on its web and API ports — the last gate; the build is then done. */
export type GateKey = 'check' | 'seed' | 'run';

/** Where an app's design came from, in words for the Spec and Build pages. */
export type DesignSource = { kind: 'reused' | 'new'; text: string };

/**
 * A demo person of a generated app one can sign in as (its seed's users, one per role): `label` "Name · Role label", and `role` the role's own key
 * (`FRONT_DESK`: the manifest's, as a page's `roles` and the app's own session name it); an older app's hand-listed account may have none.
 */
export type DemoLogin = { label: string; email: string; password: string; role?: string };

export type JobEvent =
  | { type: 'phase'; phase: PhaseKey; label: string }
  /** `internal`: Claude's own words, for the people running Studio rather than its users. */
  | { type: 'note'; text: string; internal?: boolean }
  | { type: 'file'; path: string; kind: 'doc' | 'manifest' | 'workflow' | 'seed'; bytes: number }
  | { type: 'gate'; gate: GateKey; ok: boolean; errors: number; warnings: number; detail?: string }
  | { type: 'screenshot'; path: string; page: string; mode: 'desktop' | 'mobile' | 'dark' }
  /**
   * The running totals of a run. `spend`: what a model call that just finished spent, per model, as the
   * SDK reports it for that call (a resumed session may report its earlier turns again: see UsageService);
   * `session` and `agent` say which call it was. `pending`: the estimated cost of the calls still running
   * (in `costUsd`, not yet in the project's ledger); `tokens`: the run's tokens so far.
   */
  | { type: 'usage'; turns: number; costUsd: number; spend?: ModelSpend[]; session?: string; agent?: string; pending?: number; tokens?: TokenTotals }
  /** What the Builder is doing right now ("Writing the manifest — 48 KB so far"); the page shows only the latest. */
  | { type: 'activity'; text: string }
  /**
   * `simulated`: a rehearsal run (the prototype's mock Builder); it generates no app and serves no preview. `stop`: a
   * build that ended before Ready — why, and whether it can continue from where it stopped (keeping `ready` of `total`
   * pages). `version`: an app's SPEC, BUILD or CHANGE job that passed says which version of the spec it made (its rank among the app's passed
   * jobs, as `rankVersions` gives it: the number the picker lists), so what says it ("That's version 4.") has it from the first frame.
   */
  /**
   * `late`: a build that launched before its last pictures, its compile check and its app's first answer: those follow `done`
   * (build.shot, gate `run`, note) and end with `late.done`, so the stream stays open until then.
   */
  | { type: 'done'; ok: boolean; summary: string; webPort?: number; apiPort?: number; gaps: string[]; simulated?: boolean; stop?: StopInfo; version?: number; late?: boolean }
  /** What followed a `late` done is over: the job's stream ends here. */
  | { type: 'late.done' }
  | { type: 'error'; message: string; phase: PhaseKey }
  /* ---- Spec jobs ---- */
  /** The tables every app starts with (sign-in), drawn before anything else. */
  | { type: 'spec.base'; erd: ErdDoc }
  /** The skeleton read from the brief: ghosts the agents then make real. */
  | { type: 'spec.plan'; roles: RawRole[]; entities: RawEntity[]; machines: RawWorkflow[] }
  /** The spec an edit starts from: its data, and the look and screens it already has. */
  | { type: 'spec.snapshot'; roles: RawRole[]; entities: RawEntity[]; workflows: RawWorkflow[]; look?: DesignTokens | null; direction?: string; screens?: ScreensPlan | null }
  /** Every page and how people get around them: the screens agent's plan, as checked. */
  | { type: 'spec.screens'; plan: ScreensPlan }
  /** The direction the look is drawn from: the person's own words, or a fresh one, facet by facet. */
  | { type: 'spec.direction'; summary: string; fromPerson: boolean; facets: { key: string; text: string }[]; source?: DesignSource }
  | { type: 'spec.roles'; roles: RawRole[] }
  | { type: 'spec.entity'; op: 'put' | 'remove'; model: string; entity?: RawEntity; by: 'schema' | 'workflows' | 'editor' | 'merge' }
  | { type: 'spec.workflow'; op: 'put' | 'remove'; key: string; workflow?: RawWorkflow; by: 'workflows' | 'editor' }
  | { type: 'spec.seed'; counts: Record<string, number>; rows: number; users: number; demo: { email: string; password: string; role: string; firstName: string; lastName: string }[]; skipped: Record<string, string>; final: boolean }
  | { type: 'spec.issue'; level: 'error' | 'warning'; where: string; message: string }
  /** The checker's verdict: issues are cleared at each run. */
  | { type: 'spec.check'; ok: boolean; errors: number; warnings: number; round: number }
  | { type: 'lane'; lane: LaneKey; state: LaneState; text?: string }
  /**
   * The app's database, step by step (`DbStep`), so the Build plays "Database is being created" from when it is and ticks it off
   * only once the tables are in. Sent by the Spec's own runs only (`spec-run --mode build` and `--mode edit`; never the LOOK job's
   * prelook, which touches no database). `tables`: the data model's tables, besides the ones every app starts with; `rows` and
   * `people`: the demo rows loaded and the people one can sign in as; `reason`: why the database refused the data, in a few words
   * (at most 200 characters); `fresh`: the app had no project yet, so its shell is made first (the first build is the slow one).
   */
  | { type: 'spec.db'; step: DbStep; tables?: number; rows?: number; people?: number; reason?: string; fresh?: boolean }
  /** The look the look agent set: its colours and fonts, and the direction it was drawn from. */
  | { type: 'spec.look'; design: DesignTokens; direction: string; art?: { idea: string; language: string } }
  /** What a spec edit changed, in a few words (past tense: "Added an emergency contact"): the name of its version. Sent once, by the editor. */
  | { type: 'spec.title'; title: string }
  /** The editor's one sentence for the app's owner about what the plan does now that it didn't before: the edit's closing line. */
  | { type: 'spec.say'; text: string }
  /* ---- Builds: the look and the pages as they are made, then the real app ---- */
  /** What a build starts from, in its first second: the approved data model's size and the brief's screens. */
  | { type: 'build.plan'; tables: number; workflows: number; people: number; screens: { title: string; roles?: string }[] }
  /**
   * The page the build writes first, and why in the screens agent's words ("because the front desk opens it all day"); sent
   * once, before any writer starts. `page`: an app's page id, a website's path. A build that continues one whose lead is
   * already written sends none.
   */
  | { type: 'build.lead'; page: string; because?: string }
  | { type: 'build.design'; design: DesignTokens }
  /**
   * A page as it is made. `state`: planned (a ghost), checking (written, the generator is looking), fixing (a
   * fixer is on it; `errors` says how many problems), ready; `by`: the agent that wrote it or is fixing it; `reason`: while
   * it is failed, why the fixer could not finish it, for the app's owner ("appointments don’t keep a room yet"), when it said.
   */
  | { type: 'build.page'; op: 'put' | 'remove'; id: string; title?: string; path?: string; surface?: string; roles?: string; kind?: 'view' | 'blocks'; sketch?: Sketch[]; state?: PageState; by?: string; errors?: number; reason?: string }
  /**
   * One of the agents building the app (a page writer, the checker, the fixers), as a lane on the Build page; the site map's mappers
   * (`map-<n>`) are sent by the Spec. `page`: the page a writer is on now (the one it is writing, else the one it put last); `pages`:
   * the pages it has (a writer's, in its order; a mapper's; the ones the fixers are on now). By page id, an area's header and footer as
   * `area:<surface>`. Older runs send neither.
   */
  | { type: 'build.agent'; id: string; label: string; model: string; state: LaneState; text?: string; page?: string; pages?: string[] }
  /**
   * A real screenshot of a page of the running app (`url`: the API path that serves it; `path`: the address photographed; `as`: the demo person it
   * was photographed as, by email, '' signed out). Older runs send no `as`.
   */
  | { type: 'build.shot'; page: string; title?: string; url: string; path?: string; as?: string }
  /**
   * The app is running while it is built (the worker started it on build.live): where to open it (by the name Studio is opened by), and the demo
   * people one can sign in as, one per role. Older runs send no `logins`.
   */
  | { type: 'build.app'; webUrl: string; logins?: DemoLogin[] }
  /**
   * The page writers ask Studio to start the app now (a command to the worker, not shown): it is generated with the
   * pages written so far, and each ready page is photographed as it really is, while the others are still written.
   */
  | { type: 'build.live' }
  /**
   * The pages the running app has now as they were written (not "This page is being written."), told after each round that put pages into it and
   * when it first answers: a ready page is shown live from here on, before its picture. `fresh`: the pages whose version in the app is new in this
   * round (a page fixed and written again opens anew). Older runs send none: their pages are live once pictured.
   */
  | { type: 'build.inapp'; pages: string[]; fresh?: string[] }
  /**
   * A change's answer to the person, in their words. `needsSpec`: the request needs a change to the data
   * model, which belongs on the Spec page (nothing was changed); `unchanged`: it left the app as it was;
   * `title`: a short name for the change (3–6 words), on its card in the Preview's chat.
   */
  | { type: 'reply'; text: string; needsSpec?: string; unchanged?: boolean; title?: string }
  /* ---- Changes from the Preview: the agent's work, step by step, and the app catching up ---- */
  /**
   * One thing the change agent did, as the chat lists it. The same `id` again moves the step on (run → ok or
   * fail); `page`: the page it is about, which the preview opens while it works.
   */
  | { type: 'step'; id: string; verb: StepVerb; label: string; page?: StepPage; state: 'run' | 'ok' | 'fail'; detail?: string }
  /** What the agent says between its steps, in its own words. */
  | { type: 'say'; text: string }
  /**
   * The running app now shows part of the change (regenerated while the agent goes on). `pages`: the ids of the
   * pages that changed; '*' when the change reaches every page (the look, a header or menu).
   */
  | { type: 'live'; pages: string[] }
  /** A picture of a page the change touched, before it and after (`url`: the API path that serves it). */
  | { type: 'change.shot'; page: string; title?: string; path?: string; when: 'before' | 'after'; url: string }
  /* ---- Websites (projects of kind SITE) ---- */
  /** The plan as it stands (the Plan job's result, or a change to it). */
  | { type: 'site.plan'; plan: SitePlan }
  | { type: 'site.look'; look: SiteLook }
  /** A page of the site as it is built (`shot`/`mobileShot`: API paths of its pictures once visited). */
  | { type: 'site.page'; path: string; title?: string; state: SitePageState; by?: string; error?: string; reason?: string; shot?: string; mobileShot?: string }
  /** What a website's plan says about its own choices, for the site's owner (the content agent's `say`): its most notable one, and anything invented that they must replace. */
  | { type: 'plan.say'; text: string }
  | { type: 'site.gate'; gate: SiteGateKey; ok: boolean; errors: number; detail?: string }
  /** `page`: the page's path, or 'chrome' for the header and footer. */
  /** `code`: while it is written, the last lines of the file its writer is typing (the Build page shows them, then the section itself). */
  | { type: 'site.section'; page: string; id: string; title?: string; state: SiteSectionState; error?: string; code?: string }
  /** The real site answers while it is being built: the Build page shows it filling in. */
  | { type: 'site.live'; url: string }
  /* ---- Exploring a site (an EXPLORE job) ---- */
  /** A page of the source site. `shot`: API path of its picture once read; `note`: why it was skipped or failed. */
  | { type: 'site.visit'; url: string; path: string; title?: string; state: SiteVisitState; shot?: string; note?: string }
  /** Something found on the site. `thumb`: API path of a small picture; `value`: a colour's hex, an address… */
  | { type: 'site.found'; kind: SiteFoundKind; label: string; thumb?: string; value?: string }
  /** A top-level part of the brief as the agents fill it in. Only for the page: the stored brief changes at the end. */
  | { type: 'site.brief'; path: string; value: unknown };

/** What a change step did: the chat picks its icon from this. */
export type StepVerb = 'read' | 'edit' | 'add' | 'remove' | 'look' | 'menu' | 'text' | 'data' | 'check' | 'update' | 'answer';
/** The page a step is about (`path`: its route, which may hold a [param]). */
export type StepPage = { id: string; title: string; path?: string };

/**
 * What is being written right now, streamed and never stored (a page that reconnects sees the next one):
 * a workflow, the screens plan or the look as far as it is complete; the look agent's reasoning; a page.
 */
export type LiveJobEvent =
  | { type: 'spec.draft'; kind: 'workflow' | 'screens' | 'look' | 'entity' | 'behaviours'; key: string; value: unknown }
  | { type: 'spec.thinking'; agent: string; text: string }
  | { type: 'build.draft'; page: string; title?: string; writer: string; sketch: Sketch[] }
  /** The change agent's reasoning so far this turn (a summary), shown as "Thinking…" in the Preview's chat. */
  | { type: 'change.thinking'; text: string }
  /** A website Plan agent's reasoning so far (a summary), under its lane on the Plan page. */
  | { type: 'site.thinking'; agent: string; text: string }
  /** The page the content agent is writing, as far as it is written. */
  | { type: 'site.draft'; page: unknown };
export type LiveEvent = LiveJobEvent & { at: string };

/** A Spec job with this prompt designs a new look only; the data model, workflows and demo data stay. */
export const LOOK_REQUEST = 'Try another look';
/** A website's LOOK job that plans its site map on the design already made (the brief's `prepared`), before Approve. */
export const MAP_REQUEST = 'Plan the site map';

/** What one model spent in one call: its tokens and the API-equivalent cost (the SDK's estimate). */
export type ModelSpend = { model: string; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number };
export type TokenTotals = { input: number; output: number; cacheRead: number; cacheWrite: number };

/**
 * USD per million tokens, as the Agent SDK prices its calls (its cache writes live an hour, at twice the input
 * price), so a running estimate lands on the figure the SDK reports when the call ends.
 */
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
export const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 8 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 4 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.2 },
};

/** A model's prices, or null for one Studio has no price for (its cost is then unknown, not a guess). */
export const priceOf = (model: string): Price | null => PRICES[model] ?? null;

/** The API-equivalent cost of one call's usage (the Messages API's `usage` object), with its model's prices; null when the model has no price. */
export function estimateCost(model: string, u: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }): number | null {
  const p = priceOf(model);
  if (!p) return null;
  return ((u.input_tokens ?? 0) * p.input + (u.output_tokens ?? 0) * p.output + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) / 1e6;
}

/** A query's `modelUsage` (from the Agent SDK's result message) as spends, one per model. */
export function spendOf(modelUsage: Record<string, { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number; costUSD?: number }> | undefined): ModelSpend[] {
  return Object.entries(modelUsage ?? {}).map(([model, u]) => ({
    model,
    input: u.inputTokens ?? 0,
    output: u.outputTokens ?? 0,
    cacheRead: u.cacheReadInputTokens ?? 0,
    cacheWrite: u.cacheCreationInputTokens ?? 0,
    costUsd: u.costUSD ?? 0,
  }));
}

/** An app's look, as the Build page shows it: the palette, the two typefaces, the shape. */
export type DesignTokens = {
  colors: Record<string, string>;
  dark?: Record<string, string>;
  fonts: { heading?: string; body?: string; headingFamily?: string; bodyFamily?: string };
  corners?: string;
  density?: string;
};

export type StoredJobEvent = JobEvent & { seq: number; at: string };

/**
 * One version of an app's spec: what the spec was when a SPEC, BUILD or CHANGE job passed (`GET /projects/:slug/spec`, oldest first).
 * `version` is the job's 1-based rank among the project's passed jobs of those kinds (by when they ended, then id), so it never changes
 * for a version that exists; `at` is when it ended; `title` is the job's own (`BuildJob.title`) and `prompt` what the person asked,
 * cut at 200 characters, for the label of a version with none; `kept`: its snapshot of the files can be read (a project from before
 * versions were kept has none).
 */
export type SpecVersion = { version: number; jobId: string; at: string; kind: 'plan' | 'build' | 'change'; title: string | null; prompt: string | null; kept: boolean };

/**
 * The run that stopped after the latest version: the newest finished SPEC or BUILD job when it did not pass (a CHANGE that did not pass leaves nothing: the manifest is put back), and no job is running now.
 * The files it left are on disk (a spec is written in place), so the unversioned read serves them (`current`), and the picker shows them as
 * "Where it stopped", not as a version. `title` and `prompt` are the job's, as a version's (the web words them alike).
 */
export type SpecCurrent = { jobId: string; at: string; kind: 'plan' | 'build'; title: string | null; prompt: string | null };

/**
 * An interview event as it came off the wire, when it has what its type needs; else null, and the page skips it. A stream is another program's words: one frame
 * with a field missing (a version apart, a bug) must not stop a page from reading the rest, or take the screen down with it. A `question.done` keeps only the
 * pieces that read (a lead that is not a list of lines is no lead); without its id or its answers it is not one. An `error` is always kept: with no words of its
 * own it says none. A type this page does not know is skipped.
 * An app's round (plan mode): `say` and `noted` need their words, and `question` its place (a whole number from 0), its tab and its words; a `retract` is always
 * kept. `questions` needs its id and questions that all read as the round's (`batchQuestionSchema`): one that does not read skips the event, and the page reads
 * the saved form from the messages instead. `interview.done` needs its id; its summary and decided lines are what reads of them, and it is `ready` only when it says so.
 * The id of either is the saved message's, which the page keys the round's draft and the run's end by: words, never empty.
 */
export function readInterviewEvent(raw: unknown): InterviewEvent | null {
  const e = raw as Record<string, unknown> | null;
  const str = (x: unknown): x is string => typeof x === 'string';
  const lines = (x: unknown): x is string[] => Array.isArray(x) && x.every(str);
  const whole = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
  const messageId = (x: unknown): x is string => str(x) && x.length > 0;
  if (!e || typeof e !== 'object') return null;
  switch (e.type) {
    case 'say': return str(e.text) ? { type: 'say', text: e.text } : null;
    case 'noted': return str(e.text) ? { type: 'noted', text: e.text } : null;
    case 'question': return whole(e.index) && e.index >= 0 && str(e.header) && str(e.text) ? { type: 'question', index: e.index, header: e.header, text: e.text } : null;
    case 'retract': return { type: 'retract' };
    case 'questions': {
      if (!messageId(e.id)) return null;
      const questions = batchQuestionSchema.array().min(1).safeParse(e.questions);
      if (!questions.success) return null;
      return { type: 'questions', id: e.id, batch: whole(e.batch) && e.batch >= 1 ? e.batch : 1, recap: str(e.recap) ? e.recap : '', questions: questions.data };
    }
    case 'interview.done':
      return messageId(e.id) ? { type: 'interview.done', id: e.id, summary: str(e.summary) ? e.summary : '', decided: Array.isArray(e.decided) ? e.decided.filter(str) : [], ready: e.ready === true } : null;
    case 'question.delta':
    case 'interview.thinking': return str(e.text) ? (e as InterviewEvent) : null;
    case 'interview.writing': return str(e.path) ? (e as InterviewEvent) : null;
    case 'brief.patch': return str(e.path) ? (e as InterviewEvent) : null;
    case 'question.effects': return str(e.id) && Array.isArray(e.effects) ? (e as InterviewEvent) : null;
    case 'coverage': return typeof e.total === 'number' ? (e as InterviewEvent) : null;
    case 'edit.done': return typeof e.applied === 'number' ? (e as InterviewEvent) : null;
    case 'error': return { ...e, message: str(e.message) ? e.message : '' } as InterviewEvent;
    case 'question.done': {
      if (!str(e.id) || !lines(e.suggestions)) return null;
      const details = Array.isArray(e.details) && e.details.every((d) => d === null || str(d)) ? e.details : undefined;
      return {
        type: 'question.done', id: e.id, dimension: e.dimension as DimensionKey, suggestions: e.suggestions,
        ...(str(e.label) ? { label: e.label } : {}), ...(str(e.about) ? { about: e.about } : {}), ...(str(e.text) ? { text: e.text } : {}),
        ...(lines(e.lead) ? { lead: e.lead } : {}), ...(details ? { details: details as (string | null)[] } : {}),
        ...(e.control && typeof e.control === 'object' ? { control: e.control as AskControl } : {}), ...(str(e.focus) ? { focus: e.focus } : {}),
      };
    }
    default: return null;
  }
}

/** How long an interview run (a turn, or an edit) may take before the API stops it: the page reads the brief again by then. */
export const INTERVIEW_TURN_LIMIT_MS = 240_000;
/**
 * How long one try at an app's read may take (the description, or the answers) before the API stops it: one run writes the whole
 * Brief, so it gets longer than a turn. A try that runs out is tried once more; then the interview is stalled, with Try again.
 */
export const INTERVIEW_READ_LIMIT_MS = 300_000;
/** What the page adds to the limit before it reads the brief for a run it lost: the API waits up to 1 s for a stopped run to die (`killGroup`), then saves. */
export const INTERVIEW_RUN_GRACE_MS = 5_000;

export type InterviewEvent =
  | { type: 'question.delta'; text: string }
  /** `label` and `about`: what the map says of the question and what it is about (a mention ref), '' for none (item 6). */
  /**
   * `text`, `lead` and `details`: the question as its pieces (the question sentence; the short lines said before it, which `question.delta` streamed; and each
   * suggestion's second line, null for none). Without them the question is the words `question.delta` streamed, as before.
   */
  /** `control` and `focus`: how the question is answered and the words of it that it is about (ask-control.ts); without a control the page guesses one (`controlOf`). */
  | { type: 'question.done'; id: string; dimension: DimensionKey; suggestions: string[]; label?: string; about?: string; text?: string; lead?: string[]; details?: (string | null)[]; control?: AskControl; focus?: string }
  /** What Studio is thinking while it reads an answer, in its own words: live, never stored. */
  | { type: 'interview.thinking'; text: string }
  /**
   * What Studio is writing right now, while its model is still writing it: live, never stored, and it changes nothing in the brief. `path`: the brief path of the patch that is
   * whole in what the model has written (a trailing list index or `-` as written), or `ask` when it starts the question; `name`: the title or label of what the patch adds,
   * when it has one and it is fit to show; `remove`: the patch takes something out. The page says the piece on its thought line (`taskOf`), before the brief changes.
   */
  | { type: 'interview.writing'; path: string; name?: string; remove?: boolean }
  /** What each suggestion of the question `id` would do to the brief (item 5): sent after `question.done`, once, while the interviewer is still writing, when it has any. */
  | { type: 'question.effects'; id: string; effects: AnswerEffects }
  /**
   * `note`: what the interviewer would tell the person it just wrote down, in a few words (Cinder says it); without one the page says a plain fact of its own.
   * `saved`: the brief has this patch already (a picked answer's stored effects are saved when the turn starts): a page that joins the run reads the brief with it in, so it is not applied again.
   */
  | ({ type: 'brief.patch'; note?: string; saved?: boolean } & BriefPatch)   // a set, or a removal by its words (`patchOfEvent` reads it)
  | { type: 'coverage'; total: number; byDimension: Record<DimensionKey, number>; weakest: DimensionKey | null }
  /** An edit the person wrote into the brief was read and saved (`POST /brief/edits`): `applied` patches. It ends the stream, as `question.done` ends a turn's. */
  | { type: 'edit.done'; applied: number }
  // the App interview in plan mode (interview.ts), live: Studio's read-back as it is written, a line for each thing it notes, each question of a round as it is
  // written; then the saved round (`questions`, the first or a follow-up), or the end (`interview.done`). Either settles the run.
  /** Studio's read-back of the description, as it is written (each event adds to the words before it). */
  | { type: 'say'; text: string }
  /** What one change Studio just wrote into the brief says, in plain words (`describePatch`): "People: Front desk, Physio". */
  | { type: 'noted'; text: string }
  /** A question of the round as it is written: its place (from 0), its tab and its words. */
  | { type: 'question'; index: number; header: string; text: string }
  /** The questions shown while the round was written were sent back: they are taken away, and a corrected round may follow. */
  | { type: 'retract' }
  /**
   * A round, saved (the message `id` holds its form): which round it is (`batch`: 1 for the questions after the description, 2 for a
   * follow-up after the first answers; written as at most `MAX_ROUNDS`, read as any whole number from 1), Studio's read-back and the
   * questions, each with Studio's pick.
   */
  | { type: 'questions'; id: string; batch: number; recap: string; questions: BatchQuestion[] }
  /** The end, saved (the message `id`): Studio's summary, what it decided for the person, and whether the brief can be approved. */
  | { type: 'interview.done'; id: string; summary: string; decided: string[]; ready: boolean }
  /** `unsaved`: Studio read the answer and wrote patches that were shown live, but the Brief did not take them (see BRIEF_UNSAVED). */
  | { type: 'error'; message: string; code?: 'unsaved' };
