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
/* (said what they are: where null checks are off, as in the API's build, zod reads a tuple's places as optional, and the schema below would not be a Target's) */
const rect = z.tuple([z.number(), z.number(), z.number(), z.number()]) as unknown as z.ZodType<[number, number, number, number]>;
const pair = z.tuple([z.number(), z.number()]) as unknown as z.ZodType<[number, number]>;

export const targetSchema: z.ZodType<Target> = z.object({
  surface: z.enum(['studio', 'app']),
  piece: text.optional(),
  bind: text.optional(),
  page: z.object({ id: text.optional(), path: text, url: text }).optional(),
  marks: z.array(text).max(24).optional(),
  element: z.object({ tag: text, role: text.optional(), name: text.optional(), text: text.optional(), rect }).optional(),
  area: rect.optional(),
  inside: z.array(text).max(48).optional(),
  view: z.object({ w: z.number(), h: z.number(), scroll: pair, theme: z.enum(['light', 'dark']) }).optional(),
  label: z.string().min(1).max(TARGET_LABEL_CAP),
  shot: text.optional(),
});
