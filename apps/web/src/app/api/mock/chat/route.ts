/**
 * Chat mock route handler (mock seam). In-memory conversations + messages;
 * sending appends a message from "me", bumps the conversation preview, and
 * clears its unread count. Resets on server restart.
 */

import { NextResponse } from 'next/server';

import { seedChat } from '@/lib/mock/chat/data';
import { sendMessageSchema, type ChatState, type Message } from '@/lib/mock/chat/schema';

let state: ChatState = structuredClone(seedChat);

function nowLabel(): string {
  // Deterministic-ish clock label for the demo without leaking real time zones.
  const d = new Date();
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(state);
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { conversationId, body: text } = parsed.data;
  const time = nowLabel();
  const message: Message = {
    id: `msg-${state.messages.length}-${Math.round(performance.now())}`,
    conversationId,
    fromMe: true,
    body: text,
    time,
    day: 'Today',
  };

  state = {
    conversations: state.conversations.map((c) =>
      c.id === conversationId ? { ...c, lastMessage: text, lastTime: time, unread: 0 } : c
    ),
    messages: [...state.messages, message],
  };
  return NextResponse.json(state);
}
