import type { PrismaClient } from '@prisma/client';

/** [owned] edgea fixtures: rows with every optional field NULL (edit-untouched
 *  checks), rows fully populated, unicode text, and 120 bulk rows. */
export async function seedEdgea(prisma: PrismaClient) {
  if ((await prisma.shelf.count()) > 0) {
    console.log('Seeded edgea (already present)');
    return;
  }
  const a = await prisma.shelf.create({ data: { name: 'Shelf A', aisle: '1' } });
  const b = await prisma.shelf.create({ data: { name: 'شیلف ب', aisle: null } });
  const k1 = await prisma.keeper.create({ data: { firstName: 'Ada', lastName: 'Lovelace' } });
  await prisma.keeper.create({ data: { firstName: 'Mononym', lastName: null } });

  await prisma.specimen.create({
    data: {
      title: 'Sparse specimen', code: 'SP-0001', summary: 'Only required fields set', count: 0, priceCents: 1999,
      isActive: true, bornOn: new Date('2024-03-10T00:00:00.000Z'), startsAt: new Date('2024-03-10T15:45:00.000Z'),
      opensAt: new Date('1970-01-01T09:30:00.000Z'), tier: 'BRONZE', shelfId: a.id, cover: 'seed-cover.png',
    },
  });
  await prisma.specimen.create({
    data: {
      title: 'Full specimen — مکمل', code: 'SP-0002', subtitle: 'Everything filled', motto: 'carpe diem', body: 'Long body text',
      summary: 'All fields', count: 42, countOpt: 7, countDef: 9, priceCents: 123456, discountCents: 250, feeCents: 0,
      isActive: false, isFeatured: true, isPublic: true, bornOn: new Date('2023-12-31T00:00:00.000Z'), expiresOn: new Date('2025-01-01T00:00:00.000Z'),
      startsAt: new Date('2023-12-31T23:30:00.000Z'), endsAt: new Date('2024-01-01T01:00:00.000Z'), opensAt: new Date('1970-01-01T08:00:00.000Z'),
      closesAt: new Date('1970-01-01T17:00:00.000Z'), tier: 'GOLD', mood: 'CALM', shelfId: b.id, keeperId: k1.id,
      cover: 'seed-cover.png', photo: 'seed-photo.png', manual: 'seed-manual.pdf',
    },
  });
  for (let i = 1; i <= 120; i++) await prisma.bulk.create({ data: { label: `Bulk ${String(i).padStart(3, '0')}`, n: i } });
  await prisma.stamp.create({ data: { label: 'seeded stamp' } });
  console.log('Seeded edgea: 2 shelves, 2 keepers, 2 specimens, 120 bulk rows, 1 stamp');
}
