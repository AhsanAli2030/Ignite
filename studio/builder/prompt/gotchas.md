# Generator gotchas (learned the hard way — check these before you run app:check)

These come from building many apps with this compiler. Where FORMAT.md and this
list disagree, the compiler source (`tools/modctl/src/**`) is the truth — read it.

## Workflows and steps
1. **`aggregate`**: `{"aggregate": {"entity": "Parent", "id": "$row.parentId", "set": {"field": {"fn": "sum", "of": "Child.field", "via": "relationOnChildToParent"}}}}`.
   `of` is `Entity.field` on the **child**; `via` is the **child's** relation pointing at the parent
   (`tools/modctl/src/app/emit/steps.ts`). FORMAT.md's `"of": "rating", "via": "reviews"` example is out of date.
   `count` uses `"of": "Child"`.
2. **Registration `after` steps** run with `$principal` / `$user`, not `$row`. A `set` there needs `"on": "$principal"`.
3. **Bug (D20): `$settings` inside a registration `after` step isn't imported** in the generated service (`S` is
   undefined at runtime). Compare against literals there instead (e.g. an invite code).
4. Notes on transitions are inputs: `"input": {"note": "text!"}`; a guard is `pre` (§5.3) with a clear `message`.
5. Timers (`after`/`at` on a state) move rows on dates; they run every `APP_TIMER_INTERVAL_MS` in the generated API.

## Scopes, roles, access
6. **A scope's owner relation must be required** (not optional) — `app:check` refuses an optional owner.
7. `$actor.<principal>.<field>` paths work in steps (e.g. `$actor.employee.id`).
8. **Page `roles` are only enforced on public surfaces (D21).** On the signed-in console a page with `roles` is
   hidden from the menu, but still renders for any signed-in role. Put `"roles"` on **every block / view node** of
   a page meant for some roles only (the API still refuses the data, but the page must not show controls those roles can't use).
9. Field-level read permissions don't exist (D19): anything an entity's `list` exposes is readable by every role
   allowed to list it. Keep sensitive figures on entities that only the roles allowed to see them may list.
10. `navbar.account.byRole`: list each role explicitly; don't rely on a `"*"` entry.

## Seed and scenarios
11. **Relations to `User` aren't seedable.** People who log in come from **`register` scenario steps** (through the
    app's registration capability), not from catalog rows; seeded logins must match them (or `seed/users.json` for
    staff accounts the format allows there).
12. **Scenario aliases are local to one scenario** and must be **camelCase**. To use a row from an earlier scenario,
    re-capture it: `{"do": "update:Entity", "on": "Entity:field=value", "with": {}, "save": "alias"}`.
13. Procedure bodies in scenarios are the procedure's inputs at the top level of `with`; transition bodies are
    `{"note": …, "input": {…}}`.
14. Dates are relative (`"at": "-14d@09:30"`, `now+2d@07:00`). Replays are marker-guarded: `app:gen --seed` skips
    scenarios already replayed, so fix a broken scenario rather than duplicating it.
15. `app:create` / `app:gen --seed` start their own API on the manifest's `apiPort` to replay scenarios — that port
    must be free.

## Frontend, views and data sources
16. A `where` filter on an enum takes **one value**, not a list — use one `each`/block per value, or a predicate
    with `in` where the docs allow it.
17. **`crud` blocks have no `empty` key** (an `each` does). Use `emptyState` around/after a block instead.
18. **Class strings can't be templates.** Conditional classes go in `classIf: [{"when": …, "class": "…"}]`.
19. Record headers: `title` / `subtitle` must be **field names**, not templates.
20. `status` and `meter` elements can't sit inside a text element or a link — wrap them in a `div`.
21. Facet "All …" placeholder comes from `table.facet.all` = "All {fields}"; give enums a field `label` that reads
    well in the plural ("All priority levels", not "All prioritys").
22. A `kpi` block without a filter: omit `filter` entirely (don't send `null`).
23. Repeated class strings (5+ times) trigger an `app:check` warning: move them to `design.styles` and use `@name`.
24. Markup that re-creates a kit element triggers a warning: use the element.
25. `icon` takes a literal lucide name only (D9); `href` can't be a pure template like `"{$t.website}"` (D10).

## Runtime facts
26. Durations are stored in minutes; there is no duration formatter (D23) — label columns clearly.
27. Heavy public lists can hit Prisma transaction timeouts under crawl load (D15) — keep public pages' list sizes
    reasonable (`pageSize`).
28. **One registration per principal entity.** Two `register` workflows (e.g. member sign-up and manager sign-up)
    that both create the same principal (e.g. `Member`) generate the `me<Entity>` endpoint twice, and the
    generated API fails to compile ("Duplicate function implementation"). Use one sign-up with a role/kind field,
    or give each role its own principal entity.
29. **Fonts are keys, not names.** `design.typography.heading` / `.body` take a font key from the supported list in
    the reference pack (e.g. `fraunces`, `inter`, `ibm-plex-mono`), never a display name like "IBM Plex Sans".
30. **A personal list is a scope, not a filter.** Page `load`s have no `$user` lookup: a "My tasks" / "My orders"
    page lists the signed-in person's rows through the role's scope (§3.1) and `"scope": "own"` on its `table` or
    `cards`.
31. **In a class string the palette is kebab-case.** The keys of `design.colors` are camelCase (`mutedForeground`,
    `primaryForeground`), the utilities are not: `text-muted-foreground`, `text-primary-foreground`,
    `border-b-muted-foreground`. `text-primaryForeground` is no class (the text keeps the inherited colour: a dark label
    on a blue button). The compiler rewrites it as a backstop; spell it right.
