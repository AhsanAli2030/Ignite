import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "events" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Idempotent by title
 * (Event has no natural unique key). `startsOn` is `@db.Date` so it must be
 * a Date object, not a string.
 */
const events = [
  { title: 'Product Launch', location: 'San Francisco', startsOn: '2026-09-12', capacity: 120, published: true },
  { title: 'Design Workshop', location: 'Remote', startsOn: '2026-08-20', capacity: 8, published: true },
  { title: 'Team Offsite', location: 'Lake Tahoe', startsOn: '2026-10-03', capacity: 30, published: false },
  { title: 'Community Meetup', location: 'New York', startsOn: '2026-08-28', capacity: 0, published: true },
];

export async function seedEvents(prisma: PrismaClient) {
  for (const e of events) {
    const data = { ...e, startsOn: new Date(e.startsOn) };
    const existing = await prisma.event.findFirst({ where: { title: e.title } });
    if (existing) await prisma.event.update({ where: { id: existing.id }, data });
    else await prisma.event.create({ data });
  }
  console.log(`Seeded events: ${events.length} events`);
}
