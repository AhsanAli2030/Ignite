import type { PrismaClient } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Seeded product artwork.
 *
 * Written as SVG rather than shipped as binaries: the repo stays free of blobs,
 * the files are a few hundred bytes, and a catalog of flat gradients reads far
 * better than a grid of "No image" boxes. The key format matches `saveUpload`'s
 * (`<id>-<name>`), so these behave like any uploaded file — served through the
 * same guarded route, replaceable from the admin form, unlinked on delete.
 */
async function seedProductImage(slug: string, from: string, to: string, initial: string): Promise<string> {
  const key = `seed-${slug}.svg`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/>` +
    `</linearGradient></defs>` +
    `<rect width="400" height="400" fill="url(#g)"/>` +
    `<text x="50%" y="50%" dy="0.36em" text-anchor="middle" fill="rgba(255,255,255,0.9)" ` +
    `font-family="ui-sans-serif,system-ui,sans-serif" font-size="150" font-weight="600">${initial}</text>` +
    `</svg>`;
  const root = resolve(process.env.UPLOAD_DIR ?? './uploads');
  await mkdir(root, { recursive: true });
  await writeFile(join(root, key), svg, 'utf8');
  return key;
}

/**
 * [owned] Seed fixtures for the "amazonstore" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. A small but connected set:
 * catalog → inventory → customer → one PENDING order (workflow start state)
 * → one PENDING review, so the dashboard and both workflows are exercisable
 * immediately after seeding. Idempotent: skips when the category exists.
 */
export async function seedAmazonstore(prisma: PrismaClient) {
  if (await prisma.category.findFirst({ where: { slug: 'audio' } })) {
    await seedWave2(prisma);
    console.log('Seeded amazonstore (wave 1 already present)');
    return;
  }

  const category = await prisma.category.create({
    data: { name: 'Audio', slug: 'audio', displayOrder: 1, isActive: true },
  });
  const brand = await prisma.brand.create({
    data: { name: 'Acme Sound', slug: 'acme-sound', isActive: true },
  });
  const product = await prisma.product.create({
    data: {
      title: 'Acme Wireless Headphones',
      slug: 'acme-wireless-headphones',
      description: 'Over-ear, 40h battery.',
      status: 'ACTIVE',
      isFeatured: true,
      categoryId: category.id,
      brandId: brand.id,
      image: await seedProductImage('acme-wireless-headphones', '#6366f1', '#8b5cf6', 'A'),
    },
  });
  const variant = await prisma.productVariant.create({
    data: {
      sku: 'ACME-WH-BLK',
      variantName: 'Black',
      optionColor: 'Black',
      priceCents: 12999,
      stock: 40,
      isDefault: true,
      isActive: true,
      productId: product.id,
    },
  });
  const warehouse = await prisma.warehouse.create({
    data: { code: 'FRA1', name: 'Frankfurt 1', city: 'Frankfurt', country: 'DE', isActive: true },
  });
  await prisma.inventoryLevel.create({
    data: { quantityOnHand: 40, quantityReserved: 0, reorderPoint: 5, variantId: variant.id, warehouseId: warehouse.id },
  });

  const customer = await prisma.customer.create({
    data: {
      firstName: 'Nora',
      lastName: 'Klein',
      email: 'nora@example.com',
      joinedAt: new Date('2026-01-15'),
      isMember: true,
      status: 'ACTIVE',
    },
  });

  const order = await prisma.order.create({
    data: {
      orderNumber: 'SO-1001',
      placedAt: new Date('2026-07-30T10:00:00Z'),
      subtotalCents: 25998,
      shippingCents: 499,
      taxCents: 4940,
      totalCents: 31437,
      currency: 'USD',
      customerId: customer.id,
    },
  });
  await prisma.orderItem.create({
    data: {
      quantity: 2,
      unitPriceCents: 12999,
      lineTotalCents: 25998,
      status: 'PENDING',
      orderId: order.id,
      variantId: variant.id,
    },
  });

  await prisma.productReview.create({
    data: {
      rating: 5,
      title: 'Superb battery life',
      body: 'A full workweek on one charge.',
      isVerifiedPurchase: true,
      submittedAt: new Date('2026-07-29T18:00:00Z'),
      productId: product.id,
      customerId: customer.id,
    },
  });

  await seedWave2(prisma);
  console.log('Seeded amazonstore: 3 products, 2 orders, 2 reviews');
}

// Second wave — more catalog + a PENDING review/order so the dashboard's
// cards and "Needs action" table have real content. Separately guarded so it
// lands even on a database that already has wave 1.
async function seedWave2(prisma: PrismaClient) {
  if (await prisma.category.findFirst({ where: { slug: 'home' } })) return;
  const category = (await prisma.category.findFirst({ where: { slug: 'audio' } }))!;
  const brand = (await prisma.brand.findFirst({ where: { slug: 'acme-sound' } }))!;
  const warehouse = (await prisma.warehouse.findFirst({ where: { code: 'FRA1' } }))!;
  const customer = (await prisma.customer.findFirst({ where: { email: 'nora@example.com' } }))!;

  const mic = await prisma.product.create({
    data: {
      title: 'Acme Studio Mic',
      slug: 'acme-studio-mic',
      description: 'Cardioid USB-C microphone.',
      status: 'ACTIVE',
      isFeatured: false,
      categoryId: category.id,
      brandId: brand.id,
          image: await seedProductImage('acme-studio-mic', '#0ea5e9', '#06b6d4', 'M'),
    },
  });
  const micVariant = await prisma.productVariant.create({
    data: {
      sku: 'ACME-MIC-01',
      variantName: 'Standard',
      priceCents: 8999,
      stock: 25,
      isDefault: true,
      isActive: true,
      productId: mic.id,
    },
  });
  await prisma.inventoryLevel.create({
    data: { quantityOnHand: 25, quantityReserved: 0, reorderPoint: 5, variantId: micVariant.id, warehouseId: warehouse.id },
  });

  const home = await prisma.category.create({
    data: { name: 'Home', slug: 'home', displayOrder: 2, isActive: true },
  });
  const nimbus = await prisma.brand.create({
    data: { name: 'Nimbus Living', slug: 'nimbus-living', isActive: true },
  });
  const lamp = await prisma.product.create({
    data: {
      title: 'Nimbus Desk Lamp',
      slug: 'nimbus-desk-lamp',
      description: 'Warm-dim aluminium desk lamp.',
      status: 'DRAFT',
      isFeatured: false,
      categoryId: home.id,
      brandId: nimbus.id,
          image: await seedProductImage('nimbus-desk-lamp', '#f59e0b', '#ef4444', 'N'),
    },
  });
  await prisma.productVariant.create({
    data: {
      sku: 'NIM-LAMP-AL',
      variantName: 'Aluminium',
      priceCents: 3999,
      stock: 60,
      isDefault: true,
      isActive: true,
      productId: lamp.id,
    },
  });

  await prisma.productReview.create({
    data: {
      rating: 4,
      title: 'Great value for streaming',
      body: 'Clear voice pickup, minimal desk noise.',
      isVerifiedPurchase: true,
      submittedAt: new Date('2026-07-31T09:00:00Z'),
      productId: mic.id,
      customerId: customer.id,
    },
  });

  const order2 = await prisma.order.create({
    data: {
      orderNumber: 'SO-1002',
      placedAt: new Date('2026-07-31T08:30:00Z'),
      subtotalCents: 8999,
      shippingCents: 499,
      taxCents: 1710,
      totalCents: 11208,
      currency: 'USD',
      customerId: customer.id,
    },
  });
  await prisma.orderItem.create({
    data: {
      quantity: 1,
      unitPriceCents: 8999,
      lineTotalCents: 8999,
      status: 'PENDING',
      orderId: order2.id,
      variantId: micVariant.id,
    },
  });
}
