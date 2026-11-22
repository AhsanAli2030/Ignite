/**
 * The app's Prisma schema file (`api/prisma/schema/<app>.prisma`).
 *
 * Every relation is NAMED (`@relation("<Source>_<field>")`) on both sides, so
 * two links to the same model and self-relations are valid by construction.
 * Workflow subjects get a `state` enum column (+ index); money is Int cents.
 *
 * The richer types (D1–D16): a decimal is DECIMAL(p,s); json, lists and files are JSON; a point is two DOUBLE
 * columns (`<name>Lat`, `<name>Lng`, indexed together); markdown keeps its HTML beside it (`<name>Html`); a
 * many-to-many relation is a join table Prisma names after the relation; a tree adds `treePath` (ancestor ids) and
 * `treeDepth`; full-text search adds `searchText` with a FULLTEXT index. Columns the server fills after the insert
 * (slugs, codes, computed values) may be empty in the database, so `db push` can add them to a table with rows.
 */
import type { AppModel, EntityModel, FieldModel } from '../model';
import { upperFirst } from '../model';
import { featuresOf } from './platform';

export const relationName = (source: string, field: string) => `${source}_${field}`;

function scalarType(f: FieldModel): string {
  switch (f.type) {
    case 'string':
    case 'text':
    case 'secret':
      return 'String';
    case 'int':
      return 'Int';
    case 'money':
      return f.big ? 'BigInt' : 'Int';
    case 'decimal':
      return 'Decimal';
    case 'boolean':
      return 'Boolean';
    case 'date':
    case 'datetime':
      return 'DateTime';
    case 'enum':
      return f.enumName!;
    case 'json':
    case 'list':
    case 'file':
      return 'Json';
    default:
      return 'String';
  }
}

/** The column's database type, when Prisma's default isn't right for it. */
function dbType(f: FieldModel): string {
  if (f.type === 'text') return f.kind === 'richtext' || f.kind === 'markdown' || f.kind === 'source' ? ' @db.MediumText' : ' @db.Text';
  if (f.type === 'date') return ' @db.Date';
  if (f.type === 'decimal') return ` @db.Decimal(${f.precision ?? 12}, ${f.scale ?? 2})`;
  if (f.type === 'secret') return ' @db.VarChar(100)';
  if (f.kind === 'time') return ' @db.Char(5)';
  if (f.kind === 'url' && !f.unique) return ' @db.VarChar(2048)';
  if (f.kind === 'code') return ` @db.VarChar(${Math.max(f.length ?? 8, 8)})`;
  return '';
}

/** Exported: Studio's tests pin the date default's spelling. */
export function defaultAttr(f: FieldModel): string {
  if (f.default === undefined) return '';
  if (f.type === 'list' || f.type === 'json' || f.type === 'file') return '';
  // MySQL refuses CURRENT_TIMESTAMP as a DATE column's default ("Invalid default value"): a date takes today's
  // date as an expression default instead (MySQL 8.0.13+).
  if (f.default === 'now' && f.type === 'date') return ' @default(dbgenerated("(CURDATE())"))';
  if (f.default === 'now' && f.type === 'datetime') return ' @default(now())';
  if (f.type === 'enum') return ` @default(${f.default})`;
  if (f.type === 'string' || f.type === 'text') return ` @default(${JSON.stringify(f.default)})`;
  return ` @default(${f.default})`;
}

/** Filled by the server after the row is inserted (or kept by it), so the database column may be empty. */
const serverFilled = (f: FieldModel) => f.kind === 'slug' || f.kind === 'code' || !!f.dynamicDefault || f.derived?.kind === 'computed' || (f.derived?.kind === 'rollup' && f.default === undefined);

