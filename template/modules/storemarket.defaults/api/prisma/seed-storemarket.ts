import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/**
 * [owned] Two competing vendors, each with their own listings and orders —
 * the fixture that makes per-role row ownership testable: neither may see
 * the other's rows.
 */
export async function seedStoremarket(prisma: PrismaClient) {
  if (await prisma.vendor.findFirst({ where: { slug: 'northwind' } })) {
    console.log('Seeded storemarket (already present)');
    return;
  }
  const password = await bcrypt.hash('vendor123', 10);

  const make = async (slug: string, name: string, email: string, state: 'APPLIED' | 'VERIFIED') => {
    const user = await prisma.user.create({
      data: { email, passwordHash: password, firstName: name.split(' ')[0], lastName: 'Seller', role: 'VENDOR' },
    });
    const vendor = await prisma.vendor.create({
      data: { name, slug, contactEmail: email, commissionBasisPoints: 1500, userId: user.id, state },
    });
    await prisma.listing.create({
      data: {
        title: `${name} flagship item`,
        sku: `${slug.toUpperCase()}-001`,
        priceCents: 4999,
        stock: 25,
        isActive: true,
        vendorId: vendor.id,
      },
    });
    await prisma.vendorOrder.create({
      data: {
        orderNumber: `${slug.toUpperCase()}-SO-1`,
        buyerName: 'Nora Klein',
        placedAt: new Date('2026-08-01T09:00:00Z'),
        totalCents: 4999,
        vendorId: vendor.id,
      },
    });
    return vendor;
  };

  await make('northwind', 'Northwind Supply', 'northwind@example.com', 'VERIFIED');
  await make('cedar', 'Cedar Works', 'cedar@example.com', 'APPLIED');
  console.log('Seeded storemarket: 2 vendors, each with 1 listing + 1 order');
}
