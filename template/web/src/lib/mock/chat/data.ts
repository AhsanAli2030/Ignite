/**
 * Chat seed fixtures — conversations + threads. Cloned per request by the
 * mock route handler.
 */

import type { ChatState } from './schema';

export const seedChat: ChatState = {
  conversations: [
    { id: 'priya', name: 'Priya Nair', lastMessage: 'Pushed the token fix — take a look?', lastTime: '9:41 AM', unread: 2, online: true },
    { id: 'leo', name: 'Leo Martins', lastMessage: 'Standup moved to 10:30', lastTime: '9:12 AM', unread: 0, online: true },
    { id: 'design', name: 'Design Guild', lastMessage: 'Mei: new empty-state set is up', lastTime: 'Yesterday', unread: 5, online: false },
    { id: 'sana', name: 'Sana Iqbal', lastMessage: 'Thanks! That unblocks me 🙌', lastTime: 'Yesterday', unread: 0, online: false },
    { id: 'diego', name: 'Diego Souza', lastMessage: 'Can you review my PR when free?', lastTime: 'Mon', unread: 0, online: false },
    { id: 'mei', name: 'Mei Chen', lastMessage: 'The popover animation feels great now', lastTime: 'Mon', unread: 0, online: true },
  ],
  messages: [
    // Priya
    { id: 'p1', conversationId: 'priya', fromMe: false, body: 'Morning! Did you get a chance to look at the shell reconciliation?', time: '9:20 AM', day: 'Today' },
    { id: 'p2', conversationId: 'priya', fromMe: true, body: 'Yeah — moved the whole palette into the shadcn tokens. Way cleaner.', time: '9:24 AM', day: 'Today' },
    { id: 'p3', conversationId: 'priya', fromMe: false, body: 'Nice. Dark mode still looks premium?', time: '9:39 AM', day: 'Today' },
    { id: 'p4', conversationId: 'priya', fromMe: false, body: 'Pushed the token fix — take a look?', time: '9:41 AM', day: 'Today' },
    // Leo
    { id: 'l1', conversationId: 'leo', fromMe: false, body: 'Standup moved to 10:30', time: '9:12 AM', day: 'Today' },
    { id: 'l2', conversationId: 'leo', fromMe: true, body: 'Works for me 👍', time: '9:13 AM', day: 'Today' },
    // Design Guild
    { id: 'd1', conversationId: 'design', fromMe: false, body: 'Leo: kanban drag targets merged', time: '4:02 PM', day: 'Yesterday' },
    { id: 'd2', conversationId: 'design', fromMe: false, body: 'Mei: new empty-state set is up', time: '4:20 PM', day: 'Yesterday' },
    // Sana
    { id: 's1', conversationId: 'sana', fromMe: true, body: 'Shipped the fix for the pagination flicker.', time: '3:00 PM', day: 'Yesterday' },
    { id: 's2', conversationId: 'sana', fromMe: false, body: 'Thanks! That unblocks me 🙌', time: '3:02 PM', day: 'Yesterday' },
    // Diego
    { id: 'g1', conversationId: 'diego', fromMe: false, body: 'Can you review my PR when free?', time: '11:00 AM', day: 'Monday' },
    // Mei
    { id: 'm1', conversationId: 'mei', fromMe: false, body: 'The popover animation feels great now', time: '2:15 PM', day: 'Monday' },
  ],
};
