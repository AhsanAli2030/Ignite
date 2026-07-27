import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "restaurant" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedRestaurant(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.orderLine.deleteMany();
  await prisma.foodOrder.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.diningTable.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.staffMember.deleteMany();

  const [burrata, croquettes, seabass, ragu, risotto, ribeye, greens, focaccia, tart, sorbet, negroni, vermentino] =
    await Promise.all([
      prisma.menuItem.create({
        data: {
          name: 'Burrata, Heritage Tomato & Basil',
          description: 'Puglian burrata, marinated heritage tomatoes, torn basil, aged balsamic.',
          category: 'STARTER',
          priceCents: 1400,
          prepMinutes: 6,
          calories: 380,
          isVegetarian: true,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Salt Cod Croquettes',
          description: 'Four croquettes, smoked paprika aioli.',
          category: 'STARTER',
          priceCents: 1150,
          prepMinutes: 9,
          calories: 440,
          spiceLevel: 1,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Line-Caught Sea Bass',
          description: 'Whole fillet, brown shrimp butter, samphire, new potatoes.',
          category: 'MAIN',
          priceCents: 2650,
          prepMinutes: 18,
          calories: 620,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Eight-Hour Beef Shin Ragù',
          description: 'Pappardelle, slow-braised shin, gremolata, aged parmesan.',
          category: 'MAIN',
          priceCents: 2200,
          prepMinutes: 14,
          calories: 890,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Wild Mushroom Risotto',
          description: 'Carnaroli, girolles, truffle oil, aged pecorino.',
          category: 'MAIN',
          priceCents: 1950,
          prepMinutes: 20,
          calories: 710,
          isVegetarian: true,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Dry-Aged Ribeye, 400g',
          description: '45-day aged, bone marrow butter, triple-cooked chips. Served pink unless requested.',
          category: 'MAIN',
          priceCents: 4200,
          prepMinutes: 25,
          calories: 1240,
          isAvailable: false,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Charred Tenderstem, Chilli & Lemon',
          category: 'SIDE',
          priceCents: 750,
          prepMinutes: 7,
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
          name: 'Rosemary Focaccia',
          category: 'SIDE',
          priceCents: 550,
          prepMinutes: 4,
          calories: 320,
          isVegetarian: true,
          isVegan: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Salted Caramel Tart',
          description: 'Dark chocolate ganache, crème fraîche.',
          category: 'DESSERT',
          priceCents: 950,
          prepMinutes: 5,
          calories: 560,
          isVegetarian: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Blood Orange Sorbet',
          category: 'DESSERT',
          priceCents: 700,
          prepMinutes: 3,
          calories: 150,
          isVegetarian: true,
          isVegan: true,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Negroni',
          description: 'Equal parts, stirred, orange peel.',
          category: 'DRINK',
          priceCents: 1100,
          prepMinutes: 3,
          calories: 210,
          isVegetarian: true,
          isVegan: true,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
      prisma.menuItem.create({
        data: {
          name: 'Vermentino, Sardinia (175ml)',
          category: 'DRINK',
          priceCents: 900,
          prepMinutes: 2,
          calories: 140,
          isVegetarian: true,
          isVegan: true,
          isGlutenFree: true,
          isAvailable: true,
        },
      }),
    ]);

  const [t1, t4, t7, t12, bar2, snug] = await Promise.all([
    prisma.diningTable.create({
      data: { tableNumber: 'T-01', zone: 'MAIN_FLOOR', seats: 2, status: 'OCCUPIED' },
    }),
    prisma.diningTable.create({
      data: { tableNumber: 'T-04', zone: 'MAIN_FLOOR', seats: 4, status: 'OCCUPIED' },
    }),
    prisma.diningTable.create({
      data: {
        tableNumber: 'T-07',
        zone: 'TERRACE',
        seats: 4,
        status: 'RESERVED',
        notes: 'Heater needs replacing — avoid in cold weather.',
      },
    }),
    prisma.diningTable.create({
      data: { tableNumber: 'T-12', zone: 'TERRACE', seats: 6, status: 'AVAILABLE' },
    }),
    prisma.diningTable.create({
      data: { tableNumber: 'B-02', zone: 'BAR', seats: 2, status: 'AVAILABLE' },
    }),
    prisma.diningTable.create({
      data: {
        tableNumber: 'P-01',
        zone: 'PRIVATE_ROOM',
        seats: 12,
        status: 'OUT_OF_SERVICE',
        notes: 'Ceiling repair booked for 3 August. Do not seat.',
      },
    }),
  ]);

  const [mireille, jonas, ade, saoirse, hugo] = await Promise.all([
    prisma.staffMember.create({
      data: {
        firstName: 'Mireille',
        lastName: 'Lambert',
        email: 'mireille.lambert@restaurant.dev',
        phone: '+1-555-0901',
        jobRole: 'MANAGER',
        hireDate: new Date('2017-02-06'),
        hourlyRateCents: 3200,
        status: 'ACTIVE',
        notes: 'Runs Friday and Saturday service. Holds the wine list.',
      },
    }),
    prisma.staffMember.create({
      data: {
        firstName: 'Jonas',
        lastName: 'Berg',
        email: 'jonas.berg@restaurant.dev',
        phone: '+1-555-0902',
        jobRole: 'CHEF',
        hireDate: new Date('2019-08-12'),
        hourlyRateCents: 3800,
        status: 'ACTIVE',
        notes: 'Head chef. Sets the specials board each morning.',
      },
    }),
    prisma.staffMember.create({
      data: {
        firstName: 'Adeola',
        lastName: 'Bankole',
        email: 'adeola.bankole@restaurant.dev',
        phone: '+1-555-0903',
        jobRole: 'SERVER',
        hireDate: new Date('2023-04-03'),
        hourlyRateCents: 1800,
        status: 'ACTIVE',
      },
    }),
    prisma.staffMember.create({
      data: {
        firstName: 'Saoirse',
        lastName: 'Byrne',
        email: 'saoirse.byrne@restaurant.dev',
        phone: '+1-555-0904',
        jobRole: 'BARTENDER',
        hireDate: new Date('2022-10-17'),
        hourlyRateCents: 2000,
        status: 'ACTIVE',
      },
    }),
    prisma.staffMember.create({
      data: {
        firstName: 'Hugo',
        lastName: 'Marchetti',
        email: 'hugo.marchetti@restaurant.dev',
        phone: '+1-555-0905',
        jobRole: 'SOUS_CHEF',
        hireDate: new Date('2021-05-24'),
        hourlyRateCents: 2600,
        status: 'ON_LEAVE',
        notes: 'Signed off until mid-August.',
      },
    }),
  ]);

  await Promise.all([
    prisma.reservation.create({
      data: {
        guestName: 'Priyanka Nair',
        guestPhone: '+1-555-1001',
        guestEmail: 'p.nair@example.com',
        partySize: 4,
        reservedFor: new Date('2026-07-27T19:30:00Z'),
        status: 'SEATED',
        diningTableId: t4.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Callum Reid',
        guestPhone: '+1-555-1002',
        partySize: 2,
        reservedFor: new Date('2026-07-27T20:00:00Z'),
        status: 'SEATED',
        diningTableId: t1.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Beatriz Fonseca',
        guestPhone: '+1-555-1003',
        guestEmail: 'b.fonseca@example.com',
        partySize: 4,
        reservedFor: new Date('2026-07-27T21:00:00Z'),
        status: 'CONFIRMED',
        specialRequests: 'Terrace if the weather holds. One high chair needed.',
        diningTableId: t7.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Anders Holm',
        guestEmail: 'a.holm@example.com',
        partySize: 6,
        reservedFor: new Date('2026-07-28T19:00:00Z'),
        status: 'PENDING',
        specialRequests: 'Birthday — will bring a cake, needs plates and candles.',
        diningTableId: t12.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Ruth Mensah',
        guestPhone: '+1-555-1005',
        partySize: 2,
        reservedFor: new Date('2026-07-26T18:30:00Z'),
        status: 'COMPLETED',
        diningTableId: bar2.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Viktor Sørensen',
        guestPhone: '+1-555-1006',
        partySize: 2,
        reservedFor: new Date('2026-07-25T20:30:00Z'),
        status: 'NO_SHOW',
        diningTableId: t1.id,
      },
    }),
    prisma.reservation.create({
      data: {
        guestName: 'Delphine Aubert',
        guestPhone: '+1-555-1007',
        partySize: 8,
        reservedFor: new Date('2026-07-24T19:00:00Z'),
        status: 'CANCELLED',
        specialRequests: 'Cancelled — private room out of service.',
        diningTableId: t12.id,
      },
    }),
  ]);

  const [order41, order42, order43, order44] = await Promise.all([
    prisma.foodOrder.create({
      data: {
        orderNumber: 'ORD-2041',
        placedAt: new Date('2026-07-27T19:42:00Z'),
        orderType: 'DINE_IN',
        status: 'IN_KITCHEN',
        totalCents: 9250,
        diningTableId: t4.id,
        serverId: ade.id,
      },
    }),
    prisma.foodOrder.create({
      data: {
        orderNumber: 'ORD-2042',
        placedAt: new Date('2026-07-27T20:10:00Z'),
        orderType: 'DINE_IN',
        status: 'SERVED',
        totalCents: 5300,
        notes: 'One guest gluten-free — flagged to the pass.',
        diningTableId: t1.id,
        serverId: ade.id,
      },
    }),
    prisma.foodOrder.create({
      data: {
        orderNumber: 'ORD-2043',
        placedAt: new Date('2026-07-27T19:05:00Z'),
        orderType: 'TAKEAWAY',
        status: 'PAID',
        totalCents: 3350,
        notes: 'Collection at 19:45.',
        serverId: saoirse.id,
      },
    }),
    prisma.foodOrder.create({
      data: {
        orderNumber: 'ORD-2044',
        placedAt: new Date('2026-07-27T18:20:00Z'),
        orderType: 'DELIVERY',
        status: 'CANCELLED',
        totalCents: 4200,
        notes: 'Cancelled — ribeye unavailable and the guest declined a substitute.',
        serverId: mireille.id,
      },
    }),
  ]);

  await Promise.all([
    // ORD-2041 — table of four, still with the kitchen.
    prisma.orderLine.create({
      data: {
        quantity: 2,
        unitPriceCents: 1400,
        lineTotalCents: 2800,
        status: 'SERVED',
        foodOrderId: order41.id,
        menuItemId: burrata.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 2200,
        lineTotalCents: 2200,
        status: 'PREPARING',
        foodOrderId: order41.id,
        menuItemId: ragu.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 2650,
        lineTotalCents: 2650,
        specialInstruction: 'No samphire',
        status: 'PREPARING',
        foodOrderId: order41.id,
        menuItemId: seabass.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 2,
        unitPriceCents: 750,
        lineTotalCents: 1500,
        status: 'READY',
        foodOrderId: order41.id,
        menuItemId: greens.id,
      },
    }),
    // ORD-2042 — couple at T-01, all served.
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 1950,
        lineTotalCents: 1950,
        status: 'SERVED',
        foodOrderId: order42.id,
        menuItemId: risotto.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 2650,
        lineTotalCents: 2650,
        specialInstruction: 'Gluten-free — separate pass',
        status: 'SERVED',
        foodOrderId: order42.id,
        menuItemId: seabass.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 700,
        lineTotalCents: 700,
        status: 'ORDERED',
        foodOrderId: order42.id,
        menuItemId: sorbet.id,
      },
    }),
    // ORD-2043 — takeaway, paid.
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 2200,
        lineTotalCents: 2200,
        status: 'SERVED',
        foodOrderId: order43.id,
        menuItemId: ragu.id,
      },
    }),
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 1150,
        lineTotalCents: 1150,
        status: 'SERVED',
        foodOrderId: order43.id,
        menuItemId: croquettes.id,
      },
    }),
    // ORD-2044 — cancelled delivery.
    prisma.orderLine.create({
      data: {
        quantity: 1,
        unitPriceCents: 4200,
        lineTotalCents: 4200,
        specialInstruction: 'Medium rare',
        status: 'CANCELLED',
        foodOrderId: order44.id,
        menuItemId: ribeye.id,
      },
    }),
  ]);

  console.log(
    'Seeded restaurant: 12 menu items, 6 tables, 5 staff, 7 reservations, 4 orders, 10 order lines',
  );
}
