import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Helpdesk — an internal IT service desk. Employees raise tickets, support
 * agents pick them up, work them and resolve them; the employee confirms (or
 * reopens) the fix.
 *
 * Two roles beyond ADMIN, declared in helpdesk.workflow.json:
 *  - AGENT sees every ticket and works the queue;
 *  - EMPLOYEE raises tickets and sees ONLY their own. That is per-role row
 *    ownership (the doc's `scopes`), enforced in the generated services on
 *    list, detail, summary, create (the requester is stamped from the caller),
 *    update, delete and every workflow transition. The link from a login to
 *    its requester record is `Requester.user`, an external relation to the
 *    chassis `User`. (A scope must name a role the module declares, which is
 *    why this is EMPLOYEE and not the chassis USER.)
 *
 * Model names share one Prisma namespace across every installed module:
 * attendance already owns `Employee` and realty owns `Agent`, hence
 * `Requester` and `SupportAgent`; ecommerce/amazonstore own `Category`, so a
 * ticket's category is an enum rather than a model.
 *
 * SLA: `Ticket.slaDueAt` is a COMPUTED column — the server fills it from the
 * `SlaPolicy` row for the ticket's priority (resolution target in hours,
 * counted from when the ticket was raised), so neither an employee nor an
 * agent can type a due time in. Changing a ticket's priority recomputes it.
 *
 * The ticket lifecycle (pick up -> work -> resolve -> close, with the
 * waiting-on-requester loop) is helpdesk.workflow.json's `ticketFlow`, which
 * owns the `state` column and stamps pickedUpAt / resolvedAt / closedAt.
 */
export const helpdesk: ModuleDef = {
  name: 'helpdesk',
  entities: [
    {
      model: 'Requester',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        department: { values: ['ENGINEERING', 'FINANCE', 'HR', 'OPERATIONS', 'SALES', 'MARKETING', 'OTHER'] },
        location: 'string?',
        phone: 'string?',
        // The identity link: which login raises tickets as this requester.
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Cascade',
        },
      },
      api: {
        list: 'ADMIN|AGENT',
        detail: 'ADMIN|AGENT',
        create: 'ADMIN|AGENT',
        update: 'ADMIN|AGENT',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'email', 'department', 'location'],
        form: ['firstName', 'lastName', 'email', 'department', 'location', 'phone', 'user'],
      },
    },
    {
      model: 'SupportAgent',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        email: 'string!unique',
        team: { values: ['SERVICE_DESK', 'DESKTOP', 'NETWORK', 'APPLICATIONS', 'ACCESS'] },
        // An unavailable agent (leave, training) cannot be handed tickets.
        isAvailable: 'boolean=true',
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Cascade',
        },
      },
      api: {
        list: 'ADMIN|AGENT',
        detail: 'ADMIN|AGENT',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'email', 'team', 'isAvailable'],
        form: ['name', 'email', 'team', 'isAvailable', 'user'],
      },
    },
    {
      // Resolution target per priority. Read by the slaDueAt compute seam;
      // a priority with no row falls back to the seam's built-in hours.
      model: 'SlaPolicy',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        priority: { values: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], unique: true },
        resolutionHours: 'int',
        description: 'text?',
      },
      api: {
        list: 'ADMIN|AGENT',
        detail: 'ADMIN|AGENT',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'priority', 'resolutionHours'],
        form: ['name', 'priority', 'resolutionHours', 'description'],
      },
    },
    {
      model: 'Ticket',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        description: 'text',
        category: { values: ['HARDWARE', 'SOFTWARE', 'NETWORK', 'ACCESS', 'EMAIL', 'OTHER'] },
        priority: { values: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
        // Stamped from the caller for an EMPLOYEE (scope owner); picked by
        // ADMIN/AGENT when raising a ticket on someone's behalf.
        requester: { relation: 'Requester', onDelete: 'Cascade' },
        // Set by ticketFlow's pickUp (the acting agent) or assign (chosen).
        assignee: { relation: 'SupportAgent', onDelete: 'SetNull' },
        // Computed from SlaPolicy — see computeTicketSlaDueAt.
        slaDueAt: 'datetime',
        pickedUpAt: 'datetime?',
        resolvedAt: 'datetime?',
        closedAt: 'datetime?',
        // Collected by the resolve transition's dialog (requireFields).
        resolution: 'text?',
      },
      api: {
        list: 'ADMIN|AGENT|EMPLOYEE',
        detail: 'ADMIN|AGENT|EMPLOYEE',
        create: 'ADMIN|AGENT|EMPLOYEE',
        update: 'ADMIN|AGENT',
        delete: 'ADMIN',
      },
      ui: {
        list: ['title', 'requester', 'category', 'priority', 'assignee', 'slaDueAt'],
        // `assignee` is deliberately NOT a form field: assignment belongs to
        // ticketFlow (pickUp / assign / release), which also stamps
        // pickedUpAt. Keeping it off the form also sidesteps the generated
        // form posting `assigneeId: ''` for an untouched optional link, which
        // the API would write verbatim (FK violation -> 500).
        form: ['title', 'description', 'category', 'priority', 'requester'],
        search: ['title', 'description', 'requester'],
      },
      computed: ['slaDueAt'],
      // `<field>Label` convention: the slaDueAt column renders through this
      // [owned] web seam (countdown / breached / met badge).
      seams: ['slaDueAtLabel'],
    },
  ],
  nav: {
    section: 'Helpdesk',
    items: [
      { label: 'Tickets', to: 'ticket', roles: ['ADMIN', 'AGENT', 'EMPLOYEE'] },
      { label: 'Agents', to: 'support-agent', roles: ['ADMIN', 'AGENT'] },
      { label: 'Requesters', to: 'requester', roles: ['ADMIN', 'AGENT'] },
      { label: 'SLA Policies', to: 'sla-policy', roles: ['ADMIN', 'AGENT'] },
    ],
  },
  seed: true,
};
