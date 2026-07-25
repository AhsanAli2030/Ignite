import type { ModuleManifest } from '../../tools/modctl/src/types';

export const manifest: ModuleManifest = {
  name: 'ecommerce',
  description: 'Catalog, customers, carts, orders, payments.',
  uses: ['ui', 'data-table', 'charts'],
  files: [
    'web/src/app/(app)/ecommerce/**',
    'web/src/components/ecommerce/**',
    'api/src/ecommerce/**',
    'api/prisma/schema/ecommerce.prisma',
    'api/prisma/seed-ecommerce.ts',
  ],
  pins: {
    identity: [
      { schema: 'api/prisma/schema/auth.prisma', model: 'User', field: 'customer', type: 'Customer?', comment: 'storefront profile (ecommerce module)' },
    ],
    apiModules: [{ name: 'EcommerceModule', from: './ecommerce/ecommerce.module' }],
    nav: [
      { export: 'ecommerceNav', from: '@/components/ecommerce/ecommerce.nav', into: 'moduleNav' },
      { export: 'CartAction', from: '@/components/ecommerce/cart-action', into: 'headerActions' },
    ],
    seed: [{ name: 'seedEcommerce', from: './seed-ecommerce', call: 'await seedEcommerce(prisma);' }],
    prune: ["DELETE FROM User WHERE email NOT IN ('admin@codecraft.dev','sam@codecraft.dev')"],
    roles: [],
    env: [],
  },
};
