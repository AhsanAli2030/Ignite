# ShopCart — the reference app spec

ShopCart is a complete online store, generated entirely from the JSON in this folder. It has no
hand-written app code. The format is documented in [`docs/app-spec/FORMAT.md`](../../docs/app-spec/FORMAT.md).

It covers the whole lifecycle:

- browsing, a client-side cart and registration mid-checkout;
- a 5-step checkout and card or cash-on-delivery payment;
- fulfilment, shipping and delivery;
- cancellation and expiry;
- returns and prorated refunds;
- reviews with moderation;
- inventory with a stock ledger;
- in-app notifications.

| File | What it holds |
|---|---|
| `shopcart.manifest.json` | **The manifest.** `app` (USD, ports 3300/3301), `backend` (5 roles, 3 groups, CUSTOMER row scoping, 5 settings, 17 entities) and `frontend` (3 surfaces: shop, account and admin; 43 pages, the checkout flow, menus, labels) |
| `workflows/order-fulfillment.workflow.json` | Order: PENDING_PAYMENT → PAID → PROCESSING → SHIPPED → DELIVERED → COMPLETED, plus CANCELLED, EXPIRED and RETURNED; procedure `createShipment` |
| `workflows/payment.workflow.json` | Payment: capture, decline, COD collection, void, refund; procedure `pay` (simulated gateway) |
| `workflows/shipment.workflow.json` | Shipment: dispatch, out for delivery, deliver (these drive the order), exceptions, void label |
| `workflows/return.workflow.json` | ReturnRequest: approve, reject, withdraw, receive (optional restock), refund; procedure `requestReturn` |
| `workflows/review-moderation.workflow.json` | ProductReview: publish, reject, unpublish (the rating is recomputed); procedure `submitReview` |
| `workflows/product-lifecycle.workflow.json` | Product: DRAFT → ACTIVE → ARCHIVED (only ACTIVE products are public) |
| `workflows/customer-account.workflow.json` | Customer: suspend and reinstate |
| `workflows/inventory.workflow.json` | Procedures `receiveStock` and `adjustStock` (ledger rows, no negative stock, low-stock alerts) |
| `workflows/account.workflow.json` | Procedure `updateProfile` |
| `workflows/checkout.workflow.json` | The checkout capability, mapped onto Order, OrderLine, Payment, Coupon, ShippingMethod and Address |
| `workflows/registration.workflow.json` | Customer sign-up |
| `workflows/_shared.fragments.json` | `releaseOrder`, `releaseReturnedQty`, `lowStockCheck` and `productFromPrice` |
| `seed/users.json` | Staff accounts |
| `seed/catalog.json` | 8 categories, 8 brands, 24 products with 41 variants and 50 gallery photos, 4 shipping methods and 6 coupons. Photos are curated Unsplash links. |
| `seed/scenarios.json` | 14 business scenarios replayed through the API with a shifted clock: three customers' orders over 60 days, ending in every state |

## Run it

```bash
cd CodeCraftStarter
bun run app:check shopcart                 # validate the spec
bun run app:create shopcart                # first time: project + database + seed + scenarios
bun run app:gen shopcart [--seed]          # after editing the spec: regenerate (+ seed / new scenarios)
bun --cwd gen-projects/shopcart dev        # web http://localhost:3300 · API http://localhost:3301/apis/v1/docs
```

## Accounts

| Who | Email | Password | Lands on |
|---|---|---|---|
| Administrator | `admin@shopcart.dev` | `admin123` | `/admin` |
| Catalog manager | `catalog@shopcart.dev` | `catalog123` | `/admin`: products, inventory, coupons, reviews |
| Fulfillment | `fulfillment@shopcart.dev` | `fulfill123` | `/admin`: work queue, shipments |
| Support | `support@shopcart.dev` | `support123` | `/admin`: orders, returns, customers, reviews |
| Customer: Alice | `alice@example.com` | `customer123` | `/account`: orders in many states, a pending return |
| Customer: Bob | `bob@example.com` | `customer123` | `/account`: a COD order awaiting confirmation, a declined card |
| Customer: Carol | `carol@example.com` | `customer123` | Suspended, so checkout is blocked |

The sign-in page has one-click buttons for the demo accounts. New customers register at `/register`, or
mid-checkout.

## Test cards (simulated gateway)

| Card | Result |
|---|---|
| `4242 4242 4242 4242` | Approved |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 9995` | Insufficient funds |

Any future expiry date and any CVC work. A declined attempt is recorded, and the customer can retry up
to 5 times. Unpaid card orders expire after 30 minutes and release their stock. Cash on delivery is
available for orders up to $500.

## Coupons

| Code | Rule |
|---|---|
| `WELCOME10` | 10% off, once per customer |
| `SAVE5` | $5 off orders of $40 or more |
| `BIG20` | 20% off orders of $150 or more (100 uses) |
| `LIMITED1` | $10 off, one use in total (already used by Carol) |
| `SPRING15` | Expired |
| `PAUSED` | Inactive |

**Shipping.** Standard costs $5.99 and is free over $75. Express costs $14.99 and next day $24.99.
Store pickup is disabled.

**Tax.** Tax is 8.25% of the discounted subtotal, rounded half-up.

## Verify it

```bash
bun run app:test shopcart                                   # 28 API checks against shopcart_test_db (~20 s)
bun tools/modctl/test/app/crawl.ts shopcart                 # every page × every account, in Chrome
bun tools/modctl/test/app/shopcart.journey.ts               # 30-step click-through: browse → … → refund
bun tools/modctl/test/app/negative.ts                       # app:check catches 12 planted mistakes
```

The browser tools need `playwright-core` installed outside the repo, with `EDGE_PLAYWRIGHT` pointing at
its `index.mjs`. They drive the installed Chrome.
