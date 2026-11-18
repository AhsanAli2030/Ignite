/**
 * The first read (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §2): what Studio understands from the sentence a person is
 * still writing on Home, in the three groups the Brief uses for mentions. Each item carries the span of the text it came from, so the page
 * can mark the word. It is a rough read, never the plan: the interview asks about the rest.
 */
import { z } from 'zod';

/** What the page asks of the read, and what it draws of the answer. */
export const FIRST_READ = {
  /** Fewer characters than this (trimmed) are not read. */
  minChars: 8,
  /** Only the first this many characters are read; the composer keeps all of it. */
  maxChars: 600,
  /** The most the page draws of each group; more become one "+N more" chip. */
  drawn: { pages: 8, people: 5, records: 6 },
  /** The most an answer may hold of each group (an answer with more is malformed). */
  held: { pages: 24, people: 12, records: 16 },
  /** An item's name, in characters. */
  nameMax: 40,
  /**
   * How long the page waits for an answer before it gives up, in ms. On the subscription a read is about two seconds, but one in five was about five when it was
   * measured (2026-11-18): the wait is well past that, since a late read is still a read and "couldn't read that" for one that was on its way is not.
   */
  waitMs: 10_000,
  /** The pause after the last key before a call is made, in ms: with a key the call is fast, on the subscription it is not and fewer are wasted. */
  pauseMs: { key: 500, subscription: 900 },
} as const;

/** How a page is drawn in the piece. */
export const PAGE_SHAPES = ['list', 'calendar', 'form', 'detail', 'board', 'dashboard', 'page'] as const;
export type PageShape = (typeof PAGE_SHAPES)[number];

/** What the sentence describes. */
export type FirstReadKind = 'APP' | 'SITE';

/**
 * The request: the first `maxChars` characters of the composer; the kind, when the person has chosen one (a hint: the read says its own); and what the page
 * already holds from the read before (`had`: "page: Bookings (calendar)", "person: Dentist", "record: Booking"), so that the same thing keeps its name and
 * its shape from one read of a growing sentence to the next, and the piece does not change under the person for no reason.
 */
export const firstReadRequestSchema = z.object({
  line: z.string().min(1).max(FIRST_READ.maxChars),
  kind: z.enum(['APP', 'SITE']).optional(),
  had: z.array(z.string().min(1).max(FIRST_READ.nameMax + 30)).max(FIRST_READ.held.pages + FIRST_READ.held.people + FIRST_READ.held.records).optional(),
});
export type FirstReadRequest = z.infer<typeof firstReadRequestSchema>;

/** `[start, end)` into the line that was sent. */
const span = z.tuple([z.number().int().min(0), z.number().int().min(1)]).refine(([a, b]) => a < b, 'a span starts before it ends');
const name = z.string().trim().min(1).max(FIRST_READ.nameMax);

export const firstReadSchema = z.object({
  kind: z.enum(['APP', 'SITE']),
  pages: z.array(z.object({ name, shape: z.enum(PAGE_SHAPES), span })).max(FIRST_READ.held.pages),
  people: z.array(z.object({ name, span })).max(FIRST_READ.held.people),
  records: z.array(z.object({ name, span })).max(FIRST_READ.held.records),
});
export type FirstRead = z.infer<typeof firstReadSchema>;

/** What the API answers: the read, and how long the page should wait after the last key before the next call (500 on a key, 900 on the subscription). */
export const firstReadAnswerSchema = firstReadSchema.extend({ pauseMs: z.number().int().min(200).max(3000).optional() });
export type FirstReadAnswer = z.infer<typeof firstReadAnswerSchema>;
