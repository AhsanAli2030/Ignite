import { PrismaMariaDb } from "@prisma/adapter-mariadb";

/** Build a MariaDB/MySQL driver adapter from DATABASE_URL for Prisma 7. */
export function createPrismaAdapter() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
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
    // several Specs and Builds at once each write a stream of events while pages poll their status: the driver's
    // default 10 connections ran out ("pool timeout" 500s). MySQL allows 151 by default.
    connectionLimit: 30,
    acquireTimeout: 30_000,
  });
}
