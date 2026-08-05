/**
 * `modctl fill <module>` — the bridge between the declarative half of a module
 * and its hand-written half.
 *
 * A module's `[gen]` code is compiled from `<name>.def.ts` + `<name>.workflow.json`.
 * Whatever those can't express stays as an English sentence in the JSON, and needs
 * a real implementation in an `[owned]` file under `seams/`. This command answers
 * one question precisely: **which implementations does the JSON expect that the
 * seams files don't have yet** — and emits a self-contained brief for each.
 *
 * Deliberately agent-agnostic and offline. It calls no model and knows about no
 * provider: the thing reading the brief is whatever agent (or person) invoked
 * `modctl fill`, which already has a model. Adding an SDK here would hard-code
 * one vendor into a tool whose entire job is to describe work, and would make
 * the command unusable in any harness but that one.
 *
 * Exit code is the gate: 0 when every expected implementation exists, 1 when
 * something is missing. That makes it usable unchanged in a script, in CI, or as
 * the first step of an agent loop that writes the files and re-runs it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDef } from '../gen/def';
import { loadWorkflows, normalizeWorkflows } from '../gen/workflow';
import type { LabelRule, Workflow } from '../gen/workflow';
import { computeSeamName, pascalCase } from '../gen/fields';
import { APPS } from '../manifests';

/** camelCase workflow name -> kebab file segment. Same rule as the emitters. */
function wfKebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** One implementation the JSON expects but the seams files don't export yet. */
interface Brief {
  /** The exported function name to write. */
  name: string;
  /** `apps/`-relative file it belongs in. */
  file: string;
  /** The English sentence, verbatim from the authored JSON/def. */
  intent: string;
  /** The exact signature to implement. */
  signature: string;
  /** Everything the implementer needs to know that isn't in the signature. */
  notes: string[];
}

/**
 * Every implementation this module's authored artifacts call for.
 *
 * Derived from the same three sources the emitters read, so a name here is
 * always a name the generated code actually imports — never a guess.
 */
function expectedBriefs(
  name: string,
  def: Awaited<ReturnType<typeof loadDef>>,
  workflows: Workflow[],
  labels: Record<string, Record<string, LabelRule | string>>,
): Brief[] {
  const briefs: Brief[] = [];

  // 1. Workflow guards/effects — one per transition that still carries English.
  for (const wf of workflows) {
    const file = `api/src/${name}/seams/${wfKebab(wf.name)}.guards.ts`;
    const ctx = `${pascalCase(wf.name)}Ctx`;
    for (const t of wf.transitions) {
      const shared = [
        `Runs inside the transition's $transaction — use ctx.tx for any read or write that must be atomic with it.`,
        `ctx: { tx, row, from, to, action, actor, note } — see ../workflows/${wfKebab(wf.name)}.machine.ts.`,
      ];
      if (t.guard) {
        briefs.push({
          name: `guard${pascalCase(t.action)}`,
          file,
          intent: t.guard,
          signature: `export async function guard${pascalCase(t.action)}(ctx: ${ctx}): Promise<void>`,
          notes: [
            `Veto the "${t.action}" transition by throwing; return normally to allow it.`,
            `Throw BadRequestException for a bad request, ConflictException when the world moved.`,
            `Runs AFTER the compiled rules in ../workflows/${wfKebab(wf.name)}.rules.ts — don't re-check what a key already enforces.`,
            ...shared,
          ],
        });
      }
      if (t.effect) {
        briefs.push({
          name: `effect${pascalCase(t.action)}`,
          file,
          intent: t.effect,
          signature: `export async function effect${pascalCase(t.action)}(ctx: ${ctx}): Promise<void>`,
          notes: [
            `Runs after the state write and the history row are committed; ctx.row is the POST-transition row.`,
            `Runs AFTER the compiled post-rules — don't repeat a stamp or cascade a key already performs.`,
            ...shared,
          ],
        });
      }
    }
  }

  // 2. Label seams — one per `labels` entry authored as English rather than a rule.
  for (const [model, byField] of Object.entries(labels)) {
    for (const [field, rule] of Object.entries(byField)) {
      if (typeof rule !== 'string') continue; // structured rules are compiled, not implemented
      briefs.push({
        name: `${field}Label`,
        file: `web/src/modules/${name}/seams/${name}.seams.ts`,
        intent: rule,
        signature:
          `export function ${field}Label(row: ${model}Dto): ` +
          `{ text: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' }`,
        notes: [
          `Called with the whole row, so it may read any field of ${model}, not just ${field}.`,
          `tone goes straight to <Badge variant={tone}> — those four are the only variants that exist.`,
          `Pure and synchronous: no fetching, no side effects.`,
        ],
      });
    }
  }

  // 3. Compute seams — one per `computed` field; these THROW until implemented,
  //    so a module with computed fields and no implementation is broken on contact.
  for (const entity of def.entities) {
    for (const field of entity.computed ?? []) {
      briefs.push({
        name: computeSeamName(entity.model, field),
        file: `api/src/${name}/seams/${name}.seams.ts`,
        intent: `Derive ${entity.model}.${field} on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.`,
        signature: `export async function ${computeSeamName(entity.model, field)}(dto, tx): Promise<number>`,
        notes: [
          `Money and totals belong here precisely because a caller-supplied figure is a trust boundary with nothing on it.`,
          `Read the authoritative value through tx inside the write transaction rather than trusting the payload.`,
          `Exact parameter types are in ../${name}.schema.ts — match the generated call site.`,
        ],
      });
    }
  }

  return briefs;
}

