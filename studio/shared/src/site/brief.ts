/**
 * The site Brief: what a person wants their public website to be, filled in by the site interview and
 * approved before the Plan. One schema for the web (rendering and editing), the API and the site builder.
 * A project of kind SITE stores this in Brief.data (an APP project stores the app Brief in ./brief.ts).
 */
import { z } from 'zod';
import { DEPTHS, PERSONAS, openQuestionSchema } from '../brief';
import { siteLookSchema } from './look';

const key = z.string().regex(/^[a-z][a-zA-Z0-9]*$/, 'camelCase key');

export const SITE_TYPES = ['business', 'education', 'portfolio', 'hospitality', 'event', 'product', 'nonprofit', 'personal', 'other'] as const;
export const SITE_FIELD_TYPES = ['text', 'email', 'phone', 'longText', 'select', 'date', 'number', 'checkbox'] as const;
export const PROOF_KINDS = ['testimonial', 'stat', 'award', 'logo', 'press'] as const;
export const IMAGERY = ['photography', 'illustration', 'abstract', 'typographic'] as const;
export const MOTION_LEVELS = ['calm', 'lively', 'bold'] as const;
export const ASSET_KINDS = ['logo', 'photo'] as const;
/**
 * The kit's heavy parts a site uses: none, one or several of cinematic (film), depth (3D parallax, no WebGL) and webgl
 * (three.js scenes). One kit for every site: Studio chooses the parts from what the organisation needs, and the
 * person's own words win (`kit` below, and ./kit-choice.ts). With none a site uses only the ordinary moves; with one,
 * that part's pieces; with two or three, a Premium site that choreographs them together.
 */
export const STYLE_IDS = ['cinematic', 'depth', 'webgl'] as const;
export type Style = (typeof STYLE_IDS)[number];
/** The styles in the fixed order, no repeats: the same set always reads the same. */
export type Experience = Style[];
/** Kept for old readers: `standard` was the name of no style. */
export const EXPERIENCES = ['standard', ...STYLE_IDS] as const;

/** Any stored shape of the styles, as the list: 'standard' → [], 'depth' → ['depth'], a list kept in order. */
export function normaliseExperience(raw: unknown): Style[] {
  const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return STYLE_IDS.filter((s) => items.includes(s));
}

export const sitePageSchema = z.object({
  key,
  title: z.string().min(1),
  /** "/" for home, otherwise "/kebab-segments". */
  path: z.string().min(1),
  purpose: z.string().default(''),
  /**
   * Short intents, in order, each the job the section does for a visitor, never its layout: "What we make and who for, in a line",
   * "Three recent projects to judge the work by", "How a first visit goes". How the page opens and ends is its design's to decide.
   */
  sections: z.array(z.string()).default([]),
});

