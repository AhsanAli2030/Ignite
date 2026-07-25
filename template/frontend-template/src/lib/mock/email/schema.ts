/**
 * Email mock-seam schema. Emails live in a storage folder; the "starred" view
 * is derived from the `starred` flag across folders.
 */

import { z } from 'zod';

export const folderSchema = z.enum(['inbox', 'sent', 'drafts', 'trash']);
export const viewSchema = z.enum(['inbox', 'starred', 'sent', 'drafts', 'trash']);

export const emailSchema = z.object({
  id: z.string(),
  folder: folderSchema,
  from: z.object({ name: z.string(), email: z.string() }),
  subject: z.string(),
  snippet: z.string(),
  body: z.string(),
  time: z.string(),
  read: z.boolean(),
  starred: z.boolean(),
});

export const patchEmailSchema = z.object({
  id: z.string(),
  read: z.boolean().optional(),
  starred: z.boolean().optional(),
});

export const composeSchema = z.object({
  to: z.string().min(1),
  subject: z.string(),
  body: z.string(),
});

export type Folder = z.infer<typeof folderSchema>;
export type MailView = z.infer<typeof viewSchema>;
export type Email = z.infer<typeof emailSchema>;
export type PatchEmailInput = z.infer<typeof patchEmailSchema>;
export type ComposeInput = z.infer<typeof composeSchema>;
