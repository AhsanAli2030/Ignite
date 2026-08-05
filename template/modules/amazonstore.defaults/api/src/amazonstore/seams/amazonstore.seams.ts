/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "amazonstore" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write transaction, so
 * whatever it returns is what gets stored.
 */
import { BadRequestException } from '@nestjs/common';
import type { AuthService } from '../../auth/auth.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { TxClient } from '../../common/tx';
import type {
  CheckoutRequestDto,
  RegisterRequestDto,
  OrderCreateDto,
  OrderItemCreateNestedDto,
  OrderItemResolved,
} from '../amazonstore.schema';

/**
 * A line's unit price, read from the variant inside the write transaction.
 *
 * This is the single most important function in the storefront: it is why a
 * public checkout is safe. The caller sends a variant id and a quantity and
 * has no way to say what anything costs — the price is whatever the database
 * says at the moment the order is written.
 */
// @intent: Derive OrderItem.unitPriceCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeOrderItemUnitPriceCents(
  dto: OrderItemCreateNestedDto,
  tx: TxClient,
): Promise<number> {
  const variant = await tx.productVariant.findUnique({
    where: { id: dto.variantId },
    select: { priceCents: true, isActive: true },
  });
  if (!variant) throw new BadRequestException(`unknown variant: ${dto.variantId}`);
  if (!variant.isActive) throw new BadRequestException('that option is no longer available');
  return variant.priceCents;
}

/** Quantity times the variant's current price. Reads the price itself rather
 *  than trusting the payload, for exactly the same reason as above. */
// @intent: Derive OrderItem.lineTotalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeOrderItemLineTotalCents(
  dto: OrderItemCreateNestedDto,
  tx: TxClient,
): Promise<number> {
  return (await computeOrderItemUnitPriceCents(dto, tx)) * dto.quantity;
}

/** The goods, before shipping and tax. */
// @intent: Derive Order.subtotalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeOrderSubtotalCents(
  _dto: OrderCreateDto,
  items: OrderItemResolved[],
  _tx: TxClient,
): Promise<number> {
  return items.reduce((sum, item) => sum + item.lineTotalCents, 0);
}

/**
 * What the customer is charged: the lines, plus shipping and tax.
 *
 * Derived from `items`, never from a subtotal in the payload — the caller's
 * figures carry no authority over the total. If they disagree, the lines win,
 * because the lines are what was actually ordered.
 */
// @intent: Derive Order.totalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeOrderTotalCents(
  dto: OrderCreateDto,
  items: OrderItemResolved[],
  _tx: TxClient,
): Promise<number> {
  const lines = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  return lines + (dto.shippingCents ?? 0) + (dto.taxCents ?? 0);
}

// ---------------------------------------------------------------------------
// Checkout — the parts a generic storefront cannot know.
// ---------------------------------------------------------------------------

/**
 * The shopper behind a checkout. Matched on email so a returning guest keeps
 * one customer record rather than accumulating one per order.
 */
export async function findOrCreateShopCustomer(
  dto: CheckoutRequestDto,
  prisma: PrismaService,
): Promise<string> {
  const email = dto.contact.email.trim().toLowerCase();
  const existing = await prisma.customer.findUnique({ where: { email }, select: { id: true } });
  if (existing) return existing.id;

  const [firstName, ...rest] = dto.contact.name.trim().split(/\s+/);
  const created = await prisma.customer.create({
    data: {
      email,
      firstName: firstName || 'Guest',
      lastName: rest.join(' ') || '—',
      joinedAt: new Date(),
      status: 'ACTIVE',
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * Turns a checkout request into an order the generated write path accepts.
 *
 * Only the module knows what its order requires — a reference format, a
 * currency, whether tax applies — which is why this is a seam rather than
 * something the generator guesses at. Note what is NOT set here: every money
 * column is computed, so nothing in this object can decide what is charged.
 */
export function buildCheckoutOrder(dto: CheckoutRequestDto, customerId: string): OrderCreateDto {
  return {
    // Human-readable and sortable; unique enough for a starter, and the column
    // is @unique so a collision fails loudly rather than merging two orders.
    orderNumber: `SO-${Date.now().toString(36).toUpperCase()}`,
    placedAt: new Date().toISOString(),
    shippingCents: 0,
    taxCents: 0,
    currency: 'USD',
    customerId,
    items: dto.items.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
      status: 'PENDING' as const,
    })),
  } as OrderCreateDto;
}

/**
 * Create the account behind a registration and attach it to a customer row.
 *
 * A seam because only this module knows what its Customer requires — a name
 * split, a status, a joined date. The password is hashed by the chassis
 * AuthService, never here: one hashing path, not two.
 *
 * `existingCustomerId` is a guest's row matched by email. Linking it is what
 * lets a returning shopper find the orders they placed before registering;
 * the caller has already refused to re-point a customer that has an account.
 */
export async function registerShopCustomer(
  dto: RegisterRequestDto,
  email: string,
  existingCustomerId: string | null,
  tx: TxClient,
  auth: AuthService,
): Promise<void> {
  const [firstName, ...rest] = dto.name.trim().split(/\s+/);
  const user = await auth.createUser(
    {
      email,
      password: dto.password,
      firstName: firstName || 'Customer',
      lastName: rest.join(' ') || '—',
      role: 'CUSTOMER',
    },
    tx as never,
  );

  if (existingCustomerId) {
    await tx.customer.update({ where: { id: existingCustomerId }, data: { userId: user.id } });
    return;
  }

  await tx.customer.create({
    data: {
      email,
      firstName: firstName || 'Customer',
      lastName: rest.join(' ') || '—',
      joinedAt: new Date(),
      status: 'ACTIVE',
      userId: user.id,
    },
  });
}
