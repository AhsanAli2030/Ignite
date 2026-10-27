# NORDE — the same store, a different website

NORDE shows that the manifest drives the whole app. Its `backend`, its workflows (`workflows/`) and
its data (`seed/`) are ShopCart's. Only the brand changes: staff emails are `@norde.dev`, and the
welcome message is NORDE's. The **frontend section of `norde.manifest.json`** is new:

| | ShopCart | NORDE |
|---|---|---|
| Design (`frontend.design`, §4.7) | none: the theme preset's look | ivory and ink palette, Cormorant + Jost, square corners, no shadows, airy spacing |
| Header | brand left, links, search field | search · centred wordmark · account; navigation row below |
| Product cards | framed, rating, coloured badges | unframed portrait photos, small-caps names, centred |
| Home page | photo hero, trust bar, tiles, two grids, promo, reviews, brands, CTA | full-width editorial hero, "The edit", a promo, caption tiles, "New in", one pull quote, makers, membership band |
| Routes | `/products`, `/c/[slug]`, `/p/[slug]`, `/cart`, `/login`, `/register` | `/shop`, `/shop/[slug]`, `/product/[slug]`, `/bag`, `/sign-in`, `/join`, plus `/about` |
| Sign-in / join | photo panel left of the form | full photo cover with the form on a card / photo panel on the right |
| Account | side menu, tables | underlined tabs; orders, returns and notes as cards; order and return pages lead with the record |
| Back office ("Studio") | light sidebar: Overview · Sales · Fulfillment · Catalog · Customers · Settings | dark top bar: Today · Orders · Catalogue · Clients · Studio, sections as menus with badges |
| Dashboard | today's orders, 30-day revenue, pipeline, charts, queues | a greeting with three to-dos, 7-day KPIs with change, "To pack", latest orders, "Running low", payment mix |
| Names (`labels`) | Category, Brand, Customer, Coupon, Shipping method | Collection, Maker, Client, Offer, Delivery option |
| Words (`frontend.text`, §4.8) | the defaults ([TEXT.md](../../docs/app-spec/TEXT.md)) | NORDE's voice: "Your bag", "Explore as a guest", "Notes from clients", "This page has moved on", … |

No page definition is shared with ShopCart: every screen above comes from this manifest, and the
generator only reuses generic templates (listed in [GENERATOR.md](../../docs/app-spec/GENERATOR.md)).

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
