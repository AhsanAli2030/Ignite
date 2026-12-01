/**
 * The Brief: what a person wants built, filled in by the interview and approved before a build.
 * One schema for the web (rendering and editing), the API (Interviewer tool input) and the Builder
 * (its only input besides the golden specs).
 */
import { z } from 'zod';

const key = z.string().regex(/^[a-z][a-zA-Z0-9]*$/, 'camelCase key');

export const FIELD_TYPES = [
  'text', 'longText', 'number', 'money', 'date', 'datetime', 'boolean', 'enum',
  'email', 'phone', 'url', 'image', 'relation',
  // the richer kinds: each gets its own control in forms and its own display (a pad, an editor, a player)
  'richText', 'signature', 'file', 'video', 'audio', 'pdf', 'color', 'tags', 'code', 'area', 'form', 'recurrence',
  // the skeleton's precise kinds (a brief with `skeleton: 1`): each maps to one generator field type
  'decimal', 'percent', 'time', 'duration', 'address', 'geo', 'markdown', 'slug', 'json',
] as const;

/**
 * A thing the interview left undecided. `label`: 2–5 words ending in "?", what the flow map says of it; `about`: a mention ref
 * (`page:<screen key>`, `role:<role key>`, `rec:<record key>`) or ''. `fact`: for a missing fact, the brief path the answer is written to
 * (`contact.email`): the question is settled, and goes with its note on the map, when that path gets a value (`settledQuestions`, patch.ts).
 * A stored string is read as `{ text }`, so nothing is migrated. A `fact` of null (a model that fills every key) is no fact: it is dropped, as any unknown key was.
 */
export const openQuestionSchema = z.preprocess(
  (v) => {
    if (typeof v === 'string') return { text: v };
    if (v && typeof v === 'object' && (v as { fact?: unknown }).fact === null) { const { fact: _, ...rest } = v as Record<string, unknown>; return rest; }
    return v;
  },
  z.object({ text: z.string().min(1), label: z.string().default(''), about: z.string().default(''), fact: z.string().optional() }),
);
export type OpenQuestion = z.infer<typeof openQuestionSchema>;

/**
 * The skeleton (a Brief with `skeleton: 1`): the decisions a data architect and a workflow designer make, written in
 * the Brief in a compact form that two deterministic generators (skeleton/schema.ts, skeleton/workflows.ts) expand into
 * the real manifest entities and workflow files. Every key is optional, so an older Brief stays valid.
 */
const roleKeys = z.array(key);
/** Raw generator JSON (a step list, a predicate): checked by the generator's own schemas after expansion. */
const raw = z.unknown();

export const fieldSchema = z.object({
  key,
  label: z.string().min(1),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  /** `parent`: a part of the record it points at (deleted with it); `inverse`: the list's name on the other side */
  relation: z.object({ to: key, many: z.boolean().default(false), parent: z.boolean().optional(), inverse: key.optional() }).optional(),
  notes: z.string().optional(),
  // skeleton
  unique: z.boolean().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /** the server sets it (a total, a stamp, a decision): never on a form */
  system: z.boolean().optional(),
  /** worked out by the server: "{firstName} {lastName}", "$row.subtotal + $row.fee", "sum:lines.amount", "count:reviews", "avg:reviews.rating" */
  compute: z.string().min(1).optional(),
  /** a slug's source field */
  from: key.optional(),
  onDelete: z.enum(['Cascade', 'Restrict', 'SetNull']).optional(),
  see: roleKeys.optional(),
  edit: roleKeys.optional(),
});

