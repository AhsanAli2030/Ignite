# eCommerce module

Catalog + customers + carts + orders + payments. Depends only on the chassis
(auth identity + nav registry). Install into an app that already has the chassis.

## Copy

`rsync -a` these from `template/` → `apps/` (paths are identical):

**Frontend (`web`)**
- `src/app/(app)/ecommerce/`  (products, orders, customers, cart, dashboard routes)
- `src/components/ecommerce/`  (columns, detail sheets, cart-sheet, cart-action, service, store, nav)

**Backend (`api`)**
- `src/ecommerce/`  (EcommerceModule + products/orders/customers controllers)
- `prisma/schema/ecommerce.prisma`
- `prisma/seed-ecommerce.ts`

## Connect pins

**1. Identity (tight FK)** — add the back-relation to the `User` model in
`apps/api/prisma/schema/auth.prisma`:
```prisma
  customer Customer? // storefront profile (ecommerce module), if any
```

**2. API mount** — in `apps/api/src/app.module.ts`:
```ts
import { EcommerceModule } from "./ecommerce/ecommerce.module";
// add EcommerceModule to the imports array:
imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule, EcommerceModule],
```

**3. Nav mount** — in `apps/web/src/config/modules.registry.ts`:
```ts
import { ecommerceNav } from '@/components/ecommerce/ecommerce.nav';
import { CartAction } from '@/components/ecommerce/cart-action';

export const moduleNav: NavSection[] = [ADMIN_SECTION, ecommerceNav];
export const headerActions: ComponentType[] = [CartAction];
```

**4. Seed (optional demo data)** — in `apps/api/prisma/seed.ts`:
```ts
import { seedEcommerce } from "./seed-ecommerce";
// at the end of main(), after users are seeded:
await seedEcommerce(prisma);
```

Roles/config pins: none (uses ADMIN/USER; no env vars).

## Migrate
```bash
bun --cwd apps/api prisma:generate && bun --cwd apps/api prisma:push && bun --cwd apps/api prisma:seed
```

## Verify
`:3001/apis/v1/products` → 200 (12). Browser `:3000`: the **eCommerce** section
appears in the sidebar, a cart button in the header; `/ecommerce/{dashboard,
products,orders,customers,cart}` render with data from `app_db`; order/customer
detail sheets open. Install was only **copy + 3 pins + migrate**.

## Remove
1. Delete `apps/web/src/app/(app)/ecommerce/`, `apps/web/src/components/ecommerce/`,
   `apps/api/src/ecommerce/`, `apps/api/prisma/schema/ecommerce.prisma`,
   `apps/api/prisma/seed-ecommerce.ts`.
2. Revert the pins: remove the `customer Customer?` line from `User`; remove
   `EcommerceModule` from `app.module.ts`; reset `modules.registry.ts` to
   `[ADMIN_SECTION]` / `[]`; remove the `seedEcommerce` call from `seed.ts`.
3. `bun --cwd apps/api prisma:generate && prisma:push` (drops the eCommerce tables).
   Prune any storefront users the seed created:
   `DELETE FROM app_db.User WHERE email NOT IN ('admin@codecraft.dev','sam@codecraft.dev');`
4. Verify: `:3001/apis/v1/products` → 404; `app_db` = `User` + `RefreshToken`;
   `tsc --noEmit` clean; the app runs at chassis-only.
