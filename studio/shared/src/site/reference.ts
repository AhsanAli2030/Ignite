/**
 * What an Explore job hands over. `exploreResultSchema`: the runner's result.json, read by the worker. `siteReferenceSchema`:
 * site-specs/<slug>/reference/reference.json, what the Plan reads and the Brief's Source section shows.
 */
import { z } from 'zod';
import { siteBriefSchema } from './brief';

const labelled = z.object({ label: z.string(), value: z.string() });

export const siteReferenceSchema = z.object({
  url: z.string(),
  pages: z.array(z.object({
    /** p01, p02…: file names are built from this, never from a crawled path. */
    id: z.string(),
    url: z.string(),
    path: z.string(),
    title: z.string(),
    /** API path of its picture. */
    shot: z.string(),
    /** File names in reference/slices. */
    slices: z.array(z.string()),
    /** Its words in reading order, with `[picture asset:<key>]` where a picture stands. */
    text: z.string(),
    /** The design eye's note on how this page is laid out. */
    layout: z.string().default(''),
  })),
  colours: z.array(labelled),
  fonts: z.array(labelled),
  motion: z.array(z.string()).default([]),
  design: z.object({ character: z.string(), hero: z.string(), header: z.string(), rhythm: z.string() }).default({ character: '', hero: '', header: '', rhythm: '' }),
});

export const EXPLORE_STOPS = ['unreachable', 'blocked', 'login', 'empty', 'cost'] as const;

export const exploreResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    brief: siteBriefSchema,
    design: z.enum(['follow', 'new']).default('follow'),
    changes: z.array(z.string()),
    skipped: z.array(z.string()),
    images: z.array(z.object({ id: z.string(), file: z.string(), kind: z.enum(['logo', 'photo']), label: z.string(), alt: z.string() })),
    reference: siteReferenceSchema,
  }),
  z.object({ ok: z.literal(false), reason: z.enum(EXPLORE_STOPS), message: z.string() }),
]);

export type SiteReference = z.infer<typeof siteReferenceSchema>;
export type ExploreResult = z.infer<typeof exploreResultSchema>;
