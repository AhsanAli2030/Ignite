/**
 * Kanban seed fixtures. Cloned per request by the mock route handler so
 * mutations never mutate this source of truth.
 */

import type { Board } from './schema';

export const seedBoard: Board = {
  columns: [
    { id: 'backlog', title: 'Backlog', order: 0 },
    { id: 'in-progress', title: 'In Progress', order: 1 },
    { id: 'review', title: 'Review', order: 2 },
    { id: 'done', title: 'Done', order: 3 },
  ],
  cards: [
    {
      id: 'c1',
      title: 'Design empty states for the reports module',
      columnId: 'backlog',
      labels: ['design'],
      assignee: { name: 'Priya Nair' },
      due: 'Jul 28',
    },
    {
      id: 'c2',
      title: 'Spike: evaluate drag-and-drop libraries',
      columnId: 'backlog',
      labels: ['research'],
      assignee: { name: 'Leo Martins' },
    },
    {
      id: 'c3',
      title: 'Fix pagination flicker on the data table',
      columnId: 'backlog',
      labels: ['bug'],
      assignee: { name: 'Sana Iqbal' },
      due: 'Jul 25',
    },
    {
      id: 'c4',
      title: 'Build the invoice PDF export',
      columnId: 'in-progress',
      labels: ['feature'],
      assignee: { name: 'Alex Morgan' },
      due: 'Jul 29',
    },
    {
      id: 'c5',
      title: 'Migrate auth store to the new session shape',
      columnId: 'in-progress',
      labels: ['chore', 'urgent'],
      assignee: { name: 'Diego Souza' },
    },
    {
      id: 'c6',
      title: 'Wire up the calendar event popover',
      columnId: 'in-progress',
      labels: ['feature'],
      assignee: { name: 'Mei Chen' },
      due: 'Jul 27',
    },
    {
      id: 'c7',
      title: 'Review: kanban column drop targets',
      columnId: 'review',
      labels: ['feature'],
      assignee: { name: 'Priya Nair' },
    },
    {
      id: 'c8',
      title: 'Copyedit the onboarding tooltips',
      columnId: 'review',
      labels: ['chore'],
      assignee: { name: 'Sana Iqbal' },
    },
    {
      id: 'c9',
      title: 'Ship dark-mode token reconciliation',
      columnId: 'done',
      labels: ['feature'],
      assignee: { name: 'Alex Morgan' },
    },
    {
      id: 'c10',
      title: 'Add ⌘K search scaffolding',
      columnId: 'done',
      labels: ['feature'],
      assignee: { name: 'Leo Martins' },
    },
  ],
};
