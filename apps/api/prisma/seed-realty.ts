import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "realty" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedRealty(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.offer.deleteMany();
  await prisma.viewing.deleteMany();
  await prisma.property.deleteMany();
  await prisma.client.deleteMany();
  await prisma.agent.deleteMany();

  const [rosa, dmitri, keiko, andre] = await Promise.all([
    prisma.agent.create({
      data: {
        firstName: 'Rosa',
        lastName: 'Delgado',
        email: 'rosa.delgado@realty.dev',
        phone: '+1-555-0501',
        licenseNumber: 'RE-CA-118204',
        agency: 'Harbourline Residential',
        specialty: 'Waterfront & luxury',
        hireDate: new Date('2016-04-11'),
        status: 'ACTIVE',
        commissionBps: 300,
        bio: 'Twelve years on the coastal market. Closes most of the firm’s waterfront volume.',
      },
    }),
    prisma.agent.create({
      data: {
        firstName: 'Dmitri',
        lastName: 'Volkov',
        email: 'dmitri.volkov@realty.dev',
        phone: '+1-555-0502',
        licenseNumber: 'RE-CA-224871',
        agency: 'Harbourline Residential',
        specialty: 'First-time buyers',
        hireDate: new Date('2020-09-01'),
        status: 'ACTIVE',
        commissionBps: 250,
        bio: 'Patient with new buyers. Runs the Saturday open-house rotation.',
      },
    }),
    prisma.agent.create({
      data: {
        firstName: 'Keiko',
        lastName: 'Watanabe',
        email: 'keiko.watanabe@realty.dev',
        phone: '+1-555-0503',
        licenseNumber: 'RE-CA-309556',
        agency: 'Meridian Commercial',
        specialty: 'Commercial & mixed-use',
        hireDate: new Date('2018-01-22'),
        status: 'ACTIVE',
        commissionBps: 400,
        bio: 'Handles retail and mixed-use leasing. Background in urban planning.',
      },
    }),
    prisma.agent.create({
      data: {
        firstName: 'André',
        lastName: 'Boucher',
        email: 'andre.boucher@realty.dev',
        phone: '+1-555-0504',
        licenseNumber: 'RE-CA-401337',
        agency: 'Harbourline Residential',
        specialty: 'Rentals',
        hireDate: new Date('2022-06-15'),
        status: 'ON_LEAVE',
        commissionBps: 200,
        bio: 'Manages the long-let portfolio. On sabbatical until November.',
      },
    }),
  ]);

  const [chen, okafor, lindgren, saito, mbeki] = await Promise.all([
    prisma.client.create({
      data: {
        firstName: 'Wei',
        lastName: 'Chen',
        email: 'wei.chen@example.com',
        phone: '+1-555-0601',
        clientType: 'BUYER',
        budgetMinCents: 65000000,
        budgetMaxCents: 85000000,
        preferredCity: 'Sausalito',
        registeredOn: new Date('2026-02-14'),
        status: 'ACTIVE',
        notes: 'Cash buyer, no chain. Wants water views and will wait for the right listing.',
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Ngozi',
        lastName: 'Okafor',
        email: 'ngozi.okafor@example.com',
        phone: '+1-555-0602',
        clientType: 'BOTH',
        budgetMinCents: 40000000,
        budgetMaxCents: 55000000,
        preferredCity: 'Oakland',
        registeredOn: new Date('2025-11-03'),
        status: 'ACTIVE',
        notes: 'Selling the Oakland townhouse to fund an upsize. Timing the two around each other.',
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Erik',
        lastName: 'Lindgren',
        email: 'erik.lindgren@example.com',
        phone: '+1-555-0603',
        clientType: 'SELLER',
        preferredCity: 'Berkeley',
        registeredOn: new Date('2026-05-20'),
        status: 'ACTIVE',
        notes: 'Relocating for work. Motivated, but will not go below appraisal.',
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Hana',
        lastName: 'Saito',
        email: 'hana.saito@example.com',
        phone: '+1-555-0604',
        clientType: 'TENANT',
        budgetMinCents: 250000,
        budgetMaxCents: 400000,
        preferredCity: 'San Francisco',
        registeredOn: new Date('2026-06-30'),
        status: 'ACTIVE',
        notes: 'Twelve-month let, needs to move before the end of August.',
      },
    }),
    prisma.client.create({
      data: {
        firstName: 'Thabo',
        lastName: 'Mbeki',
        email: 'thabo.mbeki@example.com',
        phone: '+1-555-0605',
        clientType: 'BUYER',
        budgetMinCents: 90000000,
        budgetMaxCents: 140000000,
        preferredCity: 'San Francisco',
        registeredOn: new Date('2025-08-08'),
        status: 'CLOSED',
        notes: 'Completed on the Mission St unit in March. Kept on file for the portfolio.',
      },
    }),
  ]);

  const [bayview, victorian, loft, townhouse, retail, plot] = await Promise.all([
    prisma.property.create({
      data: {
        title: 'Bayview Modern with Deep-Water Dock',
        description:
          'Four-bedroom contemporary on the water, floor-to-ceiling glass across the bay elevation, private dock with deep-water mooring.',
        addressLine: '41 Bridgeway Terrace',
        city: 'Sausalito',
        state: 'CA',
        postalCode: '94965',
        propertyType: 'HOUSE',
        listingType: 'SALE',
        status: 'UNDER_OFFER',
        priceCents: 78500000,
        bedrooms: 4,
        bathrooms: 3,
        areaSqft: 3180,
        yearBuilt: 2014,
        listedOn: new Date('2026-05-02'),
        hasGarage: true,
        hasGarden: true,
        agentId: rosa.id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Restored Queen Anne Victorian',
        description:
          'Period detail throughout — original mouldings, transom windows and a rebuilt turret. Sympathetically modernised kitchen and services.',
        addressLine: '1122 Ashbury Street',
        city: 'Berkeley',
        state: 'CA',
        postalCode: '94702',
        propertyType: 'HOUSE',
        listingType: 'SALE',
        status: 'ACTIVE',
        priceCents: 52500000,
        bedrooms: 5,
        bathrooms: 2,
        areaSqft: 2740,
        yearBuilt: 1897,
        listedOn: new Date('2026-06-18'),
        hasGarage: false,
        hasGarden: true,
        agentId: dmitri.id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'SoMa Warehouse Conversion Loft',
        description:
          'Double-height former printworks. Exposed brick and steel, twelve-foot windows, secure basement parking for one car.',
        addressLine: '870 Folsom Street, Unit 5B',
        city: 'San Francisco',
        state: 'CA',
        postalCode: '94107',
        propertyType: 'APARTMENT',
        listingType: 'RENT',
        status: 'ACTIVE',
        priceCents: 385000,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 1450,
        yearBuilt: 1921,
        listedOn: new Date('2026-07-05'),
        hasGarage: true,
        hasGarden: false,
        agentId: dmitri.id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Lake Merritt Townhouse',
        description: 'Three-storey townhouse a block from the lake. End-of-terrace with a west-facing courtyard.',
        addressLine: '308 Grand Avenue',
        city: 'Oakland',
        state: 'CA',
        postalCode: '94610',
        propertyType: 'TOWNHOUSE',
        listingType: 'SALE',
        status: 'ACTIVE',
        priceCents: 43900000,
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1960,
        yearBuilt: 2006,
        listedOn: new Date('2026-07-11'),
        hasGarage: true,
        hasGarden: true,
        agentId: rosa.id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Corner Retail Unit, Mission District',
        description:
          'Ground-floor A1 retail on a double corner with return frontage. Existing fit-out retained; heavy footfall from the transit stop.',
        addressLine: '2440 Mission Street',
        city: 'San Francisco',
        state: 'CA',
        postalCode: '94110',
        propertyType: 'COMMERCIAL',
        listingType: 'RENT',
        status: 'ACTIVE',
        priceCents: 1250000,
        bedrooms: 0,
        bathrooms: 1,
        areaSqft: 2200,
        yearBuilt: 1968,
        listedOn: new Date('2026-04-27'),
        hasGarage: false,
        hasGarden: false,
        agentId: keiko.id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Ridge Plot with Outline Consent',
        description:
          'Half-acre elevated plot with outline planning consent for a single dwelling. Services to the boundary.',
        addressLine: 'Parcel 7, Skyline Ridge Road',
        city: 'Woodside',
        state: 'CA',
        postalCode: '94062',
        propertyType: 'LAND',
        listingType: 'SALE',
        status: 'DRAFT',
        priceCents: 31000000,
        bedrooms: 0,
        bathrooms: 0,
        areaSqft: 21780,
        listedOn: new Date('2026-07-24'),
        hasGarage: false,
        hasGarden: false,
        agentId: keiko.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-24T15:00:00Z'),
        durationMinutes: 45,
        status: 'COMPLETED',
        feedback: 'Very strong interest. Asked about mooring rights and the survey — offer likely.',
        propertyId: bayview.id,
        clientId: chen.id,
        agentId: rosa.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-22T11:30:00Z'),
        durationMinutes: 30,
        status: 'COMPLETED',
        feedback: 'Liked the period detail but concerned about the lack of off-street parking.',
        propertyId: victorian.id,
        clientId: okafor.id,
        agentId: dmitri.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-26T17:00:00Z'),
        durationMinutes: 30,
        status: 'COMPLETED',
        feedback: 'Wants a second viewing with a partner before committing to the let.',
        propertyId: loft.id,
        clientId: saito.id,
        agentId: dmitri.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-29T13:00:00Z'),
        durationMinutes: 45,
        status: 'SCHEDULED',
        propertyId: townhouse.id,
        clientId: okafor.id,
        agentId: rosa.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-30T10:00:00Z'),
        durationMinutes: 60,
        status: 'SCHEDULED',
        propertyId: retail.id,
        clientId: chen.id,
        agentId: keiko.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-21T09:00:00Z'),
        durationMinutes: 30,
        status: 'NO_SHOW',
        feedback: 'Client did not attend and has not responded to follow-up.',
        propertyId: victorian.id,
        clientId: saito.id,
        agentId: dmitri.id,
      },
    }),
    prisma.viewing.create({
      data: {
        scheduledAt: new Date('2026-07-18T14:30:00Z'),
        durationMinutes: 45,
        status: 'CANCELLED',
        feedback: 'Cancelled by the vendor — access could not be arranged.',
        propertyId: townhouse.id,
        clientId: chen.id,
        agentId: rosa.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.offer.create({
      data: {
        amountCents: 76000000,
        offeredOn: new Date('2026-07-25'),
        expiresOn: new Date('2026-08-01'),
        status: 'ACCEPTED',
        financingApproved: true,
        notes: 'Accepted at £25k under asking. Cash, no chain, four-week completion.',
        propertyId: bayview.id,
        clientId: chen.id,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 48000000,
        offeredOn: new Date('2026-07-23'),
        expiresOn: new Date('2026-07-30'),
        status: 'REJECTED',
        financingApproved: false,
        notes: 'Rejected — well below the vendor’s appraisal floor.',
        propertyId: victorian.id,
        clientId: okafor.id,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 51000000,
        offeredOn: new Date('2026-07-26'),
        expiresOn: new Date('2026-08-09'),
        status: 'SUBMITTED',
        financingApproved: true,
        notes: 'Improved offer subject to survey. Mortgage in principle provided.',
        propertyId: victorian.id,
        clientId: okafor.id,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 42500000,
        offeredOn: new Date('2026-07-14'),
        status: 'WITHDRAWN',
        financingApproved: false,
        notes: 'Withdrawn after the client’s own sale fell through.',
        propertyId: townhouse.id,
        clientId: mbeki.id,
      },
    }),
    prisma.offer.create({
      data: {
        amountCents: 44500000,
        offeredOn: new Date('2026-06-02'),
        expiresOn: new Date('2026-06-16'),
        status: 'EXPIRED',
        financingApproved: true,
        notes: 'Lapsed without response while the vendor considered a competing bid.',
        propertyId: townhouse.id,
        clientId: chen.id,
      },
    }),
  ]);

  console.log('Seeded realty: 4 agents, 5 clients, 6 properties, 7 viewings, 5 offers');
}
