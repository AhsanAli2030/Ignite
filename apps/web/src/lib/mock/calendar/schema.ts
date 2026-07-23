/**
 * Calendar mock-seam schema. Events are date-stamped (YYYY-MM-DD) and
 * categorized; the category drives the chip color in the UI.
 */

import { z } from 'zod';

export const eventCategorySchema = z.enum(['work', 'personal', 'meeting', 'reminder']);

export const calEventSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
  category: eventCategorySchema,
  time: z.string().optional(), // e.g. "09:30"
});

export const addEventSchema = z.object({
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: eventCategorySchema,
  time: z.string().optional(),
});

export type EventCategory = z.infer<typeof eventCategorySchema>;
export type CalEvent = z.infer<typeof calEventSchema>;
export type AddEventInput = z.infer<typeof addEventSchema>;