function modelBlock(e: EntityModel, model: AppModel): string {
  const lines: [string, string][] = [['id', 'String @id @default(cuid())']];
  const indexes: string[] = [];
  for (const f of e.fields) {
    if (f.type === 'relation' && f.many) {
      // D11: a join table, named by the relation (both sides carry the same name)
      lines.push([f.name, `${f.target}[] @relation("${relationName(e.name, f.name)}")`]);
      continue;
    }
    if (f.type === 'relation') {
      lines.push([f.fk!, `String${f.optional ? '?' : ''}${f.unique ? ' @unique' : ''}`]);
      const target = f.external ? 'User' : f.target!;
      lines.push([
        f.name,
        `${target}${f.optional ? '?' : ''} @relation("${relationName(e.name, f.name)}", fields: [${f.fk}], references: [id], onDelete: ${f.onDelete})`,
      ]);
      if (!f.unique) indexes.push(`@@index([${f.fk}])`);
      continue;
    }
    if (f.type === 'geo') {
      // D9: a point, as two numbers the database can index and measure between
      lines.push([`${f.name}Lat`, 'Float?']);
      lines.push([`${f.name}Lng`, 'Float?']);
      indexes.push(`@@index([${f.name}Lat, ${f.name}Lng])`);
      continue;
    }
    const optional = f.optional || serverFilled(f) || f.type === 'list';
    lines.push([f.name, `${scalarType(f)}${optional ? '?' : ''}${f.unique ? ' @unique' : ''}${defaultAttr(f)}${dbType(f)}`]);
    if (f.kind === 'markdown') lines.push([`${f.name}Html`, 'String? @db.MediumText']);
  }
  if (e.tree) {
    // D12: the ids from the root down to the row (`/a/b/c/`), and how deep it is
    lines.push(['treePath', 'String? @db.VarChar(1000)']);
    lines.push(['treeDepth', 'Int @default(0)']);
    indexes.push('@@index([treePath(length: 191)])');
  }
  if (e.fulltext.length) {
    // D16/P10: the searchable text, matched as words
    lines.push(['searchText', 'String? @db.MediumText']);
    indexes.push('@@fulltext([searchText])');
  }
  for (const cols of e.indexes) {
    indexes.push(`@@index([${cols.map((n) => {
      const f = e.field.get(n);
      return f?.type === 'relation' ? f.fk! : n;
    }).join(', ')}])`);
  }
  if (e.workflow) {
    lines.push(['state', `${e.name}State @default(${e.initial})`]);
    indexes.push('@@index([state])');
  }
  if (e.trash) {
    // P5: in the trash since (hidden everywhere until restored), and who put it there
    lines.push(['trashedAt', 'DateTime?']);
    lines.push(['trashedById', 'String?']);
    indexes.push('@@index([trashedAt])');
  }
  if (e.audit) {
    lines.push(['createdById', 'String?']);
    lines.push(['updatedById', 'String?']);
  }
  lines.push(['createdAt', 'DateTime @default(now())']);
  lines.push(['updatedAt', 'DateTime @updatedAt']);
  for (const inv of e.inverses) {
    lines.push([inv.name, `${inv.source}${inv.unique ? '?' : '[]'} @relation("${relationName(inv.source, inv.field)}")`]);
  }
  if (e.ui.dateField && !e.field.get(e.ui.dateField)?.unique) indexes.push(`@@index([${e.ui.dateField}])`);
  for (const u of e.unique) {
    const cols = u.map((n) => {
      const f = e.field.get(n);
      return f?.type === 'relation' ? f.fk! : n;
    });
    indexes.push(`@@unique([${cols.join(', ')}])`);
  }
  const width = Math.max(...lines.map(([n]) => n.length));
  const body = lines.map(([n, t]) => `  ${n.padEnd(width)} ${t}`).join('\n');
  const idx = [...new Set(indexes)].map((i) => `  ${i}`).join('\n');
  void model;
  return `model ${e.name} {\n${body}${idx ? `\n\n${idx}` : ''}\n}`;
}

export function emitPrismaSchema(model: AppModel): string {
  const out: string[] = [
    `// ${model.title} — generated from specs/${model.name}/${model.name}.manifest.json (backend) and workflows/*.json.`,
    '// Edit the spec and run `bun run app:gen ' + model.name + '`; do not edit this file.',
    '',
  ];
  for (const e of model.entities) {
    for (const f of e.fields) {
      if (f.type === 'enum') out.push(`enum ${f.enumName} {\n${f.values!.map((v) => `  ${v}`).join('\n')}\n}\n`);
    }
    if (e.workflow) out.push(`enum ${e.name}State {\n${e.states!.map((v) => `  ${v}`).join('\n')}\n}\n`);
  }
  for (const e of model.entities) out.push(`${modelBlock(e, model)}\n`);
  return out.join('\n');
}

/** User back-references (identity pins into auth.prisma). */
export function userInversePins(model: AppModel): { field: string; type: string }[] {
  return [
    ...model.userInverses.map((inv) => ({
      field: inv.name,
      type: `${inv.source}${inv.unique ? '?' : '[]'} @relation("${relationName(inv.source, inv.field)}")`,
    })),
    // with the notifications feature only (an app that sends none has no Notification table)
    ...(featuresOf(model).includes('notifications') ? [{ field: 'notifications', type: 'Notification[]' }] : []),
  ];
}

export const enumName = (entity: string, field: string) => `${entity}${upperFirst(field)}`;
