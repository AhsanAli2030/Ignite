import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "restaurant" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 *
 * Idempotent: menu items, tables and staff key off their natural keys;
 * orders key off orderNumber and rebuild their lines each run.
 */
export async function seedRestaurant(prisma: PrismaClient) {
  const menu = [
    { name: 'Charred Padrón Peppers', category: 'STARTER', priceCents: 900, prepMinutes: 8, calories: 180, spiceLevel: 2, isVegetarian: true, isVegan: true, isGlutenFree: true, description: 'Blistered in the wood oven, sea salt, lemon.' },
    { name: 'Burrata & Heirloom Tomato', category: 'STARTER', priceCents: 1450, prepMinutes: 6, calories: 420, isVegetarian: true, isGlutenFree: true, description: 'Basil oil, aged balsamic, grilled sourdough on the side.' },
    { name: 'Crispy Calamari', category: 'STARTER', priceCents: 1350, prepMinutes: 12, calories: 510, spiceLevel: 1, description: 'Lemon aioli, pickled chilli.' },
    { name: 'Dry-Aged Ribeye', category: 'MAIN', priceCents: 4200, prepMinutes: 25, calories: 980, isGlutenFree: true, description: '350g, 40-day aged, bone marrow butter.' },
    { name: 'Wood-Fired Margherita', category: 'MAIN', priceCents: 1650, prepMinutes: 14, calories: 760, isVegetarian: true, description: 'San Marzano, fior di latte, basil.' },
    { name: 'Miso Black Cod', category: 'MAIN', priceCents: 3400, prepMinutes: 22, calories: 540, isGlutenFree: true, description: 'Three-day marinade, pickled ginger.' },
    { name: 'Wild Mushroom Risotto', category: 'MAIN', priceCents: 2200, prepMinutes: 20, calories: 690, isVegetarian: true, isGlutenFree: true, description: 'Carnaroli, porcini, aged parmesan.' },
    { name: 'Green Harissa Cauliflower', category: 'MAIN', priceCents: 1900, prepMinutes: 18, calories: 430, spiceLevel: 3, isVegetarian: true, isVegan: true, isGlutenFree: true, description: 'Whole roasted, herb tahini, dukkah.' },
    { name: 'Truffle Fries', category: 'SIDE', priceCents: 850, prepMinutes: 7, calories: 520, isVegetarian: true, description: 'Parmesan, chives, truffle oil.' },
    { name: 'Charred Tenderstem', category: 'SIDE', priceCents: 750, prepMinutes: 6, calories: 140, isVegetarian: true, isVegan: true, isGlutenFree: true },
    { name: 'Chocolate Fondant', category: 'DESSERT', priceCents: 1100, prepMinutes: 15, calories: 620, isVegetarian: true, description: 'Salted caramel, vanilla bean ice cream.' },
    { name: 'Lemon Posset', category: 'DESSERT', priceCents: 950, prepMinutes: 5, calories: 380, isVegetarian: true, isGlutenFree: true },
    { name: 'Negroni', category: 'DRINK', priceCents: 1400, prepMinutes: 4, calories: 210, isVegan: true, isGlutenFree: true },
    { name: 'House Red — Rioja Crianza', category: 'DRINK', priceCents: 1200, prepMinutes: 2, calories: 160, isVegan: true, isGlutenFree: true },
    { name: 'Sparkling Water', category: 'DRINK', priceCents: 450, prepMinutes: 1, calories: 0, isVegan: true, isGlutenFree: true, isAvailable: false },
  ] as const;

  const menuItems: Record<string, string> = {};
  for (const item of menu) {
    const existing = await prisma.menuItem.findFirst({ where: { name: item.name } });
    const row = existing
      ? await prisma.menuItem.update({ where: { id: existing.id }, data: item as never })
      : await prisma.menuItem.create({ data: item as never });
    menuItems[item.name] = row.id;
  }

  const tables = [
    { tableNumber: 'T1', zone: 'MAIN_FLOOR', seats: 2, status: 'OCCUPIED' },
    { tableNumber: 'T2', zone: 'MAIN_FLOOR', seats: 4, status: 'AVAILABLE' },
    { tableNumber: 'T3', zone: 'MAIN_FLOOR', seats: 4, status: 'RESERVED' },
    { tableNumber: 'T4', zone: 'MAIN_FLOOR', seats: 6, status: 'OCCUPIED' },
    { tableNumber: 'T5', zone: 'MAIN_FLOOR', seats: 2, status: 'OUT_OF_SERVICE', notes: 'Wobbly leg — maintenance booked Friday.' },
    { tableNumber: 'P1', zone: 'TERRACE', seats: 4, status: 'AVAILABLE', notes: 'Heater overhead.' },
    { tableNumber: 'P2', zone: 'TERRACE', seats: 8, status: 'RESERVED' },
    { tableNumber: 'B1', zone: 'BAR', seats: 2, status: 'OCCUPIED' },
    { tableNumber: 'B2', zone: 'BAR', seats: 2, status: 'AVAILABLE' },
    { tableNumber: 'PR1', zone: 'PRIVATE_ROOM', seats: 12, status: 'RESERVED', notes: 'Projector + separate sound.' },
  ] as const;

  const diningTables: Record<string, string> = {};
  for (const t of tables) {
    const row = await prisma.diningTable.upsert({
      where: { tableNumber: t.tableNumber },
      update: t as never,
      create: t as never,
    });
    diningTables[t.tableNumber] = row.id;
  }

  const staff = [
    { firstName: 'Nadia', lastName: 'Okafor', email: 'nadia.okafor@codecraft.dev', phone: '+1 415 555 0142', jobRole: 'MANAGER', hireDate: new Date('2021-03-15'), hourlyRateCents: 4200, status: 'ACTIVE' },
    { firstName: 'Marco', lastName: 'Bellini', email: 'marco.bellini@codecraft.dev', phone: '+1 415 555 0177', jobRole: 'CHEF', hireDate: new Date('2020-09-01'), hourlyRateCents: 3900, status: 'ACTIVE' },
    { firstName: 'Priya', lastName: 'Raghavan', email: 'priya.raghavan@codecraft.dev', phone: '+1 415 555 0119', jobRole: 'SOUS_CHEF', hireDate: new Date('2022-06-20'), hourlyRateCents: 2900, status: 'ACTIVE' },
    { firstName: 'Tom', lastName: 'Whitaker', email: 'tom.whitaker@codecraft.dev', phone: '+1 415 555 0163', jobRole: 'SERVER', hireDate: new Date('2023-02-06'), hourlyRateCents: 1800, status: 'ACTIVE' },
    { firstName: 'Aisha', lastName: 'Karim', email: 'aisha.karim@codecraft.dev', phone: '+1 415 555 0188', jobRole: 'SERVER', hireDate: new Date('2023-11-13'), hourlyRateCents: 1750, status: 'ACTIVE' },
    { firstName: 'Diego', lastName: 'Salas', email: 'diego.salas@codecraft.dev', jobRole: 'BARTENDER', hireDate: new Date('2022-01-10'), hourlyRateCents: 2100, status: 'ACTIVE' },
    { firstName: 'Hannah', lastName: 'Lund', email: 'hannah.lund@codecraft.dev', phone: '+1 415 555 0125', jobRole: 'HOST', hireDate: new Date('2024-04-02'), hourlyRateCents: 1650, status: 'ON_LEAVE', notes: 'Parental leave until September.' },
    { firstName: 'Ken', lastName: 'Mori', email: 'ken.mori@codecraft.dev', jobRole: 'SERVER', hireDate: new Date('2019-07-22'), hourlyRateCents: 1900, status: 'INACTIVE', notes: 'Left for culinary school.' },
  ] as const;

  const staffMembers: Record<string, string> = {};
  for (const s of staff) {
    const row = await prisma.staffMember.upsert({
      where: { email: s.email },
      update: s as never,
      create: s as never,
    });
    staffMembers[s.email] = row.id;
  }

  const reservations = [
    { guestName: 'Elena Fischer', guestPhone: '+1 415 555 0201', guestEmail: 'elena.fischer@example.com', partySize: 4, reservedFor: new Date('2026-07-27T19:00:00Z'), status: 'CONFIRMED', diningTableId: diningTables.T3 },
    { guestName: 'Rahul Mehta', guestPhone: '+1 415 555 0233', partySize: 8, reservedFor: new Date('2026-07-27T20:30:00Z'), status: 'CONFIRMED', specialRequests: 'Birthday — candle with dessert.', diningTableId: diningTables.P2 },
    { guestName: 'Northwind Offsite', guestEmail: 'events@northwind.example', partySize: 12, reservedFor: new Date('2026-07-28T12:00:00Z'), status: 'PENDING', specialRequests: 'Set menu, two vegan guests.', diningTableId: diningTables.PR1 },
    { guestName: 'Sofia Marchetti', guestPhone: '+1 415 555 0244', partySize: 2, reservedFor: new Date('2026-07-26T18:30:00Z'), status: 'COMPLETED', diningTableId: diningTables.T1 },
    { guestName: 'Ben Adeyemi', guestPhone: '+1 415 555 0255', partySize: 6, reservedFor: new Date('2026-07-26T21:00:00Z'), status: 'NO_SHOW', diningTableId: diningTables.T4 },
    { guestName: 'Claire Dubois', guestEmail: 'claire.dubois@example.com', partySize: 2, reservedFor: new Date('2026-07-29T19:45:00Z'), status: 'CANCELLED', diningTableId: diningTables.B2 },
    { guestName: 'Jonas Berg', guestPhone: '+1 415 555 0266', partySize: 6, reservedFor: new Date('2026-07-27T18:00:00Z'), status: 'SEATED', diningTableId: diningTables.T4 },
  ] as const;

  for (const r of reservations) {
    const existing = await prisma.reservation.findFirst({
      where: { guestName: r.guestName, reservedFor: r.reservedFor },
    });
    if (existing) {
      await prisma.reservation.update({ where: { id: existing.id }, data: r as never });
    } else {
      await prisma.reservation.create({ data: r as never });
    }
  }

  const priceOf = (name: string) => menu.find((m) => m.name === name)!.priceCents;

  const orders = [
    {
      orderNumber: 'ORD-1041',
      placedAt: new Date('2026-07-27T18:12:00Z'),
      orderType: 'DINE_IN',
      status: 'IN_KITCHEN',
      diningTableId: diningTables.T4,
      serverId: staffMembers['tom.whitaker@codecraft.dev'],
      notes: null,
      lines: [
        { item: 'Dry-Aged Ribeye', quantity: 2, status: 'PREPARING', specialInstruction: 'One medium-rare, one medium.' },
        { item: 'Truffle Fries', quantity: 2, status: 'READY', specialInstruction: null },
        { item: 'House Red — Rioja Crianza', quantity: 3, status: 'SERVED', specialInstruction: null },
      ],
    },
    {
      orderNumber: 'ORD-1042',
      placedAt: new Date('2026-07-27T18:25:00Z'),
      orderType: 'DINE_IN',
      status: 'OPEN',
      diningTableId: diningTables.T1,
      serverId: staffMembers['aisha.karim@codecraft.dev'],
      notes: null,
      lines: [
        { item: 'Burrata & Heirloom Tomato', quantity: 1, status: 'ORDERED', specialInstruction: 'No balsamic.' },
        { item: 'Wild Mushroom Risotto', quantity: 1, status: 'ORDERED', specialInstruction: null },
        { item: 'Sparkling Water', quantity: 1, status: 'ORDERED', specialInstruction: null },
      ],
    },
    {
      orderNumber: 'ORD-1043',
      placedAt: new Date('2026-07-27T17:50:00Z'),
      orderType: 'DINE_IN',
      status: 'SERVED',
      diningTableId: diningTables.B1,
      serverId: staffMembers['diego.salas@codecraft.dev'],
      notes: null,
      lines: [
        { item: 'Negroni', quantity: 2, status: 'SERVED', specialInstruction: null },
        { item: 'Crispy Calamari', quantity: 1, status: 'SERVED', specialInstruction: null },
      ],
    },
    {
      orderNumber: 'ORD-1044',
      placedAt: new Date('2026-07-27T17:05:00Z'),
      orderType: 'TAKEAWAY',
      status: 'PAID',
      diningTableId: null,
      serverId: staffMembers['aisha.karim@codecraft.dev'],
      notes: 'Collected at the host stand.',
      lines: [
        { item: 'Wood-Fired Margherita', quantity: 2, status: 'SERVED', specialInstruction: null },
        { item: 'Charred Tenderstem', quantity: 1, status: 'SERVED', specialInstruction: null },
      ],
    },
    {
      orderNumber: 'ORD-1045',
      placedAt: new Date('2026-07-27T18:40:00Z'),
      orderType: 'DELIVERY',
      status: 'IN_KITCHEN',
      diningTableId: null,
      serverId: staffMembers['tom.whitaker@codecraft.dev'],
      notes: 'Courier ETA 19:15 — 44 Bellhaven St.',
      lines: [
        { item: 'Green Harissa Cauliflower', quantity: 1, status: 'PREPARING', specialInstruction: 'Extra harissa.' },
        { item: 'Charred Padrón Peppers', quantity: 2, status: 'READY', specialInstruction: null },
        { item: 'Lemon Posset', quantity: 2, status: 'ORDERED', specialInstruction: null },
      ],
    },
    {
      orderNumber: 'ORD-1046',
      placedAt: new Date('2026-07-26T20:10:00Z'),
      orderType: 'DINE_IN',
      status: 'CANCELLED',
      diningTableId: diningTables.T2,
      serverId: staffMembers['tom.whitaker@codecraft.dev'],
      notes: 'Guest left before service.',
      lines: [{ item: 'Miso Black Cod', quantity: 1, status: 'CANCELLED', specialInstruction: null }],
    },
  ] as const;

  for (const o of orders) {
    const lines = o.lines.map((l) => {
      const unitPriceCents = priceOf(l.item);
      return {
        menuItemId: menuItems[l.item],
        quantity: l.quantity,
        unitPriceCents,
        lineTotalCents: unitPriceCents * l.quantity,
        status: l.status,
        specialInstruction: l.specialInstruction,
      };
    });
    const totalCents = lines
      .filter((l) => l.status !== 'CANCELLED')
      .reduce((sum, l) => sum + l.lineTotalCents, 0);

    const data = {
      orderNumber: o.orderNumber,
      placedAt: o.placedAt,
      orderType: o.orderType,
      status: o.status,
      totalCents,
      notes: o.notes,
      diningTableId: o.diningTableId,
      serverId: o.serverId,
    };

    const order = await prisma.foodOrder.upsert({
      where: { orderNumber: o.orderNumber },
      update: data as never,
      create: data as never,
    });
    await prisma.orderLine.deleteMany({ where: { foodOrderId: order.id } });
    await prisma.orderLine.createMany({
      data: lines.map((l) => ({ ...l, foodOrderId: order.id })) as never,
    });
  }

  console.log(
    `Seeded restaurant: ${menu.length} menu items, ${tables.length} tables, ${staff.length} staff, ${reservations.length} reservations, ${orders.length} orders`,
  );
}
