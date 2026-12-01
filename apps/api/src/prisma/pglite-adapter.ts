/**
 * The Prisma adapter for a file database (PGlite), made safe for code written against a pool of connections.
 *
 * PGlite is one connection: while a transaction is open, every other query waits for it to end. Code that, inside a
 * transaction, also reads through the plain client (`this.prisma.user.findMany(...)` instead of `tx.user…`) would wait for
 * its own transaction: a deadlock until Prisma's timeout. On MySQL that query simply takes another connection.
 *
 * So each `$transaction(callback)` runs in a scope (AsyncLocalStorage, set by PrismaService). A query made from inside that
 * scope through the plain client runs on the open transaction's connection; a transaction started inside it becomes part of
 * the open one. Queries from anywhere else (another request) still wait their turn, as PGlite intends.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { PGlite } from "@electric-sql/pglite";
import type { PrismaPGlite as PGliteAdapterFactory } from "pglite-prisma-adapter";

/** The transaction scope of the code running now (a token per outermost `$transaction(callback)`). */
export const txScope = new AsyncLocalStorage<symbol>();

type Query = unknown;
interface Queryable {
  queryRaw(q: Query): Promise<unknown>;
  executeRaw(q: Query): Promise<number>;
}
interface Tx extends Queryable {
  options: unknown;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}
interface Adapter extends Queryable {
  startTransaction(isolationLevel?: string): Promise<Tx>;
}

export function pgliteAdapterFactory(pg: PGlite): PGliteAdapterFactory {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaPGlite } = require("pglite-prisma-adapter") as typeof import("pglite-prisma-adapter");
  const inner = new PrismaPGlite(pg) as unknown as { provider: string; adapterName: string; connect(): Promise<Adapter>; connectToShadowDb(): Promise<Adapter> };
  const factory = {
    provider: inner.provider,
    adapterName: inner.adapterName,
    async connect(): Promise<Adapter> {
      const adapter = await inner.connect();
      const open = new Map<symbol, Tx>();
      const current = () => {
        const token = txScope.getStore();
        return token ? open.get(token) : undefined;
      };
      return new Proxy(adapter, {
        get(target, prop, receiver) {
          if (prop === "queryRaw") return (q: Query) => (current() ?? target).queryRaw(q);
          if (prop === "executeRaw") return (q: Query) => (current() ?? target).executeRaw(q);
          if (prop === "startTransaction") {
            return async (isolationLevel?: string): Promise<Tx> => {
              const outer = current();
              if (outer) {
                // a transaction inside one: part of it (an error still rolls the whole of it back, through the outer callback)
                return { options: outer.options, queryRaw: (q) => outer.queryRaw(q), executeRaw: (q) => outer.executeRaw(q), commit: async () => {}, rollback: async () => {} };
              }
              const tx = await target.startTransaction(isolationLevel);
              const token = txScope.getStore();
              if (!token) return tx;
              open.set(token, tx);
              const close = () => {
                if (open.get(token) === tx) open.delete(token);
              };
              return {
                options: tx.options,
                queryRaw: (q) => tx.queryRaw(q),
                executeRaw: (q) => tx.executeRaw(q),
                commit: async () => {
                  close();
                  await tx.commit();
                },
                rollback: async () => {
                  close();
                  await tx.rollback();
                },
              };
            };
          }
          const v = Reflect.get(target, prop, receiver);
          return typeof v === "function" ? v.bind(target) : v;
        },
      });
    },
    connectToShadowDb: () => inner.connectToShadowDb(),
  };
  // the same shape as pglite-prisma-adapter's own factory, which Prisma checks at run time
  return factory as unknown as PGliteAdapterFactory;
}

/**
 * The file database the API opens, made ready for a browser runtime (Studio's WebContainer preview):
 *
 *   PGLITE_LOAD=<file.tar.gz>   a saved database (PGlite's own dump) to start from when the folder is still empty — the
 *                               app as its owner left it, carried between visits and computers.
 *   RUNTIME_DUMP_DIR=<folder>   the API saves the database on request: writing `<folder>/dump.request` makes it write
 *                               `<folder>/dump.tar.gz` (consistent: dumped by the process that owns the database, while it
 *                               runs) and then `<folder>/dump.done`. The page around the app uploads the file.
 */
export function openPglite(dir: string): PGlite {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("node:fs") as typeof import("node:fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PGlite: PGliteClass } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  const load = process.env.PGLITE_LOAD;
  const fresh = !fs.existsSync(`${dir}/PG_VERSION`);
  const pg = load && fresh && fs.existsSync(load) ? new PGliteClass(dir, { loadDataDir: new Blob([fs.readFileSync(load)]) }) : new PGliteClass(dir);
  const dumpDir = process.env.RUNTIME_DUMP_DIR;
  if (dumpDir) {
    fs.mkdirSync(dumpDir, { recursive: true });
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || !fs.existsSync(`${dumpDir}/dump.request`)) return;
      busy = true;
      try {
        fs.rmSync(`${dumpDir}/dump.request`, { force: true });
        fs.rmSync(`${dumpDir}/dump.done`, { force: true });
        const blob = await pg.dumpDataDir("gzip");
        fs.writeFileSync(`${dumpDir}/dump.tar.gz.part`, Buffer.from(await blob.arrayBuffer()));
        fs.renameSync(`${dumpDir}/dump.tar.gz.part`, `${dumpDir}/dump.tar.gz`);
        fs.writeFileSync(`${dumpDir}/dump.done`, new Date().toISOString());
      } catch (e) {
        fs.writeFileSync(`${dumpDir}/dump.done`, `error: ${(e as Error).message}`);
      } finally {
        busy = false;
      }
    }, 400);
    timer.unref?.();
  }
  return pg;
}
