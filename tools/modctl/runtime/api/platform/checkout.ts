import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { badInput } from './errors';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, Behaviour, StepCtx, Tx } from './types';

/** The checkout capability's mapping, built by generated code from `kind: "checkout"`. */
export interface CheckoutConfig {
  roles: readonly string[];
  principal: { entity: string; delegate: string; userFk: string };
  pre?: Behaviour;
  variant: { entity: string; delegate: string; productRel: string; productFk: string; price: string; stock: string; active: string; sku: string; label: string; image?: string };
  product: { delegate: string; title: string; states: readonly string[]; image?: string };
  limits: { maxLines: number; maxQuantityPerLine: number };
  address: { delegate: string; ownerFk: string };
  shipping: { delegate: string; price: string; freeOver?: string; active: string };
  coupon?: {
    delegate: string;
    code: string;
    active: string;
    kind: string;
    percentValue: string;
    percentField: string;
    fixedValue: string;
    fixedField: string;
    minSubtotal?: string;
    startsAt?: string;
    endsAt?: string;
    maxUses?: string;
    usedCount: string;
    maxUsesPerCustomer?: string;
    activeOrderStates: readonly string[];
    orderCouponFk: string;
  };
  tax: { rateBps: () => number; base: 'subtotalMinusDiscount' | 'subtotalMinusDiscountPlusShipping' };
  payment: {
    methods: Record<string, { label: string; maxTotalCents?: () => number }>;
    entity: string;
    delegate: string;
    orderFk: string;
    customerFk?: string;
    method: string;
    amount: string;
  };
  order: {
    entity: string;
    delegate: string;
    customerFk: string;
    placedAt: string;
    idempotencyKey: string;
    shippingMethodFk: string;
    couponFk?: string;
    couponCode?: string;
    paymentMethod: string;
    note?: string;
    totals: { subtotal: string; discount: string; shipping: string; tax: string; total: string };
    counts?: { lines: string; units: string };
    addressSnapshot: Record<string, string>;
  };
  line: {
    entity: string;
    delegate: string;
    orderFk: string;
    variantFk: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
    snapshot: (ctx: StepCtx, variant: any) => Promise<Record<string, unknown>>;
  };
  ledger?: {
    entity: string;
    delegate: string;
    variantFk: string;
    quantity: string;
    balanceAfter: string;
    set: (ctx: StepCtx, order: any) => Promise<Record<string, unknown>>;
  };
  onLine?: (ctx: StepCtx, a: { order: any; line: any; variant: any; v: { row: any; before: number; after: number } }) => Promise<void>;
  after?: (ctx: StepCtx, a: { order: any; payment: any }) => Promise<void>;
}

