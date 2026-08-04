# Customer Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a shopper register, sign in, and see their own order history — reusing the chassis session and the row-scoping already built.

**Architecture:** One new generated endpoint (`POST /<module>/shop/register`) plus three shop pages. Everything else is declaration: `roles`, `scopes`, a `Customer.user` relation, and a widened `Order.api.list`.

**Tech Stack:** NestJS + Prisma, Next app router, the chassis cookie session.

**Spec:** `docs/superpowers/specs/2026-08-04-customer-accounts-design.md`

## Global Constraints

- **No tests.** Per `CLAUDE.md`. Verification is `tsc --noEmit`, `module:doctor`, and curl/browser against seeded data.
- **Additive only.** A def with no `storefront` generates byte-identically.
- **Generated code never hashes a password.** It injects the chassis `AuthService`. Two hashing paths is how one ends up wrong.
- **Registration rejects an already-linked customer.** Otherwise a second registration re-points someone else's order history.
- **`Customer.api` does not widen.** Scoping decides which rows, never whether the route is callable.
- **Nothing in the shop requires a session** — browsing, cart and guest checkout stay open.
- Verify sequentially — gen-projects share one Prisma client.

---

### Task 1: The registration endpoint

**Files:** `tools/modctl/src/gen/emit/api.ts`

**Interfaces:**
- Produces: `POST /<module>/shop/register` and a `RegisterRequest` schema. Consumes the chassis `AuthService` and a `registerShopCustomer` seam.

- [ ] **Step 1: The request schema**

Appended by `emitSchema` when a storefront exists:

```ts
export const RegisterRequest = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});
export type RegisterRequestDto = z.infer<typeof RegisterRequest>;
```

- [ ] **Step 2: The controller**

Added to the existing `CheckoutController` (same `@Controller('<module>/shop')`, so no new module wiring):

```ts
@Public()
@Post('register')
async register(
  @Body(new ZodValidationPipe(RegisterRequest)) dto: RegisterRequestDto,
  @Res({ passthrough: true }) res: Response,
) {
  return this.checkout.register(dto, res);
}
```

- [ ] **Step 3: The service**

```ts
async register(dto: RegisterRequestDto, res: Response) {
  const email = dto.email.trim().toLowerCase();
  await this.prisma.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new BadRequestException('an account with that email already exists');
    }
    const existing = await tx.customer.findUnique({ where: { email }, select: { id: true, userId: true } });
    // ⚠️ The guard that matters: a customer already spoken for must not be
    // re-pointed, or a second registration inherits someone else's orders.
    if (existing?.userId) throw new BadRequestException('an account with that email already exists');
    await registerShopCustomer(dto, email, existing?.id ?? null, tx, this.auth);
  });
  // Signed in immediately — a registration that leaves you signed out is a
  // form you fill in twice.
  return this.login(email, dto.password, res);
}
```

`login` delegates to the chassis `AuthService` and sets the same cookies `/auth/login` does, by calling the exported `setAuthCookies` helper.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --check
git commit -m "feat(gen): storefront registration endpoint"
```

---

### Task 2: The registration seam and its default

**Files:** `tools/modctl/src/gen/emit/scaffold.ts`, `template/modules/amazonstore.defaults/api/src/amazonstore/amazonstore.seams.ts`

**Why a seam:** only the module knows what its customer row requires — a name split, a status, a joined date. Same reason `buildCheckoutOrder` is one.

- [ ] **Step 1: Stub**

```ts
// TODO(seam): registerShopCustomer(dto, email, existingCustomerId, tx, auth) ->
//   create the User (role CUSTOMER) and link it to the customer row.
export async function registerShopCustomer(...): Promise<void>
```

- [ ] **Step 2: amazonstore's default**

Creates the `User` through `auth.createUser` (chassis hashing), then either links `existingCustomerId` or creates a `Customer`, setting `userId`.

- [ ] **Step 3: Verify + commit**

---

### Task 3: Declare it on amazonstore

**Files:** `template/modules/amazonstore.def.ts`, `template/modules/amazonstore.workflow.json`

- [ ] **Step 1: The def**

`Customer.fields.user = { relation: 'User', onDelete: 'SetNull' }` — which makes `identityPins` add the back-reference to `auth.prisma` automatically. `Order.api.list` becomes `'ADMIN|CUSTOMER'`. **`Customer.api` is left alone.**

- [ ] **Step 2: The JSON**

```json
"roles": ["CUSTOMER"],
"scopes": [{
  "role": "CUSTOMER", "principal": "Customer", "userField": "user",
  "entities": [{ "entity": "Order", "via": "customer" }]
}]
```

- [ ] **Step 3: Regenerate, push, type-check, commit**

⚠️ The `Role` enum gains `CUSTOMER` via the roles pin, which edits `auth.prisma` — a schema change, so `prisma:push` is required before the API will start.

---

### Task 4: Shop auth and account pages

**Files:** `template/web/src/components/shop/{auth-forms,account-orders}.tsx`, `tools/modctl/src/gen/emit/web.ts`

- [ ] **Step 1: Components**

`SignInForm` and `RegisterForm` (email/password/name, error line, pending state) and `AccountOrders` (a list of the shopper's orders with reference, date, total, state).

- [ ] **Step 2: The session in the shop header**

`ShopShell` shows *Sign in* or the shopper's name, read from `/auth/me` — which 401s for a guest, and that is not an error state, it is the normal case. It must render the guest header without a console error.

- [ ] **Step 3: Emit the routes**

`/shop/login`, `/shop/register`, `/shop/account`. The account page redirects a signed-out visitor to `/shop/login`.

- [ ] **Step 4: Verify + commit**

---

### Task 5: Checkout prefers the session

**Files:** `tools/modctl/src/gen/emit/api.ts`

- [ ] **Step 1: Read the optional session**

The route stays `@Public()`, but takes `@CurrentUser() user?: AuthUser`. When present, the customer is resolved from that user and **the body's contact block is ignored** — a signed-in shopper must not be able to place an order onto another account by typing a different email.

- [ ] **Step 2: Verify + commit**

---

### Task 6: Prove it

- [ ] **Step 1: Run the spec's seven checks**

New email registers and lands signed in; a guest's email links that customer and shows their prior orders; a second registration on the same email is rejected and the first account keeps the customer; a customer's `GET /orders` returns only their own; `GET /customers` as a CUSTOMER is 403; a signed-in customer checking out with someone else's email still gets the order; guest checkout still works signed out.

- [ ] **Step 2: Confirm the other defs are untouched, then commit**

---

## Self-Review

**Spec coverage:** §1 → Tasks 1–2. §2 → Task 3. §3 → Task 4. §4 → Task 5. Verification → Task 6.

**Known risks:**
- The roles pin edits `auth.prisma`; forgetting `prisma:push` leaves the API unable to start with an unknown enum member.
- `/auth/me` 401ing for a guest is the normal path in the shop header, not an error — treating it as one produces a console error on every anonymous page view.

**Type consistency:** `RegisterRequestDto` (Task 1) is what Task 2's seam receives and Task 4's form posts.