/** Exported function names actually present in a file (absent file -> none). */
function exportsOf(absPath: string): Set<string> {
  if (!existsSync(absPath)) return new Set();
  const src = readFileSync(absPath, 'utf8');
  return new Set([...src.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g)].map((m) => m[1]!));
}

/** The marker that ties an implementation to the sentence it was written for. */
const INTENT = '// @intent: ';

/**
 * Writes `// @intent: <sentence>` directly above each implemented function.
 *
 * The stamp exists because the English in the JSON can be edited long after the
 * implementation is written, and nothing else would notice: the code still
 * compiles, doctor still passes, and the function now quietly implements a
 * sentence that is no longer what the module claims. Comparing the stamp to the
 * current sentence is what makes that detectable.
 *
 * A hand-written comment can't serve as the stamp — measured across the catalog,
 * those are paraphrases, and matching them heuristically false-positives on
 * roughly half. This line is written mechanically and compared exactly.
 *
 * Idempotent: re-stamping an unchanged sentence rewrites the same bytes.
 */
function stampFile(absPath: string, wanted: Map<string, string>): { changed: boolean; text: string } {
  const lines = readFileSync(absPath, 'utf8').split('\n');
  const out: string[] = [];
  let changed = false;

  for (const line of lines) {
    const decl = /^export\s+(?:async\s+)?function\s+(\w+)/.exec(line);
    const intent = decl ? wanted.get(decl[1]!) : undefined;
    if (intent !== undefined) {
      // Drop a previous stamp so re-running replaces rather than stacks.
      if (out.length > 0 && out[out.length - 1]!.startsWith(INTENT)) out.pop();
      const stamp = `${INTENT}${intent}`;
      out.push(stamp);
      if (lines[lines.indexOf(line) - 1] !== stamp) changed = true;
    }
    out.push(line);
  }
  const text = out.join('\n');
  return { changed: changed || text !== readFileSync(absPath, 'utf8'), text };
}

/** The sentence an existing implementation was stamped with, if any. */
export function stampedIntents(absPath: string): Map<string, string> {
  const found = new Map<string, string>();
  if (!existsSync(absPath)) return found;
  const lines = readFileSync(absPath, 'utf8').split('\n');
  for (let i = 1; i < lines.length; i++) {
    const decl = /^export\s+(?:async\s+)?function\s+(\w+)/.exec(lines[i]!);
    const prev = lines[i - 1]!;
    if (decl && prev.startsWith(INTENT)) found.set(decl[1]!, prev.slice(INTENT.length).trim());
  }
  return found;
}

export interface FillOptions {
  root?: string;
  /** List what's missing without printing the full briefs. */
  check?: boolean;
  /** Emit the briefs as JSON, for a caller that wants to consume them. */
  json?: boolean;
  /** Write/refresh the `@intent:` stamp above every implementation that exists. */
  stamp?: boolean;
}

export async function runFill(name: string, opts: FillOptions = {}): Promise<number> {
  const root = opts.root ?? APPS;
  const def = await loadDef(name);
  const doc = loadWorkflows(name);
  const workflows = doc ? normalizeWorkflows(doc) : [];
  const labels = doc?.labels ?? {};

  const briefs = expectedBriefs(name, def, workflows, labels);

  // Group by file so each file is read once.
  const present = new Map<string, Set<string>>();
  for (const brief of briefs) {
    if (!present.has(brief.file)) present.set(brief.file, exportsOf(join(root, brief.file)));
  }
  const missing = briefs.filter((b) => !present.get(b.file)!.has(b.name));

  if (opts.stamp) {
    let touched = 0;
    for (const [file, exported] of present) {
      const abs = join(root, file);
      if (!existsSync(abs)) continue;
      const wanted = new Map(
        briefs.filter((b) => b.file === file && exported.has(b.name)).map((b) => [b.name, b.intent]),
      );
      if (wanted.size === 0) continue;
      const { changed, text } = stampFile(abs, wanted);
      if (changed) {
        writeFileSync(abs, text, 'utf8');
        touched++;
      }
    }
    console.log(`fill ${name} — stamped ${briefs.length - missing.length} implementation(s) across ${touched} changed file(s)`);
    return missing.length === 0 ? 0 : 1;
  }

  if (opts.json) {
    console.log(JSON.stringify({ module: name, expected: briefs.length, missing }, null, 2));
    return missing.length === 0 ? 0 : 1;
  }

  if (missing.length === 0) {
    console.log(`fill ${name} — nothing to do (${briefs.length} expected implementation(s), all present)`);
    return 0;
  }

  console.log(`fill ${name} — ${missing.length} of ${briefs.length} implementation(s) missing\n`);
  for (const brief of missing) {
    if (opts.check) {
      console.log(`  ${brief.name}  →  ${brief.file}`);
      continue;
    }
    console.log(`─ ${brief.name} ────────────────────────────────────`);
    console.log(`  file:   ${brief.file}`);
    console.log(`  write:  ${brief.signature}`);
    console.log(`  intent: ${brief.intent}`);
    for (const note of brief.notes) console.log(`          · ${note}`);
    console.log();
  }
  console.log(
    `Write each function into the file named above, then re-run \`modctl fill ${name}\` ` +
      `to confirm, and \`modctl doctor ${name}\` to check it against the rest of the module.`,
  );
  return 1;
}
