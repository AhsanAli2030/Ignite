import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Restaurant management — the menu, the floor plan, reservations, and the
 * orders that run against a table.
 *
 * Model names avoid SQL keywords (`DiningTable`, `FoodOrder` rather than
 * `Table`/`Order`) and the models already owned by the realty and clinic
 * modules — Prisma shares one model namespace across the whole schema.
 * `StaffMember` rather than `Staff` so the generated list heading pluralizes
 * to "Staff Members" instead of "Staffs".
 */
export const restaurant: ModuleDef = {
  name: 'restaurant',
  entities: [
    {
      model: 'MenuItem',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        description: 'text?',
        category: { values: ['STARTER', 'MAIN', 'SIDE', 'DESSERT', 'DRINK'] },
        priceCents: 'money',
        prepMinutes: 'int',
        calories: 'int?',
        spiceLevel: 'int=0',
        isVegetarian: 'boolean=false',
        isVegan: 'boolean=false',
        isGlutenFree: 'boolean=false',
        isAvailable: 'boolean=true',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'category', 'priceCents', 'prepMinutes', 'isVegetarian', 'isGlutenFree', 'isAvailable'],
        form: [
          'name',
          'description',
          'category',
          'priceCents',
          'prepMinutes',
          'calories',
          'spiceLevel',
          'isVegetarian',
          'isVegan',
          'isGlutenFree',
          'isAvailable',
        ],
      },
      // Was `dietaryBadges`, which named no field — `<field>Label` is the only
      // wired seam shape, so it scaffolded a stub with no generated call site.
      // The dietary flags are three separate booleans with their own columns;
      // `category` is the field a menu actually needs collapsing into a badge.
      seams: ['categoryLabel'],
    },
    {
      model: 'DiningTable',
      expose: 'crud',
      audit: true,
      fields: {
        tableNumber: 'string!unique',
        zone: { values: ['MAIN_FLOOR', 'TERRACE', 'BAR', 'PRIVATE_ROOM'] },
        seats: 'int',
        status: { values: ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE'] },
        notes: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['tableNumber', 'zone', 'seats', 'status'],
        form: ['tableNumber', 'zone', 'seats', 'status', 'notes'],
      },
    },
    {
      model: 'StaffMember',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        jobRole: { values: ['SERVER', 'HOST', 'BARTENDER', 'CHEF', 'SOUS_CHEF', 'MANAGER'] },
        hireDate: 'date',
        hourlyRateCents: 'money',
        status: { values: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'] },
        notes: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'jobRole', 'hireDate', 'hourlyRateCents', 'status'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'jobRole',
          'hireDate',
          'hourlyRateCents',
          'status',
          'notes',
        ],
      },
    },
    {
      model: 'Reservation',
      expose: 'crud',
      audit: true,
      fields: {
        guestName: 'string',
        guestPhone: 'string?',
        guestEmail: 'string?',
        partySize: 'int',
        reservedFor: 'datetime',
        // The booking lifecycle is a WORKFLOW (restaurant.workflow.json's
        // reservationFlow) — the generated `state` column replaces the old
        // authored status enum and now settles the table alongside it.
        specialRequests: 'text?',
        diningTable: { relation: 'DiningTable', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['reservedFor', 'guestName', 'partySize', 'diningTable'],
        form: [
          'guestName',
          'guestPhone',
          'guestEmail',
          'partySize',
          'reservedFor',
          'diningTable',
          'specialRequests',
        ],
      },
    },
    {
      model: 'FoodOrder',
      expose: 'crud',
      audit: true,
      fields: {
        orderNumber: 'string!unique',
        placedAt: 'datetime=now',
        orderType: { values: ['DINE_IN', 'TAKEAWAY', 'DELIVERY'] },
        // The ticket lifecycle is a WORKFLOW (restaurant.workflow.json's
        // orderFlow) — the generated `state` column replaces the old authored
        // status enum and drives the order's LINES with it.
        totalCents: 'money',
        notes: 'text?',
        // SetNull: a takeaway or delivery order has no table, and the FK must be
        // nullable for that referential action.
        diningTable: { relation: 'DiningTable', onDelete: 'SetNull' },
        server: { relation: 'StaffMember', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['orderNumber', 'placedAt', 'orderType', 'diningTable', 'server', 'totalCents'],
        form: ['orderNumber', 'placedAt', 'orderType', 'diningTable', 'server', 'totalCents', 'notes'],
      },
    },
    {
      model: 'OrderLine',
      expose: 'crud',
      audit: false,
      fields: {
        quantity: 'int=1',
        unitPriceCents: 'money',
        lineTotalCents: 'money',
        specialInstruction: 'string?',
        status: { values: ['ORDERED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'] },
        foodOrder: { relation: 'FoodOrder', onDelete: 'Cascade' },
        menuItem: { relation: 'MenuItem', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['foodOrder', 'menuItem', 'quantity', 'lineTotalCents', 'status'],
        form: ['foodOrder', 'menuItem', 'quantity', 'unitPriceCents', 'lineTotalCents', 'status', 'specialInstruction'],
      },
    },
  ],
  nav: {
    section: 'Restaurant',
    items: [
      { label: 'Menu', to: 'menu-item', roles: ['ADMIN'] },
      { label: 'Tables', to: 'dining-table', roles: ['ADMIN'] },
      { label: 'Reservations', to: 'reservation', roles: ['ADMIN'] },
      { label: 'Orders', to: 'food-order', roles: ['ADMIN'] },
      { label: 'Order Lines', to: 'order-line', roles: ['ADMIN'] },
      { label: 'Staff', to: 'staff-member', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
