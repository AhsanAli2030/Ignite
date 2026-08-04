# Stale-Output Removal (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The generator learns to delete `[gen]` files it no longer emits, so the restructure (Phase 2) and the vocabulary migration (Phase 3) can move/remove output without leaving tsc-breaking corpses.

**Architecture:** A scan-based removal pass inside `writeOutputs` (`tools/modctl/src/gen/writer.ts`) — after classifying the emit set, it scans the module's three namespace dirs for files carrying this module's exact `[gen]` banner that the current emit set no longer produces, and deletes them. `[owned]` files (no banner) and `[shared]` files (different banner) are structurally undeletable; strays are reported, never removed. Doctor surfaces the same information read-only via `generate(name, { check: true })`.

**Tech Stack:** TypeScript run under Bun; `node:fs` only (no new deps — `readdirSync(…, { recursive: true })` instead of fast-glob, so the `(app)` route dir needs no glob escaping).

**Spec:** `docs/superpowers/specs/2026-08-04-declarative-rules-and-module-layout-design.md`, section "Stale-output removal (Phase 1)".

## Global Constraints

- **No TDD, no test framework** (CLAUDE.md). Verification follows modctl's own convention: one runnable proof script under `tools/modctl/test/` (like `roundtrip.ts`), run manually.
- **`[owned]` files are NEVER auto-deleted** — no banner ⇒ untouchable; they are reported.
- **`[shared]` files are NEVER deleted** — their banner line differs from the module banner ⇒ untouchable by exact-match.
- **Any path containing a `custom` segment is never scanned** (forward-compat with Phase 2's `custom/` zone).
- **Hand-edited stale `[gen]` files** (banner intact, sha mismatch) are warned, not deleted, unless `--force` — mirroring the writer's existing overwrite semantics exactly.
- **Zero-diff regen must hold:** a regen on an unchanged def/JSON removes nothing and writes nothing.
- **Gen-projects are verified sequentially, never concurrently** (they share one hoisted Prisma client).
- Commit style: Conventional Commits, subject ≤ 50 chars, matching recent history (`fix(gen): …`).

---

### Task 1: Removal pass in the writer

**Files:**
- Modify: `tools/modctl/src/gen/banner.ts` (add one export at end of file)
- Modify: `tools/modctl/src/gen/writer.ts`

**Interfaces:**
- Consumes: `banner(moduleName?)`, `isStale(path)` — already exported by `banner.ts`.
- Produces: `matchesModuleBanner(path: string, moduleName: string): boolean` (banner.ts); `WriteOutputsResult.removed: string[]` — apps-relative paths deleted (or, under `check`, that would be). Tasks 2–3 rely on both names exactly.

- [ ] **Step 1: Add `matchesModuleBanner` to `banner.ts`**

Append after `isStale`:

```ts
/**
 * Does the file at `path` open with THIS module's exact `[gen]` banner line?
 * `false` for a shared banner, an `[owned]` file (no banner), another
 * module's banner, or a missing file. The writer's removal scan treats this
 * as its only authority for "safe to delete": anything else on disk is not
 * provably this module's generated output.
 */
export function matchesModuleBanner(path: string, moduleName: string): boolean {
  if (!existsSync(path)) return false;
  const text = readFileSync(path, 'utf8');
  const end = text.indexOf('\n');
  return (end === -1 ? text : text.slice(0, end)) === banner(moduleName);
}
```

- [ ] **Step 2: Add the removal pass to `writer.ts`**

Extend the imports:

```ts
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, sep } from 'node:path';
import { isStale, matchesModuleBanner, stamp } from './banner';
```

Add to `WriteOutputsResult` (after `warned`):

```ts
  /** `[gen]` files deleted (or, under `check`, that would be) because the
   *  current emit set no longer produces them. Apps-relative paths. */
  removed: string[];
```

Add before `writeOutputs`:

```ts
/** The dirs a module's generated output is confined to — the removal scan
 *  never looks anywhere else, so chassis and shared-lib files are out of
 *  reach by construction. */
function namespaceDirs(moduleName: string): string[] {
  return [
    `api/src/${moduleName}`,
    `web/src/modules/${moduleName}`,
    `web/src/app/(app)/${moduleName}`,
  ];
}

/** Every file currently on disk under the module's namespace dirs, sorted
 *  for deterministic report order. `custom/` segments are skipped entirely —
 *  that zone is never scanned, reported, or removed. */
function scanNamespace(root: string, moduleName: string): { rel: string; abs: string; nsRoot: string }[] {
  const out: { rel: string; abs: string; nsRoot: string }[] = [];
  for (const dir of namespaceDirs(moduleName)) {
    const nsRoot = join(root, dir);
    if (!existsSync(nsRoot)) continue;
    for (const sub of (readdirSync(nsRoot, { recursive: true }) as string[]).sort()) {
      const abs = join(nsRoot, sub);
      if (!statSync(abs).isFile()) continue;
      const rel = `${dir}/${sub.split(sep).join('/')}`;
      if (rel.split('/').includes('custom')) continue;
      out.push({ rel, abs, nsRoot });
    }
  }
  return out;
}

/** Remove now-empty directories a deletion left behind, walking up to (but
 *  never including) the namespace root the scan started from. */
function pruneEmptyDirs(dir: string, stopAt: string): void {
  let current = dir;
  while (current !== stopAt && readdirSync(current).length === 0) {
    rmdirSync(current);
    current = dirname(current);
  }
}
```

In `writeOutputs`: initialize the new bucket and run the pass after the existing classify/write loop (immediately before `return result;`):

```ts
  const result: WriteOutputsResult = { written: [], skipped: [], scaffolded: [], warned: [], removed: [] };
```

```ts
  // Removal pass — the current emit set is the whole truth about what should
  // exist; anything [gen]-stamped for this module that it no longer contains
  // is a corpse from an earlier def/JSON and gets deleted. [owned] files have
  // no banner and [shared] files a different one, so neither can ever match.
  const emitted = new Set(files.map((f) => f.path));
  for (const { rel, abs, nsRoot } of scanNamespace(opts.root, opts.moduleName)) {
    if (emitted.has(rel)) continue;
    if (!matchesModuleBanner(abs, opts.moduleName)) {
      result.warned.push(
        `${rel}: not produced by the current def/JSON and not [gen]-stamped — left alone (stale [owned]? delete by hand).`,
      );
      continue;
    }
    if (isStale(abs) && !opts.force) {
      result.warned.push(`${rel}: stale [gen] file, but hand-edited — left alone (pass --force to remove).`);
      continue;
    }
    result.removed.push(rel);
    if (!opts.check) {
      rmSync(abs);
      pruneEmptyDirs(dirname(abs), nsRoot);
    }
  }

  return result;
```

- [ ] **Step 3: Typecheck modctl**

Run: `cd tools/modctl && bunx tsc --noEmit 2>&1 | head -30` (if the package has no tsconfig, run `bun src/cli.ts --help` instead and confirm it loads without type/syntax errors).
Expected: no errors. Note: `GenerateResult` is a type alias of `WriteOutputsResult`, so `generate` picks up `removed` with no change. Other constructors of `WriteOutputsResult` don't exist outside `writer.ts` (verify: `grep -rn "written: \[\]" tools/modctl/src` shows only `writer.ts`).

- [ ] **Step 4: Commit**

```bash
git add tools/modctl/src/gen/banner.ts tools/modctl/src/gen/writer.ts
git commit -m "feat(gen): writer removes stale [gen] output"
```

---

### Task 2: Surface removals in `gen` output and `doctor`

**Files:**
- Modify: `tools/modctl/src/commands/gen.ts` (`printGenResult`, lines 74–98)
- Modify: `tools/modctl/src/commands/doctor.ts` (inside the `if (isDef)` block, after the workflow section ending at line 79)

**Interfaces:**
- Consumes: `WriteOutputsResult.removed: string[]` (Task 1); `generate(name, { check: true })` from `../gen/gen` — read-only classification, writes nothing.
- Produces: user-visible report lines only; nothing programmatic for later tasks.

- [ ] **Step 1: Add the removed section to `printGenResult`**

In `tools/modctl/src/commands/gen.ts`, after the `section('skipped (unchanged)', result.skipped);` line:

```ts
  section(check ? 'would remove' : 'removed', result.removed);
```

And extend the summary line to count removals — replace the existing final `console.log(...)` with:

```ts
  const changed = result.written.length + result.scaffolded.length;
  console.log(
    check
      ? `\n${changed} file(s) would change; ${result.removed.length} would be removed; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`
      : `\n✓ ${changed} file(s) written; ${result.removed.length} removed; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`,
  );
```

- [ ] **Step 2: Add the stale-output report to doctor**

In `tools/modctl/src/commands/doctor.ts`, add to the imports:

```ts
import { generate } from '../gen/gen';
```

Inside the `if (isDef)` block, immediately after the workflow `catch` closes (after line 79), add:

```ts
    // 1c. Stale output: what `module:gen` would remove or flag. `check` mode
    //     classifies only — doctor stays read-only.
    const plan = await generate(name, { check: true });
    for (const rel of plan.removed) {
      warns.push(`stale [gen] file: ${rel} — \`module:gen ${name}\` will remove it`);
    }
    for (const stray of plan.warned.filter((w) => w.includes('not [gen]-stamped'))) {
      warns.push(stray);
    }
