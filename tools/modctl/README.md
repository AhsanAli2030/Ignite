# modctl — module install/remove tool

`modctl` installs and removes vertical-slice **modules** (eCommerce, …) into the
real product at `apps/` by reading a manifest, copying files, and wiring a small
set of **pins** via codemod. It turns the manual "copy from `template/`, wire the
imports by hand, migrate" drill into one command.

Modules live in `template/` (the superset reference app). Installing copies a
module's files verbatim into the identical path under `apps/` and applies its
pins; removing reverses every step exactly.

> **Visualize it** — open [`graph.html`](graph.html) in a browser for an
> interactive, DirectShow-style graph of a module: shared libraries feed the
> module from the left, its **pins** wire into the **chassis** sockets on the
> right. Drag nodes, click a pin to read its exact definition (the file it edits
> + the line it adds), and toggle install / removed to watch the wiring connect
> and the `charts` lib get garbage-collected.

## Commands

Run from the repo root:

```bash
bun run module:list                      # catalog: modules (+ install state) & shared libs
bun run module:doctor <name>             # validate a manifest against the current tree
bun run module:install <name> [--dry] [--force]
bun run module:remove  <name> [--dry] [--force]
```

| Flag | Effect |
|---|---|
| `--dry` | Print the plan and change nothing (read-only; works in any state). |
| `--force` | Skip the guards: already-installed (install) / not-installed (remove), and the "apps/ has uncommitted changes" clean-tree check. |

After any real install/remove, **restart your dev servers** (web + api) — the tool
does file + DB work only; it never manages processes or clears `.next`.

### Removing drops tables

`module:remove` runs `prisma db push --accept-data-loss` (it drops the module's
tables) and then the manifest's `prune` SQL. If Prisma refuses in a
non-interactive / agent context, prefix the command:

```bash
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=1 bun run module:remove ecommerce
```

## Adding a new module

1. **Build the vertical slice in `template/`** — web pages, api controllers, a
   `prisma/schema/<name>.prisma`, and a `prisma/seed-<name>.ts`. Follow an
   existing module's shape (see `template/web/src/app/(app)/ecommerce/**` and
   `template/api/src/ecommerce/**`). Keep it wrapped so it wires with one import
   (e.g. a NestJS `DynamicModule`, a nav section export).
2. **Write `template/modules/<name>.config.ts`** exporting a `ModuleManifest`
   (type in [`src/types.ts`](src/types.ts)): `uses` (shared libs), `files`
   (template-relative globs), and `pins`.
3. **Add any new shared library** it needs as
   `template/shared/<lib>/shared.config.ts` (a `SharedManifest`: `name`, `deps`,
   `files`). Reference it from the module's `uses`.
4. **Validate:** `bun run module:doctor <name>` until it exits 0 (every glob
   matches, every `uses` lib exists, every pin target file is present).
5. **Preview then install:** `bun run module:install <name> --dry`, then drop
   `--dry`. Restart the dev servers.
6. **Write the human checklist** `template/modules/<name>.md` (optional but nice)
   — the manual counterpart, like `template/modules/ecommerce.md`.

## Pins — the wiring vocabulary

A pin is a small, reversible edit to a **chassis** file. Each has a dedicated
idempotent applier with an exact inverse.

| Pin | Target file (under `apps/`) | What it does |
|---|---|---|
| `identity` | `api/prisma/schema/auth.prisma` | Add a relation field to `User` (e.g. `customer Customer?`). |
| `apiModules` | `api/src/app.module.ts` | Add a NestJS module to `imports[]`. |
| `nav` | `web/src/config/modules.registry.ts` | Append a nav section (`moduleNav`) or header action (`headerActions`). |
| `seed` | `api/prisma/seed.ts` | Add a `await seedX(prisma)` call in `main()`. |
| `roles` | `api/prisma/schema/auth.prisma` | Add members to `enum Role`. |
| `env` | `<scope>/.env.example` | Ensure a `KEY=` line (surfaces a fill-in warning). |
| `prune` | — (not a file edit) | SQL run on **remove** to clean rows the seed added to shared tables (e.g. guest users). |

TS pins are applied with **ts-morph** (AST-level); the `.prisma` pins with
**surgical text edits** (brace-matched block, single-line insert/remove). All
appliers are byte-clean inverses — install then remove returns each file to its
pre-install bytes.

## How state & shared libs work

- **Install state is scan-based**, not a ledger: a module is installed iff its
  primary namespace dir exists under `apps/` (derived from its first `web` glob).
- **Shared libraries are reference-counted.** `uses` declares deps; install copies
  any missing lib in the transitive closure; remove garbage-collects a lib only
  when neither the chassis nor any remaining installed module still uses it
  (e.g. `charts` is dropped when eCommerce leaves, but `ui`/`data-table` never are).

## Verifying the tool itself

No test framework (per `CLAUDE.md`). The appliers are proven by round-trip
scripts — run from `tools/modctl/`:

```bash
bun test/roundtrip.ts          # ts-morph appliers (apiModule/nav/seed)
bun test/roundtrip-prisma.ts   # surgical Prisma appliers (identity/roles)
bun test/dispatch.ts           # whole-manifest apply/revert on a temp apps/ mirror
bun test/shared.ts             # resolver + GC (read-only)
```

Each asserts `revert ∘ apply == baseline` (clean uninstall) and idempotency.

## Design docs

- Tool design: [`docs/superpowers/specs/2026-07-25-module-tooling-design.md`](../../docs/superpowers/specs/2026-07-25-module-tooling-design.md)
- Build plan + acceptance record: [`docs/superpowers/plans/2026-07-25-module-tooling.md`](../../docs/superpowers/plans/2026-07-25-module-tooling.md)
- Module architecture: [`docs/superpowers/specs/2026-07-25-plug-and-play-modules-design.md`](../../docs/superpowers/specs/2026-07-25-plug-and-play-modules-design.md)
