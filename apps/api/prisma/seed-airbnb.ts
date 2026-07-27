import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "airbnb" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedAirbnb(prisma: PrismaClient) {
  const p1 = await prisma.property.create({
    data: {
      title: 'Modern Brooklyn Loft',
      description: 'Spacious 2-bedroom loft in the heart of Brooklyn with exposed brick, high ceilings, and floor-to-ceiling windows. Perfect for couples or small families.',
      pricePerNightCents: 18500,
      currency: 'USD',
      maxGuests: 4,
      bedroomCount: 2,
      bathroomCount: 1,
      propertyType: 'APARTMENT',
      status: 'AVAILABLE',
      location: '285 Kent Ave, Brooklyn NY',
      city: 'Brooklyn',
      country: 'United States',
      latitude: '40.7141',
      longitude: '-73.9579',
      amenities: 'WiFi, Kitchen, Washer/Dryer, Air Conditioning, Heating, Essentials, Hangers, Iron, Hair dryer',
      averageRating: 5,
      reviewCount: 28,
      totalBookings: 52,
      isVerified: true,
    },
  });

  const p2 = await prisma.property.create({
    data: {
      title: 'Coastal Villa Malibu',
      description: 'Stunning beachfront villa with panoramic ocean views, infinity pool, hot tub, and private beach access. Luxury living at its finest.',
      pricePerNightCents: 85000,
      currency: 'USD',
      maxGuests: 8,
      bedroomCount: 4,
      bathroomCount: 3,
      propertyType: 'VILLA',
      status: 'AVAILABLE',
      location: '22000 Pacific Coast Hwy, Malibu CA',
      city: 'Malibu',
      country: 'United States',
      latitude: '34.0295',
      longitude: '-118.6819',
      amenities: 'Pool, Hot tub, Ocean view, WiFi, Kitchen, Washer/Dryer, Air Conditioning, TV, BBQ grill, Parking',
      averageRating: 5,
      reviewCount: 15,
      totalBookings: 31,
      isVerified: true,
    },
  });

  const p3 = await prisma.property.create({
    data: {
      title: 'Charming Paris Apartment',
      description: 'Cozy 1-bedroom apartment in the Latin Quarter with authentic Parisian charm. Steps away from the Sorbonne and Panthéon.',
      pricePerNightCents: 12000,
      currency: 'USD',
      maxGuests: 2,
      bedroomCount: 1,
      bathroomCount: 1,
      propertyType: 'APARTMENT',
      status: 'AVAILABLE',
      location: '5 Rue de l\'École Polytechnique, Paris',
      city: 'Paris',
      country: 'France',
      latitude: '48.6413',
      longitude: '2.3458',
      amenities: 'WiFi, Kitchen, Washer, Air Conditioning, Heating, Essentials, TV',
      averageRating: 4,
      reviewCount: 43,
      totalBookings: 78,
      isVerified: true,
    },
  });

  const p4 = await prisma.property.create({
    data: {
      title: 'Mountain Cabin Colorado',
      description: 'Rustic mountain cabin with fireplace, hot tub, and stunning views of the Rocky Mountains. Perfect for a cozy getaway.',
      pricePerNightCents: 8500,
      currency: 'USD',
      maxGuests: 6,
      bedroomCount: 3,
      bathroomCount: 2,
      propertyType: 'CABIN',
      status: 'AVAILABLE',
      location: '456 Eagle Ridge Rd, Aspen CO',
      city: 'Aspen',
      country: 'United States',
      latitude: '39.1911',
      longitude: '-106.8175',
      amenities: 'Fireplace, Hot tub, WiFi, Kitchen, Washer/Dryer, Heating, BBQ grill, Board games',
      averageRating: 5,
      reviewCount: 22,
      totalBookings: 41,
      isVerified: true,
    },
  });

  const p5 = await prisma.property.create({
    data: {
      title: 'Tokyo Modern Studio',
      description: 'Sleek modern studio in Shibuya with Japanese minimalist design. Located in the vibrant heart of Tokyo.',
      pricePerNightCents: 9500,
      currency: 'USD',
      maxGuests: 2,
      bedroomCount: 1,
      bathroomCount: 1,
      propertyType: 'APARTMENT',
      status: 'UNAVAILABLE',
      location: '1-2-3 Shibuya, Tokyo',
      city: 'Tokyo',
      country: 'Japan',
      latitude: '35.6595',
      longitude: '139.7004',
      amenities: 'WiFi, Kitchen, Washer, Air Conditioning, Heating, TV, Essentials',
      averageRating: 4,
      reviewCount: 36,
      totalBookings: 65,
      isVerified: true,
    },
  });

  await Promise.all([
    prisma.booking.create({
      data: {
        confirmationCode: 'BRK-20260801-001',
        checkInDate: new Date('2026-08-01'),
        checkOutDate: new Date('2026-08-05'),
        numberOfGuests: 2,
        totalPriceCents: 74000,
        status: 'CONFIRMED',
        guestName: 'Sarah Miller',
        guestEmail: 'sarah.miller@example.com',
        guestPhone: '+1-212-555-1234',
        specialRequests: 'Early check-in if available, high floor preferred',
        propertyId: p1.id,
      },
    }),
    prisma.booking.create({
      data: {
        confirmationCode: 'MAL-20260710-001',
        checkInDate: new Date('2026-07-10'),
        checkOutDate: new Date('2026-07-17'),
        numberOfGuests: 6,
        totalPriceCents: 595000,
        status: 'CHECKED_IN',
        guestName: 'David Chen',
        guestEmail: 'david.chen@example.com',
        guestPhone: '+1-310-555-5678',
        specialRequests: 'Planning beach party, need extra chairs and tables',
        propertyId: p2.id,
      },
    }),
    prisma.booking.create({
      data: {
        confirmationCode: 'PAR-20260815-001',
        checkInDate: new Date('2026-08-15'),
        checkOutDate: new Date('2026-08-22'),
        numberOfGuests: 2,
        totalPriceCents: 84000,
        status: 'PENDING',
        guestName: 'Marie Dubois',
        guestEmail: 'marie.dubois@example.com',
        specialRequests: 'Quiet neighborhood preferred',
        propertyId: p3.id,
      },
    }),
    prisma.booking.create({
      data: {
        confirmationCode: 'ASP-20260901-001',
        checkInDate: new Date('2026-09-01'),
        checkOutDate: new Date('2026-09-08'),
        numberOfGuests: 4,
        totalPriceCents: 59500,
        status: 'CANCELLED',
        guestName: 'James Wilson',
        guestEmail: 'james.wilson@example.com',
        propertyId: p4.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.review.create({
      data: {
        rating: 5,
        comment: 'Amazing loft! Perfect location, very clean, and the host was super responsive. Would definitely stay here again!',
        authorName: 'Jessica Thompson',
        authorEmail: 'jessica@example.com',
        cleanliness: 5,
        accuracy: 5,
        communication: 5,
        checkIn: 5,
        value: 5,
        verifiedBooking: true,
        createdAtDate: new Date('2026-07-30T10:30:00Z'),
        propertyId: p1.id,
      },
    }),
    prisma.review.create({
      data: {
        rating: 5,
        comment: 'Great space with fantastic views of the East River. Everything we needed for our NYC trip!',
        authorName: 'Robert Anderson',
        authorEmail: 'robert@example.com',
        cleanliness: 5,
        accuracy: 5,
        communication: 4,
        checkIn: 5,
        value: 4,
        verifiedBooking: true,
        createdAtDate: new Date('2026-07-20T14:15:00Z'),
        propertyId: p1.id,
      },
    }),
    prisma.review.create({
      data: {
        rating: 5,
        comment: 'Unbelievable! The villa is even more beautiful than the photos. Private beach access was the highlight!',
        authorName: 'Elena Martinez',
        authorEmail: 'elena@example.com',
        cleanliness: 5,
        accuracy: 5,
        communication: 5,
        checkIn: 5,
        value: 4,
        verifiedBooking: true,
        createdAtDate: new Date('2026-06-15T09:00:00Z'),
        propertyId: p2.id,
      },
    }),
  ]);

  console.log('Seeded airbnb: 5 properties, 4 bookings, 3 reviews');
}
