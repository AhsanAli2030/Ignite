/**
 * SQL against the developer's `mysql-db` container. The root password never
 * leaves the container (`MYSQL_PWD="$MYSQL_ROOT_PASSWORD"` expands inside it),
 * and every statement that names a database is restricted to `edge_*_db` (`edge_*_db_wt_<replica>` in a worktree replica).
 */
import { run } from './proc';

// in a worktree replica a project's database also carries `_wt_<replica>` (src/db-name.ts)
const EDGE_DB = /^edge_[a-z0-9_]+_db(_wt_[a-z0-9_]+)?$/;
const CONTAINER = process.env.EDGE_MYSQL_CONTAINER ?? 'mysql-db';

export async function sql(statements: string, db?: string): Promise<string> {
  if (db !== undefined && !EDGE_DB.test(db)) throw new Error(`refusing to run SQL on non-edge database ${db}`);
  const r = await run(
    ['docker', 'exec', '-i', CONTAINER, 'sh', '-c', `MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot -N -B ${db ?? ''}`],
    { input: statements, timeoutMs: 60_000 },
  );
  if (r.code !== 0) throw new Error(`mysql failed: ${r.out.trim()}`);
  return r.out;
}

export async function resetDb(name: string): Promise<void> {
  if (!EDGE_DB.test(name)) throw new Error(`refusing to reset non-edge database ${name}`);
  await sql(`DROP DATABASE IF EXISTS \`${name}\`; CREATE DATABASE \`${name}\`;`);
}

export async function dropDb(name: string): Promise<void> {
  if (!EDGE_DB.test(name)) throw new Error(`refusing to drop non-edge database ${name}`);
  await sql(`DROP DATABASE IF EXISTS \`${name}\`;`);
}

export async function listEdgeDbs(): Promise<string[]> {
  const out = await sql(`SHOW DATABASES LIKE 'edge\\_%';`);
  return out.split('\n').map((s) => s.trim()).filter((s) => EDGE_DB.test(s));
}

export function sqlString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}