export const siteFormFieldSchema = z.object({
  key,
  label: z.string().min(1),
  type: z.enum(SITE_FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
});

export const siteFormSchema = z.object({
  key,
  title: z.string().min(1),
  purpose: z.string().default(''),
  fields: z.array(siteFormFieldSchema).default([]),
  /** Where its messages go: an email address. */
  sendTo: z.string().default(''),
  /** What the visitor reads after sending. */
  success: z.string().default(''),
});

export const siteAssetSchema = z.object({
  /** Server-assigned, e.g. "logo" or "photo3". */
  key: z.string().regex(/^[a-z][a-z0-9-]*$/),
  kind: z.enum(ASSET_KINDS),
  label: z.string().default(''),
  alt: z.string().default(''),
  /** File name inside site-specs/<slug>/assets/. */
  file: z.string(),
  width: z.number().optional(),
  height: z.number().optional(),
});

export const siteContextSchema = z.object({
  persona: z.enum(PERSONAS).default('unknown'),
  industry: z.string().default(''),
  /** Their current site, or how people find them today. */
  today: z.string().default(''),
  goals: z.string().default(''),
  depth: z.enum(DEPTHS).default('standard'),
  depthLocked: z.boolean().default(false),
});

/**
 * A website started from a URL instead of the interview: the site it came from, what the person asked for, and that
 * they said they may use its content. Only the Explore job writes it; a brief patch can't change it.
 */
export const siteSourceSchema = z.object({
  /** Normalised, as Studio loaded it. */
  url: z.string(),
  /** The person's prompt, verbatim. */
  request: z.string().default(''),
  /** Who ticked "I own this site or have permission to use its logo, photos and words", and when. */
  permission: z.object({ by: z.string(), at: z.string() }),
  /** follow: the new site looks like the old one. new: its information comes across, and the design starts fresh. */
  design: z.enum(['follow', 'new']).default('follow'),
  /** The prompt as Studio understood it, one change per line. */
  changes: z.array(z.string()).default([]),
  exploredAt: z.string().default(''),
  /** What was left out, and why, in the person's words. */
  skipped: z.array(z.string()).default([]),
});

const styleList = z.array(z.enum(STYLE_IDS)).default([]).transform(normaliseExperience);

/** One clause of the person's that said something about the kit, quoted on the Brief page. */
export const siteKitSaidSchema = z.object({
  text: z.string(),
  ask: styleList,
  refuse: styleList,
  plain: z.boolean().default(false),
});

/**
 * Why the site uses the parts it does, and what the person's own words asked for or ruled out. `why` is the
 * interviewer's (or code's, when the person's words changed the parts); everything else only code writes
 * (studio-shared kit-choice.ts): the latest word on each part wins, and `plain` keeps only what they asked for.
 */
export const siteKitSchema = z.object({
  /** One or two plain sentences: what each part is for on this site. */
  why: z.string().default(''),
  asked: styleList,
  refused: styleList,
  /** They asked for a plain site ("keep it simple"): nothing Studio adds. */
  plain: z.boolean().default(false),
  said: z.array(siteKitSaidSchema).default([]),
  /** Studio has chosen the parts (the interview, or an Explore); before that an empty list means "not chosen yet". */
  decided: z.boolean().default(false),
  /** The interview messages already heard, so each is heard once. */
  heard: z.array(z.string()).default([]),
});
export const EMPTY_SITE_KIT = { why: '', asked: [], refused: [], plain: false, said: [], decided: false, heard: [] };

/**
 * A brief saved before the styles were a list: one string ('standard', 'depth', …), or older still `cinematic: true`.
 * Every shape reads as the list.
 */
const withExperience = (raw: unknown) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const { cinematic, ...rest } = raw as Record<string, unknown>;
  const experience = rest.experience === undefined && cinematic === true ? ['cinematic'] : normaliseExperience(rest.experience);
  return { ...rest, experience };
};

/**
 * The design made for this Brief while the person was still in the interview or on the Brief (a website LOOK job): the
 * look, the design family it belongs to, the library design it reuses, and the film look or depth world. Server-owned:
 * the LOOK job writes it into every Brief version it still fits (`key` = siteLookKey), and saves from the page keep it.
 * The design's files (direction, pieces, header and footer directions) stay in that job's folder.
 */
export const sitePreparedSchema = z.object({
  key: z.string(),
  jobId: z.string(),
  at: z.string(),
  look: siteLookSchema,
  family: z.object({ name: z.string().default(''), idea: z.string().default('') }),
  library: z.object({ id: z.string(), name: z.string(), score: z.number() }).optional(),
  /**
   * Settings asked for saved looks only when it was made ("Use saved looks only"): with a `library` it is the best saved design; without one,
   * no saved design could be used for this site, so Studio designed a new one (and says so).
   */
  savedOnly: z.boolean().optional(),
  /** The film's look and the depth world (plan.ts cinemaLookSchema / depthWorldSchema), when the site has them. */
  world: z.object({ cinema: z.unknown().optional(), depth: z.unknown().optional() }).optional(),
  /** The site map planned with it, before Approve (every page's words and layout, in its job's folder): for the Brief it was planned for (`siteMapKey`). */
  map: z.object({ key: z.string(), pages: z.number() }).optional(),
});
export type SitePrepared = z.infer<typeof sitePreparedSchema>;

/**
 * One concrete thing the person asked for (2026-11-30, docs/superpowers/specs/2026-11-30-website-asks-design.md): a short quote of their own
 * words, the page that carries it, and the kit piece that best does it. The interviewer records them; the Plan gives each a section, the
 * composers build that section with the piece, and the Build reports whether it is on the site (site-specs/<slug>/asks.json).
 */
export const siteAskSchema = z.object({
  /** Short and stable: sections are tagged with it (`asks: ["prices"]`). */
  id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'a short kebab-case id'),
  /** What they asked for, in their own words: a short quote. */
  said: z.string().min(1).max(240),
  /** The key of the page that carries it (a path is read as its page; a page that is gone means the home page). */
  page: z.string().default(''),
  /** The kit piece, ready-made section, chart ("Chart:line") or move ("count-up") that best does it. Plain prose needs none. */
  piece: z.string().max(60).optional(),
  /** Set instead when a website can't do it (sign-in, payments, stored data): the nearest thing the site offers, in plain words. */
  cannot: z.string().max(240).optional(),
});
export type SiteAsk = z.infer<typeof siteAskSchema>;