```

(Only the stray-file lines are forwarded from `plan.warned` — its def/workflow warnings would duplicate checks doctor already runs itself.)

- [ ] **Step 3: Smoke-run both commands against a def module**

Run from repo root: `bun run module:doctor gym` (or any def module) and `bun run module:gen gym -- --check` (check `package.json` scripts for the exact flag pass-through; alternatively `cd tools/modctl && bun src/cli.ts gen gym --check`).
Expected: doctor exits as before with no new FAIL lines; gen `--check` prints a `would remove (N):` section only if stale files genuinely exist, otherwise no removed section and an unchanged-looking summary ending in `0 would be removed`.

- [ ] **Step 4: Commit**

```bash
git add tools/modctl/src/commands/gen.ts tools/modctl/src/commands/doctor.ts
git commit -m "feat(modctl): report stale output in gen + doctor"
```

---

### Task 3: Proof script

**Files:**
- Create: `tools/modctl/test/removal.ts`

**Interfaces:**
- Consumes: `writeOutputs(files, { root, moduleName, check?, force? })` and `WriteOutputsResult.removed` (Task 1); `EmitFile { path, contents, owned?, shared? }` from `../src/gen/def`.
- Produces: a runnable check; exits non-zero on any failure (same `check()` pattern as `test/roundtrip.ts`).

- [ ] **Step 1: Write the script**

```ts
/**
 * Proof for the writer's stale-[gen] removal pass. Scenarios:
 *   1. shrink the emit set        -> orphaned [gen] files deleted, empty dirs pruned
 *   2. check mode                 -> classified as removed, nothing deleted
 *   3. [owned] / [shared] / stray -> never deleted; stray warned
 *   4. hand-edited stale [gen]    -> warned, kept; --force deletes
 *   5. custom/ segment            -> never scanned, never warned
 *   6. unchanged emit set         -> zero-diff no-op (nothing removed)
 *
 * Run from tools/modctl:  bun test/removal.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmitFile } from '../src/gen/def';
import { writeOutputs } from '../src/gen/writer';

const TMP = new URL('./.tmp/removal', import.meta.url).pathname;
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

let failures = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures++;
}

const MOD = 'demo';
const gen = (path: string): EmitFile => ({ path, contents: `export const x = '${path}';\n` });
const opts = { root: TMP, moduleName: MOD };

const v1: EmitFile[] = [
  gen(`api/src/${MOD}/a.ts`),
  gen(`api/src/${MOD}/deep/b.ts`),
  gen(`web/src/modules/${MOD}/c.ts`),
  { path: `api/src/${MOD}/${MOD}.seams.ts`, contents: '// owned\n', owned: true },
  { path: `web/src/modules/${MOD}/pagination.ts`, contents: '// shared helper\n', shared: true },
];
writeOutputs(v1, opts);
// A stray file the generator never produced (no banner) + one under custom/.
writeFileSync(join(TMP, `api/src/${MOD}/notes.ts`), '// human notes\n');
mkdirSync(join(TMP, `api/src/${MOD}/custom`), { recursive: true });
writeFileSync(join(TMP, `api/src/${MOD}/custom/mine.ts`), '// custom\n');

// ── 1+2: emit set shrinks — a.ts and deep/b.ts are no longer produced ──────
const v2 = v1.filter((f) => !f.path.endsWith('a.ts') && !f.path.endsWith('b.ts'));

console.log('\ncheck mode');
const dry = writeOutputs(v2, { ...opts, check: true });
check('classifies both as removed', dry.removed.length === 2);
check('deletes nothing under check', existsSync(join(TMP, `api/src/${MOD}/a.ts`)));

console.log('\nreal removal');
const real = writeOutputs(v2, opts);
check('removed lists both', real.removed.length === 2);
check('a.ts gone', !existsSync(join(TMP, `api/src/${MOD}/a.ts`)));
check('deep/b.ts gone', !existsSync(join(TMP, `api/src/${MOD}/deep/b.ts`)));
check('empty deep/ pruned', !existsSync(join(TMP, `api/src/${MOD}/deep`)));
check('namespace root survives', existsSync(join(TMP, `api/src/${MOD}`)));

console.log('\nprotected files');
check('[owned] survives', existsSync(join(TMP, `api/src/${MOD}/${MOD}.seams.ts`)));
check('[shared] survives', existsSync(join(TMP, `web/src/modules/${MOD}/pagination.ts`)));
check('stray survives', existsSync(join(TMP, `api/src/${MOD}/notes.ts`)));
check('stray is warned', real.warned.some((w) => w.includes('notes.ts')));
check('custom/ not warned', !real.warned.some((w) => w.includes('custom/mine.ts')));
check('custom/ survives', existsSync(join(TMP, `api/src/${MOD}/custom/mine.ts`)));

// ── 6: zero-diff no-op ─────────────────────────────────────────────────────
console.log('\nunchanged emit set');
const noop = writeOutputs(v2, opts);
check('nothing removed on re-run', noop.removed.length === 0);
check('nothing written on re-run', noop.written.length === 0);

// ── 4: hand-edited stale [gen] file ────────────────────────────────────────
console.log('\nhand-edited stale [gen]');
const cPath = join(TMP, `web/src/modules/${MOD}/c.ts`);
writeFileSync(cPath, readFileSync(cPath, 'utf8') + '// hand edit\n');
const v3 = v2.filter((f) => !f.path.endsWith('c.ts'));
const kept = writeOutputs(v3, opts);
check('hand-edited file kept', existsSync(cPath));
check('hand-edited file warned', kept.warned.some((w) => w.includes('c.ts') && w.includes('--force')));
const forced = writeOutputs(v3, { ...opts, force: true });
check('--force removes it', forced.removed.some((p) => p.endsWith('c.ts')) && !existsSync(cPath));

console.log(failures === 0 ? '\nOK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
```

- [ ] **Step 2: Run it**

Run: `cd tools/modctl && bun test/removal.ts`
Expected: every line `ok`, final `OK`, exit 0. If `readdirSync(…, { recursive: true })` returns nothing under Bun, that is a runtime-support gap: replace `scanNamespace`'s inner loop with a small self-recursive `readdirSync(dir, { withFileTypes: true })` walk and re-run.

- [ ] **Step 3: Commit**

```bash
git add tools/modctl/test/removal.ts
git commit -m "test(modctl): removal proof script"
```

---

### Task 4: Catalog sweep — remove real stale files everywhere

**Files:**
- Modify: none by hand — this task runs the tool and commits what it deletes.

**Interfaces:**
- Consumes: `module:gen <name> --check` / real runs, `--root` pointing at each gen-project (regression note in `tools/modctl/src/commands/gen.ts` header documents the `--root=gen-projects/<p>` form).

- [ ] **Step 1: Confirm a clean baseline**

Run: `git status --porcelain`
Expected: only the session's pre-existing entries (`M bun.lock`, `?? yarn.lock`). Anything else: stop and resolve before sweeping — the acceptance check below reads `git status`, so it needs a known baseline.

- [ ] **Step 2: Sweep `apps/`**

Run `bun run module:list` to see which def modules are installed in `apps/`. For each installed def module `<m>` (skip authored modules — `gen` rejects them):

```bash
cd tools/modctl && bun src/cli.ts gen <m> --check     # review the "would remove" list
bun src/cli.ts gen <m>                                 # apply
```

Expected: `would remove` lists only files that are genuinely no longer emitted (old seam-convention files, dropped routes). If a listed file looks load-bearing, STOP and investigate before the real run — this is the one destructive step of the phase.

- [ ] **Step 3: Sweep gen-projects, sequentially**

For each project dir `p` under `gen-projects/` (one at a time, never in parallel — shared Prisma client): determine its module name (`ls gen-projects/<p>/api/src/` — the module dir is the one that isn't `auth`/`common`/`prisma`/`users`), then:

```bash
cd tools/modctl && bun src/cli.ts gen <module> --root=../../gen-projects/<p> --check
bun src/cli.ts gen <module> --root=../../gen-projects/<p>
```

(Confirm the exact `--root` resolution against how the CLI parses it — `src/cli.ts` — before the first real run; use an absolute path if relative is ambiguous.)

- [ ] **Step 4: Acceptance check — deletions only**

Run: `git status --porcelain gen-projects/ apps/`
Expected: every line is ` D` (deletion) or unchanged. Any `M` (modified) line means regen was not byte-stable — investigate before committing (known benign cause: `ensureShared` re-syncing a drifted shared lib; record it in the commit message if so).

- [ ] **Step 5: Spot-check one project compiles**

Run (gym, or whichever project had deletions): `cd gen-projects/gym/api && bunx tsc --noEmit; cd ../web && bunx tsc --noEmit`
Expected: exit 0 for both — deleting the stale files broke no imports. (Full-catalog tsc happens in the Phase 3 migration; one project here is the smoke test.)

- [ ] **Step 6: Commit the sweep**

```bash
git add -A apps/ gen-projects/
git commit -m "chore(gen): sweep stale [gen] files from catalog"
```

---

## Execution record (2026-08-04)

Executed inline. Commits: `71a44a4` (Task 1), `afa8370` (Task 2), `da2c0f9` (Task 3).

**Task 4 outcome: the catalog is already clean — nothing to sweep.**

- All 14 gen-projects: `0 would be removed; 0 file(s) would change` (931 files
  total). Double result — the removal scan produces no false positives, and
  the zero-diff regen guarantee survives the change.
- `apps/` installed def modules (factory, todo, workforce): 0 removals each.
- `bun test/removal.ts`: 18/18 ok.
- Doctor clean on factory, todo, workforce (the new `generate --check` path
  running against a real installed tree) and on gym.

**Three plan corrections found during execution:**

1. **`gen-projects/` is gitignored** (`gen-projects/.gitignore` is `*`, 0
   tracked files). Step 4's `git status` acceptance check and Step 6's
   `git add -A … gen-projects/` therefore only ever concern `apps/`. The
   projects are regenerable scratch, not reviewable artifacts.
2. **`apps/` carries pre-existing drift** unrelated to this phase — factory
   27, todo 28, workforce 14 files would be rewritten (defs/generator evolved
   since those modules were last generated). Deliberately NOT corrected here:
   removals were zero, so running a real `gen` would have put unrelated churn
   in this phase's commit. Worth a separate pass.
3. **Step 5's tsc spot-check was vacuous** (nothing got deleted, so no import
   could have broken). Replaced with a stronger live proof: planted two real
   stale `[gen]` files in `gen-projects/gym` (a copied service, and a nested
   `oldzone/dead.ts`), ran a real `module:gen gym --root=…`, and confirmed →
   both removed, `oldzone/` pruned, `member.service.ts` and both `[owned]`
   seams files intact, and a follow-up `--check` back to `0 changed, 0
   removed, 71 up to date`.

No commit for Task 4 — there was no stale tracked output to delete.

## Self-review record

- **Spec coverage:** scan-based ✓ (Task 1), exact-banner authority ✓, three namespace dirs ✓, `[owned]`→report-only via doctor ✓ (Task 2), `[shared]` untouchable ✓, `custom/` never scanned ✓, lives in `writer.ts` so apps/ and gen-projects get it identically ✓ (Task 4 exercises both).
- **Decisions made here, consistent with spec silence:** hand-edited stale `[gen]` files follow the writer's existing `--force` semantics; empty parent dirs are pruned up to the namespace root.
- **Type consistency:** `matchesModuleBanner(path, moduleName)`, `WriteOutputsResult.removed: string[]`, `check()` proof-script pattern — used identically across Tasks 1–3.
