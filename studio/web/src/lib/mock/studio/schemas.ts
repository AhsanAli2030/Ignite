/**
 * The shapes the STUDIO API returns, mirroring the draft Prisma models in
 * docs/superpowers/specs/2026-10-30-studio-design.md §5. The mock routes serve them now; the real
 * Nest endpoints must satisfy the same schemas (the UI Contract).
 */
import { z } from 'zod';
import { briefSchema, messageFormSchema, notesSchema, targetSchema, type AnswerEffects, type TilePicture } from 'studio-shared';

/** LIVE: the last build passed and the app answers on its port; STOPPED: it passed but isn't running. */
/** SPECCING: the Spec stage is writing the data model and workflows; SPEC_READY: they passed and await approval. */
export const projectStatus = z.enum(['EXPLORING', 'EXPLORE_FAILED', 'DRAFTING', 'READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'LIVE', 'STOPPED', 'FAILED', 'ARCHIVED']);
export const jobStatus = z.enum(['QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'CANCELLED']);

export const projectSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  oneLiner: z.string().nullable(),
  status: projectStatus,
  /** APP: a full-stack app (the original track); SITE: a public website (docs/superpowers/specs/2026-11-03-studio-websites-design.md). */
  kind: z.enum(['APP', 'SITE']).default('APP'),
  coverage: z.number(),
  briefVersion: z.number(),
  /** The newest build: `id` and `startedAt` (null until it starts) let the lead's tile follow its stream and tick its clock. */
  lastBuild: z.object({
    id: z.string(), number: z.number(), status: jobStatus, startedAt: z.string().nullable(), endedAt: z.string().nullable(),
    /** Where a build that failed or was stopped got to: the page it stopped at (null: it stopped before or between pages) and how many of the plan's pages were made. On the list only. */
    stop: z.object({ page: z.string().nullable(), ready: z.number(), total: z.number() }).nullable().optional(),
  }).nullable(),
  preview: z.object({
    webUrl: z.string(),
    awake: z.boolean(),
    /** Where the finished project runs: `browser` with builds in sandboxes (STUDIO_RUNNER=e2b) and nothing working on it (Run in your browser), else `server`. */
    runtime: z.enum(['browser', 'server']).default('server'),
    /** Builds in sandboxes: the copy that runs in the browser being prepared while the sandbox still serves the app, or ready to take over (the App tab switches to it). */
    browser: z.enum(['preparing', 'ready']).nullable().optional(),
    /** When it got there (ms): a copy started before is an older version. */
    browserAt: z.number().nullable().optional(),
    /** The generated app's demo people, one per role (its seed's users; an older app's frontend.auth.demoAccounts). `role`: the role's own key (`FRONT_DESK`), absent for those older accounts. */
    logins: z.array(z.object({ label: z.string(), email: z.string(), password: z.string(), role: z.string().optional() })).default([]),
  }).nullable(),
  /** Builds run in sandboxes, and finished projects in the person's browser: a tab gets ready for that (its packages) while the build runs. */
  browserBuilds: z.boolean().optional(),
  /** API path of the app's screenshot, or null before there is one (the list then draws a sketch). */
  thumb: z.string().nullable().optional(),
  /** True while Studio writes the interview's opening question (an app: reads the description or the answers). */
  thinking: z.boolean().optional(),
  /** Where an app's interview stands (null for a website), and why it stalled when it did. */
  interview: z.enum(['reading', 'asking', 'working', 'done', 'stalled', 'legacy']).nullable().optional(),
  interviewError: z.string().nullable().optional(),
  /** What the AI has spent on the project (API-equivalent USD), from the interview on. */
  costUsd: z.number().optional(),
  /** A change from the Preview is being applied. */
  changing: z.boolean().optional(),
  /** The newest plan job; `endedAt` (when the API says it) tells a plan that waits from one whose build is about to start (views.ts `shown`). */
  spec: z.object({ jobId: z.string(), number: z.number(), status: jobStatus, approvedAt: z.string().nullable(), editing: z.boolean(), endedAt: z.string().nullable().optional() }).nullable().optional(),
  /** A website started from a URL: the address it came from. Null for one started with the interview. */
  source: z.object({ url: z.string() }).nullable().optional(),
  /** The latest Explore job of a website started from a URL. */
  explore: z.object({ jobId: z.string(), status: jobStatus }).nullable().optional(),
  /** Tab gates (the API's own rules). */
  briefReady: z.boolean().default(true),
  briefApproved: z.boolean().default(false),
  specApproved: z.boolean().default(false),
  accent: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** What the tile on Home draws (studio-shared `tilePicture`); on the list only. Not parsed here: a malformed one is caught by the tile and draws its sketch. */
  picture: z.custom<TilePicture>().nullable().optional(),
  /** The pages of a built app that have a picture of their own (`GET /projects/:slug/shots/:id`), in the app's order: the page's id, its name and the API path of its picture. On the list only: a tile walks through them. */
  shots: z.array(z.object({ id: z.string(), name: z.string(), url: z.string() })).optional(),
});

export const messageSchema = z.object({
  id: z.string(),
  role: z.enum(['STUDIO', 'PERSON', 'SYSTEM']),
  text: z.string(),
  dimension: z.string().nullable(),
  suggestions: z.array(z.string()).default([]),
  /** What the map says of a question that is open, and what it is about (a mention ref); null for none. */
  label: z.string().nullable().default(null),
  about: z.string().nullable().default(null),
  /**
   * What each suggestion would do to the brief (item 5), by index: its patches, null where it has none. Not parsed here: the host reads it with
   * `readEffects`, so a malformed one is no preview rather than a broken thread.
   */
  effects: z.custom<AnswerEffects>().nullable().default(null),
  /** The short lines Studio said before the question (what it wrote down, the case it asks about); null on a message from before questions had pieces. */
  lead: z.array(z.string()).nullish(),
  /** Each suggestion's second line, by index: what the answer means, null for none. */
  details: z.array(z.string().nullable()).nullish(),
  /** How the question is answered (studio-shared `AskControl`), as the interviewer sent it; absent on a message from before controls. Not parsed here: the page reads it with `controlOf`, so one it cannot read is the page's guess, not a broken thread. */
  control: z.unknown().optional(),
  /** The words of the question it is about (drawn in the room's colour); absent for none. */
  focus: z.string().nullish(),
  /** An app interview's form: the questions, the person's answers, or the end of the interview. */
  form: messageFormSchema.nullable().optional(),
  createdAt: z.string(),
});

export const briefVersionSchema = z.object({
  version: z.number(),
  data: briefSchema,
  coverage: z.number(),
  approvedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const jobSchema = z.object({
  id: z.string(),
  number: z.number(),
  projectSlug: z.string(),
  briefVersion: z.number(),
  status: jobStatus,
  phase: z.string(),
  /** SPEC: the data model and workflows (the Spec page); BUILD: the app (the Build page); EXPLORE: reading a site from its URL. */
  kind: z.enum(['SPEC', 'BUILD', 'CHANGE', 'EXPLORE', 'LOOK']).default('BUILD'),
  /** A Spec job that changed the spec, or a CHANGE: what the person asked for. */
  prompt: z.string().nullable().optional(),
  approvedAt: z.string().nullable().optional(),
  /** A CHANGE that undoes another: that change's id. */
  ref: z.string().nullable().optional(),
  /** A CHANGE's answer to the person, and the data change it needs (made on the Spec page). */
  reply: z.string().nullable().optional(),
  needsSpec: z.string().nullable().optional(),
  unchanged: z.boolean().optional(),
  /** A CHANGE's short name (its card in the Preview's chat), and the page the person was on when they asked. */
  title: z.string().nullable().optional(),
  pagePath: z.string().nullable().optional(),
  /** What the person pointed at when they asked (a plan edit or a CHANGE): the chip their words carry in the thread. */
  target: targetSchema.nullable().optional(),
  /** A CHANGE made with notes at parts of the app: each one's words and where, in the order they were numbered (the server's copy, which the thread shows). */
  notes: notesSchema.optional(),
  /** A CHANGE's attached images (item 3), as the store has them now: one removed since reads "Removed image" and has no url. */
  assets: z.array(z.object({ key: z.string(), label: z.string(), url: z.string().optional() })).default([]),
  costUsd: z.number(),
  turns: z.number(),
  /** How Claude was paid: the logged-in Claude plan (cost is an API-equivalent estimate) or an API key. */
  billing: z.enum(['subscription', 'api-key']).default('api-key'),
  webPort: z.number().nullable(),
  apiPort: z.number().nullable(),
  error: z.string().nullable(),
  startedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  createdAt: z.string(),
  /** A stopped build: whether it can continue from where it stopped, keeping `ready` of `total` pages (or why not). */
  resume: z.object({ ok: z.boolean(), ready: z.number(), total: z.number(), why: z.string().optional(), fromManifest: z.boolean().optional() }).nullable().optional(),
  /** a finished build: the pages and headers it simplified to keep going, until each is redesigned */
  simplified: z.array(z.object({ id: z.string(), title: z.string(), path: z.string().optional(), kind: z.enum(['page', 'chrome']) })).optional(),
});

export const specNodeSchema: z.ZodType<SpecNode> = z.lazy(() =>
  z.object({ name: z.string(), path: z.string(), kind: z.enum(['dir', 'md', 'json']), children: z.array(specNodeSchema).optional() }),
);
export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

export const settingsSchema = z.object({
  apiKeyPresent: z.boolean(),
  /** How Studio reaches Claude (STUDIO_CLAUDE_AUTH): everything on the subscription, everything on the key, or only the interview on the key. */
  auth: z.enum(['subscription', 'api-key', 'interview-key']).default('subscription'),
  limits: z.object({ turns: z.number(), costUsd: z.number(), minutes: z.number(), gateRounds: z.number() }),
  concurrency: z.number(),
  /** A visual-review round after the crawls (slower). */
  review: z.boolean().default(false),
  /** The look must be a saved one: the best-rated saved look is used whatever its score (off: one that rates 7/10 or more, else Studio designs its own). */
  savedLooksOnly: z.boolean().default(false),
  /** What the interview will use (the setting, else the server's own, `env`), the model ids Studio can price, and which of the two Settings holds. */
  interview: z.object({ model: z.string(), effort: z.string(), env: z.object({ model: z.string(), effort: z.string() }), models: z.string().array(), set: z.object({ model: z.boolean(), effort: z.boolean() }) }),
  image: z.object({ tag: z.string(), builtAt: z.string() }),
});

export const containerSchema = z.object({
  id: z.string(),
  projectSlug: z.string(),
  projectName: z.string(),
  webPort: z.number(),
  apiPort: z.number(),
  startedAt: z.string(),
  state: z.enum(['running', 'idle']),
});

export type Project = z.infer<typeof projectSchema>;
export type ProjectStatus = z.infer<typeof projectStatus>;
export type Message = z.infer<typeof messageSchema>;
export type BriefVersion = z.infer<typeof briefVersionSchema>;
export type Job = z.infer<typeof jobSchema>;
export type JobStatus = z.infer<typeof jobStatus>;
export type Settings = z.infer<typeof settingsSchema>;
export type Container = z.infer<typeof containerSchema>;