export const siteBriefSchema = z.preprocess(withExperience, z.object({
  /** Present only on a site started from a URL. */
  source: siteSourceSchema.optional(),
  /** The person's description as they typed it. Only code writes it (the interviewer's run), never a model. Absent on briefs made before asks. */
  said: z.string().optional(),
  /** Each concrete thing they asked for, in the description or a later answer. Absent on briefs made before asks. */
  asks: z.array(siteAskSchema).max(30).optional(),
  site: z.object({
    name: z.string().default(''),
    slug: z.string().default(''),
    oneLiner: z.string().default(''),
    type: z.enum(SITE_TYPES).default('business'),
    audience: z.string().default(''),
    locale: z.string().default('en-GB'),
    primaryAction: z.object({ label: z.string().default(''), goal: z.string().default('') }).default({ label: '', goal: '' }),
  }),
  context: siteContextSchema.default({ persona: 'unknown', industry: '', today: '', goals: '', depth: 'standard', depthLocked: false }),
  voice: z.object({ tone: z.string().default(''), avoid: z.string().default('') }).default({ tone: '', avoid: '' }),
  pages: z.array(sitePageSchema).default([]),
  content: z.object({
    story: z.string().default(''),
    offerings: z.array(z.object({ title: z.string().min(1), text: z.string().default(''), price: z.string().optional() })).default([]),
    people: z.array(z.object({ name: z.string().min(1), role: z.string().default(''), bio: z.string().optional() })).default([]),
    places: z.array(z.object({ name: z.string().min(1), address: z.string().default(''), hours: z.string().optional() })).default([]),
    proof: z.array(z.object({ kind: z.enum(PROOF_KINDS), text: z.string().min(1), by: z.string().optional() })).default([]),
    faqs: z.array(z.object({ q: z.string().min(1), a: z.string().default('') })).default([]),
  }).default({ story: '', offerings: [], people: [], places: [], proof: [], faqs: [] }),
  contact: z.object({
    email: z.string().default(''),
    phone: z.string().default(''),
    address: z.string().default(''),
    socials: z.array(z.object({ network: z.string().min(1), url: z.string().min(1) })).default([]),
    forms: z.array(siteFormSchema).default([]),
  }).default({ email: '', phone: '', address: '', socials: [], forms: [] }),
  assets: z.array(siteAssetSchema).default([]),
  design: z.object({
    direction: z.string().default(''),
    palette: z.object({ canvas: z.string().default(''), ink: z.string().default(''), accent: z.string().default('') }).default({ canvas: '', ink: '', accent: '' }),
    typeface: z.object({ heading: z.string().default(''), body: z.string().default('') }).default({ heading: '', body: '' }),
    corners: z.enum(['sharp', 'rounded', 'pill']).default('rounded'),
    darkMode: z.boolean().default(false),
    imagery: z.enum(IMAGERY).default('photography'),
    /** The person described the look themselves (it wins over Studio's own direction). */
    fromPerson: z.boolean().default(false),
    /** What it must not look like, in the person's words: a competitor, a style they are tired of. */
    avoid: z.string().default(''),
  }).default({ direction: '', palette: { canvas: '', ink: '', accent: '' }, typeface: { heading: '', body: '' }, corners: 'rounded', darkMode: false, imagery: 'photography', fromPerson: false, avoid: '' }),
  motion: z.object({ level: z.enum(MOTION_LEVELS).default('lively'), ideas: z.array(z.string()).default([]) }).default({ level: 'lively', ideas: [] }),
  seo: z.object({ title: z.string().default(''), description: z.string().default('') }).default({ title: '', description: '' }),
  openQuestions: z.array(openQuestionSchema).default([]),
  /** The kit's heavy parts this site uses (see STYLE_IDS); `kit` says why, and what the person said about them. */
  experience: styleList,
  kit: siteKitSchema.default(EMPTY_SITE_KIT),
  prepared: sitePreparedSchema.optional(),
}));

export type SiteBrief = z.infer<typeof siteBriefSchema>;
export type SiteKit = z.infer<typeof siteKitSchema>;
export type SitePage = z.infer<typeof sitePageSchema>;
export type SiteForm = z.infer<typeof siteFormSchema>;
export type SiteFormField = z.infer<typeof siteFormFieldSchema>;
export type SiteAsset = z.infer<typeof siteAssetSchema>;
export type SiteSource = z.infer<typeof siteSourceSchema>;

export function emptySiteBrief(): SiteBrief {
  return siteBriefSchema.parse({ site: {} });
}
