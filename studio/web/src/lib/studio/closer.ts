/**
 * A page of the plan, looked at more closely: what the zoomed page (views/plan-page-zoom.tsx) draws beyond what the plan
 * itself says. Which of the record's steps start from which part of the page, what else a part lets a person do and what
 * comes of it, and what the plan leaves open, with the change that would settle it.
 *
 * Only the prototype has one today (the mock: lib/mock/studio/harbour-closer.ts, written by hand). The API has no such read
 * yet, so against the API a page is drawn from the plan alone (docs/superpowers/specs/2026-11-13-plan-page-zoom-design.md,
 * "Not built").
 */

/** What the plan leaves open (about a part of the page, by its kind, or about the page), and the changes that would settle it: `label` is the button, `say` the words sent to the plan. */
export type CloserAsk = { on?: string; q: string; fixes: { label: string; say: string }[] };
/** What starts from a part: the record's steps taken there (their `action`), and what else it lets a person do (`to`: a state of the record, or what comes of it in a word or two). */
export type CloserPart = { steps?: string[]; acts?: { label: string; to: string }[] };
/** One page, looked at closely. Its parts are by kind: a page has one of each. */
export type PageCloser = { parts: Record<string, CloserPart>; asks: CloserAsk[] };