export const recordSchema = z.object({
  key,
  label: z.string().min(1),
  description: z.string().default(''),
  fields: z.array(fieldSchema).default([]),
  ownedBy: key.optional(),
  // skeleton
  /** the profile of the people in this role: linked one-to-one to their sign-in account */
  profileOf: key.optional(),
  /** how a row is named aloud: a unique field of its own, or a business number ({ number: "ORD-" }) */
  ref: z.union([key, z.object({ number: z.string().min(1).max(8), per: z.literal('year').optional() })]).optional(),
  /** photos and documents on each row */
  files: z.boolean().optional(),
  /** other signed-in people are meant to see the rows (a community's posts), not only the person they belong to */
  shared: z.boolean().optional(),
  /** each row has its own conversation for the people on it */
  chat: z.boolean().optional(),
  /** people put the rows in their own order (a board) */
  rank: z.boolean().optional(),
  audit: z.union([z.boolean(), z.literal('log')]).optional(),
  unique: z.array(z.array(key).min(2)).optional(),
  /** rules a row always keeps: `test` is a generator predicate over $row */
  checks: z.array(z.object({ test: raw, message: z.string().min(1), on: z.array(z.enum(['create', 'update', 'edit'])).optional() })).optional(),
  /** nobody double-booked: rows with the same `by` may not overlap between `start` and `end` (in these states) */
  noOverlap: z.object({ by: key, start: key, end: key, states: z.array(z.string()).optional(), message: z.string().optional() }).optional(),
  /** rows that are no business of a role at all: role key → a generator predicate over the row ({ "state": ["APPROVED"] }) */
  rows: z.record(key, raw).optional(),
  /** who may see, add, change and remove rows (role keys); left out: worked out from the screens, moves and owner */
  access: z.object({ see: roleKeys.optional(), create: roleKeys.optional(), edit: roleKeys.optional(), delete: roleKeys.optional() }).optional(),
  /** generator entity keys beyond the skeleton (hooks, indexes, detail), merged in as written */
  extra: z.record(z.string(), raw).optional(),
});

export const roleSchema = z.object({
  key,
  label: z.string().min(1),
  description: z.string().default(''),
  staff: z.boolean().default(false),
  landsOn: key.optional(),
});

export const lifecycleSchema = z.object({
  record: key,
  states: z.array(z.object({ key: z.string().min(1), label: z.string().min(1), final: z.boolean().optional() })).default([]),
  moves: z.array(z.object({
    key,
    label: z.string().min(1),
    from: z.array(z.string()).default([]),
    to: z.string(),
    roles: z.array(key).default([]),
    needsNote: z.boolean().optional(),
    guard: z.string().optional(),
    // skeleton
    /** only the person on this relation (or one of these) may make the move: "walker" → $row.walker.user */
    onlyBy: z.union([key, z.array(key).min(1)]).optional(),
    /** fields that must be set first */
    requires: z.array(key).optional(),
    /** child lists that must not be empty first ("lines": an order with no lines can't be confirmed) */
    needs: z.array(key).optional(),
    /** what the person types to make the move (stored by `does` or `creates`) */
    input: z.array(z.lazy(() => moveInputSchema)).optional(),
    /** who hears about it: role keys, or relation fields of the record (the person on it) */
    notify: z.array(z.string().min(1)).optional(),
    /** the notification's title; {field} placeholders read the row */
    say: z.string().optional(),
    /** a move that happens by itself: an ISO duration after `since` (a date field, else when the row was made) */
    after: z.string().regex(/^P/).optional(),
    since: key.optional(),
    /** the time it happened is stamped in `<state>At`: false for none, or a field name */
    stamp: z.union([z.literal(false), key]).optional(),
    /** a row it creates: { record, data } where data values are generator expressions ($row.x, $input.x, $me) */
    creates: z.object({ record: key, data: z.record(z.string(), raw) }).optional(),
    /** generator steps after everything above (the escape hatch) */
    does: z.array(raw).optional(),
    /** generator preconditions merged into `pre` */
    pre: z.record(z.string(), raw).optional(),
    confirm: z.string().optional(),
    danger: z.boolean().optional(),
  })).default([]),
});

/** A value typed to make a move or run an action. */
export const moveInputSchema = z.object({
  key,
  label: z.string().min(1),
  type: z.enum(['text', 'longText', 'number', 'money', 'date', 'datetime', 'boolean', 'enum', 'relation']),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  /** for a relation: the record to pick from */
  to: key.optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});

