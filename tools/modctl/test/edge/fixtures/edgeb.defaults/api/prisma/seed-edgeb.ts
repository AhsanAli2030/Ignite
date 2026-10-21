import type { PrismaClient } from '@prisma/client';

/** [owned] edgeb fixtures: a region/branch chain, suppliers with and without
 *  contacts, parts, a sensor-less gauge, and one order with two lines. */
export async function seedEdgeb(prisma: PrismaClient) {
  if ((await prisma.region.count()) > 0) {
    console.log('Seeded edgeb (already present)');
    return;
  }
  const north = await prisma.region.create({ data: { name: 'North' } });
  await prisma.region.create({ data: { name: 'جنوب' } });
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  const branch = await prisma.branch.create({ data: { name: 'Main', code: 'BR-1', regionId: north.id, managerId: admin?.id ?? null } });
  await prisma.branch.create({ data: { name: 'Outpost', code: 'BR-2', regionId: north.id } });
  const s1 = await prisma.supplier.create({ data: { code: 'SUP-1', rating: 5 } });
  await prisma.supplier.create({ data: { code: 'SUP-2' } });
  const c1 = await prisma.contact.create({ data: { firstName: 'Grace', lastName: 'Hopper', supplierId: s1.id } });
  await prisma.contact.create({ data: { firstName: 'Cher', lastName: null, supplierId: s1.id } });
  const p1 = await prisma.part.create({ data: { sku: 'P-100', unitPriceCents: 250, supplierId: s1.id, buyerId: c1.id } });
  const p2 = await prisma.part.create({ data: { sku: 'P-200', unitPriceCents: 1000, supplierId: s1.id } });
  const sensor = await prisma.sensor.create({ data: { serial: 1001 } });
  await prisma.gauge.create({ data: { reading: 42, sensorId: sensor.id } });
  await prisma.gauge.create({ data: { reading: 7 } });
  await prisma.purchaseOrder.create({
    data: {
      reference: 'PO-1', placedAt: new Date('2024-03-10T15:45:00.000Z'), totalCents: 1500, branchId: branch.id,
      lines: { create: [{ partId: p1.id, quantity: 2, unitPriceCents: 250 }, { partId: p2.id, quantity: 1, unitPriceCents: 1000, lineNote: 'rush' }] },
    },
  });
  console.log('Seeded edgeb: 2 regions, 2 branches, 2 suppliers, 2 contacts, 2 parts, 1 sensor, 2 gauges, 1 order');
}
