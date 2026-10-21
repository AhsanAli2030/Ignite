import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Car rental — a small rental company's back office plus one public page.
 *
 *   Car       the fleet: photo, daily rate, and a fleet `status` the rental
 *             workflow keeps current (RENTED while a car is out).
 *   Customer  the people who rent; identified by their driving licence.
 *   Rental    a customer x a car x a date range. Its lifecycle is the
 *             `rentalFlow` workflow (carrental.workflow.json):
 *             RESERVED -> PICKED_UP -> RETURNED, or RESERVED -> CANCELLED.
 *
 * The rental total is days x daily rate, computed on the SERVER
 * (`computed` + seams/carrental.seams.ts) — never typed in, never posted.
 *
 * Roles: the chassis ADMIN (owner) and USER (counter staff). Customers do not
 * sign in; visitors browse available cars anonymously at /cars (a hand-written
 * page shipped in carrental.defaults/, backed by a custom public endpoint —
 * the generator has no public page short of a full cart/checkout storefront).
 */
export const carrental: ModuleDef = {
  name: 'carrental',
  entities: [
    {
      model: 'Car',
      expose: 'crud',
      audit: true,
      fields: {
        // `name` is what every picker, table cell and card shows for a car.
        name: 'string',
        category: { values: ['ECONOMY', 'COMPACT', 'SEDAN', 'SUV', 'VAN', 'LUXURY'] },
        transmission: { values: ['AUTOMATIC', 'MANUAL'], default: 'AUTOMATIC' },
        seats: 'int=5',
        year: 'int',
        plateNumber: 'string!unique',
        photo: 'image?',
        dailyRateCents: 'money',
        description: 'text?',
        // Fleet status. AVAILABLE/MAINTENANCE/RETIRED are set by staff; RENTED
        // is set and cleared by rentalFlow's pickUp/returnCar effects. The
        // public page lists AVAILABLE cars only.
        status: { values: ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'RETIRED'], default: 'AVAILABLE' },
      },
      // Staff can look the fleet up; only the owner changes it.
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['photo', 'name', 'category', 'plateNumber', 'seats', 'dailyRateCents', 'status'],
        form: ['name', 'category', 'transmission', 'seats', 'year', 'plateNumber', 'photo', 'dailyRateCents', 'description', 'status'],
        search: ['name', 'plateNumber'],
        // World-readable whitelist. Never the plate number.
        public: ['name', 'category', 'transmission', 'seats', 'year', 'photo', 'dailyRateCents', 'description', 'status'],
      },
    },
    {
      model: 'Customer',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string',
        phone: 'string',
        driverLicenseNumber: 'string!unique',
        // Checked by rentalFlow's pickUp guard: no keys for an expired licence.
        licenseExpiresOn: 'date',
        notes: 'text?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'phone', 'driverLicenseNumber', 'licenseExpiresOn'],
        form: ['firstName', 'lastName', 'email', 'phone', 'driverLicenseNumber', 'licenseExpiresOn', 'notes'],
        dateField: 'licenseExpiresOn',
      },
    },
    {
      model: 'Rental',
      expose: 'crud',
      audit: true,
      fields: {
        // Booking reference quoted to the customer (RNT-…). First string
        // field, so it is also the rental's label wherever one is shown.
        reference: 'string!unique',
        customer: { relation: 'Customer', onDelete: 'Restrict' },
        car: { relation: 'Car', onDelete: 'Restrict' },
        pickupDate: 'date',
        // Planned return; moved to the actual day if the car comes back late.
        returnDate: 'date',
        days: 'int',
        // The car's rate when booked — a later price change does not re-price
        // an existing booking unless its car is changed.
        dailyRateCents: 'money',
        totalCents: 'money',
        pickedUpAt: 'datetime?', // stamped by rentalFlow.pickUp
        returnedAt: 'datetime?', // stamped by rentalFlow.returnCar
        notes: 'text?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN' },
      ui: {
        list: ['reference', 'customer', 'car', 'pickupDate', 'returnDate', 'days', 'totalCents'],
        form: ['customer', 'car', 'pickupDate', 'returnDate', 'notes'],
        dateField: 'pickupDate',
      },
      // Server-filled, stripped from create/update payloads. totalCents =
      // days x dailyRateCents; the seams also refuse impossible or
      // double-booked date ranges (the only create-time server hook there is).
      computed: ['reference', 'days', 'dailyRateCents', 'totalCents'],
    },
  ],
  nav: {
    section: 'Car Rental',
    items: [
      { label: 'Rentals', to: 'rental', roles: ['ADMIN', 'USER'] },
      { label: 'Customers', to: 'customer', roles: ['ADMIN', 'USER'] },
      { label: 'Fleet', to: 'car', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
