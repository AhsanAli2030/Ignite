# Customer accounts

**Date:** 2026-08-04
**Status:** approved (design)
**Follows:** `2026-08-04-storefront-surface-design.md` — this layers accounts onto guest checkout rather than replacing it.

## Problem

A shopper can buy but cannot come back. There is no registration, no shop login, no order history — a purchase vanishes from the buyer's view the moment the confirmation screen closes.

## What already exists

Most of this is machinery built earlier, pointed at a new problem:

| Need | Already there |
|---|---|
| Login / refresh / logout | `/auth/*` are already `@Public()` — the shop reuses the back office's endpoints verbatim |
| A `CUSTOMER` role | `roles: ["CUSTOMER"]` in the workflow JSON, via the existing roles pin |
| `Customer` ↔ `User` link | `{ relation: 'User' }` on the entity triggers `identityPins` |
| **Order history** | `scopes` — per-role row ownership, enforced on list, detail, update, delete and transitions |

That last one is the important one: order history is not a new feature. A `CUSTOMER` scoped to `Order` through `Customer` already sees only their own rows, on the endpoints that already exist.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Where registration lives | The generated storefront, `POST /<module>/shop/register` | A back-office-only app must never sprout an open registration endpoint because the chassis has one. It exists only where a storefront does. |
| Guest → account | Link the existing `Customer` by email | The email is already the identity checkout matches on. Splitting would strand real history behind an address the person demonstrably controls. |
| Session | The chassis cookie session, unchanged | One login, one cookie, one refresh rotation. A second auth realm would be two ways to be signed in. |

## Non-goals

- Email verification, password reset, social login. Each needs an email integration the chassis does not have.
- Saved addresses as a managed collection — the address given at checkout is stored on the order. A reusable address book is a later, separate piece.
- Merging two accounts, or changing the email on an account.

---

## 1. Registration

```
POST /<module>/shop/register   @Public()
{ email, password, name }
```

In one transaction:

1. Reject if a `User` with that email exists — that is a login, not a registration.
2. Find the `Customer` by email, or create one.
3. If that customer is **already linked to a user**, reject. The row is spoken for.
4. Create the `User` with the `CUSTOMER` role and link it.

Then it logs the shopper straight in, setting the same cookies `/auth/login` does — a registration that leaves you signed out is a form you have to fill in twice.

> ⚠️ Step 3 is the one that matters. Without it, a second registration on the same email would silently re-point an existing customer — and with it, that customer's order history — at a new account.

The password goes through the chassis's own hashing, reached by injecting the existing `AuthService`. **The generated code must not hash a password itself**: two hashing paths is how one of them ends up wrong.

## 2. Order history

No new endpoint. The def gains:

```ts
// amazonstore.workflow.json
"roles": ["CUSTOMER"],
"scopes": [{
  "role": "CUSTOMER", "principal": "Customer", "userField": "user",
  "entities": [{ "entity": "Order", "via": "customer" }]
}]
```

and `Order.api.list` widens to `'ADMIN|CUSTOMER'`. A customer calling `/amazonstore/orders` gets their own rows and nothing else, because the scope resolver runs on every surface.

> ⚠️ `Customer.api` must **not** widen. A customer may read their orders; they may not list the customer table. Scoping controls which rows, never whether the route is theirs to call at all.

## 3. The shop's account surface

Three routes in the existing `(shop)` group:

| Route | Page |
|---|---|
| `/shop/login` | email + password, posts to `/auth/login` |
| `/shop/register` | name + email + password, posts to the endpoint above |
| `/shop/account` | the signed-in shopper's orders |

The shop header shows *Sign in* or the shopper's name. **Nothing in the shop requires a session** — browsing, cart and checkout stay open to a guest, which was the point of building guest checkout first.

## 4. Checkout prefers the signed-in customer

When a session exists, checkout uses that customer's row and ignores the contact block in the body. A signed-in shopper cannot place an order onto someone else's account by typing a different email.

This is the one change to already-shipped code: the checkout endpoint stays `@Public()` but now reads the optional session.

## Verification

1. Registering with a brand-new email creates a `User` (role `CUSTOMER`) linked to a new `Customer`, and lands signed in.
2. Registering with the email of an **existing guest customer** links that row — signing in shows the orders placed as a guest.
3. Registering twice with the same email is rejected, and the first account still owns the customer.
4. A signed-in customer's `GET /orders` returns only their own; a second customer's orders are absent, not merely hidden.
5. `GET /customers` as a `CUSTOMER` is 403.
6. A signed-in customer checking out with someone else's email in the body still gets the order on their own account.
7. Guest checkout still works signed out, unchanged.
