import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/**
 * [owned] Two suppliers competing on one buyer's request — the fixture that
 * makes supplier isolation testable: neither supplier may see the other's
 * quote, though both can see the open request they are bidding on.
 */
export async function seedStoreb2b(prisma: PrismaClient) {
  if (await prisma.buyer.findFirst({ where: { name: 'Halden Industrial' } })) {
    console.log('Seeded storeb2b (already present)');
    return;
  }
  const passwordHash = await bcrypt.hash('trade123', 10);
  const account = (email: string, first: string, role: 'BUYER' | 'SUPPLIER') =>
    prisma.user.create({ data: { email, passwordHash, firstName: first, lastName: 'Trade', role } });

  const buyerUser = await account('buyer@example.com', 'Halden', 'BUYER');
  const buyer = await prisma.buyer.create({
    data: { name: 'Halden Industrial', contactEmail: 'buyer@example.com', country: 'DE', userId: buyerUser.id },
  });

  const rfq = await prisma.rfq.create({
    data: {
      reference: 'RFQ-2026-001',
      title: 'Stainless fasteners, M8 x 40',
      specification: 'A4-70 stainless, DIN 933, mill certificate required.',
      quantity: 50_000,
      targetUnitPriceCents: 42,
      neededBy: new Date('2026-11-30'),
      buyerId: buyer.id,
      state: 'OPEN',
    },
  });

  let n = 0;
  for (const [name, email, country, price, lead] of [
    ['Kepler Fasteners', 'kepler@example.com', 'PL', 39, 21],
    ['Sundale Metals', 'sundale@example.com', 'IN', 35, 35],
  ] as const) {
    const user = await account(email, name.split(' ')[0], 'SUPPLIER');
    const supplier = await prisma.supplier.create({
      data: { name, contactEmail: email, country, leadTimeDays: lead, userId: user.id },
    });
    await prisma.quote.create({
      data: {
        reference: `QUO-2026-00${++n}`,
        minQuantity: 10_000,
        unitPriceCents: price,
        leadTimeDays: lead,
        validUntil: new Date('2026-10-31'),
        rfqId: rfq.id,
        supplierId: supplier.id,
      },
    });
  }

  console.log('Seeded storeb2b: 1 buyer, 1 OPEN request, 2 suppliers each with a draft quote');
}
