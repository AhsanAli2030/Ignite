/**
 * Chat — interactive template module (mock seam).
 * Conversation list + message thread with a live composer.
 * Data via /api/mock/chat.
 */

import { ChatView } from './chat-view';

export default function ChatPage() {
  return (
    <div className="flex h-[calc(100vh-6rem)] flex-col px-4 py-6 sm:px-6">
      <div className="mb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Apps · Messages</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Chat</h1>
      </div>
      <div className="min-h-0 flex-1">
        <ChatView />
      </div>
    </div>
  );
}
