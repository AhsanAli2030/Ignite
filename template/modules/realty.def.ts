import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Real estate — listings, the agents who carry them, clients on both sides of
 * a deal, scheduled viewings and the offers that come out of them.
 *
 * Named `realty` rather than `real-estate`: the module name is projected
 * straight into identifiers (`realtyNav`, `RealtyModule`, `seedRealty`), and a
 * hyphen would emit an invalid one. The nav section label carries the display
 * name instead.
 */
export const realty: ModuleDef = {
  name: 'realty',
  entities: [
    {
      model: 'Agent',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        licenseNumber: 'string!unique',
        agency: 'string',
        specialty: 'string?',
        hireDate: 'date',
        status: { values: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'] },
        commissionBps: 'int=250',
        bio: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'agency', 'specialty', 'status'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'licenseNumber',
          'agency',
          'specialty',
          'hireDate',
          'status',
          'commissionBps',
          'bio',
        ],
      },
    },
    {
      model: 'Client',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        clientType: { values: ['BUYER', 'SELLER', 'BOTH', 'TENANT'] },
        budgetMinCents: 'money?',
        budgetMaxCents: 'money?',
        preferredCity: 'string?',
        registeredOn: 'date',
        status: { values: ['ACTIVE', 'INACTIVE', 'CLOSED'] },
        notes: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'clientType', 'budgetMaxCents', 'status'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'clientType',
          'budgetMinCents',
          'budgetMaxCents',
          'preferredCity',
          'registeredOn',
          'status',
          'notes',
        ],
      },
    },
    {
      model: 'Property',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        description: 'text?',
        addressLine: 'string',
        city: 'string',
        state: 'string',
        postalCode: 'string',
        propertyType: { values: ['HOUSE', 'APARTMENT', 'CONDO', 'TOWNHOUSE', 'LAND', 'COMMERCIAL'] },
        listingType: { values: ['SALE', 'RENT'] },
        status: { values: ['DRAFT', 'ACTIVE', 'UNDER_OFFER', 'SOLD', 'WITHDRAWN'] },
        priceCents: 'money',
        bedrooms: 'int=0',
        bathrooms: 'int=0',
        areaSqft: 'int',
        yearBuilt: 'int?',
        listedOn: 'date',
        hasGarage: 'boolean=false',
        hasGarden: 'boolean=false',
        agent: { relation: 'Agent', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['title', 'city', 'propertyType', 'listingType', 'priceCents', 'bedrooms', 'agent', 'status'],
        form: [
          'title',
          'description',
          'addressLine',
          'city',
          'state',
          'postalCode',
          'propertyType',
          'listingType',
          'priceCents',
          'bedrooms',
          'bathrooms',
          'areaSqft',
          'yearBuilt',
          'listedOn',
          'hasGarage',
          'hasGarden',
          'status',
          'agent',
        ],
      },
      // Was `priceLabel`, which named no field — the money column is
      // `priceCents`, and `<field>Label` is the only wired seam shape, so the
      // old name scaffolded a stub with no generated call site.
      seams: ['priceCentsLabel'],
    },
    {
      model: 'Viewing',
      expose: 'crud',
      audit: true,
      fields: {
        scheduledAt: 'datetime',
        durationMinutes: 'int=30',
        status: { values: ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] },
        feedback: 'text?',
        property: { relation: 'Property', onDelete: 'Cascade' },
        client: { relation: 'Client', onDelete: 'Cascade' },
        agent: { relation: 'Agent', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['scheduledAt', 'property', 'client', 'agent', 'status'],
        form: ['scheduledAt', 'durationMinutes', 'property', 'client', 'agent', 'status', 'feedback'],
      },
    },
    {
      model: 'Offer',
      expose: 'crud',
      audit: true,
      fields: {
        amountCents: 'money',
        offeredOn: 'date',
        expiresOn: 'date?',
        // The offer chain is a WORKFLOW (realty.workflow.json's offerFlow) —
        // the generated `state` column replaces the old authored status enum,
        // and accepting one offer now settles the property and its rivals.
        financingApproved: 'boolean=false',
        notes: 'text?',
        property: { relation: 'Property', onDelete: 'Cascade' },
        client: { relation: 'Client', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['property', 'client', 'amountCents', 'offeredOn', 'financingApproved'],
        form: [
          'property',
          'client',
          'amountCents',
          'offeredOn',
          'expiresOn',
          'financingApproved',
          'notes',
        ],
      },
    },
  ],
  nav: {
    section: 'Real Estate',
    items: [
      { label: 'Listings', to: 'property', roles: ['ADMIN'] },
      { label: 'Agents', to: 'agent', roles: ['ADMIN'] },
      { label: 'Clients', to: 'client', roles: ['ADMIN'] },
      { label: 'Viewings', to: 'viewing', roles: ['ADMIN'] },
      { label: 'Offers', to: 'offer', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
