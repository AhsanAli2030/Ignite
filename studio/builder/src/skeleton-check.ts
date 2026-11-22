/**
 * The skeleton's second check: the Brief's skeleton compiled by the two generators (studio-shared skeleton/) and held
 * to the app generator's own schemas, so what the Brief promises is what `app:check` will take. The interviewer runs
 * it on every update_brief of a skeleton Brief (`skeletonProblems`); the Spec stage runs it before it uses the compiled model.
 *
 *   bun studio/builder/src/skeleton-check.ts <brief.json> [--write <slug>] [--check]
 *
 * --write puts the compiled data model and workflows in specs/<slug>/ (manifest app + backend, workflows/*);
 * --check then runs `app:check <slug> --scope=data`. Prints the problems; exit 1 when there are any.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  authOf, briefSchema, checkSkeleton, compileSchema, compileWorkflows, isBlocked, type Brief, type CompiledSchema, type LintItem, type RawEntity, type RawWorkflow,
} from 'studio-shared';
import { EntitySchema, WorkflowFileSchema } from '../../../tools/modctl/src/app/schema.ts';
import { RESERVED_MODELS, SHORTHAND_RE } from '../../../tools/modctl/src/app/model.ts';
import { zodWhy } from './agent.ts';
import { ownedByOf, ownershipScopes } from './ownership.ts';

export type Compiled = CompiledSchema & { workflows: Record<string, RawWorkflow> };

/** What the generator's own schemas refuse in a skeleton Brief (`skeleton: 1`), once the Brief's own checks (`items`, its lint) pass; nothing for any other Brief. */
export const skeletonProblems = (brief: Brief, items: LintItem[]): string[] =>
  brief.skeleton === 1 && !isBlocked(items) ? compileBrief(brief).problems.map((p) => `Data model: ${p}`) : [];

/** The skeleton compiled, and everything wrong with it (the Brief's own words first, then the generator's schemas). */
export function compileBrief(brief: Brief): { compiled: Compiled | null; problems: string[] } {
  const own = checkSkeleton(brief);
  if (own.length) return { compiled: null, problems: own.map((i) => `${i.where}: ${i.message}`) };
  const schema = compileSchema(brief);
  const workflows = compileWorkflows(brief, schema.entities);
  const problems: string[] = [];
  for (const e of schema.entities) {
    const r = EntitySchema.safeParse(e);
    if (!r.success) problems.push(`records.${e.model}: ${zodWhy(r.error)}`);
    if (new Set<string>(RESERVED_MODELS).has(e.model)) problems.push(`records.${e.model}: a model the app already has; pick another key`);
    for (const [k, f] of Object.entries(e.fields)) {
      const sh = typeof f === 'string' ? f : (f as { type?: unknown }).type;
      if (typeof sh === 'string' && !SHORTHAND_RE.test(sh)) problems.push(`records.${e.model}.${k}: "${sh}" is not a field type`);
    }
  }
  for (const [file, w] of Object.entries(workflows)) {
    const r = WorkflowFileSchema.safeParse(w);
    if (!r.success) problems.push(`workflows.${file}: ${zodWhy(r.error)}`);
  }
  return { compiled: { ...schema, workflows }, problems };
}

/** The manifest's app + backend for a compiled skeleton (what the Spec stage writes before the look and screens). */
export function compiledManifest(slug: string, brief: Brief, c: Compiled, ports = { webPort: 4900, apiPort: 4901 }) {
  const roles = c.roles;
  const workflows = Object.values(c.workflows);
  const scopes = ownershipScopes({ roles, entities: c.entities, workflows, ownedBy: ownedByOf(brief), shared: new Set(c.shared) });
  const auth = authOf(brief);
  return {
    version: 2,
    app: {
      name: slug, title: brief.app.name || slug, ...(brief.app.oneLiner ? { description: brief.app.oneLiner } : {}),
      currency: /^[A-Z]{3}$/.test(brief.app.currency) ? brief.app.currency : 'USD', locale: brief.app.locale || 'en-GB', timezone: brief.app.timezone || 'UTC',
      dev: ports,
    },
    backend: { roles, ...(scopes.length ? { scopes } : {}), entities: c.entities as RawEntity[], ...(c.chat ? { chat: c.chat } : {}), ...(auth ? { auth } : {}) },
  };
}

if ((import.meta as { main?: boolean }).main) {
  const argv = process.argv.slice(2);
  const file = argv.find((x) => !x.startsWith('--'));
  if (!file) {
    console.error('usage: bun studio/builder/src/skeleton-check.ts <brief.json> [--write <slug>] [--check]');
    process.exit(1);
  }
  const brief = briefSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const { compiled, problems } = compileBrief(brief);
  for (const p of problems) console.log(`✗ ${p}`);
  if (!compiled) process.exit(1);
  console.log(`compiled: ${compiled.entities.length} tables (${compiled.entities.map((e) => e.model).join(', ')}), ${Object.keys(compiled.workflows).length} workflow files (${Object.keys(compiled.workflows).join(', ')})${compiled.chat ? ', chat' : ''}`);
  const wi = argv.indexOf('--write');
  if (wi !== -1) {
    const slug = argv[wi + 1];
    const dir = path.join(process.cwd(), 'specs', slug);
    mkdirSync(path.join(dir, 'workflows'), { recursive: true });
    writeFileSync(path.join(dir, `${slug}.manifest.json`), `${JSON.stringify(compiledManifest(slug, brief, compiled), null, 2)}\n`);
    for (const f of readdirSync(path.join(dir, 'workflows'))) rmSync(path.join(dir, 'workflows', f));
    for (const [name, w] of Object.entries(compiled.workflows)) writeFileSync(path.join(dir, 'workflows', `${name}.workflow.json`), `${JSON.stringify(w, null, 2)}\n`);
    console.log(`written: specs/${slug}/`);
    if (argv.includes('--check')) {
      const r = spawnSync('bun', ['run', 'app:check', slug, '--scope=data'], { stdio: 'inherit' });
      process.exit(r.status ?? 1);
    }
  }
  process.exit(problems.length ? 1 : 0);
}