/** An action that isn't a move between states (book a walk, leave a review): becomes a workflow procedure. */
export const actionSchema = z.object({
  key,
  label: z.string().min(1),
  /** the record it is done on (a button there), or none (a form of its own) */
  record: key.optional(),
  roles: z.array(key).min(1),
  /** the record's states in which it is offered */
  when: z.array(z.string()).optional(),
  input: z.array(moveInputSchema).optional(),
  onlyBy: z.union([key, z.array(key).min(1)]).optional(),
  needs: z.array(key).optional(),
  creates: z.object({ record: key, data: z.record(z.string(), raw) }).optional(),
  does: z.array(raw).optional(),
  pre: z.record(z.string(), raw).optional(),
  notify: z.array(z.string().min(1)).optional(),
  say: z.string().optional(),
  /** the message shown after it runs */
  done: z.string().optional(),
});

/**
 * A UI component the person asked for, in their words ("drag an appointment to another therapist", "sign with a
 * finger"), recorded with the catalogue id it is (tools/modctl/src/app/views/components.ts: `signaturePad`,
 * `seatPicker` …, or "other"), where it lives (a screen) and the record and field it works on. The Spec gives it the
 * field it needs; the Build puts it on that screen and checks it is there, or tells the person it can't.
 */
export const componentSchema = z.object({
  id: z.string().min(1),
  ask: z.string().min(1),
  screen: key.optional(),
  record: key.optional(),
  field: key.optional(),
  roles: z.array(key).default([]),
});

export const PERSONAS = ['owner', 'manager', 'technical', 'agency', 'unknown'] as const;
/**
 * Interview depth: the Website interview's choice. App interviews ignore it: they read the description, ask at most two
 * rounds of questions, then plan (interview.ts).
 */
export const DEPTHS = ['quick', 'standard', 'thorough'] as const;
/** The optional parts of an app the interview may decide it doesn't need (so they don't count as missing). */
export const OPTIONAL_PARTS = ['notifications', 'reports'] as const;
export type OptionalPart = (typeof OPTIONAL_PARTS)[number];

/**
 * Who is behind the app and how deep the interview should go. The Interviewer fills it on its first
 * turns (persona and depth are inferred, never asked outright); the Builder reads goals and scale.
 */
export const contextSchema = z.object({
  persona: z.enum(PERSONAS).default('unknown'),
  /** "Independent footwear retail", "NHS acute ward". */
  industry: z.string().default(''),
  /** "One shop, ~400 products, two staff". */
  scale: z.string().default(''),
  /** How the work is done today, and what this replaces. */
  today: z.string().default(''),
  /** What success looks like. */
  goals: z.string().default(''),
  depth: z.enum(DEPTHS).default('standard'),
  /** True when the person picked the depth on the home page: the Interviewer keeps it. */
  depthLocked: z.boolean().default(false),
});

/**
 * A part of the app, named the way the business talks ("Bookings", "Check-in", "Billing"): what the interview's film shows
 * after the app's name and before its people and workflows. The interviewer writes 2 to 6 of them (`MODULES`) right after the
 * context. `roles`: the kinds of people who work in it; `records`: what it keeps. A workflow belongs to the module that keeps
 * its record (its lifecycle's `record`), so every record with a lifecycle sits in exactly one module (`moduleProblems` in
 * lint.ts says when one does not). Optional: an older Brief has none, and the film works them out from its records.
 * Modules shape nothing that is made before Approve: `lookKey` and `demoKey` leave them out.
 */
export const moduleSchema = z.object({
  key,
  label: z.string().min(1).max(40),
  /** One sentence: what happens in this part of the app. */
  summary: z.string().max(240).default(''),
  roles: z.array(key).default([]),
  records: z.array(key).default([]),
});
/** How many modules an app is told in: fewer is one list with no parts, more is a menu nobody reads. */
export const MODULES = { min: 2, max: 6 } as const;

/**
 * How each kind of person gets an account. self: they sign up themselves (customers, members, patients); invite:
 * someone already in the app invites them (staff, a team); created: their account exists from the start (the one
 * person a personal tool is for, or accounts someone sets up for them).
 */
