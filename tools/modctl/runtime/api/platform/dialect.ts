/**
 * Which SQL the app's few raw queries speak. DATABASE_URL `pglite:<folder>` (a file database: Postgres compiled to
 * WebAssembly, created with `app:create --db=pglite`) or `postgres://` is Postgres; anything else is MySQL.
 * Everything else goes through Prisma, which speaks both.
 *
 * Asked each time, never kept at import: the API reads its .env (ConfigModule) after these modules are loaded.
 */
export const postgres = (): boolean => /^(pglite:|postgres(ql)?:)/.test(process.env.DATABASE_URL ?? '');

/** A table or column name quoted for raw SQL: "Name" on Postgres, `Name` on MySQL. */
export const ident = (name: string): string => (postgres() ? `"${name.replace(/"/g, '""')}"` : `\`${name.replace(/`/g, '``')}\``);

/** The n-th (1-based) parameter of a `$queryRawUnsafe` / `$executeRawUnsafe` statement: $n on Postgres, ? on MySQL. */
export const param = (n: number): string => (postgres() ? `$${n}` : '?');
