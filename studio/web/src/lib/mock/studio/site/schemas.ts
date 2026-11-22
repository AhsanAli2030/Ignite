/**
 * The shapes the website endpoints return (docs/superpowers/specs/2026-11-03-studio-websites-design.md §8).
 * The mock routes serve them now; the real Nest endpoints must satisfy the same schemas (the UI Contract).
 */
import { z } from 'zod';
import { assetViewSchema, siteBriefSchema, siteLookSchema, sitePlanSchema } from 'studio-shared';

/** An upload, with the URL Studio's own pages show it from (studio-shared's `AssetView`: an app's are the same). */
export const siteAssetViewSchema = assetViewSchema;

/** Where a site's design came from: a design in the library that rated as a match, or one made for this site. */
export const siteDesignSchema = z.object({
  source: z.enum(['library', 'original']),
  /** library: the design's name, how well it rated (0 to 10) and the judge's reason. */
  name: z.string().optional(), score: z.number().optional(), why: z.string().optional(),
  /** original: how close the best library design came (0 to 10), when any could be rated. */
  closest: z.number().optional(),
});

/** GET /projects/:slug/site — the plan and look (null before the Plan stage), the pages for the preview, the uploads. */
export const siteViewSchema = z.object({
  plan: sitePlanSchema.nullable(),
  look: siteLookSchema.nullable(),
  /** Null for a site made from an existing one, and for a plan from before the library. */
  design: siteDesignSchema.nullable().optional(),
  pages: z.array(z.object({ id: z.string(), path: z.string(), title: z.string() })),
  assets: z.array(siteAssetViewSchema),
  /** A site started from a URL: the pages Studio read, with their pictures, and the colours and fonts it found. */
  reference: z.object({
    pages: z.array(z.object({ path: z.string(), title: z.string(), shot: z.string() })),
    colours: z.array(z.object({ label: z.string(), value: z.string() })),
    fonts: z.array(z.object({ label: z.string(), value: z.string() })),
  }).nullable().optional(),
});

/** GET /projects/:slug/site/outbox — what visitors sent through the site's forms, newest first. */
export const outboxMessageSchema = z.object({
  id: z.string(),
  form: z.string(),
  formTitle: z.string(),
  at: z.string(),
  to: z.string(),
  fields: z.array(z.object({ key: z.string(), label: z.string(), value: z.string() })),
  /** smtp: sent as an email; outbox: kept in the site's outbox (no SMTP settings yet). */
  delivered: z.enum(['smtp', 'outbox']),
});

/** GET /projects/:slug/brief for a website: the same envelope as the app brief, with the site Brief inside. */
export const siteBriefVersionSchema = z.object({
  version: z.number(),
  data: siteBriefSchema,
  coverage: z.number(),
  approvedAt: z.string().nullable(),
  createdAt: z.string(),
});

export type SiteAssetView = z.infer<typeof siteAssetViewSchema>;
export type SiteView = z.infer<typeof siteViewSchema>;
export type SiteDesign = z.infer<typeof siteDesignSchema>;
export type OutboxMessage = z.infer<typeof outboxMessageSchema>;
export type SiteBriefVersion = z.infer<typeof siteBriefVersionSchema>;