const Items = z
  .array(z.object({ variantId: z.string().min(1), quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1') }))
  .min(1, 'Your cart is empty');

const QuoteBody = z.object({
  items: Items,
  shippingMethodId: z.string().min(1).nullish(),
  couponCode: z.string().max(64).nullish(),
  paymentMethod: z.string().nullish(),
});

const PlaceBody = z.object({
  checkoutKey: z.string().min(8).max(64),
  items: Items,
  addressId: z.string().min(1, 'Choose a delivery address'),
  shippingMethodId: z.string().min(1, 'Choose a delivery option'),
  paymentMethod: z.string().min(1, 'Choose a payment method'),
  couponCode: z.string().max(64).nullish(),
  customerNote: z.string().max(1000).nullish(),
});

export interface QuoteLine {
  variantId: string;
  sku: string;
  label: string;
  productName: string;
  productId: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  available: number;
  problem?: string;
}

export interface Quote {
  lines: QuoteLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number | null;
  taxCents: number;
  totalCents: number;
  coupon: { code: string; applied: boolean; reason?: string } | null;
  paymentMethods: { value: string; label: string; allowed: boolean; reason?: string }[];
  problems: { variantId: string; code: string; available?: number }[];
  canPlace: boolean;
}

const COUPON_REASONS: Record<string, string> = {
  NOT_FOUND: "That coupon code doesn't exist",
  INACTIVE: 'That coupon is not active',
  NOT_STARTED: "That coupon isn't valid yet",
  EXPIRED: 'That coupon has expired',
  MIN_SUBTOTAL: 'Your order is below the minimum for this coupon',
  EXHAUSTED: 'That coupon has been fully redeemed',
  ALREADY_USED: "You've already used this coupon",
};


/**
 * Checkout capability: quote (prices from the database only — the client
 * sends ids and quantities, never money) and place (one transaction:
 * guarded stock decrement in id order, coupon redemption, order + lines +
 * ledger + payment, then the declared hooks). Idempotent on `checkoutKey`.
 */
@Injectable()
export class CheckoutEngine {
  constructor(
    private prisma: PrismaService,
    private rt: Runtime,
    private registry: AppRegistry,
  ) {}

  private cfg(actor: Actor): CheckoutConfig {
    const cfg = this.registry.checkout;
    if (!cfg) throw new NotFoundException();
    if (!cfg.roles.includes(actor.role)) throw new ForbiddenException({ message: 'Sign in with a customer account to check out', statusCode: 403 });
    return cfg;
  }

  private async customer(tx: Tx, cfg: CheckoutConfig, actor: Actor): Promise<any> {
    const row = await (tx as any)[cfg.principal.delegate].findFirst({ where: { [cfg.principal.userFk]: actor.id } });
    if (!row) throw new ForbiddenException({ message: 'Your account has no customer profile', statusCode: 403 });
    return row;
  }

  async quote(actor: Actor, body: unknown): Promise<Quote> {
    const cfg = this.cfg(actor);
    const parsed = QuoteBody.safeParse(body ?? {});
    if (!parsed.success) throw badInput(parsed.error);
    const tx = this.prisma as unknown as Tx;
    const customer = await this.customer(tx, cfg, actor);
    return (await this.price(tx, cfg, actor, customer, parsed.data, false)).quote;
  }

  private async price(
    tx: Tx,
    cfg: CheckoutConfig,
    actor: Actor,
    customer: any,
    dto: z.infer<typeof QuoteBody>,
    reserve: boolean,
  ): Promise<{ quote: Quote; couponRow: any; reserved: Map<string, { row: any; before: number; after: number }>; variants: Map<string, any> }> {
    if (cfg.pre) await cfg.pre({ tx, rt: this.rt, actor, row: customer, input: dto, note: null, depth: 0, cause: 'checkout' });
    const t = tx as any;
    const qty = new Map<string, number>();
    for (const it of dto.items) qty.set(it.variantId, (qty.get(it.variantId) ?? 0) + it.quantity);
    if (qty.size > cfg.limits.maxLines) {
      throw new BadRequestException({ message: `At most ${cfg.limits.maxLines} different items per order`, statusCode: 400 });
    }
    const ids = [...qty.keys()].sort();
    const found: any[] = await t[cfg.variant.delegate].findMany({ where: { id: { in: ids } }, include: { [cfg.variant.productRel]: true } });
    const variants = new Map(found.map((v) => [v.id, v]));
    const problems: Quote['problems'] = [];
    const lines: QuoteLine[] = [];
    const reserved = new Map<string, { row: any; before: number; after: number }>();
    for (const id of ids) {
      const q = qty.get(id)!;
      const v = variants.get(id);
      const product = v?.[cfg.variant.productRel];
      const line: QuoteLine = {
        variantId: id,
        sku: v?.[cfg.variant.sku] ?? '',
        label: v?.[cfg.variant.label] ?? '',
        productName: product?.[cfg.product.title] ?? '',
        productId: product?.id ?? '',
        imageUrl: (cfg.variant.image && v?.[cfg.variant.image]) || (cfg.product.image && product?.[cfg.product.image]) || null,
        unitPriceCents: v?.[cfg.variant.price] ?? 0,
        quantity: q,
        lineTotalCents: (v?.[cfg.variant.price] ?? 0) * q,
        available: v?.[cfg.variant.stock] ?? 0,
      };
      let problem: string | undefined;
      if (!v) problem = 'NOT_FOUND';
      else if (!v[cfg.variant.active] || !product || !cfg.product.states.includes(product.state)) problem = 'INACTIVE';
      else if (q > cfg.limits.maxQuantityPerLine) problem = 'QTY_LIMIT';
      else if (reserve) {
        // a guarded decrement through the write gateway (S1): the variant's own rules run on the new stock
        const changed = await this.rt.write.adjust(t, { actor, depth: 0, cause: 'checkout' }, cfg.variant.entity, id, () =>
          t[cfg.variant.delegate].updateMany({ where: { id, [cfg.variant.stock]: { gte: q } }, data: { [cfg.variant.stock]: { decrement: q } } }),
        );
        if (!changed) problem = 'INSUFFICIENT_STOCK';
        else {
          const row = await t[cfg.variant.delegate].findUnique({ where: { id } });
          reserved.set(id, { row, before: row[cfg.variant.stock] + q, after: row[cfg.variant.stock] });
        }
      } else if (v[cfg.variant.stock] < q) problem = 'INSUFFICIENT_STOCK';
      if (problem) {
        line.problem = problem;
        problems.push({ variantId: id, code: problem, ...(problem === 'INSUFFICIENT_STOCK' ? { available: line.available } : {}) });
      }
      lines.push(line);
    }
    const subtotal = lines.filter((l) => !l.problem).reduce((s, l) => s + l.lineTotalCents, 0);

    // coupon
    let discount = 0;
    let coupon: Quote['coupon'] = null;
    let couponRow: any = null;
    const code = dto.couponCode?.trim().toUpperCase();
    if (code && cfg.coupon) {
      const c = cfg.coupon;
      const row = await t[c.delegate].findFirst({ where: { [c.code]: code } });
      const now = this.rt.now().getTime();
      let reason: string | undefined;
      if (!row) reason = 'NOT_FOUND';
      else if (!row[c.active]) reason = 'INACTIVE';
      else if (c.startsAt && row[c.startsAt] && new Date(row[c.startsAt]).getTime() > now) reason = 'NOT_STARTED';
      else if (c.endsAt && row[c.endsAt] && new Date(row[c.endsAt]).getTime() < now) reason = 'EXPIRED';
      else if (c.minSubtotal && subtotal < (row[c.minSubtotal] ?? 0)) reason = 'MIN_SUBTOTAL';
      else if (c.maxUses && row[c.maxUses] != null && row[c.usedCount] >= row[c.maxUses]) reason = 'EXHAUSTED';
      else if (c.maxUsesPerCustomer && row[c.maxUsesPerCustomer] != null) {
        const used = await t[cfg.order.delegate].count({
          where: { [c.orderCouponFk]: row.id, [cfg.order.customerFk]: customer.id, state: { in: c.activeOrderStates } },
        });
        if (used >= row[c.maxUsesPerCustomer]) reason = 'ALREADY_USED';
      }
      if (!reason) {
        couponRow = row;
        discount =
          row[c.kind] === c.percentValue
            ? Math.floor((subtotal * (row[c.percentField] ?? 0)) / 100)
            : Math.min(row[c.fixedField] ?? 0, subtotal);
      }
      coupon = { code, applied: !reason, ...(reason ? { reason: COUPON_REASONS[reason] ?? reason } : {}) };
    }

    // shipping
    let shipping: number | null = null;
    if (dto.shippingMethodId) {
      const m = await t[cfg.shipping.delegate].findUnique({ where: { id: dto.shippingMethodId } });
      if (!m || !m[cfg.shipping.active]) throw new BadRequestException({ message: 'That delivery option is not available', statusCode: 400 });
      const freeOver = cfg.shipping.freeOver ? m[cfg.shipping.freeOver] : null;
      shipping = freeOver != null && subtotal - discount >= freeOver ? 0 : m[cfg.shipping.price];
    }

    const taxBase = subtotal - discount + (cfg.tax.base === 'subtotalMinusDiscountPlusShipping' ? (shipping ?? 0) : 0);
    const tax = Math.round((taxBase * cfg.tax.rateBps()) / 10000);
    const total = subtotal - discount + (shipping ?? 0) + tax;
    const paymentMethods = Object.entries(cfg.payment.methods).map(([value, m]) => {
      const cap = m.maxTotalCents?.();
      const allowed = cap == null || total <= cap;
      return { value, label: m.label, allowed, ...(allowed ? {} : { reason: `Not available for orders over ${this.rt.money(cap)}` }) };
    });
    return {
      quote: {
        lines,
        subtotalCents: subtotal,
        discountCents: discount,
        shippingCents: shipping,
        taxCents: tax,
        totalCents: total,
        coupon,
        paymentMethods,
        problems,
        canPlace: problems.length === 0 && lines.length > 0,
      },
      couponRow,
      reserved,
      variants,
    };
  }

  async place(actor: Actor, body: unknown) {
    const cfg = this.cfg(actor);
    const parsed = PlaceBody.safeParse(body ?? {});
    if (!parsed.success) throw badInput(parsed.error);
    const dto = parsed.data;
    if (!cfg.payment.methods[dto.paymentMethod]) throw new BadRequestException({ message: 'Unknown payment method', statusCode: 400 });
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const t = tx as any;
        const customer = await this.customer(tx, cfg, actor);
        const O = cfg.order;
        const existing = await t[O.delegate].findFirst({ where: { [O.idempotencyKey]: dto.checkoutKey, [O.customerFk]: customer.id } });
        if (existing) {
          const payment = await t[cfg.payment.delegate].findFirst({ where: { [cfg.payment.orderFk]: existing.id }, orderBy: { createdAt: 'asc' } });
          return { order: existing, payment, replay: true };
        }
        const address = await t[cfg.address.delegate].findFirst({ where: { id: dto.addressId, [cfg.address.ownerFk]: customer.id } });
        if (!address) throw new NotFoundException({ message: 'That address was not found', statusCode: 404 });

        const priced = await this.price(tx, cfg, actor, customer, dto, true);
        const q = priced.quote;
        if (q.problems.length) throw new ConflictException({ message: 'Some items are no longer available', statusCode: 409, problems: q.problems });
        if (dto.couponCode && cfg.coupon && !q.coupon?.applied) {
          throw new ConflictException({ message: q.coupon?.reason ?? 'That coupon cannot be applied', statusCode: 409, coupon: q.coupon });
        }
        const method = q.paymentMethods.find((m) => m.value === dto.paymentMethod)!;
        if (!method.allowed) throw new ConflictException({ message: method.reason, statusCode: 409 });

        if (priced.couponRow && cfg.coupon) {
          const c = cfg.coupon;
          const max = c.maxUses ? priced.couponRow[c.maxUses] : null;
          const { count } = await t[c.delegate].updateMany({
            where: { id: priced.couponRow.id, ...(max != null ? { [c.usedCount]: { lt: max } } : {}) },
            data: { [c.usedCount]: { increment: 1 } },
          });
          if (count === 0) throw new ConflictException({ message: 'That coupon was just fully redeemed', statusCode: 409 });
        }

        const now = this.rt.now();
        const okLines = q.lines;
        const data: Record<string, unknown> = {
          [O.customerFk]: customer.id,
          [O.placedAt]: now,
          [O.idempotencyKey]: dto.checkoutKey,
          [O.shippingMethodFk]: dto.shippingMethodId,
          [O.paymentMethod]: dto.paymentMethod,
          [O.totals.subtotal]: q.subtotalCents,
          [O.totals.discount]: q.discountCents,
          [O.totals.shipping]: q.shippingCents ?? 0,
          [O.totals.tax]: q.taxCents,
          [O.totals.total]: q.totalCents,
          createdAt: now,
        };
        if (O.counts) {
          data[O.counts.lines] = okLines.length;
          data[O.counts.units] = okLines.reduce((s, l) => s + l.quantity, 0);
        }
        for (const [orderField, addressField] of Object.entries(O.addressSnapshot)) data[orderField] = address[addressField] ?? null;
        if (O.couponFk && priced.couponRow) data[O.couponFk] = priced.couponRow.id;
        if (O.couponCode && priced.couponRow) data[O.couponCode] = q.coupon?.code ?? null;
        if (O.note && dto.customerNote) data[O.note] = dto.customerNote;
        const orderMeta = this.registry.entity(O.entity);
        if (orderMeta.numbering) data[orderMeta.numbering.field] = await this.rt.number(tx, O.entity);
        if (orderMeta.audit) data.createdById = data.updatedById = actor.id;
        const order = await t[O.delegate].create({ data });
        await this.rt.created(tx, actor, O.entity, order.id, 'checkout');
        this.rt.touched(O.entity);
        // the order's own rules wait until its lines and payment exist (S1), then run once below
        const ctx: StepCtx = { tx, rt: this.rt, actor, row: order, input: dto, note: null, depth: 0, cause: `checkout:${order.id}`, chain: new Set([`${O.entity}:${order.id}`]) };

        for (const l of okLines) {
          const variant = priced.variants.get(l.variantId);
          const lineData: Record<string, unknown> = {
            [cfg.line.orderFk]: order.id,
            [cfg.line.variantFk]: l.variantId,
            [cfg.line.quantity]: l.quantity,
            [cfg.line.unitPrice]: l.unitPriceCents,
            [cfg.line.lineTotal]: l.lineTotalCents,
            ...(await cfg.line.snapshot(ctx, variant)),
          };
          const line = await this.rt.write.create(tx, ctx, cfg.line.entity, () => t[cfg.line.delegate].create({ data: lineData }));
          const v = priced.reserved.get(l.variantId)!;
          if (cfg.ledger) {
            const ledgerData = {
              [cfg.ledger.variantFk]: l.variantId,
              [cfg.ledger.quantity]: -l.quantity,
              [cfg.ledger.balanceAfter]: v.after,
              ...(await cfg.ledger.set(ctx, order)),
              createdAt: now,
            };
            await this.rt.write.create(tx, ctx, cfg.ledger.entity, () => t[cfg.ledger!.delegate].create({ data: ledgerData }));
          }
          if (cfg.onLine) await cfg.onLine(ctx, { order, line, variant, v });
        }

        const P = cfg.payment;
        const payData: Record<string, unknown> = {
          [P.orderFk]: order.id,
          [P.method]: dto.paymentMethod,
          [P.amount]: q.totalCents,
          createdAt: now,
        };
        if (P.customerFk) payData[P.customerFk] = customer.id;
        const payMeta = this.registry.entity(P.entity);
        if (payMeta.numbering) payData[payMeta.numbering.field] = await this.rt.number(tx, P.entity);
        if (payMeta.audit) payData.createdById = payData.updatedById = actor.id;
        const payment = await this.rt.write.create(tx, ctx, P.entity, () => t[P.delegate].create({ data: payData }));

        const freshOrder = await t[O.delegate].findUnique({ where: { id: order.id } });
        if (cfg.after) await cfg.after({ ...ctx, row: freshOrder }, { order: freshOrder, payment });
        // now the order is whole: its hooks and invariants (and a coupon's) run on the finished rows
        await this.rt.write.finish(tx, { actor, depth: 0, cause: `checkout:${order.id}` }, O.entity, await t[O.delegate].findUnique({ where: { id: order.id } }), null);
        return { order: await t[O.delegate].findUnique({ where: { id: order.id } }), payment: await t[P.delegate].findUnique({ where: { id: payment.id } }) };
      }, TX_OPTS),
    );
  }
}
