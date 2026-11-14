/**
 * The site Plan: what the Plan stage writes and the person approves before the build. Every page with its
 * sections in order (each with its real copy, its pictures and its motion), the navigation, the footer and
 * the forms. The page writers build from it; the Plan page draws it.
 */
import { z } from 'zod';
import { planBlockSchema } from './blocks';
import { siteFormSchema } from './brief';

export const SECTION_KINDS = [
  'hero', 'intro', 'features', 'services', 'gallery', 'stats', 'story', 'timeline', 'team', 'testimonials',
  'logos', 'pricing', 'faq', 'cta', 'contact', 'map', 'events', 'news', 'custom',
] as const;

/** The kit's motion pieces, by id (studio/sitekit/src/kit). */
export const MOTION_EFFECTS = [
  'reveal', 'stagger', 'split-text', 'image-reveal', 'parallax', 'sticky-steps', 'marquee', 'count-up', 'tilt', 'magnetic', 'scroll-progress',
  // effects: never on unless a design family lists them, because most would read as a template on most sites
  'highlight', 'word-rotate', 'stack-cards', 'text-path', 'pattern', 'globe', 'rolling-number',
  // a field drawn in code behind a section: only for a technical subject (isTechnical in the builder), and once on a page
  'shader',
] as const;

/**
 * The cinematic pieces, by id: only on a site whose brief is cinematic (the person asked for it), and never in a
 * design family's moves, so a site without it is planned exactly as before.
 */
export const CINEMATIC_EFFECTS = ['video', 'video-band', 'parallax-layers', 'scroll-video'] as const;
/** The 3D parallax pieces (no WebGL): only on a site whose style is depth. */
export const DEPTH_EFFECTS = ['depth-scene', 'depth-dolly', 'tilt-reveal', 'card-stack-3d', 'carousel-3d', 'type-3d', 'depth-floor'] as const;
/** The three.js pieces: only on a site whose style is webgl. */
export const WEBGL_EFFECTS = ['scene-3d', 'model-3d', 'scene-scroll'] as const;
/** Every style's pieces: a section's motion may name any of them, and the plan's checks allow only its own style's. */
export const STYLE_EFFECTS = [...CINEMATIC_EFFECTS, ...DEPTH_EFFECTS, ...WEBGL_EFFECTS] as const;

/** The background a section sits on: the kit's Section tones. */
export const SECTION_TONES = ['canvas', 'surface', 'ink', 'accent'] as const;

/** A picture: an Unsplash photo id or an uploaded asset's key. A cinematic site also has `video:<key>`, a clip it chose. */
export const MEDIA_REF = /^(unsplash:[A-Za-z0-9_-]{6,}|asset:[a-z][a-z0-9-]*|video:[a-z][a-z0-9-]*|model:[a-z][a-z0-9-]*)$/;
/** A chosen clip's key: `video:<key>`. A WebGL site's chosen 3D model is `model:<key>`, keyed the same way. */
export const VIDEO_KEY = /^[a-z][a-z0-9-]{0,30}$/;
export const MODEL_KEY = VIDEO_KEY;

const copyValue: z.ZodType<CopyValue> = z.lazy(() => z.union([z.string(), z.array(z.union([z.string(), z.record(z.string(), z.string())]))]));
export type CopyValue = string | (string | Record<string, string>)[];

export const planSectionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  kind: z.enum(SECTION_KINDS),
  /** What the section is for, in a sentence. */
  intent: z.string().default(''),
  heading: z.string().default(''),
  /** The words: { eyebrow, body, items: [{ title, text }], cta, … }. */
  copy: z.record(z.string(), copyValue).default({}),
  media: z.array(z.string().regex(MEDIA_REF)).default([]),
  motion: z.array(z.enum([...MOTION_EFFECTS, ...STYLE_EFFECTS])).default([]),
  /**
   * The copy keys Studio filled in without facts from the person (a quote, a figure, a name, a price): shown as
   * samples on the Plan page and listed to replace before the site is published.
   */
  samples: z.array(z.string()).default([]),
  /** The layout, decided in the Plan: columns, type sizes, image crops, the motion moment. The writer implements it. */
  composition: z.string().default(''),
  tone: z.enum(SECTION_TONES).default('canvas'),
  /** A ready-made section from the kit, drawn from this section's words with no writer. A writer takes over if it doesn't fit. */
  block: planBlockSchema.optional(),
});

export const planPageSchema = z.object({
  key: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  path: z.string().min(1),
  title: z.string().min(1),
  seo: z.object({ title: z.string().default(''), description: z.string().default('') }).default({ title: '', description: '' }),
  sections: z.array(planSectionSchema).default([]),
});

const linkSchema = z.object({ label: z.string().min(1), page: z.string().optional(), href: z.string().optional() });

