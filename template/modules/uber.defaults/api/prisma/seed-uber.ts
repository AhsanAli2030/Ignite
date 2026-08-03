import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "uber" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Timestamps are relative to seed time, not hardcoded dates — a dispatch
 * board whose "live" trips were requested last March reads as broken. The
 * completed/cancelled trips sit hours or days back so the history looks like
 * history.
 *
 * Data intent (every guard is reachable from the seeded board):
 *  - REQUESTED with an ACTIVE driver     → accept succeeds
 *  - REQUESTED with a SUSPENDED driver   → guardAccept rejects (ConflictException)
 *  - REQUESTED with no driver            → guardAccept rejects (assign first)
 *  - ACCEPTED                            → start stamps startedAt
 *  - IN_PROGRESS, actualFareCents null   → guardComplete rejects
 *  - IN_PROGRESS, actualFareCents set    → complete stamps + bumps totalTrips
 *
 * Each driver's seeded `totalTrips` equals their COMPLETED trips below, so
 * the counter reconciles before anyone touches the board; effectComplete
 * takes it from there.
 */
export async function seedUber(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create()
  // rather than upsert — clear the module's own tables, children first.
  await prisma.tripLifecycleTransition.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.promotion.deleteMany();

  const MINUTE = 60_000;
  const now = Date.now();
  const at = (minutesFromNow: number) => new Date(now + minutesFromNow * MINUTE);
  const days = (daysFromNow: number) => at(daysFromNow * 24 * 60);

  // ponytail: averageRating is `int?` in the def, so ratings are whole stars
  // (1-5). Widen to hundredths + a formatter if a real 4.83 ever matters.
  // The hole is Tomás — an INACTIVE driver with no live trip, seeded so the
  // roster shows all three statuses.
  const [ana, danilo, marta, , yusuf] = await Promise.all([
    prisma.driver.create({
      data: {
        name: 'Ana Ferreira',
        email: 'ana.ferreira@uber.demo',
        phone: '+351 912 004 118',
        licenseNumber: 'PT-DL-884201',
        licenseExpiry: days(430),
        vehicleModel: 'Toyota Corolla Hybrid',
        vehicleYear: 2023,
        licensePlate: 'AA-42-QR',
        status: 'ACTIVE',
        averageRating: 5,
        totalTrips: 2,
        isVerified: true,
        backgroundCheckDate: days(-190),
      },
    }),
    prisma.driver.create({
      data: {
        name: 'Danilo Reyes',
        email: 'danilo.reyes@uber.demo',
        phone: '+351 913 771 640',
        licenseNumber: 'PT-DL-771903',
        licenseExpiry: days(212),
        vehicleModel: 'Renault Mégane E-Tech',
        vehicleYear: 2022,
        licensePlate: 'BQ-09-LM',
        status: 'ACTIVE',
        averageRating: 4,
        totalTrips: 1,
        isVerified: true,
        backgroundCheckDate: days(-320),
      },
    }),
    prisma.driver.create({
      data: {
        name: 'Marta Kovács',
        email: 'marta.kovacs@uber.demo',
        phone: '+351 916 220 875',
        licenseNumber: 'PT-DL-940552',
        licenseExpiry: days(690),
        vehicleModel: 'Škoda Octavia',
        vehicleYear: 2024,
        licensePlate: 'CX-77-TB',
        status: 'ACTIVE',
        // Onboarded this week: dispatchable, but the background check is still
        // outstanding — isVerified is an ops flag, not a dispatch gate.
        totalTrips: 0,
        isVerified: false,
      },
    }),
    prisma.driver.create({
      data: {
        name: 'Tomás Berg',
        email: 'tomas.berg@uber.demo',
        phone: '+351 911 508 332',
        licenseNumber: 'PT-DL-660147',
        licenseExpiry: days(-24), // lapsed — why they went INACTIVE
        vehicleModel: 'Nissan Leaf',
        vehicleYear: 2020,
        licensePlate: 'DD-15-VN',
        status: 'INACTIVE',
        averageRating: 4,
        totalTrips: 0,
        isVerified: true,
        backgroundCheckDate: days(-610),
      },
    }),
    prisma.driver.create({
      data: {
        name: 'Yusuf Demir',
        email: 'yusuf.demir@uber.demo',
        phone: '+351 914 663 209',
        licenseNumber: 'PT-DL-503388',
        licenseExpiry: days(95),
        vehicleModel: 'Hyundai Ioniq',
        vehicleYear: 2021,
        licensePlate: 'EF-31-KZ',
        status: 'SUSPENDED',
        averageRating: 2,
        totalTrips: 0,
        isVerified: true,
        backgroundCheckDate: days(-455),
      },
    }),
  ]);

  // Lisbon. Coordinates are strings in the def (they're display/handoff
  // values here, never arithmetic) — kept as authored decimal degrees.
  const trips = [
    // ── Live board ────────────────────────────────────────────────────────
    {
      pickupLocation: 'Rossio Station, Lisbon',
      pickupLatitude: '38.7143',
      pickupLongitude: '-9.1409',
      dropoffLocation: 'Parque das Nações',
      dropoffLatitude: '38.7633',
      dropoffLongitude: '-9.0950',
      estimatedFareCents: 1450,
      requestedAt: at(-4),
      driverId: marta.id,
      state: 'REQUESTED' as const,
    },
    {
      // guardAccept rejects: Yusuf is SUSPENDED.
      pickupLocation: 'Cais do Sodré',
      pickupLatitude: '38.7062',
      pickupLongitude: '-9.1450',
      dropoffLocation: 'Belém Tower',
      dropoffLatitude: '38.6916',
      dropoffLongitude: '-9.2159',
      estimatedFareCents: 1120,
      requestedAt: at(-7),
      driverId: yusuf.id,
      state: 'REQUESTED' as const,
    },
    {
      // guardAccept rejects: nobody assigned yet.
      pickupLocation: 'Praça do Comércio',
      pickupLatitude: '38.7075',
      pickupLongitude: '-9.1364',
      dropoffLocation: 'Humberto Delgado Airport, T1',
      dropoffLatitude: '38.7756',
      dropoffLongitude: '-9.1354',
      estimatedFareCents: 1890,
      requestedAt: at(-2),
      driverId: null,
      state: 'REQUESTED' as const,
    },
    {
      // start stamps startedAt.
      pickupLocation: 'Avenida da Liberdade 180',
      pickupLatitude: '38.7223',
      pickupLongitude: '-9.1449',
      dropoffLocation: 'Alcântara-Mar',
      dropoffLatitude: '38.7040',
      dropoffLongitude: '-9.1770',
      estimatedFareCents: 980,
      requestedAt: at(-11),
      driverId: danilo.id,
      state: 'ACCEPTED' as const,
    },
    {
      // guardComplete rejects until actualFareCents is recorded.
      pickupLocation: 'Marquês de Pombal',
      pickupLatitude: '38.7253',
      pickupLongitude: '-9.1500',
      dropoffLocation: 'Estádio da Luz',
      dropoffLatitude: '38.7527',
      dropoffLongitude: '-9.1848',
      estimatedFareCents: 1310,
      requestedAt: at(-28),
      startedAt: at(-22),
      driverId: ana.id,
      state: 'IN_PROGRESS' as const,
    },
    {
      // complete succeeds: the meter has a number.
      pickupLocation: 'Campo Pequeno',
      pickupLatitude: '38.7422',
      pickupLongitude: '-9.1447',
      dropoffLocation: 'Oeiras Parque',
      dropoffLatitude: '38.6930',
      dropoffLongitude: '-9.3090',
      estimatedFareCents: 2240,
      actualFareCents: 2415,
      requestedAt: at(-46),
      startedAt: at(-39),
      driverId: marta.id,
      state: 'IN_PROGRESS' as const,
    },

    // ── History ───────────────────────────────────────────────────────────
    {
      pickupLocation: 'Chiado',
      pickupLatitude: '38.7108',
      pickupLongitude: '-9.1423',
      dropoffLocation: 'Restelo',
      dropoffLatitude: '38.7015',
      dropoffLongitude: '-9.2093',
      estimatedFareCents: 1290,
      actualFareCents: 1250,
      requestedAt: days(-1),
      startedAt: at(-24 * 60 + 6),
      completedAt: at(-24 * 60 + 27),
      passengerRating: 5,
      passengerNotes: 'Smooth ride, helped with the luggage.',
      driverId: ana.id,
      state: 'COMPLETED' as const,
    },
    {
      pickupLocation: 'Saldanha',
      pickupLatitude: '38.7333',
      pickupLongitude: '-9.1450',
      dropoffLocation: 'Príncipe Real',
      dropoffLatitude: '38.7168',
      dropoffLongitude: '-9.1489',
      estimatedFareCents: 760,
      actualFareCents: 810,
      requestedAt: days(-2),
      startedAt: at(-48 * 60 + 4),
      completedAt: at(-48 * 60 + 18),
      passengerRating: 5,
      driverId: ana.id,
      state: 'COMPLETED' as const,
    },
    {
      pickupLocation: 'Areeiro',
      pickupLatitude: '38.7423',
      pickupLongitude: '-9.1340',
      dropoffLocation: 'Sete Rios',
      dropoffLatitude: '38.7420',
      dropoffLongitude: '-9.1690',
      estimatedFareCents: 890,
      actualFareCents: 875,
      requestedAt: days(-3),
      startedAt: at(-72 * 60 + 9),
      completedAt: at(-72 * 60 + 25),
      passengerRating: 4,
      passengerNotes: 'Took the long way round the roadworks.',
      driverId: danilo.id,
      state: 'COMPLETED' as const,
    },
    {
      pickupLocation: 'Alameda',
      pickupLatitude: '38.7370',
      pickupLongitude: '-9.1330',
      dropoffLocation: 'Baixa-Chiado',
      dropoffLatitude: '38.7107',
      dropoffLongitude: '-9.1394',
      estimatedFareCents: 830,
      requestedAt: days(-1),
      driverId: danilo.id,
      state: 'CANCELLED' as const,
    },
  ];

  await Promise.all(trips.map((data) => prisma.trip.create({ data })));

  await Promise.all([
    prisma.promotion.create({
      data: {
        code: 'WELCOME25',
        description: '25% off your first three rides. New riders only.',
        discountPercentage: 25,
        maxUses: 1000,
        usedCount: 214,
        validFrom: days(-120),
        validUntil: days(150),
        isActive: true,
      },
    }),
    prisma.promotion.create({
      data: {
        code: 'RUSHHOUR10',
        description: '10% off weekday rides between 07:00 and 09:30.',
        discountPercentage: 10,
        usedCount: 1893,
        validFrom: days(-60),
        validUntil: days(30),
        isActive: true,
      },
    }),
    prisma.promotion.create({
      data: {
        code: 'SUMMER15',
        description: 'Summer campaign — 15% off airport runs. Expired.',
        discountPercentage: 15,
        maxUses: 5000,
        usedCount: 4102,
        validFrom: days(-210),
        validUntil: days(-34),
        isActive: false,
      },
    }),
  ]);

  console.log(`Seeded uber: 5 drivers, ${trips.length} trips, 3 promotions`);
}
