/**
 * What the person pointed at (docs/superpowers/specs/2026-11-15-pointing-design.md, "The target"). It rides with a request the view already sends
 * (`/spec/edit`, `/changes`, the brief's edit), and the server checks it with `targetSchema`. Text from a built app is data, so every string is capped.
 */
import { z } from 'zod';

export const TARGET_TEXT_CAP = 200;
export const TARGET_LABEL_CAP = 80;
export const TARGET_PATH_CAP = 32;

export type Target = {
  surface: 'studio' | 'app';
  piece?: string;                 // studio: 'node:<id>' | 'sec:<node>/<sid>' | 'rec:<id>' | 'note:<id>' | 'line:<id>' | 'ref:<kind>:<key>' | 'job:<id>'
  bind?: string;                  // studio, a brief sentence: its field path in the brief
  page?: { id?: string; path: string; url: string };   // app: the page by its id in the plan, its route pattern, and the real address with its query (the page comes from the app's route, never from a mark)
  marks?: string[];               // app: the marks of the piece and of the parts around it, from the element outward. Each is one opaque string (the piece's address in the app's plan: 'pages/appointments/content/2/columns/1'); none for a part outside every mark (a menu, a dialog), and never a page: the page is `page`
  element?: { tag: string; role?: string; name?: string; text?: string; rect: [number, number, number, number]; path?: number[] };   // path: the child index at each step from the nearest marked ancestor (or the body, when there is none) down to the element; for a box, the element its first part (else the one at its centre) is measured from
  rev?: string;                   // app: the revision the app said it was built from when this was picked (`data-studio-rev`): the marks are only true for that one
  area?: [number, number, number, number];   // a drawn box, in the surface's own pixels
  inside?: string[];              // a box: the marks of the outermost parts that lie wholly inside it; an element with no mark of its own: the marks of the outermost marked parts it holds
  view?: { w: number; h: number; scroll: [number, number]; theme: 'light' | 'dark' };
  label: string;                  // what the chip says
  text?: string;                  // studio: the words the piece showed when it was picked (at most 200): checked against the plan before a position is believed
  shot?: string;                  // set by the API: the picture's file
  found?: boolean;                // set by the API: the piece was found, and the agent was given it
};

const text = z.string().max(TARGET_TEXT_CAP);
// z.tuple's members read as optional under a compiler without strictNullChecks (the API's), so a fixed run of numbers is checked by hand
const numbers = <T extends number[]>(n: number) => z.custom<T>((v) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)));
const rect = numbers<[number, number, number, number]>(4);

export const targetSchema: z.ZodType<Target> = z.object({
  surface: z.enum(['studio', 'app']),
  piece: text.optional(),
  bind: text.optional(),
  page: z.object({ id: text.optional(), path: text, url: text }).optional(),
  marks: z.array(text).max(24).optional(),
  element: z.object({ tag: text, role: text.optional(), name: text.optional(), text: text.optional(), rect, path: z.array(z.number().int().min(0)).max(TARGET_PATH_CAP).optional() }).optional(),
  area: rect.optional(),
  inside: z.array(text).max(48).optional(),
  view: z.object({ w: z.number(), h: z.number(), scroll: numbers<[number, number]>(2), theme: z.enum(['light', 'dark']) }).optional(),
  label: z.string().min(1).max(TARGET_LABEL_CAP),
  text: text.optional(),
  rev: text.optional(),
  shot: text.optional(),
  found: z.boolean().optional(),
});

/** One note of a request made with several: its words, and the part of the app it is about (the request's `notes`, in the order they were numbered). */
export const NOTE_TEXT_CAP = 1000;
export const NOTES_MAX = 12;
export type Note = { text: string; target: Target };
export const noteSchema: z.ZodType<Note> = z.object({ text: z.string().trim().min(1).max(NOTE_TEXT_CAP), target: targetSchema });
export const notesSchema: z.ZodType<Note[]> = z.array(noteSchema).max(NOTES_MAX);

/** A target as the API read it, for the agent (docs/superpowers/specs/2026-11-15-pointing-design.md, "Resolving a target into context"). `data`: what the piece is, by its kind; `why`: one plain sentence for the agent when `exact` is false. */
export type Resolved = {
  label: string;
  kind: 'page' | 'part' | 'section' | 'record' | 'question' | 'sentence' | 'mention' | 'run' | 'element' | 'area';
  exact: boolean;
  data: unknown;
  text?: string;
  why?: string;
};
export type ResolvedNote = { n: number; text: string; about: Resolved };
/** What is stored with a request: the resolved target and notes. */
export type ResolvedFile = { target?: Resolved; notes?: ResolvedNote[] };
