/**
 * Gantt mock-seam schema. A single project's sprints + work items, with the
 * fields the interactive Gantt needs: scheduling window (startsOn/endsOn),
 * dependencies, assignee, and estimate/remaining for % complete.
 * Ported/trimmed from the Workplace Central projects module.
 */

import { z } from 'zod';

export const workItemKindSchema = z.enum(['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG']);
export type WorkItemKind = z.infer<typeof workItemKindSchema>;
export const KIND_ORDER: WorkItemKind[] = ['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG'];

export const workItemStateSchema = z.enum(['NEW', 'ACTIVE', 'DONE', 'REMOVED']);
export type WorkItemState = z.infer<typeof workItemStateSchema>;

export const assigneeSchema = z.object({ id: z.string(), name: z.string() }).nullable();
export type Assignee = z.infer<typeof assigneeSchema>;

export const sprintSchema = z.object({
  id: z.string(),
  name: z.string(),
  startsOn: z.string(), // YYYY-MM-DD
  endsOn: z.string(), // YYYY-MM-DD
});
export type Sprint = z.infer<typeof sprintSchema>;

export const workItemSchema = z.object({
  id: z.string(),
  sprintId: z.string().nullable(),
  kind: workItemKindSchema,
  title: z.string(),
  startsOn: z.string().nullable(), // YYYY-MM-DD or null (unscheduled → inherits sprint window)
  endsOn: z.string().nullable(),
  dependsOn: z.array(z.string()).default([]), // predecessor work-item ids
  state: workItemStateSchema,
  assignee: assigneeSchema,
  estimateMinutes: z.number().int().nullable(),
  remainingMinutes: z.number().int().nullable(),
});
export type WorkItem = z.infer<typeof workItemSchema>;

export const ganttStateSchema = z.object({
  sprints: z.array(sprintSchema),
  workItems: z.array(workItemSchema),
});
export type GanttState = z.infer<typeof ganttStateSchema>;

/** Reschedule a sprint roll-up bar or an individual item's window (drag/resize). */
export const rescheduleSchema = z.object({
  target: z.enum(['sprint', 'item']),
  id: z.string(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type RescheduleInput = z.infer<typeof rescheduleSchema>;
