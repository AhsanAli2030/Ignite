import type { PrismaClient } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's UTC calendar day plus `offset` days — rentals are seeded relative
 *  to the install date so the desk always has a pickup due today, a car out,
 *  one overdue, and a future booking. */
function day(offset: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + offset * DAY_MS);
}

/** Same rule as the module's compute seam: whole days, minimum one. */
function billableDays(pickup: Date, ret: Date): number {
  return Math.max(1, Math.round((ret.getTime() - pickup.getTime()) / DAY_MS));
}

/**
 * Seeded car photos — small SVGs written into the upload dir rather than
 * binaries in the repo. The key matches `saveUpload`'s shape, so each behaves
 * like an uploaded file: shown in the back office through the guarded proxy,
 * on /cars through the public photo route, replaceable from the Car form.
 */
async function seedCarPhoto(slug: string, from: string, to: string): Promise<string> {
  const key = `seed-car-${slug}.svg`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300" role="img">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/>` +
    `</linearGradient></defs>` +
    `<rect width="480" height="300" fill="url(#g)"/>` +
    // A simple side-on car: body, cabin, two wheels.
    `<path d="M70 190 L110 150 L170 120 L300 120 L360 150 L410 160 Q430 165 430 185 L430 200 L70 200 Z" fill="rgba(255,255,255,0.92)"/>` +
    `<path d="M180 130 L290 130 L335 155 L150 155 Z" fill="rgba(0,0,0,0.18)"/>` +
    `<circle cx="150" cy="202" r="28" fill="#1f2937"/><circle cx="150" cy="202" r="12" fill="#e5e7eb"/>` +
    `<circle cx="350" cy="202" r="28" fill="#1f2937"/><circle cx="350" cy="202" r="12" fill="#e5e7eb"/>` +
    `</svg>`;
  const root = resolve(process.env.UPLOAD_DIR ?? './uploads');
  await mkdir(root, { recursive: true });
  await writeFile(join(root, key), svg, 'utf8');
  return key;
}

/**
 * [owned] Seed fixtures for the "carrental" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * A small fleet in every fleet status, four customers (one licence about to
 * lapse), and rentals in every rentalFlow state — with history rows — so the
 * Rental Desk, the workflow diagram and the public /cars page all have
 * something to show on first boot. Sequential writes on purpose (parallel
 * inserts have deadlocked MySQL seeds before). Idempotent: skips when the
 * first car exists.
 */
