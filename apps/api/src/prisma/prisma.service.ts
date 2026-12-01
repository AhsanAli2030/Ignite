import { Injectable } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { createPrismaAdapter, databaseKind } from "./create-prisma-adapter";

const plain = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * Every text match inside a `where` made case-insensitive: `{ contains: 'ada' }` → `{ contains: 'ada', mode: 'insensitive' }`.
 * MySQL compares text without case by default (its collation); Postgres (a file database) does not, so without this a search
 * for "ada" would miss "Ada". Only `where` trees are touched, never the data a query writes.
 */
export function insensitiveWhere(v: unknown, inWhere = false): unknown {
  if (Array.isArray(v)) return v.map((x) => insensitiveWhere(x, inWhere));
  if (!plain(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = insensitiveWhere(x, inWhere || k === "where");
  if (inWhere && out.mode === undefined && (typeof v.contains === "string" || typeof v.startsWith === "string" || typeof v.endsWith === "string")) out.mode = "insensitive";
  return out;
}

// ponytail: no eager $connect — the API must boot before its database is up;
// Prisma connects lazily on first query.
@Injectable()
export class PrismaService extends PrismaClient {
  constructor() {
    super({ adapter: createPrismaAdapter() });
    if (databaseKind() === "pglite") {
      // a file database: text matches without case, as on MySQL (see insensitiveWhere)
      const client = this.$extends({
        query: {
          $allModels: {
            $allOperations({ args, query }) {
              return query(insensitiveWhere(args) as typeof args);
            },
          },
        },
      });
      // one connection: each transaction callback runs in its own scope, so what it reads through this client takes the
      // transaction's connection instead of waiting for it (pglite-adapter.ts)
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { txScope } = require("./pglite-adapter") as typeof import("./pglite-adapter");
      const transaction = (client.$transaction as (...a: unknown[]) => Promise<unknown>).bind(client);
      const scoped = (arg: unknown, ...rest: unknown[]) =>
        typeof arg === "function" ? txScope.run(txScope.getStore() ?? Symbol("tx"), () => transaction(arg, ...rest)) : transaction(arg, ...rest);
      return new Proxy(client, {
        get: (target, prop) => (prop === "$transaction" ? scoped : Reflect.get(target, prop)),
      }) as unknown as PrismaService;
    }
  }
}
