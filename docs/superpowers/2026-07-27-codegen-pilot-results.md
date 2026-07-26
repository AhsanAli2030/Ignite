# CodeCraft Module Generator — Pilot Results

**Date:** 2026-07-27 · **Branch:** `codecraft` · **Status:** complete, live, and ready for your review (nothing merged or pushed)

## TL;DR

The generator works. You author one `template/modules/<name>.def.ts`; `module:install <name>` turns it into a full vertical-slice module (Prisma + NestJS + Next), wires it into the chassis, and migrates the DB. Bespoke logic lives in hand/AI-filled **seam** files that regeneration never touches. **Two live modules** are running right now — the eCommerce pilot and a second `events` module built overnight to prove it isn't overfit. Both typecheck clean and re-generate deterministically (zero diff).

To see them: the dev servers are up (web `:3000`, api `:3001`). Log in as admin (`admin@codecraft.dev` / `admin123`) and visit **`/ecommerce/product`** and **`/events/event`**. (If the servers stopped overnight, `bun run dev` — or re-`preview_start`.)

## Proven, live

**eCommerce (the pilot)** — `/ecommerce/product`
- DataTable of 6 seeded products, paginated. Price rendered as money (`$129.00` from `priceCents`).
- **Stock column shows the `stockLabel` seam badge** (`out` / `low` / `in`) — the core thesis: generated code calling a hand-filled seam.
- Category column shows the related name; create/edit form has every control (text, textarea, money input, number, a **populated** category Combobox, switch); reads are public, writes are ADMIN-guarded.

**events (generalization proof)** — `/events/event`
- Authored as a single, deliberately-different `events.def.ts` (one `Event` entity, no relation) and installed with the **same** `module:install events`.
- Exercises the **`date` type the pilot never used**: `startsOn` → Prisma `@db.Date`, a native date input in the form, a formatted `Starts On` column, zod coercion. Live: EVENTS→Events nav, 4 seeded events, working date form, guarded writes.
- Removable any time: `bun run module:remove events` (and `module:remove ecommerce`).

## By the numbers

| | eCommerce | events |
|---|---|---|
| authored input | 1 def + 1 seam fill + seed | 1 def + seed |
| generated files | 24 (20 `[gen]` + 4 `[owned]`) | 15 |
| hand-written | `stockLabel` (3 lines) + fixtures | fixtures |
| typecheck (api/web/seed) | clean | clean |
| re-gen determinism | 0 written | 0 written |

From the module map, ~65–85% of a hand-built module is mechanically derivable — that's exactly the surface the generator now emits, leaving the bespoke ~15–35% to seams.

## How it was built — and why that matters

Executed via subagent-driven development: **11 tasks, each independently reviewed** (spec compliance + code quality, with the reviewers independently re-running `tsc`/scripts), then a **final whole-branch review**. The review + live-run loop caught and fixed real defects that unit-green would have missed:

- relation response-type (the DTO lacked the nested `category` the column reads),
- **the `stockLabel` seam was never wired into the column** (the whole thesis — caught by the T6 review),
- `readonly` entities emitted a broken create form,
- optional numeric/boolean form fields,
- **`module:remove` was a footgun** (final review) — it loaded a stale manifest and would have run `DELETE FROM User …`; now all commands share one def-aware resolver,
- **the `date` type's form binding** (found by the *second* module).

That last one is the point: **the second module exercised code paths the first didn't, surfaced a genuine gap, and the fix went into the generator** — so every future date field is now correct. Generate → review/run → find real gaps → fix. That loop is the reliability story.

## Known follow-ups (deferred — none blocking)

- **Doc drift:** the spec's pilot def still shows `Category` as `expose:'none'` (shipped as `readonly`); the shorthand prose says `!` = unique (canonical is `!unique`). One doc pass.
- **Label-seam vocabulary is hardcoded** `'in'|'low'|'out'` (overfit to stock). A `capacityLabel`-style seam would want its own words — generalize the seam-column contract.
- **Shared `zod-validation.pipe.ts` banner** names whichever module generated last (cosmetic; body is stable). Shared `[gen]` files shouldn't be per-module-stamped.
- **`validateDef` guard:** a form-referenced relation's target must be exposed ≥ `readonly` (prevents a silent options-endpoint 404 in a future module).
- **Extract a shared schema emitter** — `renderEntitySchemaBlock` is duplicated in api.ts + web.ts (kept byte-identical by hand); a shared function removes the parity risk.
- The rest of the ledger Minors (`.superpowers/sdd/progress.md`) — all documented, all unreachable in these two modules.

## Branch state & your next step

- **`codecraft`**, tree clean. Nothing merged to `main`, nothing pushed — that's yours to trigger once you've looked (I held the line on the irreversible/outward stuff).
- To finish, pick one:
  - **Merge locally:** `git checkout main && git merge codecraft`
  - **Push + PR:** `git push -u origin codecraft` then open a PR
  - **Keep as-is** and keep iterating on the branch
- Spec: `docs/superpowers/specs/2026-07-26-module-generator-design.md` · Plan: `docs/superpowers/plans/2026-07-26-module-generator.md` · Ledger: `.superpowers/sdd/progress.md`.

## The bigger picture

This is the leverage we talked about: the generator is *infrastructure* (it emits the boilerplate that made building an app slow), the seams are where you and AI add the bespoke value, and the review/run loop keeps it reliable with a small team. Two modules from two small defs, both running, is the proof of concept. The natural next target is a real Workplace Central module.