export const SIGN_UP = ['self', 'invite', 'created'] as const;
export type SignUpHow = (typeof SIGN_UP)[number];

/** Sign-in and accounts: who gets in and how, decided in the interview and built as the app's account features. */
export const accessSchema = z.object({
  /**
   * accounts: people sign in. none: no sign-in at all — the app opens straight away as its one person (a private tool
   * on a trusted device); only for an app with one role, whose account exists from the start.
   */
  signIn: z.enum(['accounts', 'none']).default('accounts'),
  signUp: z.array(z.object({ role: key, how: z.enum(SIGN_UP) })).default([]),
  /** who may invite people (the roles), empty: nobody */
  inviteBy: z.array(key).default([]),
  /** who sees everyone's accounts and can switch them off or change their role */
  manageAccountsBy: z.array(key).default([]),
  /** a reset link by email when someone forgets their password */
  reset: z.boolean().default(true),
  /** Confirming an email at sign-up: generated apps never ask (2026-12-01). Still read, so an older brief parses; always off. */
  verifyEmail: z.preprocess(() => false, z.boolean()),
  /**
   * Two-factor sign-in: generated apps have none (2026-12-01). Both keys are still read, so an older brief parses, and
   * whatever it says becomes off, for nobody.
   */
  twoFactor: z.preprocess(() => 'off', z.enum(['off', 'offered', 'required'])),
  requireFor: z.preprocess(() => [], z.array(key)),
  /** sign in from a link sent by email, besides the password */
  magicLink: z.boolean().default(false),
  /** people may close their own account */
  closeAccount: z.boolean().default(true),
});
export type BriefAccess = z.infer<typeof accessSchema>;
const ACCESS_DEFAULT: BriefAccess = { signIn: 'accounts', signUp: [], inviteBy: [], manageAccountsBy: [], reset: true, verifyEmail: false, twoFactor: 'off', requireFor: [], magicLink: false, closeAccount: true };

export const SCREEN_KINDS = ['dashboard', 'list', 'record', 'board', 'calendar', 'form', 'public'] as const;
export const PUBLIC_SITE = ['none', 'pages', 'site'] as const;
export type PublicSite = (typeof PUBLIC_SITE)[number];
export const RULE_KINDS = ['validation', 'permission', 'computation', 'automation'] as const;

