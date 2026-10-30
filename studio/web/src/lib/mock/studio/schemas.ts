/**
 * The shapes the STUDIO API returns, mirroring the draft Prisma models in
 * docs/superpowers/specs/2026-10-30-studio-design.md §5. The mock routes serve them now; the real
 * Nest endpoints must satisfy the same schemas (the UI Contract).
 */
import { z } from 'zod';
import { briefSchema } from 'studio-shared';

export const projectStatus = z.enum(['DRAFTING', 'READY', 'BUILDING', 'LIVE', 'FAILED', 'ARCHIVED']);
export const jobStatus = z.enum(['QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'CANCELLED']);

export const projectSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  oneLiner: z.string().nullable(),
  status: projectStatus,
  coverage: z.number(),
  briefVersion: z.number(),
  lastBuild: z.object({ number: z.number(), status: jobStatus, endedAt: z.string().nullable() }).nullable(),
  preview: z.object({
    webUrl: z.string(),
    awake: z.boolean(),
    /** The generated app's demo accounts (its manifest's frontend.auth.demoAccounts). */
    logins: z.array(z.object({ label: z.string(), email: z.string(), password: z.string() })).default([]),
  }).nullable(),
  accent: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const messageSchema = z.object({
  id: z.string(),
  role: z.enum(['STUDIO', 'PERSON', 'SYSTEM']),
  text: z.string(),
  dimension: z.string().nullable(),
  suggestions: z.array(z.string()).default([]),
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
});

export const specNodeSchema: z.ZodType<SpecNode> = z.lazy(() =>
  z.object({ name: z.string(), path: z.string(), kind: z.enum(['dir', 'md', 'json']), children: z.array(specNodeSchema).optional() }),
);
export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

export const settingsSchema = z.object({
  apiKeyPresent: z.boolean(),
  /** How Studio reaches Claude (STUDIO_CLAUDE_AUTH). */
  auth: z.enum(['subscription', 'api-key']).default('subscription'),
  limits: z.object({ turns: z.number(), costUsd: z.number(), minutes: z.number(), gateRounds: z.number() }),
  concurrency: z.number(),
  /** A visual-review round after the crawls (slower). */
  review: z.boolean().default(false),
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
