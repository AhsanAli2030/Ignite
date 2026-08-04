import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Amazon Store — the back-office data model behind an Amazon-style storefront:
 * catalog, inventory, customers, orders, shipments, reviews.
 *
 * Naming: `Product`/`Category` are also owned by `ecommerce.def.ts` — the two
 * are alternative store modules and are never co-installed, so the natural
 * names are kept. `OrderItem` and `ProductReview` are renamed away from
 * restaurant's `OrderLine` and airbnb's `Review`, which could plausibly sit
 * alongside a store (Prisma shares one model namespace).
 *
 * Categories are flat and `Order` has no address relation — both fall out of
 * the generator's back-relation naming (one relation per model pair, no
 * self-relations). See the design spec for the full reasoning.
 */
export const amazonstore: ModuleDef = {
  name: 'amazonstore',
  entities: [
    {
      model: 'Category',
      expose: 'crud',
      fields: {
        name: 'string',
        slug: 'string!unique',
        description: 'text?',
        displayOrder: 'int=0',
        isActive: 'boolean=true',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'slug', 'displayOrder', 'isActive'],
        form: ['name', 'slug', 'description', 'displayOrder', 'isActive'],
      },
    },
    {
      model: 'Brand',
      expose: 'crud',
      fields: {
        name: 'string!unique',
        slug: 'string!unique',
        logoUrl: 'string?',
        isActive: 'boolean=true',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'slug', 'isActive'],
        form: ['name', 'slug', 'logoUrl', 'isActive'],
      },
    },
    {
      model: 'Product',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        slug: 'string!unique',
        description: 'text?',
        bulletPoints: 'text?',
        status: { values: ['DRAFT', 'ACTIVE', 'ARCHIVED'] },
        isFeatured: 'boolean=false',
        // The column holds a storage KEY, never the bytes and never a URL —
        // see the file-and-image spec.
        image: 'image?',
        category: { relation: 'Category', onDelete: 'Restrict' },
        brand: { relation: 'Brand', onDelete: 'SetNull' },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['image', 'title', 'category', 'brand', 'status', 'isFeatured'],
        form: ['title', 'slug', 'image', 'description', 'bulletPoints', 'category', 'brand', 'status', 'isFeatured'],
        // Whitelist for the storefront. `status`, `isFeatured` and `brand` are
        // absent deliberately — staff columns are not shopper business.
        public: ['title', 'slug', 'image', 'description'],
      },
      seams: ['statusLabel'],
    },
    {
      model: 'ProductVariant',
      expose: 'crud',
      audit: true,
      fields: {
        sku: 'string!unique',
        variantName: 'string',
        optionSize: 'string?',
        optionColor: 'string?',
        priceCents: 'money',
        compareAtPriceCents: 'money?',
        weightGrams: 'int?',
        stock: 'int=0',
        isDefault: 'boolean=false',
        isActive: 'boolean=true',
        product: { relation: 'Product', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        public: ['variantName', 'priceCents', 'stock'],
        list: ['sku', 'product', 'variantName', 'priceCents', 'stock', 'isActive'],
        form: [
          'product',
          'sku',
          'variantName',
          'optionSize',
          'optionColor',
          'priceCents',
          'compareAtPriceCents',
          'weightGrams',
          'stock',
          'isDefault',
          'isActive',
        ],
      },
      seams: ['priceCentsLabel', 'stockLabel'],
    },
    {
      model: 'Warehouse',
      expose: 'crud',
      fields: {
        code: 'string!unique',
        name: 'string',
        city: 'string?',
        country: 'string?',
        isActive: 'boolean=true',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['code', 'name', 'city', 'country', 'isActive'],
        form: ['code', 'name', 'city', 'country', 'isActive'],
      },
    },
    {
      model: 'InventoryLevel',
      expose: 'crud',
      fields: {
        quantityOnHand: 'int=0',
        quantityReserved: 'int=0',
        reorderPoint: 'int=0',
        variant: { relation: 'ProductVariant', onDelete: 'Cascade' },
        warehouse: { relation: 'Warehouse', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['variant', 'warehouse', 'quantityOnHand', 'quantityReserved', 'reorderPoint'],
        form: ['variant', 'warehouse', 'quantityOnHand', 'quantityReserved', 'reorderPoint'],
      },
    },
    {
      model: 'Customer',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        joinedAt: 'date',
        isMember: 'boolean=false',
        status: { values: ['ACTIVE', 'SUSPENDED', 'CLOSED'] },
        // Links a shopper's account to their customer record. identityPins
        // adds the back-reference to auth.prisma automatically.
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'SetNull',
        },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'joinedAt', 'isMember', 'status'],
        form: ['firstName', 'lastName', 'email', 'phone', 'joinedAt', 'isMember', 'status'],
      },
      seams: ['statusLabel'],
    },
    {
      model: 'Address',
      expose: 'crud',
      fields: {
        label: { values: ['HOME', 'WORK', 'OTHER'] },
        recipient: 'string',
        line1: 'string',
        line2: 'string?',
        city: 'string',
        region: 'string?',
        postcode: 'string',
        country: 'string',
        isDefault: 'boolean=false',
        customer: { relation: 'Customer', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['customer', 'label', 'recipient', 'city', 'country', 'isDefault'],
        form: ['customer', 'label', 'recipient', 'line1', 'line2', 'city', 'region', 'postcode', 'country', 'isDefault'],
      },
    },
    {
      // Order lifecycle is a WORKFLOW (amazonstore.workflow.json's
      // orderFulfillment) — the generated `state` column replaces the old
      // authored `status` enum; transitions, guards, and the diagram come
      // from the JSON, not from a hand-set select field.
      model: 'Order',
      expose: 'crud',
      audit: true,
      fields: {
        orderNumber: 'string!unique',
        placedAt: 'datetime',
        subtotalCents: 'money',
        shippingCents: 'money',
        taxCents: 'money',
        totalCents: 'money',
        currency: 'string=USD',
        notes: 'text?',
        customer: { relation: 'Customer', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN|CUSTOMER', detail: 'ADMIN|CUSTOMER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['orderNumber', 'placedAt', 'customer', 'totalCents'],
        form: [
          'orderNumber',
          'customer',
          'placedAt',
          'shippingCents',
          'taxCents',
          'currency',
          'notes',
        ],
      },
      // An order is written WITH its lines, in one transaction — see
      // docs/superpowers/specs/2026-08-03-nested-writes-and-computed-fields-design.md.
      // `rowTotal` is display only — the form multiplies two values the user
      // just typed. The stored `lineTotalCents` still comes from the server
      // seam, which is free to price differently.
      children: [{ entity: 'OrderItem', as: 'items', rowTotal: ['quantity', 'unitPriceCents'] }],
      // `totalCents` is the money the customer is charged, so it is never
      // taken from the request: `computeOrderTotalCents` derives it from the
      // resolved lines plus shipping and tax. `subtotalCents` stays authored
      // for now — the spec deliberately scoped this to the two fields above.
      computed: ['subtotalCents', 'totalCents'],
    },
    {
      model: 'OrderItem',
      expose: 'crud',
      fields: {
        quantity: 'int=1',
        unitPriceCents: 'money',
        lineTotalCents: 'money',
        status: { values: ['PENDING', 'FULFILLED', 'CANCELLED', 'RETURNED'] },
        order: { relation: 'Order', onDelete: 'Cascade' },
        variant: { relation: 'ProductVariant', onDelete: 'Restrict' },
      },
      // Reads only: a line is written through its Order, so the order's total
      // can never disagree with the rows it is the sum of.
      api: { list: 'ADMIN', detail: 'ADMIN' },
      ui: {
        list: ['order', 'variant', 'quantity', 'lineTotalCents', 'status'],
        form: ['order', 'variant', 'quantity', 'status'],
      },
      // The price comes from the variant, read inside the write transaction —
      // never from the caller. That is what makes a public checkout safe.
      computed: ['unitPriceCents', 'lineTotalCents'],
      seams: ['statusLabel'],
    },
    {
      // Review moderation is a WORKFLOW (amazonstore.workflow.json's
      // reviewModeration) — see the Order comment above.
      model: 'ProductReview',
      expose: 'crud',
      fields: {
        rating: 'int',
        title: 'string?',
        body: 'text?',
        isVerifiedPurchase: 'boolean=false',
        helpfulVotes: 'int=0',
        submittedAt: 'datetime',
        product: { relation: 'Product', onDelete: 'Cascade' },
        customer: { relation: 'Customer', onDelete: 'SetNull' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['product', 'customer', 'rating', 'title', 'isVerifiedPurchase'],
        form: ['product', 'customer', 'rating', 'title', 'body', 'isVerifiedPurchase', 'helpfulVotes', 'submittedAt'],
      },
    },
    {
      model: 'Shipment',
      expose: 'crud',
      fields: {
        trackingNumber: 'string!unique',
        carrier: { values: ['UPS', 'FEDEX', 'USPS', 'DHL', 'OTHER'] },
        status: {
          values: ['LABEL_CREATED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION'],
        },
        shippedAt: 'datetime?',
        deliveredAt: 'datetime?',
        shipToName: 'string',
        shipToLine1: 'string',
        shipToCity: 'string',
        shipToPostcode: 'string',
        shipToCountry: 'string',
        order: { relation: 'Order', onDelete: 'Cascade' },
        warehouse: { relation: 'Warehouse', onDelete: 'SetNull' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['trackingNumber', 'order', 'carrier', 'status', 'shippedAt'],
        form: [
          'order',
          'warehouse',
          'trackingNumber',
          'carrier',
          'status',
          'shippedAt',
          'deliveredAt',
          'shipToName',
          'shipToLine1',
          'shipToCity',
          'shipToPostcode',
          'shipToCountry',
        ],
      },
      seams: ['statusLabel'],
    },
  ],
  // Deliberately few nav items — every entity page still exists by URL, but
  // the nav carries only the surfaces a person works in daily (plus the
  // auto-appended Dashboard/Catalog views and workflow diagrams).
  nav: {
    section: 'Amazon Store',
    items: [
      { label: 'Products', to: 'product', roles: ['ADMIN', 'USER'] },
      { label: 'Orders', to: 'order', roles: ['ADMIN'] },
      { label: 'Shipments', to: 'shipment', roles: ['ADMIN'] },
      { label: 'Reviews', to: 'product-review', roles: ['ADMIN'] },
      { label: 'Customers', to: 'customer', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
