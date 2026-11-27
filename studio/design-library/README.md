# Studio design library

Reusable designs, shared through git: websites in `systems/` and apps in `apps/` (the last section). Spec for websites: `docs/superpowers/specs/2026-11-05-studio-design-library-design.md`.

When a website's Plan starts, Studio rates the designs here against what the person said in the interview. A design that rates
7/10 or more (8 for a `seed`) is reused: a Sonnet "tailor" makes its colours, type and central idea the organisation's own.
Below that, a new design is invented, and after the Build passes with nothing left over it is saved here for the next site.

```
systems/<id>/system.json     the design: structure fingerprint, generalised family, design language, header and footer
systems/<id>/pieces/*.tsx    its signature pieces (the idea piece is always idea-mark.tsx exporting IdeaMark)
```

A design holds only what can move between clients. It never holds site words, uploads, a client's name, people, places,
contact details or social links: a librarian removes them and code checks that it did. Read each new entry before you publish it.

## Commands (repo root)
| | |
|---|---|
| `bun run designs:list` | what is here, and which entries are not committed yet |
| `bun run designs:match <slug>` | a dry run for an existing site: what would be offered and how it rates |
| `bun run designs:calibrate` | every interview site's brief against the library without its own design: the match rate |
| `bun run designs:seed` | save the design of each finished interview site (gap-free builds only; `--force` skips that) |
| `bun run designs:import-brands --from <design-systems dir>` | brand design documents into `seed` designs, once (`--limit n`, `--max-cost usd`) |
| `bun run designs:publish` | validate, then commit only this folder. It never pushes |
| `bun run designs:remove <id>` | delete a design |

## Settings (`studio/api/.env`, see `.env.example`)
`STUDIO_DESIGN_LIBRARY=off` switches it off. `STUDIO_DESIGN_MATCH_AT` (7) is the bar. `STUDIO_DESIGN_REUSE_CAP` (2) is how often one
structure may appear among a machine's last 8 sites, so reuse can't make every site look alike. `STUDIO_DESIGN_BUILTINS=on` lets the
ten built-in families be reused as they are (they are otherwise only the inventor's fallback).

## Sharing
Studio writes new designs into the main checkout's folder, uncommitted. Review them, then `designs:publish`, push the branch and merge:
other machines get the designs on their next pull. A replica Studio reads the main checkout's designs too.

## Apps
`apps/<id>/look.json` holds how a finished app is organised and finished: its structure axes, element presets, named styles and design language, with the client taken out. Studio's Spec stage rates the looks against the brief (`studio/builder/src/app-library.ts`). One that rates 7/10 or more is reused: a Sonnet tailor keeps its finish (character, shape, density, the element presets and the named styles' classes) and remakes the colours, the type, the central idea and the style names for the new business; its layout (frame, first screens, page headings, the design's header, console, page, account and sections) is drawn for the new app. Of the looks rated within a point of the best, the one worn least lately is chosen. Below that, the look agent designs a new one, and a clean build saves it here.

`bun run designs:import-app-looks --from <design-systems dir>` turns brand design documents into `seed` looks, once (`--limit n`, `--only a,b`, `--max-cost usd`, `--at-once n`). The model reads only their structure, never a colour or typeface; the stored palette and fonts are a neutral placeholder that every reuse remakes, and code refuses brand names and hex values.

A look the person described is saved like any other, and can be reused: the judge reads their words, and the new app still gets its own colours, fonts and idea (their own, if they named them). Nothing is reused on "Try another look". A look isn't offered to the two apps after one that wore it, or once it has been used twice among a machine's last 8 apps. The settings above apply. `bun studio/builder/src/app-library.ts --list` shows what is here, and `--match <brief.json>` is a dry run.
