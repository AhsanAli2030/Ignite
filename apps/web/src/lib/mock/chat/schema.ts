/**
 * Chat mock-seam schema. A flat message list keyed by conversation, plus a
 * conversation summary list for the sidebar. `day` drives thread dividers.
 */

import { z } from 'zod';

export const conversationSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().optional(),
  lastMessage: z.string(),
  lastTime: z.string(),
  unread: z.number().int().min(0),
  online: z.boolean().default(false),
});

export const messageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  fromMe: z.boolean(),
  body: z.string(),
  time: z.string(), // e.g. "9:32 AM"
  day: z.string(), // divider label, e.g. "Yesterday" | "Today"
});

export const chatStateSchema = z.object({
  conversations: z.array(conversationSchema),
  messages: z.array(messageSchema),
});

export const sendMessageSchema = z.object({
  conversationId: z.string(),
  body: z.string().min(1),
});

export type Conversation = z.infer<typeof conversationSchema>;
export type Message = z.infer<typeof messageSchema>;
export type ChatState = z.infer<typeof chatStateSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
