import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "delivery" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 *
 * Idempotent (natural keys: slug / email / phone / code / orderNumber).
 * Order money is computed from the lines, never hand-typed. Fixed date
 * literals only — no Date.now() — so re-seeding is deterministic.
 */
export async function seedDelivery(prisma: PrismaClient) {
  const cuisineData = [
    { name: 'Pizza', slug: 'pizza', iconEmoji: '🍕', displayOrder: 1, isActive: true },
    { name: 'Burgers', slug: 'burgers', iconEmoji: '🍔', displayOrder: 2, isActive: true },
    { name: 'Thai', slug: 'thai', iconEmoji: '🍜', displayOrder: 3, isActive: true },
    { name: 'Sushi', slug: 'sushi', iconEmoji: '🍣', displayOrder: 4, isActive: true },
    { name: 'Desserts', slug: 'desserts', iconEmoji: '🍰', displayOrder: 5, isActive: true },
    { name: 'Breakfast', slug: 'breakfast', iconEmoji: '🥞', displayOrder: 6, isActive: false },
  ] as const;
  const cuisines: Record<string, string> = {};
  for (const c of cuisineData) {
    const row = await prisma.cuisine.upsert({ where: { slug: c.slug }, update: c as never, create: c as never });
    cuisines[c.slug] = row.id;
  }

  const vendorData = [
    { name: 'Napoli Slice', slug: 'napoli-slice', cuisine: 'pizza', description: 'Wood-fired, thin base.', phone: '+1 415 555 0410', addressLine: '18 Bellhaven St', city: 'San Francisco', deliveryFeeCents: 299, minimumOrderCents: 1500, prepMinutes: 22, ratingTenths: 47, status: 'OPEN' },
    { name: 'Patty Theory', slug: 'patty-theory', cuisine: 'burgers', description: 'Smash burgers, house pickles.', phone: '+1 415 555 0411', addressLine: '904 Alameda St', city: 'San Francisco', deliveryFeeCents: 199, minimumOrderCents: 1200, prepMinutes: 15, ratingTenths: 44, status: 'BUSY' },
    { name: 'Bangkok Kitchen', slug: 'bangkok-kitchen', cuisine: 'thai', description: 'Family recipes since 1998.', addressLine: '77 Cedar Ave', city: 'Oakland', deliveryFeeCents: 349, minimumOrderCents: 1800, prepMinutes: 28, ratingTenths: 49, status: 'OPEN' },
    { name: 'Hana Sushi', slug: 'hana-sushi', cuisine: 'sushi', addressLine: '3 Vermont St', city: 'San Francisco', deliveryFeeCents: 449, minimumOrderCents: 2500, prepMinutes: 30, ratingTenths: 41, status: 'CLOSED' },
    { name: 'Sugar & Salt', slug: 'sugar-and-salt', cuisine: 'desserts', description: 'Small-batch cakes.', addressLine: '221 Sunset Blvd', city: 'Oakland', deliveryFeeCents: 249, minimumOrderCents: 1000, prepMinutes: 12, ratingTenths: null, status: 'PENDING_APPROVAL' },
    { name: 'The Griddle', slug: 'the-griddle', cuisine: 'breakfast', addressLine: '12 Wren Close', city: 'San Francisco', deliveryFeeCents: 199, minimumOrderCents: 900, prepMinutes: 18, ratingTenths: 32, status: 'SUSPENDED' },
  ] as const;
  const vendors: Record<string, string> = {};
  for (const v of vendorData) {
    const { cuisine, ...rest } = v;
    const data = { ...rest, cuisineId: cuisines[cuisine] };
    const row = await prisma.vendor.upsert({ where: { slug: v.slug }, update: data as never, create: data as never });
    vendors[v.slug] = row.id;
  }

  const dishData = [
    { key: 'margherita', vendor: 'napoli-slice', name: 'Margherita', description: 'San Marzano, fior di latte, basil.', priceCents: 1450, section: 'MAIN', spiceLevel: 0, isVegetarian: true, isAvailable: true },
    { key: 'diavola', vendor: 'napoli-slice', name: 'Diavola', description: 'Spicy salami, chilli honey.', priceCents: 1750, section: 'MAIN', spiceLevel: 3, isVegetarian: false, isAvailable: true },
    { key: 'garlic-bread', vendor: 'napoli-slice', name: 'Garlic Bread', priceCents: 650, section: 'SIDE', spiceLevel: 0, isVegetarian: true, isAvailable: true },
    { key: 'classic-smash', vendor: 'patty-theory', name: 'Classic Smash', description: 'Double patty, American cheese.', priceCents: 1290, section: 'MAIN', spiceLevel: 0, isVegetarian: false, isAvailable: true },
    { key: 'shroom-burger', vendor: 'patty-theory', name: 'Shroom Burger', priceCents: 1190, section: 'MAIN', spiceLevel: 0, isVegetarian: true, isAvailable: true },
    { key: 'fries', vendor: 'patty-theory', name: 'Rosemary Fries', priceCents: 490, section: 'SIDE', spiceLevel: 0, isVegetarian: true, isAvailable: true },
    { key: 'pad-thai', vendor: 'bangkok-kitchen', name: 'Pad Thai', description: 'Tamarind, peanut, lime.', priceCents: 1590, section: 'MAIN', spiceLevel: 1, isVegetarian: false, isAvailable: true },
    { key: 'green-curry', vendor: 'bangkok-kitchen', name: 'Green Curry', priceCents: 1690, section: 'MAIN', spiceLevel: 4, isVegetarian: false, isAvailable: true },
    { key: 'som-tam', vendor: 'bangkok-kitchen', name: 'Som Tam', description: 'Green papaya salad.', priceCents: 990, section: 'STARTER', spiceLevel: 3, isVegetarian: true, isAvailable: false },
    { key: 'thai-tea', vendor: 'bangkok-kitchen', name: 'Thai Iced Tea', priceCents: 450, section: 'DRINK', spiceLevel: 0, isVegetarian: true, isAvailable: true },
    { key: 'nigiri-set', vendor: 'hana-sushi', name: 'Nigiri Set (8)', priceCents: 2290, section: 'MAIN', spiceLevel: 0, isVegetarian: false, isAvailable: true },
    { key: 'basque', vendor: 'sugar-and-salt', name: 'Basque Cheesecake', priceCents: 780, section: 'DESSERT', spiceLevel: 0, isVegetarian: true, isAvailable: true },
  ] as const;
  const dishes: Record<string, string> = {};
  for (const d of dishData) {
    const { key, vendor, ...rest } = d;
    const vendorId = vendors[vendor];
    const data = { ...rest, vendorId };
    const existing = await prisma.dish.findFirst({ where: { vendorId, name: d.name } });
    const row = existing
      ? await prisma.dish.update({ where: { id: existing.id }, data: data as never })
      : await prisma.dish.create({ data: data as never });
    dishes[key] = row.id;
  }

  const dinerData = [
    { firstName: 'Elena', lastName: 'Fischer', email: 'elena.fischer@example.com', phone: '+1 415 555 0201', joinedAt: new Date('2023-02-14'), loyaltyPoints: 340, status: 'ACTIVE' },
    { firstName: 'Rahul', lastName: 'Mehta', email: 'rahul.mehta@example.com', phone: '+1 415 555 0233', joinedAt: new Date('2022-11-03'), loyaltyPoints: 1180, status: 'ACTIVE' },
    { firstName: 'Sofia', lastName: 'Marchetti', email: 'sofia.marchetti@example.com', joinedAt: new Date('2024-06-21'), loyaltyPoints: 55, status: 'ACTIVE' },
    { firstName: 'Ben', lastName: 'Adeyemi', email: 'ben.adeyemi@example.com', phone: '+1 415 555 0255', joinedAt: new Date('2021-08-09'), loyaltyPoints: 2260, status: 'ACTIVE' },
    { firstName: 'Jonas', lastName: 'Berg', email: 'jonas.berg@example.com', joinedAt: new Date('2023-09-17'), loyaltyPoints: 0, status: 'SUSPENDED' },
    { firstName: 'Amara', lastName: 'Okonkwo', email: 'amara.okonkwo@example.com', joinedAt: new Date('2020-05-22'), loyaltyPoints: 90, status: 'CLOSED' },
  ] as const;
  const diners: Record<string, string> = {};
  for (const d of dinerData) {
    const row = await prisma.diner.upsert({ where: { email: d.email }, update: d as never, create: d as never });
    diners[d.email] = row.id;
  }

  const addressData = [
    { email: 'elena.fischer@example.com', label: 'HOME', recipient: 'Elena Fischer', line1: '412 Vermont St', city: 'San Francisco', postcode: '94107', deliveryNote: 'Buzzer 3, leave at door.', isDefault: true },
    { email: 'elena.fischer@example.com', label: 'WORK', recipient: 'Elena Fischer', line1: '1 Market St', line2: 'Suite 300', city: 'San Francisco', postcode: '94105', isDefault: false },
    { email: 'rahul.mehta@example.com', label: 'HOME', recipient: 'Rahul Mehta', line1: '88 Cedar Ave', city: 'Oakland', postcode: '94610', isDefault: true },
    { email: 'sofia.marchetti@example.com', label: 'HOME', recipient: 'Sofia Marchetti', line1: '19 Bellhaven St', city: 'San Francisco', postcode: '94110', deliveryNote: 'Dog in the yard.', isDefault: true },
    { email: 'ben.adeyemi@example.com', label: 'OTHER', recipient: 'Ben Adeyemi', line1: 'Locker 42, 900 Alameda St', city: 'San Francisco', postcode: '94012', isDefault: true },
  ] as const;
  for (const a of addressData) {
    const { email, ...rest } = a;
    const dinerId = diners[email];
    const data = { ...rest, dinerId };
    const existing = await prisma.deliveryAddress.findFirst({ where: { dinerId, line1: a.line1 } });
    if (existing) await prisma.deliveryAddress.update({ where: { id: existing.id }, data: data as never });
    else await prisma.deliveryAddress.create({ data: data as never });
  }

  const courierData = [
    { firstName: 'Diego', lastName: 'Salas', phone: '+1 415 555 0501', vehicle: 'SCOOTER', zone: 'Mission', ratingTenths: 48, activeSince: new Date('2022-04-11'), status: 'ON_DELIVERY' },
    { firstName: 'Mei', lastName: 'Chen', phone: '+1 415 555 0502', vehicle: 'BICYCLE', zone: 'SoMa', ratingTenths: 50, activeSince: new Date('2023-01-30'), status: 'ONLINE' },
    { firstName: 'Tom', lastName: 'Whitaker', phone: '+1 415 555 0503', vehicle: 'MOTORBIKE', zone: 'Oakland', ratingTenths: 43, activeSince: new Date('2021-09-02'), status: 'ON_DELIVERY' },
    { firstName: 'Priya', lastName: 'Raghavan', phone: '+1 415 555 0504', vehicle: 'CAR', zone: 'Richmond', ratingTenths: 39, activeSince: new Date('2024-03-18'), status: 'OFFLINE' },
    { firstName: 'Sam', lastName: 'Ortiz', phone: '+1 415 555 0505', vehicle: 'ON_FOOT', zone: 'Downtown', ratingTenths: null, activeSince: new Date('2026-07-20'), status: 'ONLINE' },
    { firstName: 'Ken', lastName: 'Mori', phone: '+1 415 555 0506', vehicle: 'SCOOTER', zone: 'Sunset', ratingTenths: 28, activeSince: new Date('2020-06-14'), status: 'SUSPENDED' },
  ] as const;
  const couriers: Record<string, string> = {};
  for (const c of courierData) {
    const row = await prisma.courier.upsert({ where: { phone: c.phone }, update: c as never, create: c as never });
    couriers[c.phone] = row.id;
  }

  const voucherData = [
    { code: 'WELCOME50', description: '50% off your first order', discountKind: 'PERCENT_OFF', discountValue: 50, minimumSpendCents: 1500, validFrom: new Date('2026-01-01'), validUntil: new Date('2026-12-31'), maxRedemptions: 1, status: 'ACTIVE' },
    { code: 'FREEDEL', description: 'Free delivery over $25', discountKind: 'FREE_DELIVERY', discountValue: 0, minimumSpendCents: 2500, validFrom: new Date('2026-07-01'), validUntil: new Date('2026-08-31'), maxRedemptions: 0, status: 'ACTIVE' },
    { code: 'FIVEOFF', description: '$5 off any order', discountKind: 'AMOUNT_OFF', discountValue: 500, minimumSpendCents: 2000, validFrom: new Date('2026-08-01'), validUntil: new Date('2026-09-30'), maxRedemptions: 500, status: 'SCHEDULED' },
    { code: 'THAIWEEK', description: '20% off Thai vendors', discountKind: 'PERCENT_OFF', discountValue: 20, minimumSpendCents: 1800, validFrom: new Date('2026-06-01'), validUntil: new Date('2026-06-30'), maxRedemptions: 0, status: 'EXPIRED' },
    { code: 'LUNCHRUSH', description: '15% off 11am–2pm', discountKind: 'PERCENT_OFF', discountValue: 15, minimumSpendCents: 1200, validFrom: new Date('2026-07-01'), validUntil: new Date('2026-10-01'), maxRedemptions: 0, status: 'PAUSED' },
  ] as const;
  for (const v of voucherData) {
    await prisma.voucher.upsert({ where: { code: v.code }, update: v as never, create: v as never });
  }

  // Orders — money computed from lines: subtotal = Σ line totals,
  // total = subtotal + deliveryFee - discount.
  const orderData = [
    { orderNumber: 'FD-88401', email: 'elena.fischer@example.com', vendor: 'napoli-slice', placedAt: new Date('2026-07-27T18:05:00Z'), status: 'ON_THE_WAY', deliveryFeeCents: 299, discountCents: 0, paymentMethod: 'CARD', note: null, lines: [{ dish: 'margherita', quantity: 1 }, { dish: 'garlic-bread', quantity: 1 }] },
    { orderNumber: 'FD-88402', email: 'rahul.mehta@example.com', vendor: 'bangkok-kitchen', placedAt: new Date('2026-07-27T18:20:00Z'), status: 'PREPARING', deliveryFeeCents: 349, discountCents: 300, paymentMethod: 'WALLET', note: 'Extra chilli please.', lines: [{ dish: 'green-curry', quantity: 2 }, { dish: 'thai-tea', quantity: 2 }] },
    { orderNumber: 'FD-88403', email: 'sofia.marchetti@example.com', vendor: 'patty-theory', placedAt: new Date('2026-07-27T18:32:00Z'), status: 'AWAITING_COURIER', deliveryFeeCents: 199, discountCents: 0, paymentMethod: 'CASH_ON_DELIVERY', note: null, lines: [{ dish: 'classic-smash', quantity: 1 }, { dish: 'fries', quantity: 2 }] },
    { orderNumber: 'FD-88404', email: 'ben.adeyemi@example.com', vendor: 'napoli-slice', placedAt: new Date('2026-07-27T17:40:00Z'), status: 'DELIVERED', deliveryFeeCents: 299, discountCents: 725, paymentMethod: 'CARD', note: null, lines: [{ dish: 'diavola', quantity: 1 }] },
    { orderNumber: 'FD-88405', email: 'elena.fischer@example.com', vendor: 'patty-theory', placedAt: new Date('2026-07-27T18:44:00Z'), status: 'ACCEPTED', deliveryFeeCents: 199, discountCents: 0, paymentMethod: 'CARD', note: 'No pickles.', lines: [{ dish: 'shroom-burger', quantity: 2 }] },
    { orderNumber: 'FD-88406', email: 'rahul.mehta@example.com', vendor: 'hana-sushi', placedAt: new Date('2026-07-26T19:10:00Z'), status: 'CANCELLED', deliveryFeeCents: 449, discountCents: 0, paymentMethod: 'CARD', note: 'Vendor closed unexpectedly.', lines: [{ dish: 'nigiri-set', quantity: 1 }] },
    { orderNumber: 'FD-88407', email: 'ben.adeyemi@example.com', vendor: 'bangkok-kitchen', placedAt: new Date('2026-07-27T18:50:00Z'), status: 'PLACED', deliveryFeeCents: 349, discountCents: 0, paymentMethod: 'WALLET', note: null, lines: [{ dish: 'pad-thai', quantity: 1 }, { dish: 'som-tam', quantity: 1 }] },
  ] as const;

  const orders: Record<string, string> = {};
  let lineCount = 0;
  for (const o of orderData) {
    const lines = o.lines.map((l) => {
      const unitPriceCents = dishData.find((d) => d.key === l.dish)!.priceCents;
      return {
        dishId: dishes[l.dish],
        quantity: l.quantity,
        unitPriceCents,
        lineTotalCents: unitPriceCents * l.quantity,
        specialInstruction: null,
      };
    });
    const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
    const data = {
      orderNumber: o.orderNumber,
      placedAt: o.placedAt,
      status: o.status,
      subtotalCents,
      deliveryFeeCents: o.deliveryFeeCents,
      discountCents: o.discountCents,
      totalCents: subtotalCents + o.deliveryFeeCents - o.discountCents,
      paymentMethod: o.paymentMethod,
      note: o.note,
      dinerId: diners[o.email],
      vendorId: vendors[o.vendor],
    };
    const order = await prisma.deliveryOrder.upsert({
      where: { orderNumber: o.orderNumber },
      update: data as never,
      create: data as never,
    });
    orders[o.orderNumber] = order.id;
    await prisma.deliveryOrderItem.deleteMany({ where: { orderId: order.id } });
    await prisma.deliveryOrderItem.createMany({ data: lines.map((l) => ({ ...l, orderId: order.id })) as never });
    lineCount += lines.length;
  }

  const deliveryData = [
    { orderNumber: 'FD-88401', phone: '+1 415 555 0501', assignedAt: new Date('2026-07-27T18:22:00Z'), pickedUpAt: new Date('2026-07-27T18:35:00Z'), deliveredAt: null, distanceMetres: 2400, tipCents: 300, status: 'PICKED_UP', failureReason: null },
    { orderNumber: 'FD-88402', phone: '+1 415 555 0503', assignedAt: new Date('2026-07-27T18:40:00Z'), pickedUpAt: null, deliveredAt: null, distanceMetres: 5100, tipCents: 0, status: 'HEADING_TO_VENDOR', failureReason: null },
    { orderNumber: 'FD-88404', phone: '+1 415 555 0502', assignedAt: new Date('2026-07-27T17:52:00Z'), pickedUpAt: new Date('2026-07-27T18:01:00Z'), deliveredAt: new Date('2026-07-27T18:19:00Z'), distanceMetres: 1800, tipCents: 500, status: 'DELIVERED', failureReason: null },
    { orderNumber: 'FD-88405', phone: '+1 415 555 0502', assignedAt: new Date('2026-07-27T18:47:00Z'), pickedUpAt: null, deliveredAt: null, distanceMetres: 900, tipCents: 0, status: 'ASSIGNED', failureReason: null },
    { orderNumber: 'FD-88406', phone: '+1 415 555 0506', assignedAt: new Date('2026-07-26T19:15:00Z'), pickedUpAt: null, deliveredAt: null, distanceMetres: 3300, tipCents: 0, status: 'FAILED', failureReason: 'Vendor shut before pickup.' },
  ] as const;
  for (const d of deliveryData) {
    const { orderNumber, phone, ...rest } = d;
    const orderId = orders[orderNumber];
    const data = { ...rest, orderId, courierId: couriers[phone] };
    const existing = await prisma.delivery.findFirst({ where: { orderId } });
    if (existing) await prisma.delivery.update({ where: { id: existing.id }, data: data as never });
    else await prisma.delivery.create({ data: data as never });
  }

  const reviewData = [
    { vendor: 'napoli-slice', email: 'elena.fischer@example.com', foodRating: 5, deliveryRating: 5, comment: 'Still hot on arrival. Best base in the city.', submittedAt: new Date('2026-07-26T20:10:00Z'), status: 'PUBLISHED' },
    { vendor: 'napoli-slice', email: 'ben.adeyemi@example.com', foodRating: 4, deliveryRating: 3, comment: 'Great pizza, courier took a while.', submittedAt: new Date('2026-07-27T19:00:00Z'), status: 'PUBLISHED' },
    { vendor: 'bangkok-kitchen', email: 'rahul.mehta@example.com', foodRating: 5, deliveryRating: 4, comment: 'The green curry is the real thing.', submittedAt: new Date('2026-07-25T21:30:00Z'), status: 'PUBLISHED' },
    { vendor: 'patty-theory', email: 'sofia.marchetti@example.com', foodRating: 2, deliveryRating: 4, comment: 'Burger arrived cold and soggy.', submittedAt: new Date('2026-07-27T19:45:00Z'), status: 'PENDING' },
    { vendor: 'the-griddle', email: 'jonas.berg@example.com', foodRating: 1, deliveryRating: 1, comment: 'CHEAP MEDS AT MY SITE', submittedAt: new Date('2026-07-21T02:11:00Z'), status: 'REJECTED' },
    { vendor: 'hana-sushi', email: 'ben.adeyemi@example.com', foodRating: 4, deliveryRating: 5, comment: null, submittedAt: new Date('2026-07-20T18:22:00Z'), status: 'PUBLISHED' },
  ] as const;
  for (const r of reviewData) {
    const { vendor, email, ...rest } = r;
    const vendorId = vendors[vendor];
    const dinerId = diners[email];
    const data = { ...rest, vendorId, dinerId };
    const existing = await prisma.vendorReview.findFirst({ where: { vendorId, dinerId } });
    if (existing) await prisma.vendorReview.update({ where: { id: existing.id }, data: data as never });
    else await prisma.vendorReview.create({ data: data as never });
  }

  console.log(
    `Seeded delivery: ${cuisineData.length} cuisines, ${vendorData.length} vendors, ${dishData.length} dishes, ` +
      `${dinerData.length} diners, ${addressData.length} addresses, ${courierData.length} couriers, ` +
      `${voucherData.length} vouchers, ${orderData.length} orders, ${lineCount} order items, ` +
      `${deliveryData.length} deliveries, ${reviewData.length} reviews`,
  );
}
