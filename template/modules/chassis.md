# Chassis (module zero)

The host frame every module mounts into: auth + login + the rich `AppShell`
(nav/header driven by a registry) + the Admin/Users built-in + launcher. Install
this ONCE into `apps/`; it ships with an **empty** module registry that installed
modules append to. Ports/DB: web `:3000`, api `:3001`, `app_db`.

## Copy

Copy these from `template/{web,api}` → `apps/{web,api}` (verbatim unless noted).

### apps/web
- Root: `package.json` (set `"name": "web"`, `dev`/`start` on default port), `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `eslint.config.mjs`, `components.json`, `next-env.d.ts`, `public/`, `README.md`
- `src/app/`: `layout.tsx`, `globals.css`, `page.tsx` (root redirect), `(auth)/login/`, `(app)/layout.tsx`, `(app)/admin/`
- `src/components/`: `ui/`, `data-table/`, `form/`, `theme/`, `auth/`, `common/`, `admin/`, `query-provider.tsx`, `theme-preset-provider.tsx`, and `shell/{app-shell.tsx, app-launcher.tsx, shell.module.css}` **only** (NOT `cart-sheet.tsx` — that's eCommerce)
- `src/hooks/`: all **except** `use-basket.ts`
- `src/lib/`: `utils.ts`, `api-error.ts`, `app-config.ts`, `suppress-next-themes-warning.ts`, `hooks/`, `services/{api-client.ts, base.service.ts, auth.service.ts, auth.types.ts}`, `stores/{auth.store.ts, layout.store.ts}`
- `src/config/`: `nav.types.ts`, `fonts.ts`, `theme-presets.ts`

**Do NOT copy** (showcase / other modules / eCommerce): `src/app/template/`, `src/app/(app)/ecommerce/`, `src/app/home/`, `src/components/{ecommerce,basket,home,shell/cart-sheet.tsx,public-navbar.tsx,public-footer.tsx}`, `src/components/roles`, `src/lib/{mock,plugins,forms,field-registry,stripe.ts}`, `src/lib/services/ecommerce.service.ts` (lives in the module), `src/config/{menu.config.ts,navbar.config.ts,public-chrome.config.ts}`, `src/lib/stores/basket.store.ts`.

### apps/api
- Root: `package.json` (`"name": "api"`), `nest-cli.json`, `tsconfig.json`, `prisma.config.ts`
- `src/`: `auth/`, `common/`, `prisma/`, `health.controller.ts`, `main.ts`
- `prisma/schema/`: `schema.prisma`, `auth.prisma`

**Do NOT copy:** `src/ecommerce/`, `prisma/schema/ecommerce.prisma`, `prisma/seed-ecommerce.ts`.

## Create fresh (chassis wiring)

### `apps/web/src/config/modules.registry.ts`
```ts
import type { ComponentType } from 'react';
import type { NavSection } from './nav.types';
import { ADMIN_SECTION } from '@/components/admin/admin.nav';

// Modules append their nav section / header action here on install.
export const moduleNav: NavSection[] = [ADMIN_SECTION];
export const headerActions: ComponentType[] = [];
```

### `apps/web/src/config/index.ts`
```ts
export { moduleNav, headerActions } from './modules.registry';
export { getSectionsForRoles, type NavSection, type NavItem } from './nav.types';
export { themePresets, themePresetKeys, getThemePreset, type ThemePreset, type ThemeStyles, type ThemePresetKey } from './theme-presets';
export { fontOptions, fontOptionKeys, getFontFamily, type FontConfig, type FontThemeKey } from './fonts';
```

### `apps/web/src/lib/services/index.ts`
```ts
export { apiClient, type ApiError, type RequestOptions } from './api-client';
export { BaseCrudService, type PaginatedResponse, type BaseFilters } from './base.service';
export { authService } from './auth.service';
```

### `apps/web/src/lib/stores/index.ts`
```ts
export { useAuthStore, type User } from './auth.store';
export { useLayoutStore, type LayoutMode, type SidebarState } from './layout.store';
```

### `apps/api/src/app.module.ts` — auth only
```ts
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthController } from "./health.controller";
import { AuthModule } from "./auth/auth.module";
import { UsersController } from "./users/users.controller";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RolesGuard } from "./common/guards/roles.guard";

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule],
  controllers: [HealthController, UsersController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
```
(Also copy `src/users/users.controller.ts` — it's chassis, backs the Users built-in.)

### `apps/api/prisma/schema/auth.prisma` — clean (no eCommerce back-relation)
Copy the template's `auth.prisma` but **remove** the `customer Customer?` line from the `User` model (that line is the eCommerce identity pin).

### `apps/api/prisma/seed.ts` — users only
The two demo accounts, no `seedEcommerce` import/call.

### env
- `apps/api/.env`: `DATABASE_URL="mysql://root:1234@localhost:3306/app_db"`, `PORT=3001`, the JWT secrets/TTLs, `COOKIE_SECURE="false"`.
- `apps/web/.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:3001`, `AUTH_JWT_SECRET=<= JWT_ACCESS_SECRET>`, `NEXT_PUBLIC_TEMPLATE_URL=http://localhost:3100/template/dashboard`.

## Migrate
```bash
docker exec mysql8 mysql -uroot -p1234 -e "CREATE DATABASE IF NOT EXISTS app_db;"
bun install
bun --cwd apps/api prisma:generate && bun --cwd apps/api prisma:push && bun --cwd apps/api prisma:seed
```

## Verify
`bun run dev` → `:3000/login` 200; log in as admin → the rich shell renders with
only the **Admin → Users** section (empty registry otherwise); `:3001/apis/v1/health`
200; `:3001/apis/v1/products` → 404 (no eCommerce). `app_db` = `User` + `RefreshToken`.

## Remove
The chassis is the host — removing it means deleting `apps/`.
