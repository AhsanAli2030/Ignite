/**
 * What the person pointed at (docs/superpowers/specs/2026-11-15-pointing-design.md, "The target"). It rides with a request the view already sends
 * (`/spec/edit`, `/changes`, the brief's edit), and the server checks it with `targetSchema`. Text from a built app is data, so every string is capped.
 */
import { z } from 'zod';

export const TARGET_TEXT_CAP = 200;
export const TARGET_LABEL_CAP = 80;

export type Target = {
  surface: 'studio' | 'app';
  piece?: string;                 // studio: 'node:<id>' | 'sec:<node>/<sid>' | 'rec:<id>' | 'note:<id>' | 'line:<id>' | 'ref:<kind>:<key>' | 'job:<id>'
  bind?: string;                  // studio, a brief sentence: its field path in the brief
  page?: { id?: string; path: string; url: string };   // app: page id from its mark, the route pattern, the real address with its query
  marks?: string[];               // app: the marks from the element outward, e.g. ['node:0.2.1', 'page:appointments'] or ['section:hero', 'page:home']
  element?: { tag: string; role?: string; name?: string; text?: string; rect: [number, number, number, number] };
  area?: [number, number, number, number];   // a drawn box, in the surface's own pixels
  inside?: string[];              // a box: the marks or pieces it covers
  view?: { w: number; h: number; scroll: [number, number]; theme: 'light' | 'dark' };
  label: string;                  // what the chip says
  shot?: string;                  // set by the API: the picture's file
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
  element: z.object({ tag: text, role: text.optional(), name: text.optional(), text: text.optional(), rect }).optional(),
  area: rect.optional(),
  inside: z.array(text).max(48).optional(),
  view: z.object({ w: z.number(), h: z.number(), scroll: numbers<[number, number]>(2), theme: z.enum(['light', 'dark']) }).optional(),
  label: z.string().min(1).max(TARGET_LABEL_CAP),
  shot: text.optional(),
});
