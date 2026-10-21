import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * edgea — every field type × required / optional / unique / default on ONE
 * entity (Specimen), plus labels, every view block, files, unicode and a
 * table big enough to page. Deliberately avoids shapes Tier 1 already shows
 * break compilation (optional enum in ui.list, date card titles…), so the
 * RUNTIME behaviour of each type can be observed.
 */
export const edgea: ModuleDef = {
  name: 'edgea',
  entities: [
    {
      model: 'Specimen',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        code: 'string!unique',
        subtitle: 'string?',
        motto: 'string=hello',
        body: 'text?',
        summary: 'text',
        count: 'int',
        countOpt: 'int?',
        countDef: 'int=3',
        priceCents: 'money',
        discountCents: 'money?',
        feeCents: 'money=100',
        isActive: 'boolean',
        isFeatured: 'boolean?',
        isPublic: 'boolean=false',
        bornOn: 'date',
        expiresOn: 'date?',
        startsAt: 'datetime',
        endsAt: 'datetime?',
        opensAt: 'time',
        closesAt: 'time?',
        tier: { values: ['BRONZE', 'SILVER', 'GOLD'] },
        // An optional enum is left out: Tier 1 shows it breaks the web build (TS2538).
        mood: { values: ['CALM', 'BUSY'], default: 'BUSY' },
        shelf: { relation: 'Shelf', onDelete: 'Restrict' },
        keeper: { relation: 'Keeper', onDelete: 'SetNull' },
        cover: 'image',
        photo: 'image?',
        manual: 'file?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN' },
      ui: {
        list: ['title', 'code', 'count', 'countOpt', 'priceCents', 'discountCents', 'isActive', 'isFeatured', 'bornOn', 'expiresOn', 'startsAt', 'opensAt', 'tier', 'mood', 'shelf', 'keeper', 'cover', 'manual'],
        form: [
          'title', 'code', 'subtitle', 'motto', 'body', 'summary', 'count', 'countOpt', 'countDef', 'priceCents', 'discountCents', 'feeCents',
          'isActive', 'isFeatured', 'isPublic', 'bornOn', 'expiresOn', 'startsAt', 'endsAt', 'opensAt', 'closesAt', 'tier', 'mood',
          'shelf', 'keeper', 'cover', 'photo', 'manual',
        ],
        dateField: 'bornOn',
      },
    },
    {
      model: 'Shelf',
      expose: 'crud',
      audit: true,
      fields: { name: 'string!unique', aisle: 'string?' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['name', 'aisle'], form: ['name', 'aisle'] },
    },
    {
      model: 'Keeper',
      expose: 'crud',
      audit: true,
      fields: { firstName: 'string', lastName: 'string?' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['firstName', 'lastName'], form: ['firstName', 'lastName'] },
    },
    {
      // `datetime=now`, isolated so the main form's create path is not blocked by it.
      // (`date=now` is left out: Tier 1 shows MySQL rejects it at db push.)
      model: 'Stamp',
      expose: 'crud',
      audit: true,
      fields: { label: 'string', stampedAt: 'datetime=now' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN' },
      ui: { list: ['label', 'stampedAt'], form: ['label', 'stampedAt'] },
    },
    {
      // 120 seeded rows — paging, limits and view-table truncation.
      model: 'Bulk',
      expose: 'crud',
      fields: { label: 'string', n: 'int' },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: { list: ['label', 'n'], form: ['label', 'n'] },
    },
  ],
  nav: {
    section: 'Edge A',
    items: [
      { label: 'Specimens', to: 'specimen', roles: ['ADMIN', 'USER'] },
      { label: 'Shelves', to: 'shelf', roles: ['ADMIN', 'USER'] },
      { label: 'Keepers', to: 'keeper', roles: ['ADMIN', 'USER'] },
      { label: 'Stamps', to: 'stamp', roles: ['ADMIN', 'USER'] },
      { label: 'Bulk rows', to: 'bulk', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
