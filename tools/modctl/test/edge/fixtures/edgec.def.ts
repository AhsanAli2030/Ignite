import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * edgec — workflows, roles and access. Two custom roles (AGENT, CLIENT), each
 * scoped to its own rows; a 12-state ticket workflow using every rule key; a
 * project workflow that cascades into tickets; per-role ui variants; a public
 * list with a whitelist; and an audited entity anyone may post to.
 */
const USER_REL = { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'Cascade' } as const;

export const edgec: ModuleDef = {
  name: 'edgec',
  entities: [
    {
      model: 'Agent',
      expose: 'crud',
      audit: true,
      fields: { name: 'string', user: { ...USER_REL } },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['name', 'user'], form: ['name', 'user'] },
    },
    {
      model: 'Client',
      expose: 'crud',
      audit: true,
      fields: { name: 'string', email: 'string!unique', user: { ...USER_REL } },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['name', 'email', 'user'], form: ['name', 'email', 'user'] },
    },
    {
      model: 'Project',
      expose: 'crud',
      audit: true,
      fields: { name: 'string!unique', budgetCents: 'money?' },
      api: { list: 'ADMIN|AGENT|CLIENT', detail: 'ADMIN|AGENT|CLIENT', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['name', 'budgetCents'], form: ['name', 'budgetCents'] },
    },
    {
      model: 'Ticket',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        priority: { values: ['LOW', 'HIGH'] },
        dueOn: 'date?',
        estimateHours: 'int?',
        budgetCents: 'money?',
        followUpAt: 'time?',
        resolvedAt: 'datetime?',
        closedAt: 'datetime?',
        agent: { relation: 'Agent', onDelete: 'Restrict' },
        project: { relation: 'Project', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN|AGENT', detail: 'ADMIN|AGENT', create: 'ADMIN', update: 'ADMIN|AGENT', delete: 'ADMIN' },
      ui: {
        list: ['title', 'priority', 'dueOn', 'agent', 'project'],
        form: ['title', 'priority', 'dueOn', 'estimateHours', 'budgetCents', 'agent', 'project'],
      },
    },
    {
      model: 'Request',
      expose: 'crud',
      audit: true,
      fields: {
        subject: 'string',
        details: 'text?',
        client: { relation: 'Client', onDelete: 'Cascade' },
        ticket: { relation: 'Ticket', onDelete: 'SetNull' },
      },
      api: { list: 'ADMIN|CLIENT', detail: 'ADMIN|CLIENT', create: 'ADMIN|CLIENT', update: 'ADMIN|CLIENT', delete: 'ADMIN' },
      ui: { list: ['subject', 'client', 'ticket'], form: ['subject', 'details', 'client', 'ticket'] },
    },
    {
      model: 'Notice',
      expose: 'crud',
      audit: true,
      fields: {
        headline: 'string',
        body: 'text',
        internalNote: 'string?',
        costCents: 'money?',
        author: { relation: 'Agent', onDelete: 'SetNull' },
      },
      api: { list: 'public', detail: 'public', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['headline', 'internalNote', 'costCents', 'author'],
        form: ['headline', 'body', 'internalNote', 'costCents', 'author'],
        public: ['headline', 'body', 'author'],
      },
    },
    {
      model: 'Feedback',
      expose: 'crud',
      audit: true,
      fields: { message: 'string', email: 'string?' },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'public', delete: 'ADMIN' },
      ui: { list: ['message', 'email'], form: ['message', 'email'] },
    },
  ],
  nav: {
    section: 'Edge C',
    items: [
      { label: 'Tickets', to: 'ticket', roles: ['ADMIN', 'AGENT'] },
      { label: 'Requests', to: 'request', roles: ['ADMIN', 'CLIENT'] },
      { label: 'Projects', to: 'project', roles: ['ADMIN', 'AGENT', 'CLIENT'] },
      { label: 'Agents', to: 'agent', roles: ['ADMIN'] },
      { label: 'Clients', to: 'client', roles: ['ADMIN'] },
      { label: 'Notices', to: 'notice', roles: ['ADMIN'] },
      { label: 'Feedback', to: 'feedback', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
