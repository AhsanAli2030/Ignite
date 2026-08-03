import type { ModuleDef } from '../../tools/modctl/src/gen/def';

export const uber: ModuleDef = {
  name: 'uber',
  entities: [
    {
      model: 'Driver',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        email: 'string!unique',
        phone: 'string!unique',
        licenseNumber: 'string!unique',
        licenseExpiry: 'date',
        vehicleModel: 'string',
        vehicleYear: 'int',
        licensePlate: 'string!unique',
        status: { values: ['ACTIVE', 'INACTIVE', 'SUSPENDED'] },
        averageRating: 'int?',
        totalTrips: 'int=0',
        isVerified: 'boolean=false',
        backgroundCheckDate: 'datetime?',
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'email', 'phone', 'status', 'isVerified', 'totalTrips', 'averageRating'],
        form: ['name', 'email', 'phone', 'licenseNumber', 'licenseExpiry', 'vehicleModel', 'vehicleYear', 'licensePlate', 'status', 'isVerified'],
      },
      // Only `<field>Label` seams have a generated call site (emit/web.ts's
      // labelSeamsByField wires them into that field's column); the old
      // `statusBadge`/`verificationStatus` names produced unwired stubs.
      // `isVerified` needs none — booleans already render as a badge.
      seams: ['statusLabel'],
    },
    {
      model: 'Trip',
      expose: 'crud',
      audit: true,
      fields: {
        pickupLocation: 'string',
        pickupLatitude: 'string',
        pickupLongitude: 'string',
        dropoffLocation: 'string',
        dropoffLatitude: 'string',
        dropoffLongitude: 'string',
        estimatedFareCents: 'money',
        actualFareCents: 'money?',
        // Trip lifecycle is a WORKFLOW (uber.workflow.json's tripLifecycle) —
        // the generated `state` column replaces the old authored status enum.
        requestedAt: 'datetime',
        startedAt: 'datetime?',
        completedAt: 'datetime?',
        passengerRating: 'int?',
        passengerNotes: 'text?',
        driver: { relation: 'Driver', onDelete: 'SetNull' },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['pickupLocation', 'dropoffLocation', 'estimatedFareCents', 'requestedAt', 'driver'],
        form: ['pickupLocation', 'pickupLatitude', 'pickupLongitude', 'dropoffLocation', 'dropoffLatitude', 'dropoffLongitude', 'estimatedFareCents', 'requestedAt', 'driver'],
      },
      // No seam: the workflow's generated `state` badge column already carries
      // the live-board signal, and duration is derivable from the stamps.
    },
    {
      model: 'Promotion',
      expose: 'crud',
      audit: false,
      fields: {
        code: 'string!unique',
        description: 'text',
        discountPercentage: 'int',
        maxUses: 'int?',
        usedCount: 'int=0',
        validFrom: 'datetime',
        validUntil: 'datetime',
        isActive: 'boolean=true',
      },
      api: {
        list: 'public',
        detail: 'public',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['code', 'description', 'discountPercentage', 'isActive', 'validFrom', 'validUntil'],
        form: ['code', 'description', 'discountPercentage', 'maxUses', 'validFrom', 'validUntil', 'isActive'],
      },
    },
  ],
  nav: {
    section: 'Rideshare',
    items: [
      { label: 'Drivers', to: 'driver', roles: ['ADMIN'] },
      { label: 'Trips', to: 'trip', roles: ['ADMIN'] },
      { label: 'Promotions', to: 'promotion', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
