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
  page?: { id?: string; path: string; url: string };   // app: the page by its id in the plan, its route pattern, and the real address with its query (the page comes from the app's route, never from a mark)
  marks?: string[];               // app: the marks of the piece and of the parts around it, from the element outward. Each is one opaque string (the piece's address in the app's plan: 'pages/appointments/content/2/columns/1'); none for a part outside every mark (a menu, a dialog), and never a page: the page is `page`
  element?: { tag: string; role?: string; name?: string; text?: string; rect: [number, number, number, number] };
  rev?: string;                   // app: the revision the app said it was built from when this was picked (`data-studio-rev`): the marks are only true for that one
  area?: [number, number, number, number];   // a drawn box, in the surface's own pixels
  inside?: string[];              // a box: the marks or pieces it covers
  view?: { w: number; h: number; scroll: [number, number]; theme: 'light' | 'dark' };
  label: string;                  // what the chip says
  shot?: string;                  // set by the API: the picture's file
};

const text = z.string().max(TARGET_TEXT_CAP);
const rect = z.tuple([z.number(), z.number(), z.number(), z.number()]);

export const targetSchema: z.ZodType<Target> = z.object({
  surface: z.enum(['studio', 'app']),
  piece: text.optional(),
  bind: text.optional(),
  page: z.object({ id: text.optional(), path: text, url: text }).optional(),
  marks: z.array(text).max(24).optional(),
  element: z.object({ tag: text, role: text.optional(), name: text.optional(), text: text.optional(), rect }).optional(),
  area: rect.optional(),
  inside: z.array(text).max(48).optional(),
  view: z.object({ w: z.number(), h: z.number(), scroll: z.tuple([z.number(), z.number()]), theme: z.enum(['light', 'dark']) }).optional(),
  label: z.string().min(1).max(TARGET_LABEL_CAP),
  rev: text.optional(),
  shot: text.optional(),
});
