import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "realty" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Data intent (every guard reachable from the seeded pipeline):
 *  - Two SUBMITTED offers sit on the Camden house, one with financing
 *    approved and one without → guardAccept rejects the unfunded one, and
 *    accepting the funded one gives effectAccept a real rival to close out
 *  - One SUBMITTED offer has an expiresOn three days past → expire succeeds;
 *    another has none at all → guardExpire rejects
 *  - An ACCEPTED offer already sits against an UNDER_OFFER property, which is
 *    the state effectAccept produces — so the "already has a winner" branch of
 *    guardAccept is reachable without moving anything first
 */
export async function seedRealty(prisma: PrismaClient) {
  // Idempotent: history → offers/viewings → properties → people.
  await prisma.offerFlowTransition.deleteMany();
  await prisma.offer.deleteMany();
  await prisma.viewing.deleteMany();
  await prisma.property.deleteMany();
  await prisma.client.deleteMany();
  await prisma.agent.deleteMany();

  const MINUTE = 60_000;
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE);
  /** UTC midnight N days out — the `date` columns are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [rosa, dev] = await Promise.all([
    prisma.agent.create({
      data: {
        firstName: 'Rosa',
        lastName: 'Iglesias',
        email: 'r.iglesias@realty.demo',
        phone: '+44 20 7946 0455',
        licenseNumber: 'RICS-448120',
        agency: 'Northbank Residential',
        specialty: 'Period conversions',
        hireDate: day(-1800),
        status: 'ACTIVE',
        commissionBps: 250,
        bio: 'Twelve years on the Camden and Islington patch.',
      },
    }),
    prisma.agent.create({
      data: {
        firstName: 'Dev',
        lastName: 'Sharma',
        email: 'd.sharma@realty.demo',
        phone: null,
        licenseNumber: 'RICS-509887',
        agency: 'Northbank Residential',
        specialty: null,
        hireDate: day(-540),
        status: 'ACTIVE',
        commissionBps: 200,
        bio: null,
      },
    }),
  ]);

  const [harper, oyelaran, kaur] = await Promise.all([
    prisma.client.create({
      data: {
        firstName: 'Nina',
        lastName: 'Harper',
        email: 'nina.harper@example.com',
        phone: '+44 7700 900301',
        clientType: 'BUYER',
        budgetMinCents: 600_000_00,
        budgetMaxCents: 900_000_00,
        preferredCity: 'London',
        registeredOn: day(-90),
        status: 'ACTIVE',
        notes: 'Cash buyer, chain-free. Wants completion inside eight weeks.',
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Tunde',
        lastName: 'Oyelaran',
        email: 't.oyelaran@example.com',
        phone: null,
        clientType: 'BUYER',
        budgetMinCents: 500_000_00,
        budgetMaxCents: 800_000_00,
        preferredCity: 'London',
        registeredOn: day(-45),
        status: 'ACTIVE',
        notes: null,
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Simran',
        lastName: 'Kaur',
        email: 's.kaur@example.com',
        phone: '+44 7700 900303',
        clientType: 'SELLER',
        budgetMinCents: null,
        budgetMaxCents: null,
        preferredCity: 'London',
        registeredOn: day(-220),
        status: 'ACTIVE',
        notes: null,
      },
    }),
  ]);

  const camden = await prisma.property.create({
    data: {
      title: 'Four-bed Victorian terrace, Camden',
      description: 'Unmodernised period house with original features and a south-facing garden.',
      addressLine: '14 Rochester Road',
      city: 'London',
      state: 'Greater London',
      postalCode: 'NW1 9JH',
      propertyType: 'HOUSE',
      listingType: 'SALE',
      status: 'ACTIVE',
      priceCents: 1_250_000_00,
      bedrooms: 4,
      bathrooms: 2,
      areaSqft: 1840,
      yearBuilt: 1889,
      listedOn: day(-30),
      hasGarage: false,
      hasGarden: true,
      agentId: rosa.id,
    },
  });
  const shoreditch = await prisma.property.create({
    data: {
      title: 'Warehouse conversion, Shoreditch',
      description: null,
      addressLine: 'Unit 6, Bevenden Works',
      city: 'London',
      state: 'Greater London',
      postalCode: 'N1 6BX',
      propertyType: 'APARTMENT',
      listingType: 'SALE',
      // The state effectAccept produces — so the "already has a winner" branch
      // of guardAccept can be exercised without moving anything first.
      status: 'UNDER_OFFER',
      priceCents: 720_000_00,
      bedrooms: 2,
      bathrooms: 1,
      areaSqft: 980,
      yearBuilt: 1932,
      listedOn: day(-75),
      hasGarage: false,
      hasGarden: false,
      agentId: dev.id,
    },
  });
  const hackney = await prisma.property.create({
    data: {
      title: 'Two-bed garden flat, Hackney',
      description: null,
      addressLine: '3a Wilton Way',
      city: 'London',
      state: 'Greater London',
      postalCode: 'E8 1BG',
      propertyType: 'APARTMENT',
      listingType: 'SALE',
      status: 'ACTIVE',
      priceCents: 465_000_00,
      bedrooms: 2,
      bathrooms: 1,
      areaSqft: 760,
      yearBuilt: 1905,
      listedOn: day(-12),
      hasGarage: false,
      hasGarden: true,
      agentId: rosa.id,
    },
  });

  const offers = await Promise.all([
    // Funded → accept succeeds, and effectAccept has a rival to close out.
    prisma.offer.create({
      data: {
        amountCents: 1_180_000_00,
        offeredOn: day(-4),
        expiresOn: day(10),
        financingApproved: true,
        notes: 'Subject to survey.',
        propertyId: camden.id,
        clientId: harper.id,
        state: 'SUBMITTED' as const,
      },
    }),
    // Unfunded → guardAccept rejects; this is also the rival above.
    prisma.offer.create({
      data: {
        amountCents: 1_205_000_00,
        offeredOn: day(-2),
        expiresOn: null,
        financingApproved: false,
        notes: 'Mortgage in principle still outstanding.',
        propertyId: camden.id,
        clientId: oyelaran.id,
        state: 'SUBMITTED' as const,
      },
    }),
    // Lapsed three days ago → expire succeeds.
    prisma.offer.create({
      data: {
        amountCents: 440_000_00,
        offeredOn: day(-25),
        expiresOn: day(-4),
        financingApproved: true,
        notes: null,
        propertyId: hackney.id,
        clientId: oyelaran.id,
        state: 'SUBMITTED' as const,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 705_000_00,
        offeredOn: day(-20),
        expiresOn: day(4),
        financingApproved: true,
        notes: null,
        propertyId: shoreditch.id,
        clientId: harper.id,
        state: 'ACCEPTED' as const,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 668_000_00,
        offeredOn: day(-22),
        expiresOn: null,
        financingApproved: false,
        notes: null,
        propertyId: shoreditch.id,
        clientId: oyelaran.id,
        state: 'REJECTED' as const,
      },
    }),
  ]);

  await prisma.viewing.createMany({
    data: [
      {
        scheduledAt: at(3 * 60),
        durationMinutes: 30,
        status: 'SCHEDULED',
        feedback: null,
        propertyId: camden.id,
        clientId: oyelaran.id,
        agentId: rosa.id,
      },
      {
        scheduledAt: at(2 * 24 * 60),
        durationMinutes: 45,
        status: 'SCHEDULED',
        feedback: null,
        propertyId: hackney.id,
        clientId: harper.id,
        agentId: rosa.id,
      },
      {
        scheduledAt: at(-6 * 24 * 60),
        durationMinutes: 30,
        status: 'COMPLETED',
        feedback: 'Liked the space, put off by the works needed to the roof.',
        propertyId: camden.id,
        clientId: harper.id,
        agentId: rosa.id,
      },
    ],
  });

  await prisma.offerFlowTransition.createMany({
    data: [
      { offerId: offers[3]!.id, from: 'SUBMITTED', to: 'ACCEPTED', action: 'accept', actorId: 'seed' },
      {
        offerId: offers[4]!.id,
        from: 'SUBMITTED',
        to: 'REJECTED',
        action: 'reject',
        actorId: 'seed',
        note: 'A competing offer on this property was accepted.',
      },
    ],
  });

  console.log(
    `Seeded realty: 2 agents, 3 clients, 3 properties, ${offers.length} offers, 3 viewings, 2 transition history rows`,
  );
}