export const sitePlanSchema = z.object({
  nav: z.object({ links: z.array(linkSchema).default([]), cta: linkSchema.optional() }).default({ links: [] }),
  footer: z.object({ columns: z.array(z.object({ title: z.string(), links: z.array(linkSchema).default([]) })).default([]), note: z.string().default('') }).default({ columns: [], note: '' }),
  pages: z.array(planPageSchema).default([]),
  forms: z.array(siteFormSchema).default([]),
  /** How the header and footer are composed, decided in the Plan. */
  chrome: z.object({ header: z.string().default(''), footer: z.string().default('') }).default({ header: '', footer: '' }),
});

export type SitePlan = z.infer<typeof sitePlanSchema>;
export type PlanPage = z.infer<typeof planPageSchema>;
export type PlanSection = z.infer<typeof planSectionSchema>;
export type SectionKind = (typeof SECTION_KINDS)[number];
export type SectionTone = (typeof SECTION_TONES)[number];
export type MotionEffect = (typeof MOTION_EFFECTS)[number];
export type CinematicEffect = (typeof CINEMATIC_EFFECTS)[number];
export type StyleEffect = (typeof STYLE_EFFECTS)[number];

/**
 * A 3D model a WebGL site uses, as `model:<key>`: a CC0 model from Poly Haven, made into one optimised GLB in
 * site-specs/<slug>/models/<key>/ (copied to the site's public/media/models/<key>/).
 */
export const siteModelSchema = z.object({
  key: z.string().regex(MODEL_KEY),
  /** `polyhaven:<id>`. */
  source: z.string(),
  name: z.string().default(''),
  alt: z.string().default(''),
  credit: z.string().default(''),
  triangles: z.number().default(0),
  bytes: z.number().default(0),
  files: z.object({ glb: z.string(), poster: z.string() }),
});
export type SiteModel = z.infer<typeof siteModelSchema>;

/**
 * A clip a cinematic site uses, as `video:<key>`: where it came from and the files Studio made of it (in
 * site-specs/<slug>/videos/<key>/, copied to the site's public/media/video/<key>/).
 */
export const siteVideoSchema = z.object({
  key: z.string().regex(VIDEO_KEY),
  /** `pexels:<id>`, or `upload` for the person's own. */
  source: z.string(),
  /** What it shows, in a sentence: its alt text. */
  alt: z.string().default(''),
  credit: z.string().default(''),
  width: z.number(),
  height: z.number(),
  /** Seconds, as encoded (trimmed). */
  duration: z.number(),
  /** File names inside the clip's folder. `scrub`: every frame a keyframe, for a video played by the scroll. */
  files: z.object({ mp4: z.string(), webm: z.string().optional(), mobile: z.string().optional(), scrub: z.string().optional(), poster: z.string() }),
});
export type SiteVideo = z.infer<typeof siteVideoSchema>;

/** Problems that make a plan unbuildable: a reference that doesn't resolve, home missing or not first. */
export function planProblems(plan: SitePlan, assets: readonly string[] = [], videos?: readonly string[], models?: readonly string[]): string[] {
  const out: string[] = [];
  const pages = new Set(plan.pages.map((p) => p.key));
  const have = new Set(assets);
  // only a cinematic plan is given its clips: a video in any other plan is refused below
  const clips = new Set(videos ?? []);
  for (const p of plan.pages) for (const s of p.sections) for (const m of s.media) if (m.startsWith('video:') && !clips.has(m.slice(6))) out.push(`${p.title} → ${s.id} uses a video that wasn't chosen (${m})`);
  // likewise a WebGL plan's models
  const chosen = new Set(models ?? []);
  for (const p of plan.pages) for (const s of p.sections) for (const m of s.media) if (m.startsWith('model:') && !chosen.has(m.slice(6))) out.push(`${p.title} → ${s.id} uses a 3D model that wasn't chosen (${m})`);
  if (!plan.pages.length) out.push('The plan has no pages');
  else if (plan.pages[0].path !== '/') out.push('The home page ("/") must come first');
  const seen = new Set<string>();
  for (const p of plan.pages) {
    if (seen.has(p.path)) out.push(`Two pages share the address ${p.path}`);
    seen.add(p.path);
    for (const s of p.sections) for (const m of s.media) if (m.startsWith('asset:') && !have.has(m.slice(6))) out.push(`${p.title} → ${s.id} uses an image that wasn't uploaded (${m})`);
  }
  const links = [...plan.nav.links, ...(plan.nav.cta ? [plan.nav.cta] : []), ...plan.footer.columns.flatMap((c) => c.links)];
  for (const l of links) if (l.page && !pages.has(l.page)) out.push(`The link "${l.label}" goes to a page that isn't in the plan (${l.page})`);
  return out;
}
