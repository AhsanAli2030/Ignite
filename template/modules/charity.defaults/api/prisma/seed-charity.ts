import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "charity" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Dates are relative to seed time, never hardcoded — the launch guard and the
 * public page both read today's clock, so a fixed calendar would drift.
 *
 * Data intent (every path reachable from the seeded data):
 *  - Clean Water for Kisumu   ACTIVE, ends +40d   → on /campaigns, partly funded,
 *                                                   one REFUNDED gift excluded from the total
 *  - Winter Coat Drive        ACTIVE, ends +15d   → on /campaigns, over goal ("Goal reached")
 *  - Bake Sale Weekend        ACTIVE, ended -1d   → hidden from /campaigns (past end date),
 *                                                   still on the staff Overview; close it
 *  - Library Rebuild Appeal   DRAFT,  ends +90d   → launch succeeds
 *  - Summer Camp Bursaries    DRAFT,  ended -3d   → launch rejected by guardLaunch
 *  - Tiny Goal Test           DRAFT,  goal $0.50  → launch rejected by the goalCents range rule
 *  - Spring Food Bank Appeal  CLOSED              → final total on the staff Overview only
 *  - Charity Marathon 2026    CANCELLED           → recording a gift against it is refused
 *
 * Receipt numbers follow computeDonationReceiptNumber's format
 * (`DN-<year>-<00001>`), so gifts recorded in the app continue the sequence.
 */
