# NORDE — the same store, a different website

NORDE shows that the manifest drives the whole app. Its `backend`, its workflows (`workflows/`) and
its data (`seed/`) are ShopCart's. Only the brand changes: staff emails are `@norde.dev`, and the
welcome message is NORDE's. The **frontend section of `norde.manifest.json`** is new:

| | ShopCart | NORDE |
|---|---|---|
| Design (`frontend.design`, §4.7) | none: the default look | ivory and ink palette, Cormorant + Jost, square corners, no shadows, airy spacing |
| Header | brand left, links, search field | search · centred wordmark · account; navigation row below |
| Product cards | framed, rating, coloured badges | unframed portrait photos, small-caps names, centred |
| Home page | photo hero, trust bar, tiles, two grids, promo, reviews, brands, CTA | full-width editorial hero, "The edit", a promo, caption tiles, "New in", one pull quote, makers, membership band |
| Routes | `/products`, `/c/[slug]`, `/p/[slug]`, `/cart`, `/login`, `/register` | `/shop`, `/shop/[slug]`, `/product/[slug]`, `/bag`, `/sign-in`, `/join`, plus `/about` |
| Account / back office | side menus | underlined tabs / a dark sidebar |

The generated backends are identical apart from the app name: diff `gen-projects/shopcart/api` and
`gen-projects/norde/api`.

```bash
bun run app:check norde
bun run app:create norde          # first time: project, database norde_db, seed + scenarios
bun run app:gen norde             # after editing the manifest
bun --cwd gen-projects/norde dev  # web http://localhost:3600 · api http://localhost:3601
```

Demo accounts are one click on the sign-in page (`/sign-in`): Client · Alice, Admin, Catalog
manager, Fulfillment and Support (credentials in `seed/users.json`).