export async function seedCarrental(prisma: PrismaClient) {
  if (await prisma.car.findFirst({ where: { plateNumber: 'CR-101' } })) {
    console.log('Seeded carrental (already present)');
    return;
  }

  const fleet = [
    { key: 'corolla', name: 'Toyota Corolla', category: 'COMPACT', transmission: 'AUTOMATIC', seats: 5, year: 2023, plateNumber: 'CR-101', dailyRateCents: 4500, status: 'AVAILABLE', colors: ['#2563eb', '#60a5fa'], description: 'Easy to park, frugal on fuel — the city all-rounder.' },
    { key: 'civic', name: 'Honda Civic', category: 'SEDAN', transmission: 'MANUAL', seats: 5, year: 2022, plateNumber: 'CR-102', dailyRateCents: 5200, status: 'AVAILABLE', colors: ['#dc2626', '#f97316'], description: 'Roomy sedan with a big boot for weekend trips.' },
    { key: 'rav4', name: 'Toyota RAV4', category: 'SUV', transmission: 'AUTOMATIC', seats: 5, year: 2024, plateNumber: 'CR-103', dailyRateCents: 7900, status: 'RENTED', colors: ['#059669', '#34d399'], description: 'Hybrid SUV, all-wheel drive.' },
    { key: 'golf', name: 'Volkswagen Golf', category: 'ECONOMY', transmission: 'MANUAL', seats: 5, year: 2021, plateNumber: 'CR-104', dailyRateCents: 3900, status: 'RENTED', colors: ['#7c3aed', '#a78bfa'], description: 'Reliable hatchback at our lowest rate.' },
    { key: 'transit', name: 'Ford Transit Van', category: 'VAN', transmission: 'MANUAL', seats: 3, year: 2020, plateNumber: 'CR-105', dailyRateCents: 9500, status: 'MAINTENANCE', colors: ['#475569', '#94a3b8'], description: 'For moving day: 11 m³ of cargo space.' },
    { key: 'bmw5', name: 'BMW 5 Series', category: 'LUXURY', transmission: 'AUTOMATIC', seats: 5, year: 2024, plateNumber: 'CR-106', dailyRateCents: 14900, status: 'AVAILABLE', colors: ['#0f172a', '#334155'], description: 'Business trips and special occasions.' },
    { key: 'fiesta', name: 'Ford Fiesta', category: 'ECONOMY', transmission: 'MANUAL', seats: 4, year: 2014, plateNumber: 'CR-107', dailyRateCents: 2900, status: 'RETIRED', colors: ['#ca8a04', '#facc15'], description: 'Retired from the fleet.' },
  ] as const;

  const cars: Record<string, { id: string; dailyRateCents: number }> = {};
  for (const c of fleet) {
    const car = await prisma.car.create({
      data: {
        name: c.name,
        category: c.category,
        transmission: c.transmission,
        seats: c.seats,
        year: c.year,
        plateNumber: c.plateNumber,
        dailyRateCents: c.dailyRateCents,
        status: c.status,
        description: c.description,
        photo: await seedCarPhoto(c.key, c.colors[0], c.colors[1]),
      },
      select: { id: true, dailyRateCents: true },
    });
    cars[c.key] = car;
  }

  const people = [
    { key: 'maria', firstName: 'Maria', lastName: 'Lopez', email: 'maria.lopez@example.com', phone: '+1 555 0101', driverLicenseNumber: 'DL-48213', licenseExpiresOn: day(900) },
    { key: 'james', firstName: 'James', lastName: 'Okafor', email: 'james.okafor@example.com', phone: '+1 555 0102', driverLicenseNumber: 'DL-55120', licenseExpiresOn: day(9), notes: 'Licence renewal pending — check before his next pickup.' },
    { key: 'chen', firstName: 'Wei', lastName: 'Chen', email: 'wei.chen@example.com', phone: '+1 555 0103', driverLicenseNumber: 'DL-60877', licenseExpiresOn: day(1200) },
    { key: 'anna', firstName: 'Anna', lastName: 'Novak', email: 'anna.novak@example.com', phone: '+1 555 0104', driverLicenseNumber: 'DL-71354', licenseExpiresOn: day(400) },
  ];
  const customers: Record<string, string> = {};
  for (const { key, ...data } of people) {
    customers[key] = (await prisma.customer.create({ data, select: { id: true } })).id;
  }

  const admin = await prisma.user.findUnique({ where: { email: 'admin@codecraft.dev' }, select: { id: true } });
  const sam = await prisma.user.findUnique({ where: { email: 'sam@codecraft.dev' }, select: { id: true } });
  const actor = (u: { id: string } | null) => u?.id ?? 'seed';

  type Seeded = {
    ref: string;
    customer: string;
    car: string;
    from: number;
    to: number;
    state: 'RESERVED' | 'PICKED_UP' | 'RETURNED' | 'CANCELLED';
    notes?: string;
    history: { from: 'RESERVED' | 'PICKED_UP'; to: 'PICKED_UP' | 'RETURNED' | 'CANCELLED'; action: string; note?: string }[];
  };
  const bookings: Seeded[] = [
    // Due today: the happy-path pickup on the desk.
    { ref: 'RNT-SEED001', customer: 'maria', car: 'corolla', from: 0, to: 3, state: 'RESERVED', history: [] },
    // Future booking — the pickup guard refuses it until the day (and James's
    // licence lapses before the return, so it would refuse that too).
    { ref: 'RNT-SEED002', customer: 'james', car: 'civic', from: 5, to: 12, state: 'RESERVED', history: [] },
    // Out on the road, back in two days.
    { ref: 'RNT-SEED003', customer: 'chen', car: 'rav4', from: -3, to: 2, state: 'PICKED_UP', history: [{ from: 'RESERVED', to: 'PICKED_UP', action: 'pickUp' }] },
    // Overdue since yesterday — returning it bills the extra day.
    { ref: 'RNT-SEED004', customer: 'anna', car: 'golf', from: -6, to: -1, state: 'PICKED_UP', history: [{ from: 'RESERVED', to: 'PICKED_UP', action: 'pickUp' }] },
    // History.
    { ref: 'RNT-SEED005', customer: 'maria', car: 'civic', from: -20, to: -16, state: 'RETURNED', history: [{ from: 'RESERVED', to: 'PICKED_UP', action: 'pickUp' }, { from: 'PICKED_UP', to: 'RETURNED', action: 'returnCar' }] },
    { ref: 'RNT-SEED006', customer: 'james', car: 'corolla', from: -10, to: -8, state: 'CANCELLED', notes: 'Flight cancelled.', history: [{ from: 'RESERVED', to: 'CANCELLED', action: 'cancel', note: 'Customer flight cancelled' }] },
  ];

  let transitions = 0;
  for (const b of bookings) {
    const car = cars[b.car];
    const pickupDate = day(b.from);
    const returnDate = day(b.to);
    const days = billableDays(pickupDate, returnDate);
    const rental = await prisma.rental.create({
      data: {
        reference: b.ref,
        customerId: customers[b.customer],
        carId: car.id,
        pickupDate,
        returnDate,
        days,
        dailyRateCents: car.dailyRateCents,
        totalCents: days * car.dailyRateCents,
        state: b.state,
        pickedUpAt: b.state === 'PICKED_UP' || b.state === 'RETURNED' ? new Date(pickupDate.getTime() + 9 * 60 * 60 * 1000) : null,
        returnedAt: b.state === 'RETURNED' ? new Date(returnDate.getTime() + 17 * 60 * 60 * 1000) : null,
        notes: b.notes ?? null,
        createdById: actor(admin),
        updatedById: actor(admin),
      },
      select: { id: true },
    });
    for (const h of b.history) {
      await prisma.rentalFlowTransition.create({
        data: { rentalId: rental.id, from: h.from, to: h.to, action: h.action, actorId: actor(sam ?? admin), note: h.note ?? null },
      });
      transitions++;
    }
  }

  console.log(`Seeded carrental: ${fleet.length} cars, ${people.length} customers, ${bookings.length} rentals, ${transitions} history rows`);
}
