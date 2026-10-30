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

export const SCREEN_KINDS = ['dashboard', 'list', 'record', 'board', 'calendar', 'form', 'public'] as const;
export const RULE_KINDS = ['validation', 'permission', 'computation', 'automation'] as const;

export const briefSchema = z.object({
  app: z.object({
    name: z.string().default(''),
    slug: z.string().default(''),
    oneLiner: z.string().default(''),
    audience: z.string().default(''),
    locale: z.string().default('en-GB'),
    currency: z.string().default('USD'),
    timezone: z.string().default('UTC'),
  }),
  roles: z.array(roleSchema).default([]),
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
  notifications: z.array(z.object({ when: z.string().min(1), to: z.string().min(1) })).default([]),
  reports: z.array(z.object({ title: z.string().min(1), measures: z.string().default(''), roles: z.array(key).default([]) })).default([]),
  design: z.object({
    direction: z.string().default(''),
    palette: z.object({ canvas: z.string().default(''), ink: z.string().default(''), accent: z.string().default('') }).default({ canvas: '', ink: '', accent: '' }),
    typeface: z.object({ heading: z.string().default(''), body: z.string().default('') }).default({ heading: '', body: '' }),
    density: z.enum(['compact', 'comfortable']).default('comfortable'),
    corners: z.enum(['sharp', 'rounded', 'pill']).default('rounded'),
    darkMode: z.boolean().default(true),
  }),
  demo: z.object({
    personas: z.array(z.object({ name: z.string().min(1), role: key, story: z.string().default('') })).default([]),
    volume: z.enum(['small', 'medium', 'large']).default('medium'),
  }),
  openQuestions: z.array(z.string()).default([]),
});

export type Brief = z.infer<typeof briefSchema>;
export type BriefRecord = z.infer<typeof recordSchema>;
export type BriefField = z.infer<typeof fieldSchema>;
export type BriefRole = z.infer<typeof roleSchema>;
export type BriefLifecycle = z.infer<typeof lifecycleSchema>;

export function emptyBrief(): Brief {
  return briefSchema.parse({ app: {}, design: {}, demo: {} });
}
