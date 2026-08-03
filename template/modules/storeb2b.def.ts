import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Store B2B — trade between buyers and suppliers (Alibaba-class), the
 * operations console. Phase C tier 3 of the platform roadmap.
 *
 * First module with TWO principals: a BUYER owns its requests, a SUPPLIER
 * owns its quotes, and neither can see the other's rows (see
 * storeb2b.workflow.json's `scopes`). Both link to the chassis `User` through
 * an external relation, wired by identity pins.
 *
 * MOQ/tiered pricing lives on the quote itself (`minQuantity` +
 * `unitPriceCents`) rather than in a separate tier table: a child of Quote
 * could not be scoped directly — ownership paths are a single relation hop —
 * so a tier table would have been readable by every supplier. Modelling it
 * inline keeps the boundary honest. Multiple tiers per RFQ are expressed as
 * multiple quotes.
 */
export const storeb2b: ModuleDef = {
  name: 'storeb2b',
  entities: [
    {
      model: 'Buyer',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        contactEmail: 'string',
        country: 'string',
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Cascade',
        },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['name', 'contactEmail', 'country'], form: ['name', 'contactEmail', 'country', 'user'] },
    },
    {
      model: 'Supplier',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        contactEmail: 'string',
        country: 'string',
        leadTimeDays: 'int=14',
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Cascade',
        },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'contactEmail', 'country', 'leadTimeDays'],
        form: ['name', 'contactEmail', 'country', 'leadTimeDays', 'user'],
      },
    },
    {
      // A buyer's request for quotation. Suppliers read open RFQs (that is the
      // point of a marketplace), so this is NOT buyer-scoped for reads — the
      // buyer's ownership shows up in who may edit and drive it.
      model: 'Rfq',
      expose: 'crud',
      audit: true,
      fields: {
        reference: 'string!unique',
        title: 'string',
        specification: 'text?',
        quantity: 'int',
        targetUnitPriceCents: 'money?',
        neededBy: 'date',
        buyer: { relation: 'Buyer', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN|BUYER|SUPPLIER',
        detail: 'ADMIN|BUYER|SUPPLIER',
        create: 'ADMIN|BUYER',
        update: 'ADMIN|BUYER',
        delete: 'ADMIN',
      },
      ui: {
        list: ['reference', 'title', 'quantity', 'neededBy', 'buyer'],
        form: ['reference', 'title', 'specification', 'quantity', 'targetUnitPriceCents', 'neededBy'],
      },
    },
    {
      model: 'Quote',
      expose: 'crud',
      audit: true,
      fields: {
        reference: 'string!unique',
        // MOQ pricing, inline — see the header note on why there is no tier table.
        minQuantity: 'int=1',
        unitPriceCents: 'money',
        leadTimeDays: 'int=14',
        validUntil: 'date',
        notes: 'text?',
        rfq: { relation: 'Rfq', onDelete: 'Cascade' },
        supplier: { relation: 'Supplier', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN|BUYER|SUPPLIER',
        detail: 'ADMIN|BUYER|SUPPLIER',
        create: 'ADMIN|SUPPLIER',
        update: 'ADMIN|SUPPLIER',
        delete: 'ADMIN|SUPPLIER',
      },
      ui: {
        list: ['reference', 'rfq', 'minQuantity', 'unitPriceCents', 'leadTimeDays', 'validUntil'],
        form: ['reference', 'rfq', 'minQuantity', 'unitPriceCents', 'leadTimeDays', 'validUntil', 'notes'],
      },
      seams: ['unitPriceCentsLabel'],
    },
  ],
  nav: {
    section: 'B2B Trade',
    items: [
      { label: 'Requests', to: 'rfq', roles: ['ADMIN', 'BUYER', 'SUPPLIER'] },
      { label: 'Quotes', to: 'quote', roles: ['ADMIN', 'BUYER', 'SUPPLIER'] },
      { label: 'Buyers', to: 'buyer', roles: ['ADMIN'] },
      { label: 'Suppliers', to: 'supplier', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
