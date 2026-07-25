/**
 * modctl manifest contract.
 *
 * A module manifest (template/modules/<name>.config.ts) declares the module's
 * files, its shared-library deps (`uses`), and its pins. A shared manifest
 * (template/shared/<lib>/shared.config.ts) names a generic library and points at
 * the existing template paths that make it up.
 */

/** Add a relation field to a model in another module's schema (e.g. User.customer). */
export interface IdentityPin {
  schema: string; // template-relative path, e.g. 'api/prisma/schema/auth.prisma'
  model: string; // 'User'
  field: string; // 'customer'
  type: string; // 'Customer?'
  comment?: string;
}

/** Add a NestJS module to app.module.ts imports[]. */
export interface ApiModulePin {
  name: string; // 'EcommerceModule'
  from: string; // './ecommerce/ecommerce.module'
}

/** Append an export to a named array in modules.registry.ts. */
export interface NavPin {
  export: string; // 'ecommerceNav' | 'CartAction'
  from: string; // '@/components/ecommerce/ecommerce.nav'
  into: 'moduleNav' | 'headerActions';
}

/** Add a seed call inside seed.ts main(). */
export interface SeedPin {
  name: string; // 'seedEcommerce'
  from: string; // './seed-ecommerce'
  call: string; // 'await seedEcommerce(prisma);'
}

/** Declare a required env var (appended to the scope's .env.example). */
export interface EnvPin {
  key: string;
  scope: 'api' | 'web';
}

export interface ModulePins {
  identity?: IdentityPin[];
  apiModules?: ApiModulePin[];
  nav?: NavPin[];
  seed?: SeedPin[];
  /** SQL run on remove to clean rows the seed inserted into shared tables. */
  prune?: string[];
  /** enum Role members to add. */
  roles?: string[];
  env?: EnvPin[];
}

export interface ModuleManifest {
  name: string;
  description: string;
  /** Named shared libraries this module depends on (see the shared catalog). */
  uses: string[];
  /** Files copied verbatim to the identical path in apps/ (template-relative globs). */
  files: string[];
  pins: ModulePins;
}

export interface SharedManifest {
  name: string;
  deps: string[];
  /** Template-relative globs pointing at the existing files that make up this lib. */
  files: string[];
}
