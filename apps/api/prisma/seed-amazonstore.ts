import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "amazonstore" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 *
 * Idempotent: every entity keys off a natural key (slug / sku / email / code /
 * orderNumber / trackingNumber) or an identifying relation pair; order items
 * are rebuilt per order each run. Order totals and line totals are computed
 * from the line data, never hand-typed, so they can't drift from the lines.
 * All dates are fixed literals — no Date.now() — so re-seeding is deterministic.
 */
export async function seedAmazonstore(prisma: PrismaClient) {
  // ── Categories ───────────────────────────────────────────────────────────
  const categoryData = [
    { name: 'Electronics', slug: 'electronics', description: 'Audio, computing, and everything with a plug.', displayOrder: 1, isActive: true },
    { name: 'Home & Kitchen', slug: 'home-kitchen', description: 'Cookware, storage, and small appliances.', displayOrder: 2, isActive: true },
    { name: 'Books', slug: 'books', description: 'Print and paper.', displayOrder: 3, isActive: true },
    { name: 'Apparel', slug: 'apparel', description: 'Clothing and accessories.', displayOrder: 4, isActive: true },
    { name: 'Outdoors', slug: 'outdoors', description: 'Camping, hiking, and garden.', displayOrder: 5, isActive: true },
    { name: 'Clearance', slug: 'clearance', description: 'Discontinued lines.', displayOrder: 99, isActive: false },
  ] as const;

  const categories: Record<string, string> = {};
  for (const c of categoryData) {
    const row = await prisma.category.upsert({ where: { slug: c.slug }, update: c as never, create: c as never });
    categories[c.slug] = row.id;
  }

  // ── Brands ───────────────────────────────────────────────────────────────
  const brandData = [
    { name: 'Acme Audio', slug: 'acme-audio', logoUrl: 'https://cdn.example.com/brands/acme-audio.svg', isActive: true },
    { name: 'Northwind Home', slug: 'northwind-home', logoUrl: 'https://cdn.example.com/brands/northwind.svg', isActive: true },
    { name: 'Lumen Press', slug: 'lumen-press', isActive: true },
    { name: 'Tidal Apparel', slug: 'tidal-apparel', logoUrl: 'https://cdn.example.com/brands/tidal.svg', isActive: true },
    { name: 'Sparrow Outdoors', slug: 'sparrow-outdoors', isActive: true },
    { name: 'Halcyon', slug: 'halcyon', isActive: false },
  ] as const;

  const brands: Record<string, string> = {};
  for (const b of brandData) {
    const row = await prisma.brand.upsert({ where: { slug: b.slug }, update: b as never, create: b as never });
    brands[b.slug] = row.id;
  }

  // ── Products ─────────────────────────────────────────────────────────────
  const productData = [
    { title: 'Acme Noise-Cancelling Headphones', slug: 'acme-nc-headphones', description: 'Over-ear ANC with 40-hour battery.', bulletPoints: '40h battery\nHybrid ANC\nUSB-C fast charge', status: 'ACTIVE', isFeatured: true, categorySlug: 'electronics', brandSlug: 'acme-audio' },
    { title: 'Acme Studio Monitor Pair', slug: 'acme-studio-monitors', description: 'Near-field monitors, 5-inch woofer.', status: 'ACTIVE', isFeatured: false, categorySlug: 'electronics', brandSlug: 'acme-audio' },
    { title: 'Acme Portable Speaker', slug: 'acme-portable-speaker', description: 'IPX7, 16-hour playtime.', status: 'ACTIVE', isFeatured: false, categorySlug: 'electronics', brandSlug: 'acme-audio' },
    { title: 'Northwind Cast Iron Skillet', slug: 'northwind-skillet', description: 'Pre-seasoned, 12-inch.', bulletPoints: 'Oven safe to 260°C\nPre-seasoned', status: 'ACTIVE', isFeatured: true, categorySlug: 'home-kitchen', brandSlug: 'northwind-home' },
    { title: 'Northwind Stockpot 8L', slug: 'northwind-stockpot', description: 'Tri-ply stainless, induction ready.', status: 'ACTIVE', isFeatured: false, categorySlug: 'home-kitchen', brandSlug: 'northwind-home' },
    { title: 'Northwind Knife Block Set', slug: 'northwind-knife-block', description: 'Six-piece German steel set.', status: 'DRAFT', isFeatured: false, categorySlug: 'home-kitchen', brandSlug: 'northwind-home' },
    { title: 'The Long Quiet — Hardcover', slug: 'the-long-quiet', description: 'Debut novel, 384 pages.', status: 'ACTIVE', isFeatured: false, categorySlug: 'books', brandSlug: 'lumen-press' },
    { title: 'Systems of Small Things', slug: 'systems-small-things', description: 'Essays on design, 240 pages.', status: 'ACTIVE', isFeatured: false, categorySlug: 'books', brandSlug: 'lumen-press' },
    { title: 'Tidal Merino Base Layer', slug: 'tidal-merino-base', description: '180gsm merino, flatlock seams.', status: 'ACTIVE', isFeatured: true, categorySlug: 'apparel', brandSlug: 'tidal-apparel' },
    { title: 'Tidal Rain Shell', slug: 'tidal-rain-shell', description: '2.5-layer waterproof shell.', status: 'ACTIVE', isFeatured: false, categorySlug: 'apparel', brandSlug: 'tidal-apparel' },
    { title: 'Sparrow 2-Person Tent', slug: 'sparrow-2p-tent', description: 'Three-season, 2.4kg packed.', status: 'ACTIVE', isFeatured: false, categorySlug: 'outdoors', brandSlug: 'sparrow-outdoors' },
    { title: 'Halcyon Desk Lamp (discontinued)', slug: 'halcyon-desk-lamp', description: 'Discontinued line — remaining stock only.', status: 'ARCHIVED', isFeatured: false, categorySlug: 'clearance', brandSlug: 'halcyon' },
  ] as const;

  const products: Record<string, string> = {};
  for (const p of productData) {
    const { categorySlug, brandSlug, ...rest } = p;
    const data = { ...rest, categoryId: categories[categorySlug], brandId: brands[brandSlug] };
    const row = await prisma.product.upsert({ where: { slug: p.slug }, update: data as never, create: data as never });
    products[p.slug] = row.id;
  }

  // ── Product variants ─────────────────────────────────────────────────────
  const variantData = [
    { sku: 'ACM-HP-BLK', variantName: 'Black', optionColor: 'Black', priceCents: 24900, compareAtPriceCents: 29900, weightGrams: 290, stock: 42, isDefault: true, isActive: true, productSlug: 'acme-nc-headphones' },
    { sku: 'ACM-HP-SLV', variantName: 'Silver', optionColor: 'Silver', priceCents: 24900, weightGrams: 290, stock: 7, isDefault: false, isActive: true, productSlug: 'acme-nc-headphones' },
    { sku: 'ACM-HP-NVY', variantName: 'Navy', optionColor: 'Navy', priceCents: 25900, weightGrams: 290, stock: 0, isDefault: false, isActive: true, productSlug: 'acme-nc-headphones' },
    { sku: 'ACM-SM-PAIR', variantName: 'Pair', priceCents: 59900, weightGrams: 8400, stock: 12, isDefault: true, isActive: true, productSlug: 'acme-studio-monitors' },
    { sku: 'ACM-PS-CHR', variantName: 'Charcoal', optionColor: 'Charcoal', priceCents: 8900, compareAtPriceCents: 11900, weightGrams: 560, stock: 88, isDefault: true, isActive: true, productSlug: 'acme-portable-speaker' },
    { sku: 'ACM-PS-SND', variantName: 'Sand', optionColor: 'Sand', priceCents: 8900, weightGrams: 560, stock: 3, isDefault: false, isActive: true, productSlug: 'acme-portable-speaker' },
    { sku: 'NW-SKIL-12', variantName: '12 inch', optionSize: '12"', priceCents: 5900, weightGrams: 3600, stock: 55, isDefault: true, isActive: true, productSlug: 'northwind-skillet' },
    { sku: 'NW-SKIL-10', variantName: '10 inch', optionSize: '10"', priceCents: 4900, weightGrams: 2700, stock: 9, isDefault: false, isActive: true, productSlug: 'northwind-skillet' },
    { sku: 'NW-POT-8L', variantName: '8 litre', optionSize: '8L', priceCents: 12900, weightGrams: 4100, stock: 23, isDefault: true, isActive: true, productSlug: 'northwind-stockpot' },
    { sku: 'NW-KNIFE-6', variantName: 'Six piece', priceCents: 18900, weightGrams: 3200, stock: 0, isDefault: true, isActive: false, productSlug: 'northwind-knife-block' },
    { sku: 'LP-TLQ-HC', variantName: 'Hardcover', priceCents: 2400, weightGrams: 620, stock: 140, isDefault: true, isActive: true, productSlug: 'the-long-quiet' },
    { sku: 'LP-TLQ-PB', variantName: 'Paperback', priceCents: 1400, compareAtPriceCents: 1800, weightGrams: 310, stock: 210, isDefault: false, isActive: true, productSlug: 'the-long-quiet' },
    { sku: 'LP-SST-PB', variantName: 'Paperback', priceCents: 1900, weightGrams: 340, stock: 64, isDefault: true, isActive: true, productSlug: 'systems-small-things' },
    { sku: 'TA-MBL-S', variantName: 'Small', optionSize: 'S', optionColor: 'Slate', priceCents: 7900, weightGrams: 180, stock: 18, isDefault: false, isActive: true, productSlug: 'tidal-merino-base' },
    { sku: 'TA-MBL-M', variantName: 'Medium', optionSize: 'M', optionColor: 'Slate', priceCents: 7900, weightGrams: 190, stock: 31, isDefault: true, isActive: true, productSlug: 'tidal-merino-base' },
    { sku: 'TA-MBL-L', variantName: 'Large', optionSize: 'L', optionColor: 'Slate', priceCents: 7900, weightGrams: 205, stock: 6, isDefault: false, isActive: true, productSlug: 'tidal-merino-base' },
    { sku: 'TA-MBL-XL', variantName: 'X-Large', optionSize: 'XL', optionColor: 'Slate', priceCents: 8400, weightGrams: 220, stock: 0, isDefault: false, isActive: true, productSlug: 'tidal-merino-base' },
    { sku: 'TA-SHELL-M', variantName: 'Medium', optionSize: 'M', optionColor: 'Moss', priceCents: 16900, compareAtPriceCents: 19900, weightGrams: 410, stock: 14, isDefault: true, isActive: true, productSlug: 'tidal-rain-shell' },
    { sku: 'TA-SHELL-L', variantName: 'Large', optionSize: 'L', optionColor: 'Moss', priceCents: 16900, weightGrams: 430, stock: 8, isDefault: false, isActive: true, productSlug: 'tidal-rain-shell' },
    { sku: 'SP-TENT-2P', variantName: 'Standard', priceCents: 27900, weightGrams: 2400, stock: 11, isDefault: true, isActive: true, productSlug: 'sparrow-2p-tent' },
    { sku: 'SP-TENT-2P-FS', variantName: 'With footprint', priceCents: 31900, weightGrams: 2750, stock: 4, isDefault: false, isActive: true, productSlug: 'sparrow-2p-tent' },
    { sku: 'HAL-LAMP-WHT', variantName: 'White', optionColor: 'White', priceCents: 3900, compareAtPriceCents: 8900, weightGrams: 1100, stock: 2, isDefault: true, isActive: false, productSlug: 'halcyon-desk-lamp' },
  ] as const;

  const variants: Record<string, string> = {};
  for (const v of variantData) {
    const { productSlug, ...rest } = v;
    const data = { ...rest, productId: products[productSlug] };
    const row = await prisma.productVariant.upsert({ where: { sku: v.sku }, update: data as never, create: data as never });
    variants[v.sku] = row.id;
  }

  // ── Warehouses ───────────────────────────────────────────────────────────
  const warehouseData = [
    { code: 'SFO-1', name: 'South San Francisco DC', city: 'South San Francisco', country: 'US', isActive: true },
    { code: 'CMH-2', name: 'Columbus Fulfilment', city: 'Columbus', country: 'US', isActive: true },
    { code: 'LHR-1', name: 'Heathrow Gateway', city: 'Hounslow', country: 'GB', isActive: false },
  ] as const;

  const warehouses: Record<string, string> = {};
  for (const w of warehouseData) {
    const row = await prisma.warehouse.upsert({ where: { code: w.code }, update: w as never, create: w as never });
    warehouses[w.code] = row.id;
  }

  // ── Inventory levels (no natural key — identified by variant+warehouse) ──
  const inventoryData = [
    { sku: 'ACM-HP-BLK', code: 'SFO-1', quantityOnHand: 30, quantityReserved: 4, reorderPoint: 15 },
    { sku: 'ACM-HP-BLK', code: 'CMH-2', quantityOnHand: 12, quantityReserved: 0, reorderPoint: 10 },
    { sku: 'ACM-HP-SLV', code: 'SFO-1', quantityOnHand: 7, quantityReserved: 2, reorderPoint: 15 },
    { sku: 'ACM-HP-NVY', code: 'SFO-1', quantityOnHand: 0, quantityReserved: 0, reorderPoint: 10 },
    { sku: 'ACM-SM-PAIR', code: 'CMH-2', quantityOnHand: 12, quantityReserved: 1, reorderPoint: 5 },
    { sku: 'ACM-PS-CHR', code: 'SFO-1', quantityOnHand: 60, quantityReserved: 6, reorderPoint: 20 },
    { sku: 'ACM-PS-CHR', code: 'CMH-2', quantityOnHand: 28, quantityReserved: 0, reorderPoint: 20 },
    { sku: 'ACM-PS-SND', code: 'SFO-1', quantityOnHand: 3, quantityReserved: 0, reorderPoint: 20 },
    { sku: 'NW-SKIL-12', code: 'CMH-2', quantityOnHand: 55, quantityReserved: 3, reorderPoint: 25 },
    { sku: 'NW-SKIL-10', code: 'CMH-2', quantityOnHand: 9, quantityReserved: 1, reorderPoint: 25 },
    { sku: 'NW-POT-8L', code: 'CMH-2', quantityOnHand: 23, quantityReserved: 2, reorderPoint: 10 },
    { sku: 'LP-TLQ-HC', code: 'SFO-1', quantityOnHand: 90, quantityReserved: 5, reorderPoint: 40 },
    { sku: 'LP-TLQ-HC', code: 'CMH-2', quantityOnHand: 50, quantityReserved: 0, reorderPoint: 40 },
    { sku: 'LP-TLQ-PB', code: 'SFO-1', quantityOnHand: 210, quantityReserved: 12, reorderPoint: 60 },
    { sku: 'LP-SST-PB', code: 'SFO-1', quantityOnHand: 64, quantityReserved: 0, reorderPoint: 30 },
    { sku: 'TA-MBL-M', code: 'SFO-1', quantityOnHand: 31, quantityReserved: 3, reorderPoint: 12 },
    { sku: 'TA-MBL-S', code: 'SFO-1', quantityOnHand: 18, quantityReserved: 0, reorderPoint: 12 },
    { sku: 'TA-MBL-L', code: 'SFO-1', quantityOnHand: 6, quantityReserved: 1, reorderPoint: 12 },
    { sku: 'TA-MBL-XL', code: 'SFO-1', quantityOnHand: 0, quantityReserved: 0, reorderPoint: 12 },
    { sku: 'TA-SHELL-M', code: 'CMH-2', quantityOnHand: 14, quantityReserved: 2, reorderPoint: 8 },
    { sku: 'TA-SHELL-L', code: 'CMH-2', quantityOnHand: 8, quantityReserved: 0, reorderPoint: 8 },
    { sku: 'SP-TENT-2P', code: 'CMH-2', quantityOnHand: 11, quantityReserved: 1, reorderPoint: 6 },
    { sku: 'SP-TENT-2P-FS', code: 'CMH-2', quantityOnHand: 4, quantityReserved: 0, reorderPoint: 6 },
    { sku: 'HAL-LAMP-WHT', code: 'LHR-1', quantityOnHand: 2, quantityReserved: 0, reorderPoint: 0 },
  ] as const;

  for (const i of inventoryData) {
    const { sku, code, ...rest } = i;
    const variantId = variants[sku];
    const warehouseId = warehouses[code];
    const existing = await prisma.inventoryLevel.findFirst({ where: { variantId, warehouseId } });
    const data = { ...rest, variantId, warehouseId };
    if (existing) await prisma.inventoryLevel.update({ where: { id: existing.id }, data: data as never });
    else await prisma.inventoryLevel.create({ data: data as never });
  }

  // ── Customers ────────────────────────────────────────────────────────────
  const customerData = [
    { firstName: 'Elena', lastName: 'Fischer', email: 'elena.fischer@example.com', phone: '+1 415 555 0201', joinedAt: new Date('2023-02-14'), isMember: true, status: 'ACTIVE' },
    { firstName: 'Rahul', lastName: 'Mehta', email: 'rahul.mehta@example.com', phone: '+1 415 555 0233', joinedAt: new Date('2022-11-03'), isMember: true, status: 'ACTIVE' },
    { firstName: 'Sofia', lastName: 'Marchetti', email: 'sofia.marchetti@example.com', joinedAt: new Date('2024-06-21'), isMember: false, status: 'ACTIVE' },
    { firstName: 'Ben', lastName: 'Adeyemi', email: 'ben.adeyemi@example.com', phone: '+1 415 555 0255', joinedAt: new Date('2021-08-09'), isMember: true, status: 'ACTIVE' },
    { firstName: 'Claire', lastName: 'Dubois', email: 'claire.dubois@example.com', joinedAt: new Date('2025-01-30'), isMember: false, status: 'ACTIVE' },
    { firstName: 'Jonas', lastName: 'Berg', email: 'jonas.berg@example.com', phone: '+44 20 7946 0102', joinedAt: new Date('2023-09-17'), isMember: false, status: 'SUSPENDED' },
    { firstName: 'Amara', lastName: 'Okonkwo', email: 'amara.okonkwo@example.com', joinedAt: new Date('2024-03-05'), isMember: true, status: 'ACTIVE' },
    { firstName: 'Peter', lastName: 'Lindqvist', email: 'peter.lindqvist@example.com', joinedAt: new Date('2020-05-22'), isMember: false, status: 'CLOSED' },
  ] as const;

  const customers: Record<string, string> = {};
  for (const c of customerData) {
    const row = await prisma.customer.upsert({ where: { email: c.email }, update: c as never, create: c as never });
    customers[c.email] = row.id;
  }

  // ── Addresses (no natural key — identified by customer + line1) ──────────
  const addressData = [
    { email: 'elena.fischer@example.com', label: 'HOME', recipient: 'Elena Fischer', line1: '412 Vermont St', city: 'San Francisco', region: 'CA', postcode: '94107', country: 'US', isDefault: true },
    { email: 'elena.fischer@example.com', label: 'WORK', recipient: 'Elena Fischer', line1: '1 Market St', line2: 'Suite 300', city: 'San Francisco', region: 'CA', postcode: '94105', country: 'US', isDefault: false },
    { email: 'rahul.mehta@example.com', label: 'HOME', recipient: 'Rahul Mehta', line1: '88 Cedar Ave', city: 'Oakland', region: 'CA', postcode: '94610', country: 'US', isDefault: true },
    { email: 'sofia.marchetti@example.com', label: 'HOME', recipient: 'Sofia Marchetti', line1: '19 Bellhaven St', city: 'Columbus', region: 'OH', postcode: '43201', country: 'US', isDefault: true },
    { email: 'ben.adeyemi@example.com', label: 'HOME', recipient: 'Ben Adeyemi', line1: '2200 Sunset Blvd', city: 'Los Angeles', region: 'CA', postcode: '90026', country: 'US', isDefault: true },
    { email: 'ben.adeyemi@example.com', label: 'OTHER', recipient: 'Ben Adeyemi (parcel locker)', line1: 'Locker 42, 900 Alameda St', city: 'Los Angeles', region: 'CA', postcode: '90012', country: 'US', isDefault: false },
    { email: 'claire.dubois@example.com', label: 'HOME', recipient: 'Claire Dubois', line1: '7 Rue de Rivoli', city: 'Paris', postcode: '75004', country: 'FR', isDefault: true },
    { email: 'jonas.berg@example.com', label: 'HOME', recipient: 'Jonas Berg', line1: '14 Wren Close', city: 'London', postcode: 'SW1A 1AA', country: 'GB', isDefault: true },
    { email: 'amara.okonkwo@example.com', label: 'WORK', recipient: 'Amara Okonkwo', line1: '500 Boylston St', line2: 'Floor 9', city: 'Boston', region: 'MA', postcode: '02116', country: 'US', isDefault: true },
    { email: 'peter.lindqvist@example.com', label: 'HOME', recipient: 'Peter Lindqvist', line1: 'Storgatan 3', city: 'Stockholm', postcode: '111 51', country: 'SE', isDefault: true },
  ] as const;

  for (const a of addressData) {
    const { email, ...rest } = a;
    const customerId = customers[email];
    const existing = await prisma.address.findFirst({ where: { customerId, line1: a.line1 } });
    const data = { ...rest, customerId };
    if (existing) await prisma.address.update({ where: { id: existing.id }, data: data as never });
    else await prisma.address.create({ data: data as never });
  }

  // ── Orders + items ───────────────────────────────────────────────────────
  // `lines` drive every money column: lineTotal = unitPrice × qty, subtotal =
  // sum of non-cancelled lines, total = subtotal + shipping + tax.
  const orderData = [
    {
      orderNumber: 'AS-100241', email: 'elena.fischer@example.com', placedAt: new Date('2026-07-24T16:20:00Z'),
      status: 'DELIVERED', shippingCents: 0, taxCents: 2242, currency: 'USD', notes: null,
      lines: [
        { sku: 'ACM-HP-BLK', quantity: 1, unitPriceCents: 24900, status: 'FULFILLED' },
        { sku: 'ACM-PS-CHR', quantity: 1, unitPriceCents: 8900, status: 'FULFILLED' },
      ],
    },
    {
      orderNumber: 'AS-100242', email: 'rahul.mehta@example.com', placedAt: new Date('2026-07-25T09:05:00Z'),
      status: 'SHIPPED', shippingCents: 799, taxCents: 1063, currency: 'USD', notes: 'Leave with the concierge.',
      lines: [
        { sku: 'NW-SKIL-12', quantity: 1, unitPriceCents: 5900, status: 'FULFILLED' },
        { sku: 'NW-POT-8L', quantity: 1, unitPriceCents: 12900, status: 'FULFILLED' },
      ],
    },
    {
      orderNumber: 'AS-100243', email: 'sofia.marchetti@example.com', placedAt: new Date('2026-07-26T11:40:00Z'),
      status: 'PACKING', shippingCents: 499, taxCents: 336, currency: 'USD', notes: null,
      lines: [
        { sku: 'LP-TLQ-HC', quantity: 1, unitPriceCents: 2400, status: 'PENDING' },
        { sku: 'LP-SST-PB', quantity: 1, unitPriceCents: 1900, status: 'PENDING' },
      ],
    },
    {
      orderNumber: 'AS-100244', email: 'ben.adeyemi@example.com', placedAt: new Date('2026-07-26T18:15:00Z'),
      status: 'PAID', shippingCents: 0, taxCents: 1533, currency: 'USD', notes: null,
      lines: [
        { sku: 'TA-SHELL-M', quantity: 1, unitPriceCents: 16900, status: 'PENDING' },
        { sku: 'TA-MBL-M', quantity: 2, unitPriceCents: 7900, status: 'PENDING' },
      ],
    },
    {
      orderNumber: 'AS-100245', email: 'amara.okonkwo@example.com', placedAt: new Date('2026-07-27T08:30:00Z'),
      status: 'PENDING', shippingCents: 1299, taxCents: 2790, currency: 'USD', notes: 'Gift — no invoice in the box.',
      lines: [
        { sku: 'SP-TENT-2P', quantity: 1, unitPriceCents: 27900, status: 'PENDING' },
      ],
    },
    {
      orderNumber: 'AS-100246', email: 'claire.dubois@example.com', placedAt: new Date('2026-07-22T14:02:00Z'),
      status: 'CANCELLED', shippingCents: 0, taxCents: 0, currency: 'EUR', notes: 'Cancelled by the customer before picking.',
      lines: [
        { sku: 'LP-TLQ-PB', quantity: 2, unitPriceCents: 1400, status: 'CANCELLED' },
      ],
    },
    {
      orderNumber: 'AS-100247', email: 'jonas.berg@example.com', placedAt: new Date('2026-07-19T10:11:00Z'),
      status: 'REFUNDED', shippingCents: 599, taxCents: 0, currency: 'GBP', notes: 'Returned — arrived damaged.',
      lines: [
        { sku: 'HAL-LAMP-WHT', quantity: 1, unitPriceCents: 3900, status: 'RETURNED' },
      ],
    },
    {
      orderNumber: 'AS-100248', email: 'elena.fischer@example.com', placedAt: new Date('2026-07-27T12:48:00Z'),
      status: 'PAID', shippingCents: 0, taxCents: 524, currency: 'USD', notes: null,
      lines: [
        { sku: 'ACM-PS-SND', quantity: 1, unitPriceCents: 8900, status: 'PENDING' },
        { sku: 'TA-MBL-S', quantity: 1, unitPriceCents: 7900, status: 'CANCELLED' },
      ],
    },
  ] as const;

  let orderItemCount = 0;
  for (const o of orderData) {
    const lines = o.lines.map((l) => ({
      variantId: variants[l.sku],
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      lineTotalCents: l.unitPriceCents * l.quantity,
      status: l.status,
    }));
    const subtotalCents = lines
      .filter((l) => l.status !== 'CANCELLED')
      .reduce((sum, l) => sum + l.lineTotalCents, 0);

    const data = {
      orderNumber: o.orderNumber,
      placedAt: o.placedAt,
      status: o.status,
      subtotalCents,
      shippingCents: o.shippingCents,
      taxCents: o.taxCents,
      totalCents: subtotalCents + o.shippingCents + o.taxCents,
      currency: o.currency,
      notes: o.notes,
      customerId: customers[o.email],
    };

    const order = await prisma.order.upsert({
      where: { orderNumber: o.orderNumber },
      update: data as never,
      create: data as never,
    });
    await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
    await prisma.orderItem.createMany({ data: lines.map((l) => ({ ...l, orderId: order.id })) as never });
    orderItemCount += lines.length;
  }

  // ── Reviews (no natural key — identified by product + customer) ──────────
  const reviewData = [
    { productSlug: 'acme-nc-headphones', email: 'elena.fischer@example.com', rating: 5, title: 'Worth every cent', body: 'The ANC is genuinely better than the pair I replaced, and the battery claim holds up.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 34, submittedAt: new Date('2026-07-25T19:02:00Z') },
    { productSlug: 'acme-nc-headphones', email: 'rahul.mehta@example.com', rating: 4, title: 'Great, but the case is bulky', body: 'Sound is excellent. The travel case takes up half my bag.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 12, submittedAt: new Date('2026-07-26T08:44:00Z') },
    { productSlug: 'acme-portable-speaker', email: 'elena.fischer@example.com', rating: 4, title: 'Punchy for the size', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 6, submittedAt: new Date('2026-07-26T20:15:00Z') },
    { productSlug: 'northwind-skillet', email: 'rahul.mehta@example.com', rating: 5, title: 'Seasoned beautifully', body: 'Second one I have bought. Heats evenly.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 21, submittedAt: new Date('2026-07-26T13:30:00Z') },
    { productSlug: 'northwind-skillet', email: 'sofia.marchetti@example.com', rating: 2, title: 'Arrived scratched', body: 'The pan works but the enamel was chipped out of the box.', isVerifiedPurchase: false, status: 'PENDING', helpfulVotes: 0, submittedAt: new Date('2026-07-27T07:12:00Z') },
    { productSlug: 'the-long-quiet', email: 'sofia.marchetti@example.com', rating: 5, title: 'Could not put it down', body: 'Read it in two sittings.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 48, submittedAt: new Date('2026-07-24T22:05:00Z') },
    { productSlug: 'the-long-quiet', email: 'amara.okonkwo@example.com', rating: 3, title: 'Slow middle third', isVerifiedPurchase: false, status: 'PUBLISHED', helpfulVotes: 3, submittedAt: new Date('2026-07-25T15:20:00Z') },
    { productSlug: 'systems-small-things', email: 'amara.okonkwo@example.com', rating: 5, title: 'Reference-shelf material', body: 'The chapter on defaults alone justified the price.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 17, submittedAt: new Date('2026-07-23T09:50:00Z') },
    { productSlug: 'tidal-merino-base', email: 'ben.adeyemi@example.com', rating: 4, title: 'Runs small', body: 'Size up if you are between sizes.', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 29, submittedAt: new Date('2026-07-26T17:40:00Z') },
    { productSlug: 'tidal-rain-shell', email: 'ben.adeyemi@example.com', rating: 1, title: 'Wetted out in an hour', body: 'Not waterproof in sustained rain. Disappointed.', isVerifiedPurchase: true, status: 'PENDING', helpfulVotes: 2, submittedAt: new Date('2026-07-27T06:25:00Z') },
    { productSlug: 'sparrow-2p-tent', email: 'jonas.berg@example.com', rating: 1, title: 'BUY CHEAP TENTS AT MY SITE', body: 'Spam.', isVerifiedPurchase: false, status: 'REJECTED', helpfulVotes: 0, submittedAt: new Date('2026-07-21T02:11:00Z') },
    { productSlug: 'halcyon-desk-lamp', email: 'claire.dubois@example.com', rating: 3, title: 'Fine for the clearance price', isVerifiedPurchase: true, status: 'PUBLISHED', helpfulVotes: 4, submittedAt: new Date('2026-07-20T11:00:00Z') },
  ] as const;

  for (const r of reviewData) {
    const { productSlug, email, ...rest } = r;
    const productId = products[productSlug];
    const customerId = customers[email];
    const existing = await prisma.productReview.findFirst({ where: { productId, customerId } });
    const data = { ...rest, productId, customerId };
    if (existing) await prisma.productReview.update({ where: { id: existing.id }, data: data as never });
    else await prisma.productReview.create({ data: data as never });
  }

  // ── Shipments ────────────────────────────────────────────────────────────
  // shipTo* are snapshots, frozen at ship time — Order carries no address link.
  const shipmentData = [
    { trackingNumber: '1Z999AA10123456784', orderNumber: 'AS-100241', code: 'SFO-1', carrier: 'UPS', status: 'DELIVERED', shippedAt: new Date('2026-07-24T22:00:00Z'), deliveredAt: new Date('2026-07-26T15:12:00Z'), shipToName: 'Elena Fischer', shipToLine1: '412 Vermont St', shipToCity: 'San Francisco', shipToPostcode: '94107', shipToCountry: 'US' },
    { trackingNumber: '772211334455', orderNumber: 'AS-100242', code: 'CMH-2', carrier: 'FEDEX', status: 'IN_TRANSIT', shippedAt: new Date('2026-07-25T18:30:00Z'), deliveredAt: null, shipToName: 'Rahul Mehta', shipToLine1: '88 Cedar Ave', shipToCity: 'Oakland', shipToPostcode: '94610', shipToCountry: 'US' },
    { trackingNumber: '9400111899223344556677', orderNumber: 'AS-100244', code: 'CMH-2', carrier: 'USPS', status: 'OUT_FOR_DELIVERY', shippedAt: new Date('2026-07-26T23:05:00Z'), deliveredAt: null, shipToName: 'Ben Adeyemi', shipToLine1: '2200 Sunset Blvd', shipToCity: 'Los Angeles', shipToPostcode: '90026', shipToCountry: 'US' },
    { trackingNumber: 'JD0002123456789', orderNumber: 'AS-100247', code: 'LHR-1', carrier: 'DHL', status: 'EXCEPTION', shippedAt: new Date('2026-07-19T16:40:00Z'), deliveredAt: null, shipToName: 'Jonas Berg', shipToLine1: '14 Wren Close', shipToCity: 'London', shipToPostcode: 'SW1A 1AA', shipToCountry: 'GB' },
    { trackingNumber: 'AS-LBL-100243', orderNumber: 'AS-100243', code: 'SFO-1', carrier: 'OTHER', status: 'LABEL_CREATED', shippedAt: null, deliveredAt: null, shipToName: 'Sofia Marchetti', shipToLine1: '19 Bellhaven St', shipToCity: 'Columbus', shipToPostcode: '43201', shipToCountry: 'US' },
    { trackingNumber: '1Z999AA10123456999', orderNumber: 'AS-100241', code: 'SFO-1', carrier: 'UPS', status: 'DELIVERED', shippedAt: new Date('2026-07-24T22:05:00Z'), deliveredAt: new Date('2026-07-26T15:12:00Z'), shipToName: 'Elena Fischer', shipToLine1: '412 Vermont St', shipToCity: 'San Francisco', shipToPostcode: '94107', shipToCountry: 'US' },
  ] as const;

  const orders: Record<string, string> = {};
  for (const o of orderData) {
    const row = await prisma.order.findUnique({ where: { orderNumber: o.orderNumber } });
    if (row) orders[o.orderNumber] = row.id;
  }

  for (const s of shipmentData) {
    const { orderNumber, code, ...rest } = s;
    const data = { ...rest, orderId: orders[orderNumber], warehouseId: warehouses[code] };
    await prisma.shipment.upsert({
      where: { trackingNumber: s.trackingNumber },
      update: data as never,
      create: data as never,
    });
  }

  console.log(
    `Seeded amazonstore: ${categoryData.length} categories, ${brandData.length} brands, ` +
      `${productData.length} products, ${variantData.length} variants, ${warehouseData.length} warehouses, ` +
      `${inventoryData.length} inventory levels, ${customerData.length} customers, ${addressData.length} addresses, ` +
      `${orderData.length} orders, ${orderItemCount} order items, ${reviewData.length} reviews, ` +
      `${shipmentData.length} shipments`,
  );
}
