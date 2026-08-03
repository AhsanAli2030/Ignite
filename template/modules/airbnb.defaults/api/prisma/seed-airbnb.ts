import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "airbnb" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Stay dates are relative to seed time — guardCheckIn reads today's clock, so
 * a fixed calendar would make check-in permanently allowed within a week.
 *
 * Data intent (every guard reachable from the seeded board):
 *  - PENDING, 4 nights from tomorrow, party of 2 → confirm succeeds and
 *    effectConfirm reprices it from the nightly rate
 *  - PENDING, party of 9 on a property sleeping 6 → guardConfirm rejects
 *  - PENDING overlapping the CONFIRMED loft stay → guardConfirm rejects
 *  - CONFIRMED starting today  → checkIn succeeds
 *  - CONFIRMED starting in 3 d → guardCheckIn rejects
 *  - CHECKED_IN → checkOut succeeds, bumping the property's totalBookings
 */
export async function seedAirbnb(prisma: PrismaClient) {
  // Idempotent: history → favorites/reviews/bookings → properties.
  await prisma.stayFlowTransition.deleteMany();
  await prisma.favorite.deleteMany();
  await prisma.review.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.property.deleteMany();

  const DAY = 24 * 60 * 60_000;
  /** UTC midnight N days out — the stay dates are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = new Date(Date.now() + daysFromNow * DAY);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  const at = (daysFromNow: number) => new Date(Date.now() + daysFromNow * DAY);

  const loft = await prisma.property.create({
    data: {
      title: 'Warehouse loft with river views',
      description: 'Top-floor conversion with a twelve-metre living space and original steel windows.',
      pricePerNightCents: 21_000,
      currency: 'GBP',
      maxGuests: 4,
      bedroomCount: 2,
      bathroomCount: 1,
      propertyType: 'APARTMENT',
      status: 'AVAILABLE',
      location: 'Wapping',
      city: 'London',
      country: 'United Kingdom',
      latitude: '51.5045',
      longitude: '-0.0576',
      amenities: 'Wifi, washer, lift, workspace',
      averageRating: 5,
      reviewCount: 2,
      totalBookings: 34,
      isVerified: true,
    },
  });
  const cabin = await prisma.property.create({
    data: {
      title: 'Off-grid cabin in the Cairngorms',
      description: 'Wood-fired stove, no wifi, and the nearest road is a mile away.',
      pricePerNightCents: 14_500,
      currency: 'GBP',
      maxGuests: 6,
      bedroomCount: 3,
      bathroomCount: 1,
      propertyType: 'CABIN',
      status: 'AVAILABLE',
      location: 'Glenmore',
      city: 'Aviemore',
      country: 'United Kingdom',
      latitude: '57.1667',
      longitude: '-3.6833',
      amenities: 'Wood stove, parking, pets welcome',
      averageRating: 4,
      reviewCount: 1,
      totalBookings: 11,
      isVerified: true,
    },
  });
  const villa = await prisma.property.create({
    data: {
      title: 'Hillside villa with pool',
      description: 'Terraced garden, olive grove, and a pool that catches the afternoon sun.',
      pricePerNightCents: 48_000,
      currency: 'EUR',
      maxGuests: 8,
      bedroomCount: 4,
      bathroomCount: 3,
      propertyType: 'VILLA',
      status: 'AVAILABLE',
      location: 'Chianti',
      city: 'Greve in Chianti',
      country: 'Italy',
      latitude: '43.5836',
      longitude: '11.3161',
      amenities: 'Pool, wifi, parking, air conditioning',
      averageRating: 5,
      reviewCount: 1,
      totalBookings: 6,
      isVerified: false,
    },
  });

  const bookings = await Promise.all([
    // Fits, no clash → confirm succeeds and reprices to 4 × £210.
    prisma.booking.create({
      data: {
        checkInDate: day(1),
        checkOutDate: day(5),
        numberOfGuests: 2,
        totalPriceCents: 0,
        guestName: 'Marguerite Okoro',
        guestEmail: 'm.okoro@example.com',
        guestPhone: '+44 7700 900501',
        specialRequests: 'Late arrival, around 22:00.',
        confirmationCode: 'BK-7741',
        propertyId: loft.id,
        state: 'PENDING' as const,
      },
    }),
    // Nine guests in a six-berth cabin → guardConfirm rejects.
    prisma.booking.create({
      data: {
        checkInDate: day(20),
        checkOutDate: day(23),
        numberOfGuests: 9,
        totalPriceCents: 0,
        guestName: 'Stefan Vogel',
        guestEmail: 's.vogel@example.com',
        guestPhone: null,
        specialRequests: null,
        confirmationCode: 'BK-7742',
        propertyId: cabin.id,
        state: 'PENDING' as const,
      },
    }),
    // Overlaps the CONFIRMED villa stay below → guardConfirm rejects.
    prisma.booking.create({
      data: {
        checkInDate: day(4),
        checkOutDate: day(9),
        numberOfGuests: 6,
        totalPriceCents: 0,
        guestName: 'Priya Raman',
        guestEmail: 'p.raman@example.com',
        guestPhone: null,
        specialRequests: null,
        confirmationCode: 'BK-7743',
        propertyId: villa.id,
        state: 'PENDING' as const,
      },
    }),
    // Starts today → checkIn succeeds.
    prisma.booking.create({
      data: {
        checkInDate: day(0),
        checkOutDate: day(6),
        numberOfGuests: 4,
        totalPriceCents: 87_000,
        guestName: 'Jonah Lindqvist',
        guestEmail: 'j.lindqvist@example.com',
        guestPhone: null,
        specialRequests: null,
        confirmationCode: 'BK-7738',
        propertyId: cabin.id,
        state: 'CONFIRMED' as const,
      },
    }),
    // Starts in three days → guardCheckIn rejects; also the clash target.
    prisma.booking.create({
      data: {
        checkInDate: day(3),
        checkOutDate: day(10),
        numberOfGuests: 8,
        totalPriceCents: 336_000,
        guestName: 'Elena Marchetti',
        guestEmail: 'e.marchetti@example.com',
        guestPhone: '+39 340 555 0102',
        specialRequests: 'Cot needed for a toddler.',
        confirmationCode: 'BK-7739',
        propertyId: villa.id,
        state: 'CONFIRMED' as const,
      },
    }),
    // In residence → checkOut succeeds and bumps the loft's totalBookings.
    prisma.booking.create({
      data: {
        checkInDate: day(-2),
        checkOutDate: day(2),
        numberOfGuests: 2,
        totalPriceCents: 84_000,
        guestName: 'Tomas Belka',
        guestEmail: 't.belka@example.com',
        guestPhone: null,
        specialRequests: null,
        confirmationCode: 'BK-7735',
        propertyId: loft.id,
        state: 'CHECKED_IN' as const,
      },
    }),
    prisma.booking.create({
      data: {
        checkInDate: day(-30),
        checkOutDate: day(-25),
        numberOfGuests: 2,
        totalPriceCents: 105_000,
        guestName: 'Ada Nwosu',
        guestEmail: 'a.nwosu@example.com',
        guestPhone: null,
        specialRequests: null,
        confirmationCode: 'BK-7701',
        propertyId: loft.id,
        state: 'CHECKED_OUT' as const,
      },
    }),
  ]);

  await prisma.review.createMany({
    data: [
      { rating: 5, comment: 'Extraordinary light in the mornings. Would come back.', authorName: 'Ada Nwosu', authorEmail: 'a.nwosu@example.com', cleanliness: 5, accuracy: 5, communication: 5, checkIn: 5, value: 4, verifiedBooking: true, createdAtDate: at(-24), propertyId: loft.id },
      { rating: 5, comment: 'Exactly as described, and the host left proper coffee.', authorName: 'Ravi Shah', authorEmail: 'r.shah@example.com', cleanliness: 5, accuracy: 5, communication: 4, checkIn: 5, value: 5, verifiedBooking: true, createdAtDate: at(-70), propertyId: loft.id },
      { rating: 4, comment: 'Genuinely off-grid — bring more firewood than you think.', authorName: 'Isla Grant', authorEmail: 'i.grant@example.com', cleanliness: 4, accuracy: 5, communication: 4, checkIn: 3, value: 5, verifiedBooking: true, createdAtDate: at(-45), propertyId: cabin.id },
      { rating: 2, comment: 'Pool was closed for the whole stay and nobody told us in advance.', authorName: 'Ben Fowler', authorEmail: 'b.fowler@example.com', cleanliness: 3, accuracy: 1, communication: 1, checkIn: 3, value: 2, verifiedBooking: true, createdAtDate: at(-14), propertyId: villa.id },
    ],
  });

  await prisma.favorite.createMany({
    data: [
      { guestEmail: 'p.raman@example.com', savedAt: at(-5), propertyId: villa.id },
      { guestEmail: 'p.raman@example.com', savedAt: at(-5), propertyId: loft.id },
      { guestEmail: 's.vogel@example.com', savedAt: at(-1), propertyId: cabin.id },
    ],
  });

  await prisma.stayFlowTransition.createMany({
    data: [
      { bookingId: bookings[3]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { bookingId: bookings[4]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { bookingId: bookings[5]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { bookingId: bookings[5]!.id, from: 'CONFIRMED', to: 'CHECKED_IN', action: 'checkIn', actorId: 'seed' },
      { bookingId: bookings[6]!.id, from: 'PENDING', to: 'CONFIRMED', action: 'confirm', actorId: 'seed' },
      { bookingId: bookings[6]!.id, from: 'CONFIRMED', to: 'CHECKED_IN', action: 'checkIn', actorId: 'seed' },
      { bookingId: bookings[6]!.id, from: 'CHECKED_IN', to: 'CHECKED_OUT', action: 'checkOut', actorId: 'seed' },
    ],
  });

  console.log(
    `Seeded airbnb: 3 properties, ${bookings.length} bookings, 4 reviews, 3 favorites, 7 transition history rows`,
  );
}
