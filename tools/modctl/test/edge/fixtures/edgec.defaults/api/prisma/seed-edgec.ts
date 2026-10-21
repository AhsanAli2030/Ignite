import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/** [owned] edgec fixtures: two agents and two clients (each with a login), an
 *  agent login WITHOUT an Agent record, projects, tickets in several states
 *  owned by each agent, requests owned by each client, notices and feedback.
 *  All edge logins use the password `edge1234`. */
export async function seedEdgec(prisma: PrismaClient) {
  const password = await bcrypt.hash('edge1234', 10);
  const login = (email: string, firstName: string, role: 'AGENT' | 'CLIENT') =>
    prisma.user.upsert({ where: { email }, update: {}, create: { email, firstName, lastName: 'Edge', role, passwordHash: password } });
  const a1u = await login('agent1@edge.test', 'Agent One', 'AGENT');
  const a2u = await login('agent2@edge.test', 'Agent Two', 'AGENT');
  await login('agent3@edge.test', 'Agent Without Record', 'AGENT');
  const c1u = await login('client1@edge.test', 'Client One', 'CLIENT');
  const c2u = await login('client2@edge.test', 'Client Two', 'CLIENT');

  if ((await prisma.project.count()) > 0) {
    console.log('Seeded edgec (already present)');
    return;
  }
  const a1 = await prisma.agent.create({ data: { name: 'Agent One', userId: a1u.id } });
  const a2 = await prisma.agent.create({ data: { name: 'Agent Two', userId: a2u.id } });
  const c1 = await prisma.client.create({ data: { name: 'Client One', email: 'client1@edge.test', userId: c1u.id } });
  const c2 = await prisma.client.create({ data: { name: 'Client Two', email: 'client2@edge.test', userId: c2u.id } });
  const p1 = await prisma.project.create({ data: { name: 'Apollo', budgetCents: 500000 } });
  const p2 = await prisma.project.create({ data: { name: 'Borealis' } });

  const ticket = (title: string, agentId: string, projectId: string, state: string, extra: Record<string, unknown> = {}) =>
    prisma.ticket.create({ data: { title, priority: 'LOW', agentId, projectId, state: state as never, ...extra } });
  const t1 = await ticket('A1 new', a1.id, p1.id, 'NEW');
  await ticket('A1 assigned', a1.id, p1.id, 'ASSIGNED', { dueOn: new Date('2026-11-01T00:00:00.000Z') });
  await ticket('A1 in progress', a1.id, p2.id, 'IN_PROGRESS', { priority: 'HIGH', estimateHours: 5 });
  await ticket('A2 new', a2.id, p1.id, 'NEW');
  await ticket('A2 blocked', a2.id, p2.id, 'BLOCKED', { followUpAt: new Date('1970-01-01T10:00:00.000Z') });

  await prisma.request.create({ data: { subject: 'C1 request', clientId: c1.id, ticketId: t1.id } });
  await prisma.request.create({ data: { subject: 'C2 request', clientId: c2.id } });
  await prisma.notice.create({ data: { headline: 'Public notice', body: 'Hello world', internalNote: 'secret-internal', costCents: 999, authorId: a1.id } });
  await prisma.feedback.create({ data: { message: 'Seeded feedback', email: 'someone@example.com' } });
  console.log('Seeded edgec: 5 logins, 2 agents, 2 clients, 2 projects, 5 tickets, 2 requests, 1 notice, 1 feedback');
}
