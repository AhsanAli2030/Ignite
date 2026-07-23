/**
 * Gantt seed fixtures — the "CodeCraft UI v2.4" project. Three sprints + a
 * backlog, a mix of scheduled and unscheduled (ghost) items, dependency
 * chains, assignees, and estimate/remaining so % complete reads realistically.
 * Dates sit around the app's "today" of 2026-07-23.
 */

import type { GanttState } from './schema';

const p = {
  priya: { id: 'u1', name: 'Priya Nair' },
  leo: { id: 'u2', name: 'Leo Martins' },
  sana: { id: 'u3', name: 'Sana Iqbal' },
  diego: { id: 'u4', name: 'Diego Souza' },
  mei: { id: 'u5', name: 'Mei Chen' },
  alex: { id: 'u6', name: 'Alex Morgan' },
};

export const seedGantt: GanttState = {
  sprints: [
    { id: 's1', name: 'Sprint 1 · Reconciliation', startsOn: '2026-07-06', endsOn: '2026-07-17' },
    { id: 's2', name: 'Sprint 2 · Template modules', startsOn: '2026-07-20', endsOn: '2026-07-31' },
    { id: 's3', name: 'Sprint 3 · Page build-out', startsOn: '2026-08-03', endsOn: '2026-08-14' },
  ],
  workItems: [
    // ── Sprint 1 (done) ──
    { id: 'w1', sprintId: 's1', kind: 'EPIC', title: 'Design-system reconciliation', startsOn: '2026-07-06', endsOn: '2026-07-16', dependsOn: [], state: 'DONE', assignee: p.priya, estimateMinutes: 1200, remainingMinutes: 0 },
    { id: 'w2', sprintId: 's1', kind: 'FEATURE', title: 'Tokenize the app shell', startsOn: '2026-07-06', endsOn: '2026-07-09', dependsOn: [], state: 'DONE', assignee: p.leo, estimateMinutes: 480, remainingMinutes: 0 },
    { id: 'w3', sprintId: 's1', kind: 'TASK', title: 'Swap raw buttons for shadcn Button', startsOn: '2026-07-09', endsOn: '2026-07-10', dependsOn: ['w2'], state: 'DONE', assignee: p.diego, estimateMinutes: 180, remainingMinutes: 0 },
    { id: 'w4', sprintId: 's1', kind: 'STORY', title: 'Rebuild dashboard on Card', startsOn: '2026-07-10', endsOn: '2026-07-14', dependsOn: ['w2'], state: 'DONE', assignee: p.alex, estimateMinutes: 420, remainingMinutes: 0 },
    { id: 'w5', sprintId: 's1', kind: 'BUG', title: 'Dashboard flat under light preset', startsOn: '2026-07-14', endsOn: '2026-07-15', dependsOn: ['w4'], state: 'DONE', assignee: p.sana, estimateMinutes: 120, remainingMinutes: 0 },

    // ── Sprint 2 (in progress) ──
    { id: 'w6', sprintId: 's2', kind: 'EPIC', title: 'Interactive template modules', startsOn: '2026-07-20', endsOn: '2026-07-31', dependsOn: [], state: 'ACTIVE', assignee: p.priya, estimateMinutes: 1800, remainingMinutes: 900 },
    { id: 'w7', sprintId: 's2', kind: 'FEATURE', title: 'Kanban board', startsOn: '2026-07-20', endsOn: '2026-07-22', dependsOn: [], state: 'DONE', assignee: p.leo, estimateMinutes: 480, remainingMinutes: 0 },
    { id: 'w8', sprintId: 's2', kind: 'FEATURE', title: 'Calendar module', startsOn: '2026-07-22', endsOn: '2026-07-24', dependsOn: ['w7'], state: 'ACTIVE', assignee: p.mei, estimateMinutes: 480, remainingMinutes: 200 },
    { id: 'w9', sprintId: 's2', kind: 'FEATURE', title: 'Chat module', startsOn: '2026-07-24', endsOn: '2026-07-26', dependsOn: ['w8'], state: 'NEW', assignee: p.diego, estimateMinutes: 420, remainingMinutes: 420 },
    { id: 'w10', sprintId: 's2', kind: 'FEATURE', title: 'Email module', startsOn: '2026-07-27', endsOn: '2026-07-30', dependsOn: ['w9'], state: 'NEW', assignee: p.alex, estimateMinutes: 600, remainingMinutes: 600 },
    { id: 'w11', sprintId: 's2', kind: 'BUG', title: 'Email list rows overflow their column', startsOn: '2026-07-30', endsOn: '2026-07-31', dependsOn: ['w10'], state: 'NEW', assignee: p.sana, estimateMinutes: 120, remainingMinutes: 120 },

    // ── Sprint 3 (planned; several unscheduled → ghost bars inherit the sprint window) ──
    { id: 'w12', sprintId: 's3', kind: 'EPIC', title: 'Fill the template pages', startsOn: '2026-08-03', endsOn: '2026-08-14', dependsOn: [], state: 'NEW', assignee: p.priya, estimateMinutes: 1500, remainingMinutes: 1500 },
    { id: 'w13', sprintId: 's3', kind: 'STORY', title: 'Forms pages', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.leo, estimateMinutes: 480, remainingMinutes: 480 },
    { id: 'w14', sprintId: 's3', kind: 'STORY', title: 'Tables & charts', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.mei, estimateMinutes: 420, remainingMinutes: 420 },
    { id: 'w15', sprintId: 's3', kind: 'TASK', title: 'System + content pages', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.diego, estimateMinutes: 300, remainingMinutes: 300 },

    // ── Backlog (no sprint) ──
    { id: 'w16', sprintId: null, kind: 'STORY', title: 'Gantt planning module', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.alex, estimateMinutes: 720, remainingMinutes: 720 },
    { id: 'w17', sprintId: null, kind: 'TASK', title: 'Wire real RBAC (guards + JWT)', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.sana, estimateMinutes: 600, remainingMinutes: 600 },
    { id: 'w18', sprintId: null, kind: 'BUG', title: 'Sidebar collapse polish', startsOn: null, endsOn: null, dependsOn: [], state: 'NEW', assignee: p.leo, estimateMinutes: 120, remainingMinutes: 120 },
  ],
};
