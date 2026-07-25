/**
 * Kanban mock-seam schema. zod contracts + inferred types shared by the
 * mock route handler and the board UI. Promotion path: a real NestJS module
 * replaces the route handler; these types stay.
 */

import { z } from 'zod';

export const labelSchema = z.enum(['bug', 'feature', 'design', 'chore', 'urgent', 'research']);

export const assigneeSchema = z.object({
  name: z.string(),
  avatar: z.string().optional(),
});

export const cardSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  columnId: z.string(),
  labels: z.array(labelSchema).default([]),
  assignee: assigneeSchema,
  due: z.string().optional(), // e.g. "Jul 28"
});

export const columnSchema = z.object({
  id: z.string(),
  title: z.string(),
  order: z.number().int(),
});

export const boardSchema = z.object({
  columns: z.array(columnSchema),
  cards: z.array(cardSchema),
});

export const moveCardSchema = z.object({
  cardId: z.string(),
  toColumnId: z.string(),
  toIndex: z.number().int().min(0),
});

export const addCardSchema = z.object({
  columnId: z.string(),
  title: z.string().min(1),
});

export type Label = z.infer<typeof labelSchema>;
export type Assignee = z.infer<typeof assigneeSchema>;
export type Card = z.infer<typeof cardSchema>;
export type Column = z.infer<typeof columnSchema>;
export type Board = z.infer<typeof boardSchema>;
export type MoveCardInput = z.infer<typeof moveCardSchema>;
export type AddCardInput = z.infer<typeof addCardSchema>;