/** `"America/Denver"` (quoted), ` Europe/London ` → the bare zone; a zone Intl doesn't know → UTC. */
export function cleanTimezone(v: string): string {
  const z = String(v ?? '').trim().replace(/^["'`\\]+|["'`\\]+$/g, '').trim();
  if (!z) return 'UTC';
  try { new Intl.DateTimeFormat('en-CA', { timeZone: z }); return z; } catch { return 'UTC'; }
}

export const briefSchema = z.object({
  app: z.object({
    name: z.string().default(''),
    slug: z.string().default(''),
    oneLiner: z.string().default(''),
    audience: z.string().default(''),
    /**
     * What people who aren't signed in see. none: nothing, the app opens on its sign-in page. pages: only the public
     * pages the person named (a shop, a menu, a page to book from), no marketing home. site: a real website with a
     * home page. Unset on older briefs: publicSiteOf infers it.
     */
    publicSite: z.enum(PUBLIC_SITE).optional(),
    locale: z.string().default('en-GB'),
    currency: z.string().default('USD'),
    /** An IANA zone ("Europe/London"). A value an agent wrote JSON-quoted ('"America/Denver"') or a zone the runtime
     * doesn't know would crash every date the app computes (the demo data first): cleaned here, else UTC. */
    timezone: z.string().default('UTC').transform(cleanTimezone),
  }),
  context: contextSchema.default({ persona: 'unknown', industry: '', scale: '', today: '', goals: '', depth: 'standard', depthLocked: false }),
  /** The parts of the app (`moduleSchema`), in the order the film tells them. None on an older Brief. */
  modules: z.array(moduleSchema).default([]),
  roles: z.array(roleSchema).default([]),
  /** Sign-in and accounts. An older brief has none (no sign-up entries): its app keeps plain sign-in. */
  access: accessSchema.default(ACCESS_DEFAULT),
  records: z.array(recordSchema).default([]),
  lifecycles: z.array(lifecycleSchema).default([]),
  rules: z.array(z.object({ text: z.string().min(1), kind: z.enum(RULE_KINDS) })).default([]),
  screens: z.array(z.object({
    key,
    title: z.string().min(1),
    roles: z.array(key).default([]),
    purpose: z.string().default(''),
    kind: z.enum(SCREEN_KINDS),
  })).default([]),
  components: z.array(componentSchema).default([]),
  notifications: z.array(z.object({ when: z.string().min(1), to: z.string().min(1) })).default([]),
  reports: z.array(z.object({ title: z.string().min(1), measures: z.string().default(''), roles: z.array(key).default([]) })).default([]),
  design: z.object({
    direction: z.string().default(''),
    palette: z.object({ canvas: z.string().default(''), ink: z.string().default(''), accent: z.string().default('') }).default({ canvas: '', ink: '', accent: '' }),
    typeface: z.object({ heading: z.string().default(''), body: z.string().default('') }).default({ heading: '', body: '' }),
    density: z.enum(['compact', 'comfortable']).default('comfortable'),
    corners: z.enum(['sharp', 'rounded', 'pill']).default('rounded'),
    darkMode: z.boolean().default(true),
    /** The person described the look themselves (it wins over Studio's own design direction at build time). */
    fromPerson: z.boolean().default(false),
    /** A competitor, or a style they are tired of, in their own words. */
    avoid: z.string().default(''),
  }),
  demo: z.object({
    personas: z.array(z.object({ name: z.string().min(1), role: key, story: z.string().default('') })).default([]),
    volume: z.enum(['small', 'medium', 'large']).default('medium'),
    /**
     * The demo rows' words, in the business's own language: record key → field key → values, used in order (a row's
     * name or title and a couple of other short text fields). Everything else is generated; a list left out is filled
     * with the seed generator's own words. Written with the skeleton, so no agent names the demo data after Approve.
     */
    names: z.record(key, z.record(key, z.array(z.string().min(1)).min(1))).optional(),
    /**
     * The demo rows themselves, made when the interview finished (the Brief's own names, the seed generator's words for
     * everything else — no model), for exactly the data model whose seedKey() is `key`: Approve loads them as they are.
     */
    seed: z.object({
      key: z.string(),
      /** demoKey() of the Brief the rows were made from */
      briefKey: z.string().default(''),
      catalog: z.record(z.string(), raw),
      users: z.record(z.string(), raw),
      names: z.record(z.string(), raw).default({}),
      counts: z.record(z.string(), z.number()).default({}),
      rows: z.number().default(0),
      people: z.number().default(0),
      logins: z.array(z.object({ email: z.string(), password: z.string(), role: z.string(), firstName: z.string().default(''), lastName: z.string().default('') })).default([]),
      skipped: z.record(z.string(), z.string()).default({}),
      /**
       * The generator's check of the data model these rows were made for (the LOOK job's `app:check --scope=data`, run on the
       * job's own copy of the spec, never on a database): whether it passed, and how many errors and warnings it found. Absent
       * when it was not run (an older Brief, or a check that could not run).
       */
      checked: z.object({ ok: z.boolean(), errors: z.number().default(0), warnings: z.number().default(0) }).optional(),
    }).optional(),
  }),
  openQuestions: z.array(openQuestionSchema).default([]),
  /** Parts the interview decided this app doesn't need (no alerts, no reports): complete, not missing. */
  notNeeded: z.array(z.enum(OPTIONAL_PARTS)).default([]),
  // skeleton
  actions: z.array(actionSchema).default([]),
  /** people messaging each other: `direct` pairs of roles (or true: everyone with everyone), `groups` the roles that make group chats */
  chat: z.object({ direct: z.union([z.boolean(), z.array(z.tuple([key, key]))]).optional(), groups: roleKeys.optional(), calls: z.boolean().optional() }).optional(),
  /**
   * The app's look, designed when the interview finished (a saved design reused when it fits 7/10 or better, else a new
   * one), so Approve doesn't wait for it: the manifest's theme, brand and design, the art, the direction it was drawn
   * from, and the tokens the Brief page draws. `key` is lookKey() of the Brief it was made for: a Brief whose look-shaping
   * parts changed since gets a new one.
   */
  look: z.object({
    key: z.string(),
    theme: z.record(z.string(), raw),
    brand: z.record(z.string(), raw).optional(),
    design: z.record(z.string(), raw),
    art: z.record(z.string(), raw).optional(),
    tokens: raw,
    direction: z.object({
      seed: z.record(z.string(), z.string()),
      seedIds: z.record(z.string(), z.string()),
      summary: z.string(),
      fromPerson: z.boolean().default(false),
      facets: z.array(z.object({ key: z.string(), text: z.string() })).default([]),
      source: z.object({ kind: z.enum(['reused', 'new']), text: z.string() }),
      library: z.object({ id: z.string(), score: z.number() }).optional(),
    }),
  }).optional(),
  /** 1: the records, lifecycles and actions are a full skeleton, and Approve compiles them (no Spec agents); 0: off */
  skeleton: z.union([z.literal(0), z.literal(1)]).optional(),
});

export type Brief = z.infer<typeof briefSchema>;
export type BriefRecord = z.infer<typeof recordSchema>;
export type BriefField = z.infer<typeof fieldSchema>;
export type BriefRole = z.infer<typeof roleSchema>;
export type BriefLifecycle = z.infer<typeof lifecycleSchema>;
export type BriefContext = z.infer<typeof contextSchema>;
export type BriefModule = z.infer<typeof moduleSchema>;
export type BriefComponent = z.infer<typeof componentSchema>;
export type BriefMove = BriefLifecycle['moves'][number];
export type BriefAction = z.infer<typeof actionSchema>;
export type BriefInput = z.infer<typeof moveInputSchema>;
export type BriefLook = NonNullable<Brief['look']>;

/**
 * What the look is made from: the business (its name and industry), what outsiders see, and the person's own design
 * wishes. Not the screens, the components or the one-liner: the interview's answers change those, and the palette,
 * fonts and direction don't depend on them (the element variants a screen needs are pinned from the draw when the
 * manifest is written). A stable short hash: the Brief's look is reused while this is unchanged.
 * The Brief's `modules` stay out of it, as they stay out of `demoKey` (skeleton/seed-key.ts): naming or renaming a part of
 * the app never makes a new look or new demo rows.
 */
export function lookKey(b: Brief): string {
  const parts = JSON.stringify([b.app.name, b.app.publicSite ?? null, b.context.industry, b.design]);
  let h = 0x811c9dc5;
  for (let i = 0; i < parts.length; i++) { h ^= parts.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export function emptyBrief(): Brief {
  return briefSchema.parse({ app: {}, design: {}, demo: {} });
}

/** The words that mean the person wants a real website in front of the app. */
const WEBSITE = /\b(web ?site|landing page|home ?page|marketing site|public site|brochure site)\b/i;

/**
 * What people who aren't signed in see (`app.publicSite`): what the person chose, and never less than the brief's own
 * public screens. An older brief without the choice: "site" when the person asked for a website in their words,
 * "pages" when it has public screens, else "none" — nobody gets a landing page they didn't ask for.
 */
export function publicSiteOf(brief: Pick<Brief, 'app' | 'screens' | 'context'>): PublicSite {
  const publicScreens = brief.screens.some((s) => s.kind === 'public');
  const chosen = brief.app.publicSite;
  if (chosen === 'site') return 'site';
  if (publicScreens) return 'pages';
  if (chosen) return chosen;
  const words = [brief.app.oneLiner, brief.app.audience, brief.context.goals, brief.context.today, ...brief.screens.map((s) => `${s.title} ${s.purpose}`)].join(' ');
  return WEBSITE.test(words) ? 'site' : 'none';
}
