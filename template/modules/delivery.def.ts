import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Delivery — a food-delivery marketplace (foodpanda-shaped): diners order
 * dishes from vendors, and a courier is dispatched to carry the order.
 *
 * Naming avoids models other defs already own (Prisma shares one namespace):
 * `Dish` not `MenuItem` (restaurant), `Voucher` not `Promotion` (uber),
 * `Diner` not `Customer` (amazonstore), `Cuisine` not `Category` (ecommerce).
 *
 * `Delivery` is its own model rather than courier columns on `DeliveryOrder`:
 * an order exists before anyone is dispatched, so folding the two would force
 * a nullable courier on every order and leave dispatch timings homeless.
 *
 * Generator constraints observed: at most one relation per model pair, and no
 * self-relations — both would emit a duplicated back-relation array.
 */
export const delivery: ModuleDef = {
  name: 'delivery',
  entities: [
    {
      model: 'Cuisine',
      expose: 'crud',
      fields: {
        name: 'string!unique',
        slug: 'string!unique',
        iconEmoji: 'string?',
        displayOrder: 'int=0',
        isActive: 'boolean=true',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'slug', 'displayOrder', 'isActive'],
        form: ['name', 'slug', 'iconEmoji', 'displayOrder', 'isActive'],
      },
    },
    {
      model: 'Vendor',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        slug: 'string!unique',
        description: 'text?',
        phone: 'string?',
        addressLine: 'string',
        city: 'string',
        deliveryFeeCents: 'money',
        minimumOrderCents: 'money',
        prepMinutes: 'int=20',
        ratingTenths: 'int?', // null = unrated; a new vendor/courier has no score yet
        status: { values: ['PENDING_APPROVAL', 'OPEN', 'BUSY', 'CLOSED', 'SUSPENDED'] },
        cuisine: { relation: 'Cuisine', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'cuisine', 'city', 'deliveryFeeCents', 'ratingTenths', 'status'],
        form: [
          'name',
          'slug',
          'cuisine',
          'description',
          'phone',
          'addressLine',
          'city',
          'deliveryFeeCents',
          'minimumOrderCents',
          'prepMinutes',
          'status',
        ],
      },
      seams: ['ratingTenthsLabel', 'statusLabel'],
    },
    {
      model: 'Dish',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        description: 'text?',
        priceCents: 'money',
        section: { values: ['STARTER', 'MAIN', 'SIDE', 'DESSERT', 'DRINK'] },
        spiceLevel: 'int=0',
        isVegetarian: 'boolean=false',
        isAvailable: 'boolean=true',
        vendor: { relation: 'Vendor', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'vendor', 'section', 'priceCents', 'isVegetarian', 'isAvailable'],
        form: ['vendor', 'name', 'description', 'section', 'priceCents', 'spiceLevel', 'isVegetarian', 'isAvailable'],
      },
      seams: ['priceCentsLabel'],
    },
    {
      model: 'Diner',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        joinedAt: 'date',
        loyaltyPoints: 'int=0',
        status: { values: ['ACTIVE', 'SUSPENDED', 'CLOSED'] },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'joinedAt', 'loyaltyPoints', 'status'],
        form: ['firstName', 'lastName', 'email', 'phone', 'joinedAt', 'loyaltyPoints', 'status'],
      },
      seams: ['statusLabel'],
    },
    {
      model: 'DeliveryAddress',
      expose: 'crud',
      fields: {
        label: { values: ['HOME', 'WORK', 'OTHER'] },
        recipient: 'string',
        line1: 'string',
        line2: 'string?',
        city: 'string',
        postcode: 'string',
        deliveryNote: 'text?',
        isDefault: 'boolean=false',
        diner: { relation: 'Diner', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['diner', 'label', 'recipient', 'line1', 'city', 'isDefault'],
        form: ['diner', 'label', 'recipient', 'line1', 'line2', 'city', 'postcode', 'deliveryNote', 'isDefault'],
      },
    },
    {
      model: 'Courier',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        phone: 'string!unique',
        vehicle: { values: ['BICYCLE', 'SCOOTER', 'MOTORBIKE', 'CAR', 'ON_FOOT'] },
        zone: 'string',
        ratingTenths: 'int?', // null = unrated; a new vendor/courier has no score yet
        activeSince: 'date',
        status: { values: ['ONLINE', 'ON_DELIVERY', 'OFFLINE', 'SUSPENDED'] },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'vehicle', 'zone', 'ratingTenths', 'status'],
        form: ['firstName', 'lastName', 'phone', 'vehicle', 'zone', 'activeSince', 'status'],
      },
      seams: ['ratingTenthsLabel', 'statusLabel'],
    },
    {
      model: 'Voucher',
      expose: 'crud',
      fields: {
        code: 'string!unique',
        description: 'string',
        discountKind: { values: ['PERCENT_OFF', 'AMOUNT_OFF', 'FREE_DELIVERY'] },
        discountValue: 'int',
        minimumSpendCents: 'money=0',
        validFrom: 'date',
        validUntil: 'date',
        maxRedemptions: 'int=0',
        status: { values: ['SCHEDULED', 'ACTIVE', 'PAUSED', 'EXPIRED'] },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['code', 'description', 'discountKind', 'discountValue', 'validUntil', 'status'],
        form: [
          'code',
          'description',
          'discountKind',
          'discountValue',
          'minimumSpendCents',
          'validFrom',
          'validUntil',
          'maxRedemptions',
          'status',
        ],
      },
      seams: ['statusLabel'],
    },
    {
      model: 'DeliveryOrder',
      expose: 'crud',
      audit: true,
      fields: {
        orderNumber: 'string!unique',
        placedAt: 'datetime',
        // The order is a WORKFLOW (delivery.workflow.json's orderFlow) — the
        // generated `state` column replaces the old authored status enum.
        subtotalCents: 'money',
        deliveryFeeCents: 'money',
        discountCents: 'money=0',
        totalCents: 'money',
        paymentMethod: { values: ['CARD', 'CASH_ON_DELIVERY', 'WALLET'] },
        note: 'text?',
        diner: { relation: 'Diner', onDelete: 'Restrict' },
        vendor: { relation: 'Vendor', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['orderNumber', 'placedAt', 'diner', 'vendor', 'totalCents'],
        form: [
          'orderNumber',
          'diner',
          'vendor',
          'placedAt',
          'subtotalCents',
          'deliveryFeeCents',
          'discountCents',
          'totalCents',
          'paymentMethod',
          'note',
        ],
      },
      // `statusLabel` retired with the status enum — orderFlow's generated
      // `state` badge column replaces it.
    },
    {
      model: 'DeliveryOrderItem',
      expose: 'crud',
      fields: {
        quantity: 'int=1',
        unitPriceCents: 'money',
        lineTotalCents: 'money',
        specialInstruction: 'string?',
        order: { relation: 'DeliveryOrder', onDelete: 'Cascade' },
        dish: { relation: 'Dish', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['order', 'dish', 'quantity', 'unitPriceCents', 'lineTotalCents'],
        form: ['order', 'dish', 'quantity', 'unitPriceCents', 'lineTotalCents', 'specialInstruction'],
      },
    },
    {
      model: 'Delivery',
      expose: 'crud',
      audit: true,
      fields: {
        assignedAt: 'datetime',
        pickedUpAt: 'datetime?',
        deliveredAt: 'datetime?',
        distanceMetres: 'int',
        tipCents: 'money=0',
        // The courier run is a WORKFLOW (delivery.workflow.json's courierRun) —
        // the generated `state` column replaces the old authored status enum.
        failureReason: 'string?',
        order: { relation: 'DeliveryOrder', onDelete: 'Cascade' },
        courier: { relation: 'Courier', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['order', 'courier', 'assignedAt', 'deliveredAt', 'distanceMetres'],
        form: [
          'order',
          'courier',
          'assignedAt',
          'pickedUpAt',
          'deliveredAt',
          'distanceMetres',
          'tipCents',
          'failureReason',
        ],
      },
      // `statusLabel` retired with the status enum — courierRun's generated
      // `state` badge column replaces it.
    },
    {
      model: 'VendorReview',
      expose: 'crud',
      fields: {
        foodRating: 'int',
        deliveryRating: 'int',
        comment: 'text?',
        submittedAt: 'datetime',
        status: { values: ['PENDING', 'PUBLISHED', 'REJECTED'] },
        vendor: { relation: 'Vendor', onDelete: 'Cascade' },
        diner: { relation: 'Diner', onDelete: 'SetNull' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['vendor', 'diner', 'foodRating', 'deliveryRating', 'submittedAt', 'status'],
        form: ['vendor', 'diner', 'foodRating', 'deliveryRating', 'comment', 'submittedAt', 'status'],
      },
      seams: ['statusLabel'],
    },
  ],
  nav: {
    section: 'Delivery',
    items: [
      { label: 'Orders', to: 'delivery-order', roles: ['ADMIN'] },
      { label: 'Order Items', to: 'delivery-order-item', roles: ['ADMIN'] },
      { label: 'Deliveries', to: 'delivery', roles: ['ADMIN'] },
      { label: 'Couriers', to: 'courier', roles: ['ADMIN'] },
      { label: 'Vendors', to: 'vendor', roles: ['ADMIN', 'USER'] },
      { label: 'Dishes', to: 'dish', roles: ['ADMIN', 'USER'] },
      { label: 'Cuisines', to: 'cuisine', roles: ['ADMIN', 'USER'] },
      { label: 'Diners', to: 'diner', roles: ['ADMIN'] },
      { label: 'Addresses', to: 'delivery-address', roles: ['ADMIN'] },
      { label: 'Vouchers', to: 'voucher', roles: ['ADMIN'] },
      { label: 'Reviews', to: 'vendor-review', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
