import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "delivery" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Data intent (every guard in both workflows reachable from the seeded board):
 *  - PLACED on an OPEN vendor, over the minimum → accept succeeds
 *  - PLACED on a CLOSED vendor                  → guardAccept rejects (status)
 *  - PLACED under the vendor's minimum order    → guardAccept rejects (value)
 *  - AWAITING_COURIER with no courier run       → guardDispatch rejects
 *  - AWAITING_COURIER with an ASSIGNED run      → dispatch succeeds
 *  - ON_THE_WAY → deliver succeeds and effectDeliver awards loyalty points
 *  - a run on an OFFLINE courier → guardHeadToVendor rejects
 */
export async function seedDelivery(prisma: PrismaClient) {
  // Idempotent: history → deliveries/items → orders → menu/people → cuisines.
  await prisma.courierRunTransition.deleteMany();
  await prisma.orderFlowTransition.deleteMany();
  await prisma.delivery.deleteMany();
  await prisma.deliveryOrderItem.deleteMany();
  await prisma.deliveryOrder.deleteMany();
  await prisma.vendorReview.deleteMany();
  await prisma.voucher.deleteMany();
  await prisma.courier.deleteMany();
  await prisma.deliveryAddress.deleteMany();
  await prisma.diner.deleteMany();
  await prisma.dish.deleteMany();
  await prisma.vendor.deleteMany();
  await prisma.cuisine.deleteMany();

  const MINUTE = 60_000;
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE);
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [thai, italian] = await Promise.all([
    prisma.cuisine.create({ data: { name: 'Thai', slug: 'thai', iconEmoji: '🌶️', displayOrder: 1, isActive: true } }),
    prisma.cuisine.create({ data: { name: 'Italian', slug: 'italian', iconEmoji: '🍝', displayOrder: 2, isActive: true } }),
  ]);

  const bangkok = await prisma.vendor.create({
    data: {
      name: 'Bangkok Canteen',
      slug: 'bangkok-canteen',
      description: 'Northern Thai, cooked to order.',
      phone: '+44 20 7946 0733',
      addressLine: '58 Kingsland Road',
      city: 'London',
      deliveryFeeCents: 299,
      minimumOrderCents: 1500,
      prepMinutes: 25,
      ratingTenths: 47,
      status: 'OPEN',
      cuisineId: thai.id,
    },
  });
  const trattoria = await prisma.vendor.create({
    data: {
      name: 'Trattoria Vico',
      slug: 'trattoria-vico',
      description: null,
      phone: null,
      addressLine: '12 Exmouth Market',
      city: 'London',
      deliveryFeeCents: 350,
      minimumOrderCents: 2000,
      prepMinutes: 30,
      ratingTenths: 42,
      // Closed → guardAccept refuses its pending order.
      status: 'CLOSED',
      cuisineId: italian.id,
    },
  });

  const [padThai, greenCurry, arancini, tiramisu] = await Promise.all([
    prisma.dish.create({ data: { name: 'Pad Thai', description: 'Rice noodles, tamarind, peanuts.', priceCents: 1150, section: 'MAIN', spiceLevel: 1, isVegetarian: false, isAvailable: true, vendorId: bangkok.id } }),
    prisma.dish.create({ data: { name: 'Green curry', description: null, priceCents: 1290, section: 'MAIN', spiceLevel: 3, isVegetarian: true, isAvailable: true, vendorId: bangkok.id } }),
    prisma.dish.create({ data: { name: 'Arancini', description: null, priceCents: 780, section: 'STARTER', spiceLevel: 0, isVegetarian: true, isAvailable: true, vendorId: trattoria.id } }),
    prisma.dish.create({ data: { name: 'Tiramisu', description: null, priceCents: 690, section: 'DESSERT', spiceLevel: 0, isVegetarian: true, isAvailable: false, vendorId: trattoria.id } }),
  ]);

  const [mina, olu] = await Promise.all([
    prisma.diner.create({ data: { firstName: 'Mina', lastName: 'Farouk', email: 'mina.farouk@example.com', phone: '+44 7700 900601', joinedAt: day(-400), loyaltyPoints: 240, status: 'ACTIVE' } }),
    prisma.diner.create({ data: { firstName: 'Olu', lastName: 'Adeniyi', email: 'olu.adeniyi@example.com', phone: null, joinedAt: day(-60), loyaltyPoints: 15, status: 'ACTIVE' } }),
  ]);

  await prisma.deliveryAddress.createMany({
    data: [
      { label: 'HOME', recipient: 'Mina Farouk', line1: 'Flat 4, 22 Dalston Lane', line2: null, city: 'London', postcode: 'E8 3AZ', deliveryNote: 'Buzzer is broken — call on arrival.', isDefault: true, dinerId: mina.id },
      { label: 'WORK', recipient: 'Mina Farouk', line1: '3rd floor, 100 Old Street', line2: null, city: 'London', postcode: 'EC1V 9AY', deliveryNote: null, isDefault: false, dinerId: mina.id },
      { label: 'HOME', recipient: 'Olu Adeniyi', line1: '7 Wilton Way', line2: null, city: 'London', postcode: 'E8 1BG', deliveryNote: null, isDefault: true, dinerId: olu.id },
    ],
  });

  const [ravi, jo] = await Promise.all([
    prisma.courier.create({ data: { firstName: 'Ravi', lastName: 'Patel', phone: '+44 7700 900701', vehicle: 'SCOOTER', zone: 'E8', ratingTenths: 49, activeSince: day(-300), status: 'ONLINE' } }),
    // Offline → guardHeadToVendor refuses the run assigned below.
    prisma.courier.create({ data: { firstName: 'Jo', lastName: 'Kelly', phone: '+44 7700 900702', vehicle: 'BICYCLE', zone: 'EC1', ratingTenths: null, activeSince: day(-14), status: 'OFFLINE' } }),
  ]);

  await prisma.voucher.createMany({
    data: [
      { code: 'WELCOME5', description: '£5 off your first order', discountKind: 'AMOUNT_OFF', discountValue: 500, minimumSpendCents: 1500, validFrom: day(-30), validUntil: day(60), maxRedemptions: 1000, status: 'ACTIVE' },
      { code: 'FREEDEL', description: 'Free delivery this weekend', discountKind: 'FREE_DELIVERY', discountValue: 0, minimumSpendCents: 2000, validFrom: day(3), validUntil: day(5), maxRedemptions: 0, status: 'SCHEDULED' },
      { code: 'SPRING20', description: '20% off Italian', discountKind: 'PERCENT_OFF', discountValue: 20, minimumSpendCents: 2500, validFrom: day(-120), validUntil: day(-30), maxRedemptions: 500, status: 'EXPIRED' },
    ],
  });

  // Over the £15 minimum on an OPEN vendor → accept succeeds.
  const acceptable = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-9001', placedAt: at(-6), subtotalCents: 2440, deliveryFeeCents: 299, discountCents: 0, totalCents: 2739, paymentMethod: 'CARD', note: null, dinerId: mina.id, vendorId: bangkok.id, state: 'PLACED' as const },
  });
  // Under the £15 minimum → guardAccept rejects on value.
  const tooSmall = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-9002', placedAt: at(-4), subtotalCents: 1150, deliveryFeeCents: 299, discountCents: 0, totalCents: 1449, paymentMethod: 'WALLET', note: null, dinerId: olu.id, vendorId: bangkok.id, state: 'PLACED' as const },
  });
  // Vendor is CLOSED → guardAccept rejects on status.
  const closedVendor = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-9003', placedAt: at(-9), subtotalCents: 2250, deliveryFeeCents: 350, discountCents: 0, totalCents: 2600, paymentMethod: 'CARD', note: 'Extra napkins please.', dinerId: mina.id, vendorId: trattoria.id, state: 'PLACED' as const },
  });
  // Ready but nobody assigned → guardDispatch rejects.
  const noRider = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-8996', placedAt: at(-35), subtotalCents: 3180, deliveryFeeCents: 299, discountCents: 500, totalCents: 2979, paymentMethod: 'CARD', note: null, dinerId: olu.id, vendorId: bangkok.id, state: 'AWAITING_COURIER' as const },
  });
  // Ready with an ASSIGNED run → dispatch succeeds.
  const readyWithRider = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-8997', placedAt: at(-30), subtotalCents: 2570, deliveryFeeCents: 299, discountCents: 0, totalCents: 2869, paymentMethod: 'CASH_ON_DELIVERY', note: null, dinerId: mina.id, vendorId: bangkok.id, state: 'AWAITING_COURIER' as const },
  });
  // On the road → deliver succeeds and awards 28 loyalty points.
  const enRoute = await prisma.deliveryOrder.create({
    data: { orderNumber: 'DO-8994', placedAt: at(-48), subtotalCents: 2580, deliveryFeeCents: 299, discountCents: 0, totalCents: 2879, paymentMethod: 'CARD', note: null, dinerId: mina.id, vendorId: bangkok.id, state: 'ON_THE_WAY' as const },
  });

  await prisma.deliveryOrderItem.createMany({
    data: [
      { quantity: 2, unitPriceCents: 1150, lineTotalCents: 2300, specialInstruction: 'No peanuts.', orderId: acceptable.id, dishId: padThai.id },
      { quantity: 1, unitPriceCents: 1150, lineTotalCents: 1150, specialInstruction: null, orderId: tooSmall.id, dishId: padThai.id },
      { quantity: 2, unitPriceCents: 780, lineTotalCents: 1560, specialInstruction: null, orderId: closedVendor.id, dishId: arancini.id },
      { quantity: 1, unitPriceCents: 690, lineTotalCents: 690, specialInstruction: null, orderId: closedVendor.id, dishId: tiramisu.id },
      { quantity: 1, unitPriceCents: 1290, lineTotalCents: 1290, specialInstruction: null, orderId: noRider.id, dishId: greenCurry.id },
      { quantity: 1, unitPriceCents: 1290, lineTotalCents: 1290, specialInstruction: null, orderId: readyWithRider.id, dishId: greenCurry.id },
      { quantity: 1, unitPriceCents: 1290, lineTotalCents: 1290, specialInstruction: null, orderId: enRoute.id, dishId: greenCurry.id },
    ],
  });

  const assigned = await prisma.delivery.create({
    data: { assignedAt: at(-8), pickedUpAt: null, deliveredAt: null, distanceMetres: 1900, tipCents: 0, failureReason: null, orderId: readyWithRider.id, courierId: ravi.id, state: 'ASSIGNED' as const },
  });
  // On an OFFLINE courier → guardHeadToVendor rejects.
  const stalled = await prisma.delivery.create({
    data: { assignedAt: at(-18), pickedUpAt: null, deliveredAt: null, distanceMetres: 2600, tipCents: 0, failureReason: null, orderId: noRider.id, courierId: jo.id, state: 'ASSIGNED' as const },
  });
  const carrying = await prisma.delivery.create({
    data: { assignedAt: at(-40), pickedUpAt: at(-22), deliveredAt: null, distanceMetres: 1400, tipCents: 200, failureReason: null, orderId: enRoute.id, courierId: ravi.id, state: 'PICKED_UP' as const },
  });

  await prisma.vendorReview.createMany({
    data: [
      { foodRating: 5, deliveryRating: 5, comment: 'Best green curry in the postcode.', submittedAt: at(-3 * 24 * 60), status: 'PUBLISHED', vendorId: bangkok.id, dinerId: mina.id },
      { foodRating: 2, deliveryRating: 4, comment: 'Arrived cold and the order was short an item.', submittedAt: at(-26 * 60), status: 'PENDING', vendorId: trattoria.id, dinerId: olu.id },
    ],
  });

  await prisma.orderFlowTransition.createMany({
    data: [
      { deliveryOrderId: noRider.id, from: 'PLACED', to: 'ACCEPTED', action: 'accept', actorId: 'seed' },
      { deliveryOrderId: noRider.id, from: 'ACCEPTED', to: 'PREPARING', action: 'startPreparing', actorId: 'seed' },
      { deliveryOrderId: noRider.id, from: 'PREPARING', to: 'AWAITING_COURIER', action: 'readyForPickup', actorId: 'seed' },
      { deliveryOrderId: readyWithRider.id, from: 'PLACED', to: 'ACCEPTED', action: 'accept', actorId: 'seed' },
      { deliveryOrderId: readyWithRider.id, from: 'ACCEPTED', to: 'PREPARING', action: 'startPreparing', actorId: 'seed' },
      { deliveryOrderId: readyWithRider.id, from: 'PREPARING', to: 'AWAITING_COURIER', action: 'readyForPickup', actorId: 'seed' },
      { deliveryOrderId: enRoute.id, from: 'PLACED', to: 'ACCEPTED', action: 'accept', actorId: 'seed' },
      { deliveryOrderId: enRoute.id, from: 'ACCEPTED', to: 'PREPARING', action: 'startPreparing', actorId: 'seed' },
      { deliveryOrderId: enRoute.id, from: 'PREPARING', to: 'AWAITING_COURIER', action: 'readyForPickup', actorId: 'seed' },
      { deliveryOrderId: enRoute.id, from: 'AWAITING_COURIER', to: 'ON_THE_WAY', action: 'dispatch', actorId: 'seed' },
    ],
  });
  await prisma.courierRunTransition.createMany({
    data: [
      { deliveryId: carrying.id, from: 'ASSIGNED', to: 'HEADING_TO_VENDOR', action: 'headToVendor', actorId: 'seed' },
      { deliveryId: carrying.id, from: 'HEADING_TO_VENDOR', to: 'PICKED_UP', action: 'collect', actorId: 'seed' },
    ],
  });

  const runs = [assigned, stalled, carrying];
  console.log(
    `Seeded delivery: 2 cuisines, 2 vendors, 4 dishes, 2 diners, 3 addresses, 2 couriers, ` +
      `3 vouchers, 6 orders, 7 items, ${runs.length} courier runs, 2 reviews, 12 transition history rows`,
  );
}
