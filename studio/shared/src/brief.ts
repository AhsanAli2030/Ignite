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
] as const;

export const fieldSchema = z.object({
  key,
  label: z.string().min(1),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  relation: z.object({ to: key, many: z.boolean().default(false) }).optional(),
  notes: z.string().optional(),
});

export const recordSchema = z.object({
  key,
  label: z.string().min(1),
  description: z.string().default(''),
  fields: z.array(fieldSchema).default([]),
  ownedBy: key.optional(),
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
  })).default([]),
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
/** Interview depth: the Website interview's choice. App interviews ignore it (they read the description once). */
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
  /** people who sign up themselves confirm their email address first */
  verifyEmail: z.boolean().default(false),
  /** a code from an authenticator app at sign-in: off, offered to whoever wants it, or required for some roles */
  twoFactor: z.enum(['off', 'offered', 'required']).default('offered'),
  requireFor: z.array(key).default([]),
  /** sign in from a link sent by email, besides the password */
  magicLink: z.boolean().default(false),
  /** people may close their own account */
  closeAccount: z.boolean().default(true),
});
export type BriefAccess = z.infer<typeof accessSchema>;
const ACCESS_DEFAULT: BriefAccess = { signIn: 'accounts', signUp: [], inviteBy: [], manageAccountsBy: [], reset: true, verifyEmail: false, twoFactor: 'offered', requireFor: [], magicLink: false, closeAccount: true };

export const SCREEN_KINDS = ['dashboard', 'list', 'record', 'board', 'calendar', 'form', 'public'] as const;
export const PUBLIC_SITE = ['none', 'pages', 'site'] as const;
export type PublicSite = (typeof PUBLIC_SITE)[number];
export const RULE_KINDS = ['validation', 'permission', 'computation', 'automation'] as const;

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
    timezone: z.string().default('UTC'),
  }),
  context: contextSchema.default({ persona: 'unknown', industry: '', scale: '', today: '', goals: '', depth: 'standard', depthLocked: false }),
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
  }),
  openQuestions: z.array(z.string()).default([]),
  /** Parts the interview decided this app doesn't need (no alerts, no reports): complete, not missing. */
  notNeeded: z.array(z.enum(OPTIONAL_PARTS)).default([]),
});

export type Brief = z.infer<typeof briefSchema>;
export type BriefRecord = z.infer<typeof recordSchema>;
export type BriefField = z.infer<typeof fieldSchema>;
export type BriefRole = z.infer<typeof roleSchema>;
export type BriefLifecycle = z.infer<typeof lifecycleSchema>;
export type BriefContext = z.infer<typeof contextSchema>;
export type BriefComponent = z.infer<typeof componentSchema>;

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
