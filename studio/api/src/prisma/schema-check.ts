/**
 * The columns the schema added after a database may already have been made (`prisma/schema/studio.prisma`): additive, so a database made before them works until the
 * first read of one, and then fails every query of its table with a Prisma column error. Checked once, when the API starts.
 */
export const ADDED_COLUMNS: Record<string, string[]> = {
  Brief: ['rev'],
  BuildJob: ['assets'],
  Message: ['label', 'about', 'effects', 'control', 'focus'],
};

/** The database has not had `prisma:push` since the schema gained columns (or never had it). */
export class SchemaBehind extends Error {
  constructor(readonly missing: string[]) {
    super('Database schema is behind: run `bun --cwd studio/api prisma:push`');
  }
}

/**
 * `columns` reads what the database has of those tables. A database that cannot be read says nothing about its schema (the API may start before MySQL is up): that
 * is a warning, not a verdict. A column that is not there is `SchemaBehind`, which stops the API with the words that fix it.
 */
export async function checkSchema(columns: () => Promise<{ tbl: string; col: string }[]>, log: { warn(m: string): void; error(m: string): void }) {
  let rows: { tbl: string; col: string }[];
  try {
    rows = await columns();
  } catch (e) {
    log.warn(`Couldn’t check the database schema: ${(e as Error).message}`);
    return;
  }
  const have = new Set(rows.map((r) => `${r.tbl}.${r.col}`.toLowerCase()));   // a table's case is the server's (macOS and Windows fold it)
  const missing = Object.entries(ADDED_COLUMNS).flatMap(([table, cols]) => cols.filter((c) => !have.has(`${table}.${c}`.toLowerCase())).map((c) => `${table}.${c}`));
  if (!missing.length) return;
  log.error(`The database has no ${missing.join(', ')}.`);
  throw new SchemaBehind(missing);
}
