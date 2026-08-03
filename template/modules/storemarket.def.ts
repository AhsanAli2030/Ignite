import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Store Market — a multi-vendor marketplace (Daraz-class), the seller and
 * operations console. Phase C of the platform roadmap
 * (docs/superpowers/specs/2026-08-03-module-platform-roadmap-design.md).
 *
 * This is the first module to use **per-role row ownership**: a VENDOR sees
 * and touches only its own products and orders, enforced in the generated
 * services on every surface (see storemarket.workflow.json's `scopes`). The
 * link from a signed-in account to its vendor record is `Vendor.user` — an
 * external relation to the chassis `User`, wired by an identity pin.
 *
 * Deliberately small: enough entities to make ownership real (a vendor, the
 * things it owns, and an order workflow it drives) without restating the
 * whole amazonstore catalog. The public storefront is out of scope — this is
 * the back office (roadmap's "Phase E, possible/unplanned").
 */
export const storemarket: ModuleDef = {
  name: 'storemarket',
  entities: [
    {
      model: 'Vendor',
      expose: 'crud',
      audit: true,
      fields: {
        // Declared first so the relation-label resolver picks it up.
        name: 'string!unique',
        slug: 'string!unique',
        contactEmail: 'string',
        commissionBasisPoints: 'int=1500',
        // The identity link: which account owns this vendor record.
        user: {
          relation: 'User',
          external: {
            schema: 'api/prisma/schema/auth.prisma',
            labelFields: ['email'],
          },
          onDelete: 'Cascade',
        },
      },
      // Only staff administer vendor records; a vendor reads its own via the
      // scoped list below.
      api: { list: 'ADMIN|VENDOR', detail: 'ADMIN|VENDOR', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'slug', 'contactEmail', 'commissionBasisPoints'],
        form: ['name', 'slug', 'contactEmail', 'commissionBasisPoints', 'user'],
      },
    },
    {
      model: 'Listing',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        sku: 'string!unique',
        priceCents: 'money',
        stock: 'int=0',
        isActive: 'boolean=true',
        vendor: { relation: 'Vendor', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN|VENDOR',
        detail: 'ADMIN|VENDOR',
        create: 'ADMIN|VENDOR',
        update: 'ADMIN|VENDOR',
        delete: 'ADMIN|VENDOR',
      },
      ui: {
        list: ['title', 'sku', 'priceCents', 'stock', 'isActive', 'vendor'],
        form: ['title', 'sku', 'priceCents', 'stock', 'isActive'],
      },
      seams: ['stockLabel'],
    },
    {
      model: 'VendorOrder',
      expose: 'crud',
      audit: true,
      fields: {
        orderNumber: 'string!unique',
        buyerName: 'string',
        placedAt: 'datetime',
        totalCents: 'money',
        commissionCents: 'money=0',
        notes: 'text?',
        vendor: { relation: 'Vendor', onDelete: 'Restrict' },
      },
      api: {
        list: 'ADMIN|VENDOR',
        detail: 'ADMIN|VENDOR',
        create: 'ADMIN',
        update: 'ADMIN|VENDOR',
        delete: 'ADMIN',
      },
      ui: {
        list: ['orderNumber', 'buyerName', 'placedAt', 'totalCents', 'vendor'],
        form: ['orderNumber', 'buyerName', 'placedAt', 'totalCents', 'notes'],
      },
    },
  ],
  nav: {
    section: 'Marketplace',
    items: [
      { label: 'Listings', to: 'listing', roles: ['ADMIN', 'VENDOR'] },
      { label: 'Orders', to: 'vendor-order', roles: ['ADMIN', 'VENDOR'] },
      { label: 'Vendors', to: 'vendor', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
