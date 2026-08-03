import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "events" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Dates are relative to seed time, never hardcoded. Both eventLifecycle date
 * guards read today's clock, so a fixed calendar would drift into "every
 * publish is rejected" within a week of seeding.
 *
 * Data intent (every guard reachable from the seeded programme):
 *  - DRAFT, +21d, capacity 250 → publish succeeds
 *  - DRAFT, -5d,  capacity 80  → guardPublish rejects (day already passed)
 *  - DRAFT, +9d,  capacity 0   → guardPublish rejects (no capacity)
 *  - PUBLISHED, +40d           → guardComplete rejects (not started); cancel works
 *  - PUBLISHED, -2d            → complete succeeds
 *  - CANCELLED / COMPLETED     → the two final states, for the stats tiles
 */
export async function seedEvents(prisma: PrismaClient) {
  // Idempotent: history rows reference events, so children go first.
  await prisma.eventLifecycleTransition.deleteMany();
  await prisma.event.deleteMany();

  /** UTC midnight N days from now — `startsOn` is `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60_000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const events = await Promise.all([
    prisma.event.create({
      data: {
        title: 'Autumn Product Showcase',
        location: 'Barbican Centre, London',
        startsOn: day(21),
        capacity: 250,
        state: 'DRAFT' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Retro Night: Ten Years of Shipping',
        location: 'The Old Vinyl Factory, Hayes',
        startsOn: day(-5),
        capacity: 80,
        state: 'DRAFT' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Founders Breakfast',
        location: 'Somerset House, London',
        startsOn: day(9),
        capacity: 0,
        state: 'DRAFT' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Winter Design Summit',
        location: 'Roundhouse, Camden',
        startsOn: day(40),
        capacity: 400,
        state: 'PUBLISHED' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Open Studio Afternoon',
        location: 'Hoxton Arches, London',
        startsOn: day(-2),
        capacity: 120,
        state: 'PUBLISHED' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Spring Careers Fair',
        location: 'Kings Place, London',
        startsOn: day(14),
        capacity: 300,
        state: 'CANCELLED' as const,
      },
    }),
    prisma.event.create({
      data: {
        title: 'Summer Hack Day',
        location: 'Second Home, Spitalfields',
        startsOn: day(-60),
        capacity: 150,
        state: 'COMPLETED' as const,
      },
    }),
  ]);

  // A little history on the two events that already moved, so the history
  // dialog and the diagram's edge traffic are not empty on a fresh install.
  const openStudio = events[4]!;
  const hackDay = events[6]!;
  await prisma.eventLifecycleTransition.createMany({
    data: [
      { eventId: openStudio.id, from: 'DRAFT', to: 'PUBLISHED', action: 'publish', actorId: 'seed' },
      { eventId: hackDay.id, from: 'DRAFT', to: 'PUBLISHED', action: 'publish', actorId: 'seed' },
      { eventId: hackDay.id, from: 'PUBLISHED', to: 'COMPLETED', action: 'complete', actorId: 'seed' },
    ],
  });

  console.log(`Seeded events: ${events.length} events, 3 transition history rows`);
}