export async function seedCharity(prisma: PrismaClient) {
  // Idempotent: history rows and donations reference campaigns/donors, so
  // children go first.
  await prisma.donationFlowTransition.deleteMany();
  await prisma.campaignLifecycleTransition.deleteMany();
  await prisma.donation.deleteMany();
  await prisma.donor.deleteMany();
  await prisma.campaign.deleteMany();

  const [admin, staff] = await Promise.all([
    prisma.user.findUnique({ where: { email: 'admin@codecraft.dev' }, select: { id: true } }),
    prisma.user.findUnique({ where: { email: 'sam@codecraft.dev' }, select: { id: true } }),
  ]);
  const adminId = admin?.id ?? null;
  const staffId = staff?.id ?? adminId;
  const actorId = adminId ?? 'seed';

  /** UTC midnight N days from now — date fields are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60_000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  const at = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 24 * 60 * 60_000);

  const audit = { createdById: adminId, updatedById: adminId };

  // ── Campaigns ─────────────────────────────────────────────────────────────
  const water = await prisma.campaign.create({
    data: {
      title: 'Clean Water for Kisumu',
      summary: 'Drilling two boreholes and training local technicians to keep them running.',
      goalCents: 2_500_000,
      startsOn: day(-20),
      endsOn: day(40),
      state: 'ACTIVE',
      ...audit,
    },
  });
  const coats = await prisma.campaign.create({
    data: {
      title: 'Winter Coat Drive',
      summary: 'Warm coats for every child at the three shelters we partner with.',
      goalCents: 500_000,
      startsOn: day(-10),
      endsOn: day(15),
      state: 'ACTIVE',
      ...audit,
    },
  });
  const bakeSale = await prisma.campaign.create({
    data: {
      title: 'Bake Sale Weekend',
      summary: 'Two days of cakes on the high street — every penny to the hospice.',
      goalCents: 150_000,
      startsOn: day(-3),
      endsOn: day(-1),
      state: 'ACTIVE',
      ...audit,
    },
  });
  await prisma.campaign.create({
    data: {
      title: 'Library Rebuild Appeal',
      summary: 'Rebuilding the flood-damaged village library, shelves and all.',
      goalCents: 5_000_000,
      startsOn: day(7),
      endsOn: day(90),
      state: 'DRAFT',
      ...audit,
    },
  });
  await prisma.campaign.create({
    data: {
      title: 'Summer Camp Bursaries',
      summary: 'Never launched — its end date has already passed.',
      goalCents: 800_000,
      startsOn: day(-30),
      endsOn: day(-3),
      state: 'DRAFT',
      ...audit,
    },
  });
  await prisma.campaign.create({
    data: {
      title: 'Tiny Goal Test',
      summary: 'A draft whose goal is below the 1.00 minimum.',
      goalCents: 50,
      startsOn: day(1),
      endsOn: day(30),
      state: 'DRAFT',
      ...audit,
    },
  });
  const foodBank = await prisma.campaign.create({
    data: {
      title: 'Spring Food Bank Appeal',
      summary: 'Stocking the food bank through the spring.',
      goalCents: 1_000_000,
      startsOn: day(-60),
      endsOn: day(-5),
      closedAt: at(-5),
      state: 'CLOSED',
      ...audit,
    },
  });
  const marathon = await prisma.campaign.create({
    data: {
      title: 'Charity Marathon 2026',
      summary: 'Called off — the route permit was withdrawn.',
      goalCents: 2_000_000,
      startsOn: day(-15),
      endsOn: day(20),
      state: 'CANCELLED',
      ...audit,
    },
  });

  await prisma.campaignLifecycleTransition.createMany({
    data: [
      { campaignId: water.id, from: 'DRAFT', to: 'ACTIVE', action: 'launch', actorId },
      { campaignId: coats.id, from: 'DRAFT', to: 'ACTIVE', action: 'launch', actorId },
      { campaignId: bakeSale.id, from: 'DRAFT', to: 'ACTIVE', action: 'launch', actorId },
      { campaignId: foodBank.id, from: 'DRAFT', to: 'ACTIVE', action: 'launch', actorId },
      { campaignId: foodBank.id, from: 'ACTIVE', to: 'CLOSED', action: 'close', actorId },
      { campaignId: marathon.id, from: 'DRAFT', to: 'ACTIVE', action: 'launch', actorId },
      {
        campaignId: marathon.id,
        from: 'ACTIVE',
        to: 'CANCELLED',
        action: 'cancel',
        actorId,
        note: 'The council withdrew the route permit.',
      },
    ],
  });

  // ── Donors ────────────────────────────────────────────────────────────────
  const donor = (name: string, email: string | null, phone: string | null, contactConsent: boolean) =>
    prisma.donor.create({ data: { name, email, phone, contactConsent, ...audit } });
  const amara = await donor('Amara Okafor', 'amara.okafor@example.org', '+44 7700 900101', true);
  const ben = await donor('Ben Hartley', 'ben.hartley@example.org', null, false);
  const chen = await donor('Chen Wei', 'chen.wei@example.org', '+44 7700 900103', true);
  const dolores = await donor('Dolores Ruiz', null, '+44 7700 900104', false);
  const rotary = await donor('Eastside Rotary Club', 'treasurer@eastside-rotary.example.org', null, true);
  const farah = await donor('Farah Siddiqui', 'farah.s@example.org', null, true);

  // ── Donations ─────────────────────────────────────────────────────────────
  const year = new Date().getUTCFullYear();
  let seq = 0;
  const receipt = () => `DN-${year}-${String(++seq).padStart(5, '0')}`;

  type Method = 'CASH' | 'CHEQUE' | 'CARD' | 'BANK_TRANSFER' | 'ONLINE';
  const gift = (
    campaignId: string,
    donorId: string | null,
    amountCents: number,
    daysAgo: number,
    method: Method,
    recordedBy: string | null,
    extra: { reference?: string; notes?: string; state?: 'RECEIVED' | 'REFUNDED' | 'VOIDED'; refundedAt?: Date } = {},
  ) =>
    prisma.donation.create({
      data: {
        receiptNumber: receipt(),
        campaignId,
        donorId,
        amountCents,
        receivedOn: day(-daysAgo),
        method,
        reference: extra.reference ?? null,
        notes: extra.notes ?? null,
        state: extra.state ?? 'RECEIVED',
        refundedAt: extra.refundedAt ?? null,
        createdById: recordedBy,
        updatedById: recordedBy,
      },
    });

  // Clean Water — 7,350.00 counted; the 500.00 refund is not.
  await gift(water.id, amara.id, 250_000, 18, 'BANK_TRANSFER', adminId, { reference: 'BACS-55120' });
  await gift(water.id, rotary.id, 400_000, 12, 'CHEQUE', staffId, { reference: 'CHQ 004512' });
  await gift(water.id, null, 35_000, 9, 'CASH', staffId, { notes: 'Collection tins, Saturday market.' });
  await gift(water.id, chen.id, 50_000, 4, 'CARD', staffId);
  const refunded = await gift(water.id, ben.id, 50_000, 6, 'ONLINE', staffId, {
    state: 'REFUNDED',
    refundedAt: at(-2),
    reference: 'PAY-77193',
  });

  // Winter Coats — 5,425.00 against a 5,000.00 goal.
  await gift(coats.id, farah.id, 125_000, 8, 'ONLINE', staffId, { reference: 'PAY-77210' });
  await gift(coats.id, rotary.id, 300_000, 7, 'BANK_TRANSFER', adminId, { reference: 'BACS-55188' });
  await gift(coats.id, dolores.id, 17_500, 3, 'CASH', staffId);
  await gift(coats.id, amara.id, 100_000, 1, 'CARD', staffId);
  const voided = await gift(coats.id, ben.id, 20_000, 2, 'CHEQUE', staffId, {
    state: 'VOIDED',
    reference: 'CHQ 000981',
  });

  // Bake Sale — finished yesterday, still ACTIVE until someone closes it.
  await gift(bakeSale.id, null, 86_450, 2, 'CASH', staffId, { notes: 'Saturday takings.' });
  await gift(bakeSale.id, null, 71_200, 1, 'CASH', staffId, { notes: 'Sunday takings.' });

  // Spring Food Bank — closed; its final total shows on the staff Overview.
  await gift(foodBank.id, chen.id, 200_000, 50, 'BANK_TRANSFER', adminId, { reference: 'BACS-54011' });
  await gift(foodBank.id, rotary.id, 500_000, 40, 'CHEQUE', adminId, { reference: 'CHQ 004377' });
  await gift(foodBank.id, farah.id, 75_000, 20, 'ONLINE', staffId, { reference: 'PAY-76002' });

  await prisma.donationFlowTransition.createMany({
    data: [
      {
        donationId: refunded.id,
        from: 'RECEIVED',
        to: 'REFUNDED',
        action: 'refund',
        actorId,
        note: 'Donor gave twice by mistake — second payment returned.',
      },
      {
        donationId: voided.id,
        from: 'RECEIVED',
        to: 'VOIDED',
        action: 'voidEntry',
        actorId,
        note: 'Cheque bounced.',
      },
    ],
  });
}
