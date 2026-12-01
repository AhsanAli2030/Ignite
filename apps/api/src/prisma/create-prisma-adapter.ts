import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { isAbsolute, resolve } from "node:path";

/**
 * Where the data lives, from DATABASE_URL:
 *   mysql://user:pass@host:3306/db   a MySQL / MariaDB server
 *   pglite:./pgdata                  a file database: Postgres compiled to WebAssembly (PGlite), its data in that folder.
 *                                    No database server at all — the same app runs in a browser (WebContainer), a build
 *                                    container or a laptop. The schema must be the Postgres one (`app:create --db=pglite`).
 */
export function databaseKind(url = process.env.DATABASE_URL ?? ""): "mysql" | "pglite" {
  return url.startsWith("pglite:") ? "pglite" : "mysql";
}

/** The folder a `pglite:` URL names, resolved against the working directory (the API's own folder). */
export function pgliteDir(url = process.env.DATABASE_URL ?? ""): string {
  const dir = url.slice("pglite:".length).replace(/^\/\/(?=\/)/, "") || "./pgdata";
  return isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
}

/** Build the Prisma 7 driver adapter for DATABASE_URL. */
export function createPrismaAdapter() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  if (databaseKind(databaseUrl) === "pglite") {
    // Loaded only for a file database, so a MySQL app never pays for the WebAssembly engine.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { openPglite, pgliteAdapterFactory } = require("./pglite-adapter") as typeof import("./pglite-adapter");
    return pgliteAdapterFactory(openPglite(pgliteDir(databaseUrl)));
  }

  const url = new URL(databaseUrl);
  return new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    // MySQL 8 defaults to caching_sha2_password; over a plaintext connection the
    // mariadb driver needs the server's RSA key to finish the handshake, so let it
    // fetch it (ER_CANNOT_RETRIEVE_RSA_KEY otherwise). Fine for a local/trusted DB —
    // prefer TLS, or a pre-fetched `cachingRsaPublicKey`, over an untrusted network.
    allowPublicKeyRetrieval: true,
  });
}
