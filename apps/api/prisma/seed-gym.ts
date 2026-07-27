import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "gym" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedGym(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.booking.deleteMany();
  await prisma.gymClass.deleteMany();
  await prisma.member.deleteMany();
  await prisma.trainer.deleteMany();
  await prisma.membershipPlan.deleteMany();

  const [basic, standard, premium, elite] = await Promise.all([
    prisma.membershipPlan.create({
      data: {
        name: 'Off-Peak',
        description: 'Gym floor access weekdays 10am–4pm. Ideal for flexible schedules.',
        priceCents: 2900,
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
        name: 'All Access',
        description: 'Unrestricted gym floor access plus 4 group classes each month.',
        priceCents: 4900,
        durationDays: 30,
        tier: 'STANDARD',
        classCredits: 4,
        guestPasses: 1,
        ptSessions: 0,
        isActive: true,
      },
    }),
    prisma.membershipPlan.create({
      data: {
        name: 'All Access Plus',
        description: 'Unlimited classes, sauna and pool access, plus one PT session a month.',
        priceCents: 7900,
        durationDays: 30,
        tier: 'PREMIUM',
        classCredits: 20,
        guestPasses: 2,
        ptSessions: 1,
        isActive: true,
      },
    }),
    prisma.membershipPlan.create({
      data: {
        name: 'Elite Annual',
        description: 'Everything in Plus, billed yearly, with four PT sessions a month.',
        priceCents: 79900,
        durationDays: 365,
        tier: 'ELITE',
        classCredits: 999,
        guestPasses: 12,
        ptSessions: 4,
        isActive: true,
      },
    }),
  ]);

  const [nina, marcus, tomas, aisha] = await Promise.all([
    prisma.trainer.create({
      data: {
        firstName: 'Nina',
        lastName: 'Petrova',
        email: 'nina.petrova@gym.dev',
        phone: '+1-555-0301',
        specialty: 'Strength & Conditioning',
        certification: 'NSCA-CSCS, TRX Level 2',
        hireDate: new Date('2021-03-01'),
        status: 'ACTIVE',
        hourlyRateCents: 8500,
        bio: 'Former competitive powerlifter. Focuses on progressive overload and safe barbell technique.',
      },
    }),
    prisma.trainer.create({
      data: {
        firstName: 'Marcus',
        lastName: 'Bell',
        email: 'marcus.bell@gym.dev',
        phone: '+1-555-0302',
        specialty: 'HIIT & Metabolic',
        certification: 'ACE-CPT, Precision Nutrition L1',
        hireDate: new Date('2022-07-15'),
        status: 'ACTIVE',
        hourlyRateCents: 7000,
        bio: 'High-energy interval coach. Runs the busiest morning slots on the timetable.',
      },
    }),
    prisma.trainer.create({
      data: {
        firstName: 'Tomas',
        lastName: 'Ferreira',
        email: 'tomas.ferreira@gym.dev',
        phone: '+1-555-0303',
        specialty: 'Cycling & Endurance',
        certification: 'Spinning® Certified, USAC Level 3',
        hireDate: new Date('2020-01-20'),
        status: 'ON_LEAVE',
        hourlyRateCents: 6500,
        bio: 'Endurance background. On parental leave until September.',
      },
    }),
    prisma.trainer.create({
      data: {
        firstName: 'Aisha',
        lastName: 'Rahman',
        email: 'aisha.rahman@gym.dev',
        phone: '+1-555-0304',
        specialty: 'Yoga & Mobility',
        certification: 'RYT-500, FRC Mobility Specialist',
        hireDate: new Date('2023-02-06'),
        status: 'ACTIVE',
        hourlyRateCents: 7500,
        bio: 'Teaches vinyasa and restorative. Strong emphasis on joint range of motion.',
      },
    }),
  ]);

  const [dan, priya, leo, hannah, omar, grace] = await Promise.all([
    prisma.member.create({
      data: {
        firstName: 'Dan',
        lastName: 'Whitfield',
        email: 'dan.whitfield@example.com',
        phone: '+1-555-0401',
        joinDate: new Date('2024-01-08'),
        membershipStart: new Date('2026-07-01'),
        membershipEnd: new Date('2026-07-31'),
        status: 'ACTIVE',
        emergencyContact: 'Ruth Whitfield',
        emergencyPhone: '+1-555-1401',
        planId: premium.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Priya',
        lastName: 'Raman',
        email: 'priya.raman@example.com',
        phone: '+1-555-0402',
        joinDate: new Date('2023-05-19'),
        membershipStart: new Date('2026-01-01'),
        membershipEnd: new Date('2026-12-31'),
        status: 'ACTIVE',
        emergencyContact: 'Vikram Raman',
        emergencyPhone: '+1-555-1402',
        notes: 'Training for a half marathon in October — prefers early sessions.',
        planId: elite.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Leo',
        lastName: 'Kowalski',
        email: 'leo.kowalski@example.com',
        phone: '+1-555-0403',
        joinDate: new Date('2025-11-02'),
        membershipStart: new Date('2026-07-01'),
        membershipEnd: new Date('2026-07-31'),
        status: 'ACTIVE',
        emergencyContact: 'Ana Kowalski',
        emergencyPhone: '+1-555-1403',
        planId: standard.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Hannah',
        lastName: 'Oyelaran',
        email: 'hannah.oyelaran@example.com',
        phone: '+1-555-0404',
        joinDate: new Date('2024-09-30'),
        membershipStart: new Date('2026-06-01'),
        membershipEnd: new Date('2026-08-31'),
        status: 'FROZEN',
        emergencyContact: 'Femi Oyelaran',
        emergencyPhone: '+1-555-1404',
        notes: 'Membership frozen for a shoulder injury. Cleared to return in August.',
        planId: standard.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Omar',
        lastName: 'Haddad',
        email: 'omar.haddad@example.com',
        phone: '+1-555-0405',
        joinDate: new Date('2022-02-14'),
        membershipStart: new Date('2026-05-01'),
        membershipEnd: new Date('2026-05-31'),
        status: 'EXPIRED',
        emergencyContact: 'Layla Haddad',
        emergencyPhone: '+1-555-1405',
        notes: 'Lapsed in June — flagged for a win-back call.',
        planId: basic.id,
      },
    }),
    prisma.member.create({
      data: {
        firstName: 'Grace',
        lastName: 'Lindqvist',
        email: 'grace.lindqvist@example.com',
        phone: '+1-555-0406',
        joinDate: new Date('2026-06-12'),
        membershipStart: new Date('2026-07-01'),
        membershipEnd: new Date('2026-07-31'),
        status: 'ACTIVE',
        emergencyContact: 'Erik Lindqvist',
        emergencyPhone: '+1-555-1406',
        planId: premium.id,
      },
    }),
  ]);

  const [sunriseHiit, powerHour, vinyasa, sprintIntervals, restorative, boxing] = await Promise.all([
    prisma.gymClass.create({
      data: {
        name: 'Sunrise HIIT',
        description: '45 minutes of intervals to start the day. Scalable for all levels.',
        category: 'HIIT',
        startsAt: new Date('2026-07-28T06:30:00Z'),
        durationMinutes: 45,
        capacity: 24,
        room: 'Studio 1',
        status: 'SCHEDULED',
        trainerId: marcus.id,
      },
    }),
    prisma.gymClass.create({
      data: {
        name: 'Power Hour',
        description: 'Barbell strength work — squat, bench, deadlift with coached technique.',
        category: 'STRENGTH',
        startsAt: new Date('2026-07-28T18:00:00Z'),
        durationMinutes: 60,
        capacity: 12,
        room: 'Platform Area',
        status: 'SCHEDULED',
        trainerId: nina.id,
      },
    }),
    prisma.gymClass.create({
      data: {
        name: 'Vinyasa Flow',
        description: 'Breath-led flow with a mobility focus. Mats provided.',
        category: 'YOGA',
        startsAt: new Date('2026-07-27T09:00:00Z'),
        durationMinutes: 60,
        capacity: 20,
        room: 'Studio 2',
        status: 'COMPLETED',
        trainerId: aisha.id,
      },
    }),
    prisma.gymClass.create({
      data: {
        name: 'Sprint Intervals',
        description: 'Threshold and VO2 max work on the bikes.',
        category: 'SPIN',
        startsAt: new Date('2026-07-29T07:00:00Z'),
        durationMinutes: 45,
        capacity: 18,
        room: 'Cycle Studio',
        status: 'CANCELLED',
        trainerId: tomas.id,
      },
    }),
    prisma.gymClass.create({
      data: {
        name: 'Restorative Evening',
        description: 'Slow, supported holds. Bolsters and blocks used throughout.',
        category: 'PILATES',
        startsAt: new Date('2026-07-27T19:30:00Z'),
        durationMinutes: 50,
        capacity: 16,
        room: 'Studio 2',
        status: 'COMPLETED',
        trainerId: aisha.id,
      },
    }),
    prisma.gymClass.create({
      data: {
        name: 'Boxing Fundamentals',
        description: 'Stance, footwork and combinations on the pads. Wraps required.',
        category: 'BOXING',
        startsAt: new Date('2026-07-27T17:00:00Z'),
        durationMinutes: 60,
        capacity: 14,
        room: 'Studio 1',
        status: 'IN_PROGRESS',
        trainerId: marcus.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T20:14:00Z'), status: 'BOOKED', memberId: dan.id, gymClassId: sunriseHiit.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T21:02:00Z'), status: 'BOOKED', memberId: grace.id, gymClassId: sunriseHiit.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-25T08:45:00Z'), status: 'BOOKED', memberId: priya.id, gymClassId: powerHour.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-25T09:30:00Z'), status: 'BOOKED', memberId: leo.id, gymClassId: powerHour.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T07:10:00Z'), status: 'ATTENDED', memberId: priya.id, gymClassId: vinyasa.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T07:22:00Z'), status: 'ATTENDED', memberId: grace.id, gymClassId: vinyasa.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T11:05:00Z'), status: 'NO_SHOW', memberId: leo.id, gymClassId: vinyasa.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-24T16:40:00Z'), status: 'CANCELLED', memberId: dan.id, gymClassId: sprintIntervals.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-26T14:00:00Z'), status: 'ATTENDED', memberId: hannah.id, gymClassId: restorative.id },
    }),
    prisma.booking.create({
      data: { bookedAt: new Date('2026-07-27T09:15:00Z'), status: 'BOOKED', memberId: omar.id, gymClassId: boxing.id },
    }),
  ]);

  console.log('Seeded gym: 4 plans, 4 trainers, 6 members, 6 classes, 10 bookings');
}
