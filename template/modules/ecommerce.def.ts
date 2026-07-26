import type { ModuleDef } from '../../tools/modctl/src/gen/def';

export const ecommerce: ModuleDef = {
  name: 'ecommerce',
  entities: [
    { model: 'Category', expose: 'readonly',
      fields: { name: 'string', slug: 'string!unique', isActive: 'boolean=true' },
      api:  { list: 'public', detail: 'public' },
      ui:   { list: ['name','slug','isActive'] } },

    { model: 'Product', expose: 'crud', audit: true,
      fields: {
        sku:         'string!unique',
        name:        'string',
        description: 'text?',
        priceCents:  'money',                                   // money = Int cents; name it yourself (Cents convention)
        stock:       'int',
        isActive:    'boolean=true',
        category:    { relation: 'Category', onDelete: 'SetNull' },
      },
      api:   { list: 'public', detail: 'public', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui:    { list: ['name','sku','priceCents','stock','category'],
               form: ['name','sku','description','priceCents','stock','category','isActive'] },
      seams: ['stockLabel'],
    },
  ],
  nav:  { section: 'Catalog', items: [{ label: 'Products', to: 'product', roles: ['ADMIN','USER'] }] },
  seed: true,
};
