import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/**
 * [owned] A small IT service desk: two support agents and three employees
 * with their own logins, the four SLA policies, and a dozen tickets spread
 * over every state — including an URGENT ticket already past its SLA, one due
 * within the hour, and resolved tickets that met and missed their deadline —
 * so the Service Desk queue, the SLA badges and "My Tickets" all have
 * something to show. Times are relative to the seed run, so the demo never
 * goes stale.
 *
 * Logins: agent@codecraft.dev / agent123 (AGENT), priya.agent@codecraft.dev /
 * agent123 (AGENT), employee@codecraft.dev / employee123 (EMPLOYEE),
 * sofia@codecraft.dev and ben@codecraft.dev / employee123 (EMPLOYEE).
 *
 * Idempotent: logins, SLA policies, agents and requesters are upserted; the
 * tickets are only written into an empty helpdesk. Everything is written
 * sequentially (no Promise.all) — parallel inserts have deadlocked seeds on
 * MySQL before.
 */
export async function seedHelpdesk(prisma: PrismaClient) {
  const agentPassword = await bcrypt.hash('agent123', 10);
  const employeePassword = await bcrypt.hash('employee123', 10);

  const login = (email: string, firstName: string, lastName: string, role: 'AGENT' | 'EMPLOYEE') =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        firstName,
        lastName,
        role,
        passwordHash: role === 'AGENT' ? agentPassword : employeePassword,
      },
    });

  const alexUser = await login('agent@codecraft.dev', 'Alex', 'Rivera', 'AGENT');
  const priyaUser = await login('priya.agent@codecraft.dev', 'Priya', 'Nair', 'AGENT');
  const jordanUser = await login('employee@codecraft.dev', 'Jordan', 'Lee', 'EMPLOYEE');
  const sofiaUser = await login('sofia@codecraft.dev', 'Sofia', 'Martins', 'EMPLOYEE');
  const benUser = await login('ben@codecraft.dev', 'Ben', 'Okafor', 'EMPLOYEE');

  // Resolution targets per priority — read by computeTicketSlaDueAt.
  const policies = [
    { name: 'P1 — Urgent', priority: 'URGENT', resolutionHours: 4, description: 'Work stopped for a person or a team. Picked up immediately.' },
    { name: 'P2 — High', priority: 'HIGH', resolutionHours: 8, description: 'Work badly impaired, no workaround. Same business day.' },
    { name: 'P3 — Medium', priority: 'MEDIUM', resolutionHours: 24, description: 'Impaired, but a workaround exists.' },
    { name: 'P4 — Low', priority: 'LOW', resolutionHours: 72, description: 'Requests and minor annoyances.' },
  ] as const;
  const hoursFor: Record<string, number> = {};
  for (const p of policies) {
    const row = await prisma.slaPolicy.upsert({ where: { priority: p.priority }, update: {}, create: { ...p } });
    hoursFor[row.priority] = row.resolutionHours;
  }

  const agent = (
    user: { id: string; email: string; firstName: string; lastName: string },
    team: 'SERVICE_DESK' | 'DESKTOP' | 'NETWORK' | 'APPLICATIONS' | 'ACCESS',
  ) =>
    prisma.supportAgent.upsert({
      where: { email: user.email },
      update: {},
      create: { name: `${user.firstName} ${user.lastName}`, email: user.email, team, userId: user.id },
    });
  const alex = await agent(alexUser, 'SERVICE_DESK');
  const priya = await agent(priyaUser, 'ACCESS');

  const requester = (
    user: { id: string; email: string; firstName: string; lastName: string },
    department: 'ENGINEERING' | 'FINANCE' | 'HR' | 'OPERATIONS' | 'SALES' | 'MARKETING' | 'OTHER',
    location: string,
  ) =>
    prisma.requester.upsert({
      where: { email: user.email },
      update: {},
      create: {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        department,
        location,
        userId: user.id,
      },
    });
  const jordan = await requester(jordanUser, 'ENGINEERING', 'HQ — 4th floor');
  const sofia = await requester(sofiaUser, 'FINANCE', 'HQ — 3rd floor');
  const ben = await requester(benUser, 'SALES', 'Remote');

  if ((await prisma.ticket.count()) > 0) {
    console.log('Seeded helpdesk (already present)');
    return;
  }

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000);

  type State = 'NEW' | 'IN_PROGRESS' | 'WAITING_ON_REQUESTER' | 'RESOLVED' | 'CLOSED' | 'CANCELLED';
  type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  type Category = 'HARDWARE' | 'SOFTWARE' | 'NETWORK' | 'ACCESS' | 'EMAIL' | 'OTHER';

  const people = {
    jordan: { requesterId: jordan.id, userId: jordanUser.id },
    sofia: { requesterId: sofia.id, userId: sofiaUser.id },
    ben: { requesterId: ben.id, userId: benUser.id },
  };
  const agents = {
    alex: { id: alex.id, userId: alexUser.id },
    priya: { id: priya.id, userId: priyaUser.id },
  };

  const tickets: {
    title: string;
    description: string;
    category: Category;
    priority: Priority;
    by: keyof typeof people;
    state: State;
    /** Hours ago the ticket was raised. */
    raised: number;
    assignee?: keyof typeof agents;
    picked?: number;
    waitingNote?: string;
    resolved?: number;
    resolution?: string;
    closed?: number;
    cancelNote?: string;
  }[] = [
    {
      title: "Laptop won't boot after last night's update",
      description: 'Stuck on the manufacturer logo since the overnight update. I cannot work at all.',
      category: 'HARDWARE', priority: 'URGENT', by: 'jordan', state: 'NEW', raised: 5,
    },
    {
      title: 'CRM login error for the whole sales team',
      description: '"Invalid tenant" on sign-in since 9am. Customer calls are piling up.',
      category: 'SOFTWARE', priority: 'URGENT', by: 'ben', state: 'NEW', raised: 0.5,
    },
    {
      title: 'Excel crashes when opening the quarterly model',
      description: 'Any workbook over ~50MB closes Excel without an error message.',
      category: 'SOFTWARE', priority: 'HIGH', by: 'sofia', state: 'NEW', raised: 1,
    },
    {
      title: 'Printer on the 3rd floor keeps jamming',
      description: 'Tray 2 jams every few pages. Tray 1 still works.',
      category: 'HARDWARE', priority: 'LOW', by: 'sofia', state: 'NEW', raised: 2,
    },
    {
      title: 'Shared finance drive says permission denied',
      description: 'I lost access to \\\\fs01\\finance this morning — month-end close is today.',
      category: 'ACCESS', priority: 'URGENT', by: 'sofia', state: 'IN_PROGRESS', raised: 3,
      assignee: 'priya', picked: 2.5,
    },
    {
      title: 'VPN drops every 10 minutes',
      description: 'Happens on home Wi-Fi and on tethering, so probably not my router.',
      category: 'NETWORK', priority: 'HIGH', by: 'jordan', state: 'IN_PROGRESS', raised: 6,
      assignee: 'alex', picked: 5,
    },
    {
      title: 'Wi-Fi very slow in meeting room B',
      description: 'Video calls freeze in room B only. Other rooms are fine.',
      category: 'NETWORK', priority: 'MEDIUM', by: 'ben', state: 'IN_PROGRESS', raised: 30,
      assignee: 'alex', picked: 26,
    },
    {
      title: 'Need access to the finance dashboard',
      description: 'Starting on the budgeting project next week and need read access.',
      category: 'ACCESS', priority: 'MEDIUM', by: 'jordan', state: 'WAITING_ON_REQUESTER', raised: 20,
      assignee: 'priya', picked: 18,
      waitingNote: 'Which dashboard workspace, and who is your approving manager?',
    },
    {
      title: 'Outlook keeps asking for my password',
      description: 'Prompts every few minutes on the desktop app; webmail is fine.',
      category: 'EMAIL', priority: 'MEDIUM', by: 'jordan', state: 'RESOLVED', raised: 30,
      assignee: 'alex', picked: 28, resolved: 10,
      resolution: 'Cleared the cached credentials and re-registered MFA. Please confirm it has stopped.',
    },
    {
      title: 'Phone not syncing email',
      description: 'New phone shows the inbox from yesterday and nothing since.',
      category: 'EMAIL', priority: 'HIGH', by: 'ben', state: 'RESOLVED', raised: 12,
      assignee: 'alex', picked: 9, resolved: 2,
      resolution: 'Removed and re-added the work profile; mail sync is back.',
    },
    {
      title: 'Request: second monitor',
      description: 'A second 27" monitor for spreadsheet work, if there is stock.',
      category: 'HARDWARE', priority: 'LOW', by: 'sofia', state: 'CLOSED', raised: 120,
      assignee: 'priya', picked: 110, resolved: 80, closed: 70,
      resolution: 'Monitor delivered to desk 3.14 and connected.',
    },
    {
      title: 'Install the Zoom Outlook plugin',
      description: 'Would like the plugin to add meeting links from Outlook.',
      category: 'SOFTWARE', priority: 'LOW', by: 'ben', state: 'CANCELLED', raised: 50, closed: 48,
      cancelNote: 'Found it in the self-service software centre — installed it myself.',
    },
  ];

  let written = 0;
  for (const t of tickets) {
    const raisedAt = hoursAgo(t.raised);
    const who = people[t.by];
    const assigned = t.assignee ? agents[t.assignee] : undefined;
    const created = await prisma.ticket.create({
      data: {
        title: t.title,
        description: t.description,
        category: t.category,
        priority: t.priority,
        requesterId: who.requesterId,
        assigneeId: assigned?.id ?? null,
        slaDueAt: new Date(raisedAt.getTime() + (hoursFor[t.priority] ?? 24) * 3_600_000),
        pickedUpAt: t.picked === undefined ? null : hoursAgo(t.picked),
        resolvedAt: t.resolved === undefined ? null : hoursAgo(t.resolved),
        closedAt: t.closed === undefined ? null : hoursAgo(t.closed),
        resolution: t.resolution ?? null,
        state: t.state,
        createdById: who.userId,
        updatedById: who.userId,
        createdAt: raisedAt,
      },
    });

    // The transition history the ticket would have, so its history dialog
    // tells the story. Written in order, one at a time.
    const history: { from: State; to: State; action: string; actorId: string; at: number; note?: string }[] = [];
    if (assigned && t.picked !== undefined) {
      history.push({ from: 'NEW', to: 'IN_PROGRESS', action: 'pickUp', actorId: assigned.userId, at: t.picked });
    }
    if (assigned && t.waitingNote) {
      history.push({
        from: 'IN_PROGRESS', to: 'WAITING_ON_REQUESTER', action: 'requestInfo', actorId: assigned.userId,
        at: Math.max(0, (t.picked ?? t.raised) - 1), note: t.waitingNote,
      });
    }
    if (assigned && t.resolved !== undefined) {
      history.push({ from: 'IN_PROGRESS', to: 'RESOLVED', action: 'resolve', actorId: assigned.userId, at: t.resolved });
    }
    if (t.state === 'CLOSED' && t.closed !== undefined) {
      history.push({ from: 'RESOLVED', to: 'CLOSED', action: 'close', actorId: who.userId, at: t.closed });
    }
    if (t.state === 'CANCELLED' && t.closed !== undefined) {
      history.push({ from: 'NEW', to: 'CANCELLED', action: 'cancel', actorId: who.userId, at: t.closed, note: t.cancelNote });
    }
    for (const h of history) {
      await prisma.ticketFlowTransition.create({
        data: {
          ticketId: created.id,
          from: h.from,
          to: h.to,
          action: h.action,
          actorId: h.actorId,
          note: h.note ?? null,
          createdAt: hoursAgo(h.at),
        },
      });
    }
    written++;
  }

  console.log(`Seeded helpdesk: ${policies.length} SLA policies, 2 agents, 3 requesters, ${written} tickets`);
}
