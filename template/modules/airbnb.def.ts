import type { ModuleDef } from '../../tools/modctl/src/gen/def';

export const airbnb: ModuleDef = {
  name: 'airbnb',
  entities: [
    {
      model: 'Property',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        description: 'text',
        pricePerNightCents: 'money',
        currency: 'string=USD',
        maxGuests: 'int',
        bedroomCount: 'int',
        bathroomCount: 'int',
        propertyType: { values: ['APARTMENT', 'HOUSE', 'VILLA', 'CONDO', 'TOWNHOUSE', 'CABIN'] },
        status: { values: ['AVAILABLE', 'UNAVAILABLE', 'ARCHIVED'] },
        location: 'string',
        city: 'string',
        country: 'string',
        latitude: 'string',
        longitude: 'string',
        amenities: 'text?',
        averageRating: 'int?',
        reviewCount: 'int=0',
        totalBookings: 'int=0',
        isVerified: 'boolean=false',
      },
      api: {
        list: 'public',
        detail: 'public',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['title', 'city', 'propertyType', 'maxGuests', 'pricePerNightCents', 'status', 'isVerified', 'averageRating'],
        form: ['title', 'description', 'propertyType', 'maxGuests', 'bedroomCount', 'bathroomCount', 'pricePerNightCents', 'location', 'city', 'country', 'latitude', 'longitude', 'amenities', 'status'],
      },
      // Both old names matched no field, so each scaffolded a stub with no
      // generated call site — `<field>Label` is the only wired shape. Renamed
      // onto the fields they were always about: `propertyType` and the money
      // column, which is `pricePerNightCents`, not `price`.
      seams: ['propertyTypeLabel', 'pricePerNightCentsLabel'],
    },
    {
      model: 'Booking',
      expose: 'crud',
      audit: true,
      fields: {
        checkInDate: 'date',
        checkOutDate: 'date',
        numberOfGuests: 'int',
        totalPriceCents: 'money',
        // The stay is a WORKFLOW (airbnb.workflow.json's stayFlow) — the
        // generated `state` column replaces the old authored status enum, and
        // confirming now prices the booking from its own dates.
        guestName: 'string',
        guestEmail: 'string',
        guestPhone: 'string?',
        specialRequests: 'text?',
        confirmationCode: 'string!unique',
        property: { relation: 'Property', onDelete: 'Restrict' },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['checkInDate', 'checkOutDate', 'guestName', 'numberOfGuests', 'totalPriceCents', 'property'],
        form: ['checkInDate', 'checkOutDate', 'numberOfGuests', 'guestName', 'guestEmail', 'guestPhone', 'confirmationCode', 'totalPriceCents', 'specialRequests', 'property'],
      },
      // `bookingStatus` retired with the status enum — the workflow's `state`
      // badge column replaces it. `nightCount` named no field; the same number
      // is earned on the checkOutDate column, which the seam receives the whole
      // row for.
      seams: ['checkOutDateLabel'],
    },
    {
      model: 'Review',
      expose: 'crud',
      audit: false,
      fields: {
        rating: 'int',
        comment: 'text',
        authorName: 'string',
        authorEmail: 'string',
        cleanliness: 'int?',
        accuracy: 'int?',
        communication: 'int?',
        checkIn: 'int?',
        value: 'int?',
        verifiedBooking: 'boolean=true',
        createdAtDate: 'datetime=now',
        property: { relation: 'Property', onDelete: 'Cascade' },
      },
      api: {
        list: 'public',
        detail: 'public',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['rating', 'authorName', 'comment', 'verifiedBooking', 'createdAtDate', 'property'],
        form: ['rating', 'comment', 'authorName', 'authorEmail', 'createdAtDate', 'cleanliness', 'accuracy', 'communication', 'checkIn', 'value', 'verifiedBooking', 'property'],
      },
      // Was `ratingStars` — no such field, so no call site. `rating` is the
      // field, and stars are exactly what its column should render.
      seams: ['ratingLabel'],
    },
    {
      model: 'Favorite',
      expose: 'crud',
      audit: false,
      fields: {
        guestEmail: 'string',
        savedAt: 'datetime=now',
        property: { relation: 'Property', onDelete: 'Cascade' },
      },
      api: {
        list: 'public',
        detail: 'public',
        create: 'public',
        delete: 'public',
      },
      ui: {
        list: ['guestEmail', 'savedAt', 'property'],
        form: ['guestEmail', 'savedAt', 'property'],
      },
    },
  ],
  nav: {
    section: 'Lodging',
    items: [
      { label: 'Properties', to: 'property', roles: ['ADMIN'] },
      { label: 'Bookings', to: 'booking', roles: ['ADMIN'] },
      { label: 'Reviews', to: 'review', roles: ['ADMIN'] },
      { label: 'Favorites', to: 'favorite', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
