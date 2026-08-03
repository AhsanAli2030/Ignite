import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "gym" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Class times are relative to seed time, never hardcoded — every guard in both
 * workflows reads the wall clock, so a fixed timetable would settle into "one
 * permanent answer" within a day and the front-desk board would be untestable.
 *
 * Data intent (every guard reachable from the seeded timetable):
 *  - SCHEDULED in 10 min → begin succeeds (inside the 15-min window);
 *    its booking's cancel is REJECTED (inside the 2-hour cutoff)
 *  - SCHEDULED in 5 h    → guardBegin rejects (too early);
 *    its booking's cancel succeeds, attend/markNoShow reject
 *  - IN_PROGRESS, started 20 min ago → complete succeeds, and effectComplete
 *    has two still-BOOKED rows to sweep into NO_SHOW
 *  - COMPLETED / CANCELLED → the final states, for the stats tiles
 */
export async function seedGym(prisma: PrismaClient) {
  // Idempotent: history rows → bookings → classes → people → plans.
  await prisma.bookingFlowTransition.deleteMany();
  await prisma.classScheduleTransition.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.gymClass.deleteMany();
  await prisma.member.deleteMany();
  await prisma.trainer.deleteMany();
  await prisma.membershipPlan.deleteMany();

  const MINUTE = 60_000;
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE);
  /** UTC midnight N days out — the `date` columns are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [basic, standard, elite] = await Promise.all([
    prisma.membershipPlan.create({
      data: {
        name: 'Off-Peak',
        description: 'Weekday access before 4pm. No class credits.',
        priceCents: 2400,
        durationDays: 30,
        tier: 'BASIC',
        classCredits: 0,
        guestPasses: 0,
        ptSessions: 0,
        isActive: true,
      },
    }),
    prisma.membershipPlan.create({
      data: {
        name: 'Full Access',
        description: 'Anytime access with eight class credits a month.',
        priceCents: 4900,
        durationDays: 30,
        tier: 'STANDARD',
        classCredits: 8,
        guestPasses: 1,
        ptSessions: 0,
        isActive: true,
      },
    }),
    prisma.membershipPlan.create({
      data: {
        name: 'Elite',
        description: 'Unlimited classes, four PT sessions, four guest passes.',
        priceCents: 11900,
        durationDays: 30,
        tier: 'ELITE',
        classCredits: 40,
        guestPasses: 4,
        ptSessions: 4,
        isActive: true,
      },
    }),
  ]);

  const [nadia, marcus] = await Promise.all([
    prisma.trainer.create({
      data: {
        firstName: 'Nadia',
        lastName: 'Ferreira',
        email: 'n.ferreira@gym.demo',
        phone: '+44 20 7946 0311',
        specialty: 'Strength & conditioning',
        certification: 'NSCA-CSCS',
        hireDate: day(-900),
        status: 'ACTIVE',
        hourlyRateCents: 5500,
        bio: 'Former national-level weightlifter. Coaches the strength block.',
      },
    }),
    prisma.trainer.create({
      data: {
        firstName: 'Marcus',
        lastName: 'Bell',
        email: 'm.bell@gym.demo',
        phone: null,
        specialty: 'Cycling & endurance',
        certification: 'Spinning® Level 2',
        hireDate: day(-410),
        status: 'ACTIVE',
        hourlyRateCents: 4200,
        bio: null,
      },
    }),
  ]);

  const [ivy, joel, rae, femi] = await Promise.all([
    prisma.member.create({
      data: {
        firstName: 'Ivy',
        lastName: 'Chandra',
        email: 'ivy.chandra@example.com',
        phone: '+44 7700 900101',
        joinDate: day(-620),
        membershipStart: day(-20),
        membershipEnd: day(10),
        status: 'ACTIVE',
        emergencyContact: 'R. Chandra',
        emergencyPhone: '+44 7700 900102',
        notes: null,
        planId: elite.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Joel',
        lastName: 'Amankwah',
        email: 'joel.a@example.com',
        phone: null,
        joinDate: day(-140),
        membershipStart: day(-11),
        membershipEnd: day(19),
        status: 'ACTIVE',
        emergencyContact: null,
        emergencyPhone: null,
        notes: null,
        planId: standard.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Rae',
        lastName: 'Lindqvist',
        email: 'rae.l@example.com',
        phone: '+44 7700 900144',
        joinDate: day(-75),
        membershipStart: day(-45),
        membershipEnd: day(-15),
        status: 'EXPIRED',
        emergencyContact: null,
        emergencyPhone: null,
        notes: 'Lapsed after the winter block — worth a call.',
        planId: basic.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Femi',
        lastName: 'Adeyemi',
        email: 'femi.a@example.com',
        phone: null,
        joinDate: day(-300),
        membershipStart: day(-5),
        membershipEnd: day(25),
        status: 'FROZEN',
        emergencyContact: null,
        emergencyPhone: null,
        notes: 'Frozen for eight weeks — shoulder rehab.',
        planId: standard.id,
      },
    }),
  ]);

  const startingSoon = await prisma.gymClass.create({
    data: {
      name: 'Barbell Club',
      description: 'Squat, press, deadlift. Technique-led.',
      category: 'STRENGTH',
      startsAt: at(10),
      durationMinutes: 60,
      capacity: 12,
      room: 'Platform',
      trainerId: nadia.id,
      state: 'SCHEDULED' as const,
    },
  });
  const laterToday = await prisma.gymClass.create({
    data: {
      name: 'Threshold Ride',
      description: null,
      category: 'SPIN',
      startsAt: at(5 * 60),
      durationMinutes: 45,
      capacity: 20,
      room: 'Studio 2',
      trainerId: marcus.id,
      state: 'SCHEDULED' as const,
    },
  });
  const running = await prisma.gymClass.create({
    data: {
      name: 'Metcon 45',
      description: 'Mixed-modal conditioning.',
      category: 'HIIT',
      startsAt: at(-20),
      durationMinutes: 45,
      capacity: 16,
      room: 'Studio 1',
      trainerId: nadia.id,
      state: 'IN_PROGRESS' as const,
    },
  });
  const finished = await prisma.gymClass.create({
    data: {
      name: 'Sunrise Yoga',
      description: null,
      category: 'YOGA',
      startsAt: at(-3 * 24 * 60),
      durationMinutes: 50,
      capacity: 18,
      room: 'Studio 2',
      trainerId: marcus.id,
      state: 'COMPLETED' as const,
    },
  });
  const called = await prisma.gymClass.create({
    data: {
      name: 'Boxing Fundamentals',
      description: null,
      category: 'BOXING',
      startsAt: at(-24 * 60),
      durationMinutes: 60,
      capacity: 14,
      room: 'Studio 1',
      trainerId: nadia.id,
      state: 'CANCELLED' as const,
    },
  });

  const bookings = await Promise.all([
    // On the running class: two still BOOKED, so `complete` has real work for
    // effectComplete to sweep, and one already ATTENDED.
    prisma.booking.create({
      data: { memberId: ivy.id, gymClassId: running.id, bookedAt: at(-2 * 24 * 60), state: 'BOOKED' as const },
    }),
    prisma.booking.create({
      data: { memberId: joel.id, gymClassId: running.id, bookedAt: at(-2 * 24 * 60), state: 'BOOKED' as const },
    }),
    prisma.booking.create({
      data: { memberId: femi.id, gymClassId: running.id, bookedAt: at(-3 * 24 * 60), state: 'ATTENDED' as const },
    }),
    // Inside the 2-hour cutoff → guardCancel rejects this one.
    prisma.booking.create({
      data: { memberId: ivy.id, gymClassId: startingSoon.id, bookedAt: at(-24 * 60), state: 'BOOKED' as const },
    }),
    // Five hours out → cancel succeeds, attend/markNoShow both reject.
    prisma.booking.create({
      data: { memberId: joel.id, gymClassId: laterToday.id, bookedAt: at(-12 * 60), state: 'BOOKED' as const },
    }),
    prisma.booking.create({
      data: { memberId: femi.id, gymClassId: finished.id, bookedAt: at(-5 * 24 * 60), state: 'NO_SHOW' as const },
    }),
    prisma.booking.create({
      data: { memberId: rae.id, gymClassId: called.id, bookedAt: at(-4 * 24 * 60), state: 'CANCELLED' as const },
    }),
  ]);

  await prisma.classScheduleTransition.createMany({
    data: [
      { gymClassId: running.id, from: 'SCHEDULED', to: 'IN_PROGRESS', action: 'begin', actorId: 'seed' },
      { gymClassId: finished.id, from: 'SCHEDULED', to: 'IN_PROGRESS', action: 'begin', actorId: 'seed' },
      { gymClassId: finished.id, from: 'IN_PROGRESS', to: 'COMPLETED', action: 'complete', actorId: 'seed' },
      {
        gymClassId: called.id,
        from: 'SCHEDULED',
        to: 'CANCELLED',
        action: 'cancel',
        actorId: 'seed',
        note: 'Trainer off sick and no cover available.',
      },
    ],
  });
  await prisma.bookingFlowTransition.createMany({
    data: [
      { bookingId: bookings[2]!.id, from: 'BOOKED', to: 'ATTENDED', action: 'attend', actorId: 'seed' },
      {
        bookingId: bookings[5]!.id,
        from: 'BOOKED',
        to: 'NO_SHOW',
        action: 'markNoShow',
        actorId: 'seed',
        note: 'Auto-marked when "Sunrise Yoga" was completed.',
      },
      {
        bookingId: bookings[6]!.id,
        from: 'BOOKED',
        to: 'CANCELLED',
        action: 'cancel',
        actorId: 'seed',
        note: 'Class cancelled: Trainer off sick and no cover available.',
      },
    ],
  });

  console.log(
    `Seeded gym: 3 plans, 2 trainers, 4 members, 5 classes, ${bookings.length} bookings, 7 transition history rows`,
  );
}
