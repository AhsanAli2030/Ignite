import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "restaurant" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Service times are relative to seed time — every reservationFlow guard reads
 * the wall clock, so a fixed sitting would settle into one permanent answer.
 *
 * Data intent (every guard reachable from the seeded floor):
 *  - PENDING for 2 on a 2-seat table in 40 min → confirm succeeds
 *  - PENDING for 6 on that same 2-seat table  → guardConfirm rejects (capacity)
 *  - PENDING clashing with a CONFIRMED booking on one table → rejects (window)
 *  - CONFIRMED in 20 min → seat succeeds (inside the 30-min window) and
 *    effectSeat flips the table to OCCUPIED
 *  - CONFIRMED 35 min ago → markNoShow succeeds (past the 20-min grace)
 *  - an OPEN order with lines (fires cleanly) and one with none (rejects)
 */
export async function seedRestaurant(prisma: PrismaClient) {
  // Idempotent: history → lines → orders/reservations → tables/menu/staff.
  await prisma.orderFlowTransition.deleteMany();
  await prisma.reservationFlowTransition.deleteMany();
  await prisma.orderLine.deleteMany();
  await prisma.foodOrder.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.diningTable.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.staffMember.deleteMany();

  const MINUTE = 60_000;
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE);
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [alia] = await Promise.all([
    prisma.staffMember.create({
      data: {
        firstName: 'Alia',
        lastName: 'Haddad',
        email: 'a.haddad@restaurant.demo',
        phone: '+44 20 7946 0688',
        jobRole: 'SERVER',
        hireDate: day(-420),
        hourlyRateCents: 1450,
        status: 'ACTIVE',
        notes: null,
      },
    }),
    prisma.staffMember.create({
      data: {
        firstName: 'Marek',
        lastName: 'Dvorak',
        email: 'm.dvorak@restaurant.demo',
        phone: null,
        jobRole: 'CHEF',
        hireDate: day(-1300),
        hourlyRateCents: 2200,
        status: 'ACTIVE',
        notes: 'Runs the pass on weekends.',
      },
    }),
  ]);

  const [burrata, hake, greens, tart, negroni] = await Promise.all([
    prisma.menuItem.create({
      data: {
        name: 'Burrata, peach, basil oil',
        description: null,
        category: 'STARTER',
        priceCents: 1200,
        prepMinutes: 6,
        calories: 380,
        spiceLevel: 0,
        isVegetarian: true,
        isVegan: false,
        isGlutenFree: true,
        isAvailable: true,
      },
    }),
    prisma.menuItem.create({
      data: {
        name: 'Roast hake, brown shrimp butter',
        description: 'Day-boat hake with sea vegetables.',
        category: 'MAIN',
        priceCents: 2650,
        prepMinutes: 18,
        calories: 620,
        spiceLevel: 0,
        isVegetarian: false,
        isVegan: false,
        isGlutenFree: true,
        isAvailable: true,
      },
    }),
    prisma.menuItem.create({
      data: {
        name: 'Charred greens, chilli, lemon',
        description: null,
        category: 'SIDE',
        priceCents: 650,
        prepMinutes: 5,
        calories: 190,
        spiceLevel: 2,
        isVegetarian: true,
        isVegan: true,
        isGlutenFree: true,
        isAvailable: true,
      },
    }),
    prisma.menuItem.create({
      data: {
        name: 'Treacle tart, clotted cream',
        description: null,
        category: 'DESSERT',
        priceCents: 900,
        prepMinutes: 4,
        calories: 540,
        spiceLevel: 0,
        isVegetarian: true,
        isVegan: false,
        isGlutenFree: false,
        isAvailable: true,
      },
    }),
    prisma.menuItem.create({
      data: {
        name: 'Negroni',
        description: null,
        category: 'DRINK',
        priceCents: 1100,
        prepMinutes: 3,
        calories: 210,
        spiceLevel: 0,
        isVegetarian: true,
        isVegan: true,
        isGlutenFree: true,
        isAvailable: true,
      },
    }),
  ]);

  // Two seats — the capacity guard's target.
  const two = await prisma.diningTable.create({
    data: { tableNumber: 'T2', zone: 'BAR', seats: 2, status: 'AVAILABLE', notes: null },
  });
  const six = await prisma.diningTable.create({
    data: { tableNumber: 'T8', zone: 'MAIN_FLOOR', seats: 6, status: 'AVAILABLE', notes: null },
  });
  const terrace = await prisma.diningTable.create({
    data: { tableNumber: 'P1', zone: 'TERRACE', seats: 4, status: 'RESERVED', notes: 'Heater needs servicing.' },
  });

  const reservations = await Promise.all([
    // Fits, no clash → confirm succeeds.
    prisma.reservation.create({
      data: {
        guestName: 'Priyanka Bose',
        guestPhone: '+44 7700 900401',
        guestEmail: null,
        partySize: 2,
        reservedFor: at(40),
        specialRequests: null,
        diningTableId: two.id,
        state: 'PENDING' as const,
      },
    }),
    // Party of six on a two-top → guardConfirm rejects on capacity.
    prisma.reservation.create({
      data: {
        guestName: 'Callum Reid',
        guestPhone: null,
        guestEmail: 'c.reid@example.com',
        partySize: 6,
        reservedFor: at(90),
        specialRequests: 'Birthday — candle on the dessert if possible.',
        diningTableId: two.id,
        state: 'PENDING' as const,
      },
    }),
    // Clashes with the CONFIRMED terrace booking below → rejects on the window.
    prisma.reservation.create({
      data: {
        guestName: 'Ana Lopez',
        guestPhone: null,
        guestEmail: null,
        partySize: 4,
        reservedFor: at(35),
        specialRequests: null,
        diningTableId: terrace.id,
        state: 'PENDING' as const,
      },
    }),
    // Inside the 30-minute window → seat succeeds, effectSeat occupies T8.
    prisma.reservation.create({
      data: {
        guestName: 'Yusuf Karim',
        guestPhone: '+44 7700 900403',
        guestEmail: null,
        partySize: 5,
        reservedFor: at(20),
        specialRequests: null,
        diningTableId: six.id,
        state: 'CONFIRMED' as const,
      },
    }),
    // 35 minutes late → markNoShow succeeds.
    prisma.reservation.create({
      data: {
        guestName: 'Delphine Roy',
        guestPhone: null,
        guestEmail: null,
        partySize: 4,
        reservedFor: at(-35),
        specialRequests: null,
        diningTableId: terrace.id,
        state: 'CONFIRMED' as const,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Ben Achebe',
        guestPhone: null,
        guestEmail: null,
        partySize: 2,
        reservedFor: at(-3 * 60),
        specialRequests: null,
        diningTableId: two.id,
        state: 'COMPLETED' as const,
      },
    }),
  ]);

  // Has lines → sendToKitchen fires cleanly.
  const ticket = await prisma.foodOrder.create({
    data: {
      orderNumber: 'ORD-4417',
      placedAt: at(-12),
      orderType: 'DINE_IN',
      totalCents: 5150,
      notes: null,
      diningTableId: six.id,
      serverId: alia.id,
      state: 'OPEN' as const,
    },
  });
  // No lines → guardSendToKitchen rejects.
  await prisma.foodOrder.create({
    data: {
      orderNumber: 'ORD-4418',
      placedAt: at(-2),
      orderType: 'DINE_IN',
      totalCents: 0,
      notes: 'Opened at the bar, nothing ordered yet.',
      diningTableId: two.id,
      serverId: alia.id,
      state: 'OPEN' as const,
    },
  });
  const cooking = await prisma.foodOrder.create({
    data: {
      orderNumber: 'ORD-4415',
      placedAt: at(-28),
      orderType: 'DINE_IN',
      totalCents: 3750,
      notes: null,
      diningTableId: terrace.id,
      serverId: alia.id,
      state: 'IN_KITCHEN' as const,
    },
  });
  const settled = await prisma.foodOrder.create({
    data: {
      orderNumber: 'ORD-4402',
      placedAt: at(-3 * 60),
      orderType: 'TAKEAWAY',
      totalCents: 2650,
      notes: null,
      diningTableId: null,
      serverId: alia.id,
      state: 'PAID' as const,
    },
  });

  await prisma.orderLine.createMany({
    data: [
      { quantity: 1, unitPriceCents: 1200, lineTotalCents: 1200, specialInstruction: null, status: 'ORDERED', foodOrderId: ticket.id, menuItemId: burrata.id },
      { quantity: 1, unitPriceCents: 2650, lineTotalCents: 2650, specialInstruction: 'No shrimp butter.', status: 'ORDERED', foodOrderId: ticket.id, menuItemId: hake.id },
      { quantity: 2, unitPriceCents: 650, lineTotalCents: 1300, specialInstruction: null, status: 'ORDERED', foodOrderId: ticket.id, menuItemId: greens.id },
      { quantity: 1, unitPriceCents: 2650, lineTotalCents: 2650, specialInstruction: null, status: 'PREPARING', foodOrderId: cooking.id, menuItemId: hake.id },
      { quantity: 1, unitPriceCents: 1100, lineTotalCents: 1100, specialInstruction: null, status: 'PREPARING', foodOrderId: cooking.id, menuItemId: negroni.id },
      { quantity: 1, unitPriceCents: 900, lineTotalCents: 900, specialInstruction: null, status: 'CANCELLED', foodOrderId: cooking.id, menuItemId: tart.id },
      { quantity: 1, unitPriceCents: 2650, lineTotalCents: 2650, specialInstruction: null, status: 'SERVED', foodOrderId: settled.id, menuItemId: hake.id },
    ],
  });

  await prisma.reservationFlowTransition.createMany({
    data: [
      { reservationId: reservations[3]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { reservationId: reservations[4]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { reservationId: reservations[5]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { reservationId: reservations[5]!.id, from: 'CONFIRMED', to: 'SEATED', action: 'seat', actorId: 'seed' },
      { reservationId: reservations[5]!.id, from: 'SEATED', to: 'COMPLETED', action: 'complete', actorId: 'seed' },
    ],
  });
  await prisma.orderFlowTransition.createMany({
    data: [
      { foodOrderId: cooking.id, from: 'OPEN', to: 'IN_KITCHEN', action: 'sendToKitchen', actorId: 'seed' },
      { foodOrderId: settled.id, from: 'OPEN', to: 'IN_KITCHEN', action: 'sendToKitchen', actorId: 'seed' },
      { foodOrderId: settled.id, from: 'IN_KITCHEN', to: 'SERVED', action: 'serve', actorId: 'seed' },
      { foodOrderId: settled.id, from: 'SERVED', to: 'PAID', action: 'settle', actorId: 'seed' },
    ],
  });

  console.log(
    `Seeded restaurant: 2 staff, 5 menu items, 3 tables, ${reservations.length} reservations, 4 orders, 7 lines, 9 transition history rows`,
  );
}
