import { MessagesSquare, MessageSquare } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

/** The Chat module's sidebar section — the nav pin. Installing the module appends
 *  this to the chassis nav registry (modules.registry.ts). Chat is UI-only: a
 *  single page backed by the in-memory mock API at /api/mock/chat. */
export const chatNav: NavSection = {
  id: 'chat',
  label: 'Chat',
  icon: MessagesSquare,
  items: [
    { id: 'chat-messages', label: 'Messages', icon: MessageSquare, path: '/chat', roles: ['ADMIN', 'USER'] },
  ],
};
