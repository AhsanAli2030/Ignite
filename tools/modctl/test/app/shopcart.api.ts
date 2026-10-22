/**
 * ShopCart business suite for `bun run app:test shopcart` (see src/app/test-runner.ts).
 * Every test makes its own products, coupons and customers, so the suite passes on a
 * fresh or a reused test database. Money is in cents; the clock is the platform's.
 */
import type { TestCase, TestKit } from '../../src/app/test-runner';

const CAT = 'catalog@shopcart.dev';
const FUL = 'fulfillment@shopcart.dev';
const SUP = 'support@shopcart.dev';
const CARD = { expMonth: 12, expYear: 2030, cvc: '123', name: 'Test Shopper' };
const OK_CARD = { ...CARD, number: '4242424242424242' };
const DECLINE = { ...CARD, number: '4000000000000002' };
const NO_FUNDS = { ...CARD, number: '4000000000009995' };

interface Item {
  productId: string;
  variantId: string;
  sku: string;
  slug: string;
}

/** A product with one variant, `stock` units on hand, published unless asked not to. */
async function product(t: TestKit, o: { price?: number; stock?: number; publish?: boolean; reorderPoint?: number } = {}): Promise<Item> {
  const slug = t.uid('prod');
  const cat = (await t.get('categories?limit=1')).data[0];
  const brand = (await t.get('brands?limit=1')).data[0];
  const p = await t.post('products', { name: `Test ${slug}`, slug, description: 'Made by app:test.', categoryId: cat.id, brandId: brand.id }, CAT);
  const sku = slug.toUpperCase();
  const v = await t.post('product-variants', { productId: p.id, sku, name: 'Default', priceCents: o.price ?? 2500, ...(o.reorderPoint !== undefined ? { reorderPoint: o.reorderPoint } : {}) }, CAT);
  if (o.stock) await t.post(`product-variants/${v.id}/actions/receive-stock`, { quantity: o.stock, reference: 'app:test' }, CAT);
  if (o.publish !== false) await t.post(`products/${p.id}/transition/publish`, {}, CAT);
  return { productId: p.id, variantId: v.id, sku, slug };
}

/** A registered customer with a default address; returns the email (= session key). */
async function shopper(t: TestKit): Promise<string> {
  const { email } = await t.register();
  await t.step({ as: email, do: 'create:Address', with: { kind: 'HOME', recipient: 'Test Shopper', line1: '1 Test St', city: 'Testville', postcode: '00001', country: 'US', isDefault: true } });
  return email;
}

async function stock(t: TestKit, variantId: string): Promise<number> {
  return (await t.get(`product-variants/${variantId}`)).stockOnHand;
}
async function state(t: TestKit, path: string, id: string): Promise<string> {
  return (await t.get(`${path}/${id}`)).state;
}
async function method(t: TestKit, code: string): Promise<any> {
  return (await t.get('shop/shipping-methods?limit=50', 'anonymous')).data.find((m: any) => m.code === code);
}
async function coupon(t: TestKit, data: Record<string, unknown>): Promise<string> {
  const code = t.uid('C').replace(/-/g, '').toUpperCase();
  await t.post('coupons', { code, kind: 'PERCENT', percentOff: 10, isActive: true, ...data }, CAT);
  return code;
}
/** Checkout as `email` (saved as `alias`: { order, payment }). */
async function checkout(t: TestKit, email: string, items: { sku: string; quantity: number }[], alias: string, extra: Record<string, unknown> = {}) {
  return t.step({ as: email, do: 'checkout', with: { items, shipping: 'STANDARD', payment: 'CARD', ...extra } }, alias);
}
async function pay(t: TestKit, email: string, alias: string, card = OK_CARD) {
  return t.step({ as: email, do: 'pay', on: `$${alias}.payment`, with: { card } });
}
/** Paid order → processing → shipment (saved as `<alias>s`) → dispatched → (delivered). */
async function fulfil(t: TestKit, alias: string, o: { deliver?: boolean; cod?: boolean } = {}) {
  await t.step({ as: FUL, do: o.cod ? 'orderFulfillment.confirmCod' : 'orderFulfillment.startProcessing', on: `$${alias}.order` });
  await t.step({ as: FUL, do: 'createShipment', on: `$${alias}.order`, with: { carrier: 'UPS', trackingNumber: `1Z${Date.now().toString(36).toUpperCase()}` } }, `${alias}s`);
  await t.step({ as: FUL, do: 'shipmentTracking.dispatch', on: `$${alias}s.shipmentId` });
  if (o.deliver !== false) await t.step({ as: FUL, do: 'shipmentTracking.deliver', on: `$${alias}s.shipmentId` });
}
const saved = (t: TestKit, alias: string) => t.r.saved.get(alias);

export const tests: TestCase[] = [
  {
    id: 'T01',
    name: 'catalog: a product is public only while ACTIVE',
    run: async (t) => {
      const it = await product(t, { stock: 3, publish: false });
      await t.status(404, 'GET', `shop/products/${it.slug}`, undefined, 'anonymous');
      await t.post(`products/${it.productId}/transition/publish`, {}, CAT);
      const pub = await t.status(200, 'GET', `shop/products/${it.slug}`, undefined, 'anonymous');
      t.eq(pub.variants?.length, 1, 'public variants');
      await t.post(`products/${it.productId}/transition/archive`, {}, CAT);
      await t.status(404, 'GET', `shop/products/${it.slug}`, undefined, 'anonymous');
      // and an archived product can't be bought
      const email = await shopper(t);
      await t.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 1 }], shipping: 'STANDARD', payment: 'CARD' }, expect: 409 });
    },
  },
  {
    id: 'T02',
    name: 'checkout: exact quote math (percent coupon, free-shipping threshold, half-up tax)',
    run: async (t) => {
      const it = await product(t, { price: 2999, stock: 10 });
      const email = await shopper(t);
      const code = await coupon(t, { percentOff: 15 });
      const std = await method(t, 'STANDARD');
      const q = await t.post('checkout/quote', { items: [{ variantId: it.variantId, quantity: 2 }], shippingMethodId: std.id, couponCode: code, paymentMethod: 'CARD' }, email);
      const subtotal = 5998;
      const discount = Math.floor((subtotal * 15) / 100); // 899
      const shipping = subtotal - discount >= (std.freeOverCents ?? Infinity) ? 0 : std.priceCents;
      const tax = Math.round(((subtotal - discount) * 825) / 10000);
      t.eq([q.subtotalCents, q.discountCents, q.shippingCents, q.taxCents, q.totalCents], [subtotal, discount, shipping, tax, subtotal - discount + shipping + tax], 'quote');
      t.eq(q.coupon?.applied, true, 'coupon applied');
      // over the threshold, shipping is free
      const q2 = await t.post('checkout/quote', { items: [{ variantId: it.variantId, quantity: 3 }], shippingMethodId: std.id }, email);
      t.eq(q2.shippingCents, 8997 >= std.freeOverCents ? 0 : std.priceCents, 'free shipping over the threshold');
      // the placed order carries exactly the quoted totals
      const placed = await checkout(t, email, [{ sku: it.sku, quantity: 2 }], 'o', { coupon: code });
      t.eq([placed.order.subtotalCents, placed.order.discountCents, placed.order.taxCents, placed.order.totalCents], [subtotal, discount, tax, q.totalCents], 'order totals');
      t.eq(placed.payment.amountCents, q.totalCents, 'payment amount');
    },
  },
  {
    id: 'T03',
    name: 'coupons: precise reasons, and a rejected coupon blocks placing',
    run: async (t) => {
      const it = await product(t, { price: 1000, stock: 10 });
      const email = await shopper(t);
      const quote = async (couponCode: string, quantity = 1) =>
        (await t.post('checkout/quote', { items: [{ variantId: it.variantId, quantity }], couponCode }, email)).coupon;
      t.eq((await quote('NOPE-NOT-A-CODE')).reason, "That coupon code doesn't exist", 'unknown');
      t.eq((await quote(await coupon(t, { endsAt: new Date(Date.now() - 86_400_000).toISOString(), startsAt: new Date(Date.now() - 10 * 86_400_000).toISOString() }))).reason, 'That coupon has expired', 'expired');
      t.eq((await quote(await coupon(t, { minSubtotalCents: 5000 }))).reason, 'Your order is below the minimum for this coupon', 'minimum');
      t.eq((await quote(await coupon(t, { isActive: false }))).reason, 'That coupon is not active', 'inactive');
      const once = await coupon(t, { maxUsesPerCustomer: 1 });
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'a', { coupon: once });
      t.eq((await quote(once)).reason, "You've already used this coupon", 'per-customer limit');
      const before = await stock(t, it.variantId);
      await t.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 1 }], shipping: 'STANDARD', payment: 'CARD', coupon: once }, expect: 409 });
      t.eq(await stock(t, it.variantId), before, 'stock untouched by a rejected order');
    },
  },
  {
    id: 'T04',
    name: 'stock: an order larger than stock is refused and writes nothing',
    run: async (t) => {
      const it = await product(t, { stock: 2 });
      const email = await shopper(t);
      const q = await t.post('checkout/quote', { items: [{ variantId: it.variantId, quantity: 3 }] }, email);
      t.eq(q.canPlace, false, 'canPlace');
      t.eq(q.problems?.[0]?.code, 'INSUFFICIENT_STOCK', 'problem');
      t.eq(q.problems?.[0]?.available, 2, 'available');
      const ordersBefore = (await t.get('orders?limit=1', email)).total;
      await t.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 3 }], shipping: 'STANDARD', payment: 'CARD' }, expect: 409 });
      t.eq(await stock(t, it.variantId), 2, 'stock');
      t.eq((await t.get('orders?limit=1', email)).total, ordersBefore, 'no order written');
    },
  },
  {
    id: 'T05',
    name: 'concurrency: two buyers race for the last unit — exactly one wins',
    run: async (t) => {
      const it = await product(t, { stock: 1 });
      const [a, b] = [await shopper(t), await shopper(t)];
      const results = await Promise.all(
        [a, b].map((email) => t.r.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 1 }], shipping: 'STANDARD', payment: 'CARD' }, expect: 0 }).catch((e: Error) => e.message)),
      );
      const statuses = results.map((r) => Number(/got (\d{3})/.exec(String(r))?.[1] ?? 0)).sort();
      t.eq(statuses, [201, 409], 'statuses of the two racing checkouts');
      t.eq(await stock(t, it.variantId), 0, 'stock');
      const ledger = (await t.get(`stock-movements?variantId=${it.variantId}&limit=50`)).data;
      t.eq(ledger.reduce((s: number, m: any) => s + m.quantity, 0), 0, 'ledger sums to the stock on hand');
    },
  },
  {
    id: 'T06',
    name: 'idempotency: the same checkoutKey places one order',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const key = crypto.randomUUID();
      const first = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'a', { checkoutKey: key });
      const again = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'b', { checkoutKey: key });
      t.eq(again.order.id, first.order.id, 'same order');
      t.eq(again.replay, true, 'flagged as a replay');
      t.eq(await stock(t, it.variantId), 4, 'stock decremented once');
    },
  },
  {
    id: 'T07',
    name: 'cash on delivery is refused above the COD limit',
    run: async (t) => {
      const it = await product(t, { price: 30000, stock: 5 });
      const email = await shopper(t);
      const q = await t.post('checkout/quote', { items: [{ variantId: it.variantId, quantity: 2 }], paymentMethod: 'COD' }, email);
      const cod = q.paymentMethods.find((m: any) => m.value === 'COD');
      t.eq(cod.allowed, false, 'COD allowed');
      t.assert(/not available for orders over/i.test(cod.reason), `reason: ${cod.reason}`);
      await t.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 2 }], shipping: 'STANDARD', payment: 'COD' }, expect: 409 });
      t.eq(await stock(t, it.variantId), 5, 'stock');
    },
  },
  {
    id: 'T08',
    name: 'payments: a decline is committed, a retry captures and marks the order paid',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
      const unread0 = (await t.get('/notifications/unread-count', email)).count;
      const declined = await pay(t, email, 'o', DECLINE);
      t.eq(declined.approved, false, 'approved');
      let p = await t.get(`payments/${o.payment.id}`);
      t.eq([p.state, p.attempts], ['FAILED', 1], 'payment after decline');
      t.eq(await state(t, 'orders', o.order.id), 'PENDING_PAYMENT', 'order after decline');
      const approved = await pay(t, email, 'o');
      t.eq(approved.approved, true, 'approved');
      p = await t.get(`payments/${o.payment.id}`);
      t.eq([p.state, p.attempts, p.cardLast4], ['CAPTURED', 2, '4242'], 'payment after retry');
      t.eq(await state(t, 'orders', o.order.id), 'PAID', 'order');
      const history: any[] = await t.get(`orders/${o.order.id}/history`);
      const paid = history.find((h) => h.action === 'markPaid');
      t.assert(paid?.cause?.startsWith('paymentFlow.capture'), `markPaid cause: ${paid?.cause}`);
      t.assert((await t.get('/notifications/unread-count', email)).count > unread0, 'the customer was notified');
    },
  },
  {
    id: 'T09',
    name: 'payments: bad card → 400, insufficient funds, COD payments are not card-payable',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
      await t.step({ as: email, do: 'pay', on: '$o.payment', with: { card: { ...OK_CARD, number: '4242424242424241' } }, expect: 400 });
      const res = await pay(t, email, 'o', NO_FUNDS);
      t.eq(res.approved, false, 'approved');
      t.assert(/insufficient/i.test(res.message ?? ''), `message: ${res.message}`);
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'c', { payment: 'COD' });
      await t.step({ as: email, do: 'pay', on: '$c.payment', with: { card: OK_CARD }, expect: 409 });
    },
  },
  {
    id: 'T10',
    name: 'payments: the attempt limit stops card retries',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
      for (let i = 0; i < 5; i++) await pay(t, email, 'o', DECLINE);
      await t.step({ as: email, do: 'pay', on: '$o.payment', with: { card: OK_CARD }, expect: 409 });
    },
  },
  {
    id: 'T11',
    name: 'fulfilment: shipment dispatch/deliver drive the order (with causes)',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
      await pay(t, email, 'o');
      await fulfil(t, 'o', { deliver: false });
      t.eq(await state(t, 'orders', o.order.id), 'SHIPPED', 'after dispatch');
      await t.step({ as: FUL, do: 'shipmentTracking.outForDelivery', on: '$os.shipmentId' });
      await t.step({ as: FUL, do: 'shipmentTracking.deliver', on: '$os.shipmentId' });
      const order = await t.get(`orders/${o.order.id}`);
      t.eq(order.state, 'DELIVERED', 'after delivery');
      t.assert(order.shippedAt && order.deliveredAt, 'shippedAt + deliveredAt stamped');
      const history: any[] = await t.get(`orders/${o.order.id}/history`);
      t.eq(history.map((h) => h.action), ['create', 'markPaid', 'startProcessing', 'ship', 'deliver'], 'order history');
      t.assert(history.find((h) => h.action === 'ship')?.cause?.startsWith('shipmentTracking.dispatch'), 'ship caused by dispatch');
      // a second shipment for the same order is refused
      await t.step({ as: FUL, do: 'createShipment', on: '$o.order', with: { carrier: 'UPS', trackingNumber: '1ZSECOND01' }, expect: 409 });
    },
  },
  {
    id: 'T12',
    name: 'cash on delivery: confirmed, shipped, and collected on delivery',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o', { payment: 'COD' });
      t.eq((await t.get(`payments/${o.payment.id}`)).state, 'PENDING', 'COD payment before delivery');
      await fulfil(t, 'o', { cod: true });
      t.eq(await state(t, 'orders', o.order.id), 'DELIVERED', 'order');
      t.eq((await t.get(`payments/${o.payment.id}`)).state, 'CAPTURED', 'COD collected on delivery');
    },
  },
  {
    id: 'T13',
    name: 'abort: blocked by a live label; void it, then cancel → restock + refund',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 2 }], 'o');
      await pay(t, email, 'o');
      await t.step({ as: FUL, do: 'orderFulfillment.startProcessing', on: '$o.order' });
      await t.step({ as: FUL, do: 'createShipment', on: '$o.order', with: { carrier: 'DHL', trackingNumber: '1ZABORT001' } }, 'os');
      await t.step({ as: SUP, do: 'orderFulfillment.abort', on: '$o.order', with: { note: 'Customer asked' }, expect: 409 });
      await t.step({ as: FUL, do: 'shipmentTracking.voidLabel', on: '$os.shipmentId', with: { note: 'Wrong box' } });
      await t.step({ as: SUP, do: 'orderFulfillment.abort', on: '$o.order', with: { note: 'Customer asked' } });
      t.eq(await state(t, 'orders', o.order.id), 'CANCELLED', 'order');
      t.eq(await stock(t, it.variantId), 5, 'stock restored');
      const p = await t.get(`payments/${o.payment.id}`);
      t.eq([p.state, p.refundedCents], ['REFUNDED', p.amountCents], 'payment refunded in full');
    },
  },
  {
    id: 'T14',
    name: 'customer cancel of a paid order: refund, restock, coupon use given back; note required',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const code = await coupon(t, { percentOff: 10, maxUses: 100 });
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o', { coupon: code });
      await pay(t, email, 'o');
      const used = async () => (await t.get(`coupons?q=${code}`, CAT)).data.find((c: any) => c.code === code).usedCount;
      t.eq(await used(), 1, 'coupon used');
      await t.step({ as: email, do: 'orderFulfillment.cancel', on: '$o.order', expect: 400 }); // a note is required
      await t.step({ as: email, do: 'orderFulfillment.cancel', on: '$o.order', with: { note: 'Changed my mind' } });
      t.eq(await state(t, 'orders', o.order.id), 'CANCELLED', 'order');
      t.eq(await stock(t, it.variantId), 5, 'stock');
      t.eq((await t.get(`payments/${o.payment.id}`)).state, 'REFUNDED', 'payment');
      t.eq(await used(), 0, 'coupon use given back');
      const refunds = (await t.get(`refunds?paymentId=${o.payment.id}`)).data;
      t.eq(refunds.map((r: any) => [r.reason, r.amountCents]), [['CANCELLATION', o.payment.amountCents]], 'refund rows');
    },
  },
  {
    id: 'T15',
    name: 'timers: an unpaid card order expires after 30 minutes — not before',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 2 }], 'o');
      t.eq(await stock(t, it.variantId), 3, 'reserved');
      await t.clock('+29m');
      await t.timers();
      t.eq(await state(t, 'orders', o.order.id), 'PENDING_PAYMENT', 'at +29 min');
      await t.clock('+31m');
      await t.timers();
      t.eq(await state(t, 'orders', o.order.id), 'EXPIRED', 'at +31 min');
      t.eq((await t.get(`payments/${o.payment.id}`)).state, 'VOIDED', 'payment');
      t.eq(await stock(t, it.variantId), 5, 'stock released');
      const expire = (await t.get(`orders/${o.order.id}/history`)).find((h: any) => h.action === 'expire');
      t.eq(expire?.actorRole, 'SYSTEM', 'expired by the system actor');
    },
  },
  {
    id: 'T16',
    name: 'returns: bounded quantities, prorated refunds, restock, full return → RETURNED',
    run: async (t) => {
      const it = await product(t, { price: 3000, stock: 10 });
      const email = await shopper(t);
      const code = await coupon(t, { percentOff: 10 });
      const o = await checkout(t, email, [{ sku: it.sku, quantity: 2 }], 'o', { coupon: code });
      await pay(t, email, 'o');
      await fulfil(t, 'o');
      const lines = [{ sku: it.sku, quantity: 1 }];
      await t.step({ as: email, do: 'requestReturn', on: '$o.order', with: { reason: 'NO_LONGER_NEEDED', lines: [{ sku: it.sku, quantity: 3 }] }, expect: 400 });
      const r1 = await t.step({ as: email, do: 'requestReturn', on: '$o.order', with: { reason: 'NO_LONGER_NEEDED', lines } }, 'r1');
      // prorated: 1 × 3000 of a 6000 subtotal, share of (total − shipping), floored
      const order = await t.get(`orders/${o.order.id}`);
      const expected = Math.floor((3000 * (order.totalCents - order.shippingCents)) / order.subtotalCents);
      const rma = await t.get(`return-requests/${r1.returnRequestId}`);
      t.eq(rma.refundCents, expected, 'prorated refund');
      await t.step({ as: SUP, do: 'returnFlow.approve', on: '$r1.returnRequestId' });
      await t.step({ as: FUL, do: 'returnFlow.receive', on: '$r1.returnRequestId', with: { restock: true } });
      await t.step({ as: SUP, do: 'returnFlow.refund', on: '$r1.returnRequestId' });
      t.eq(await state(t, 'return-requests', r1.returnRequestId), 'REFUNDED', 'return');
      t.eq(await stock(t, it.variantId), 9, 'restocked one unit');
      let p = await t.get(`payments/${o.payment.id}`);
      t.eq([p.state, p.refundedCents], ['CAPTURED', expected], 'partial refund keeps the payment captured');
      t.eq(await state(t, 'orders', o.order.id), 'DELIVERED', 'order after a partial return');
      // the second unit, not restocked → full return
      const r2 = await t.step({ as: email, do: 'requestReturn', on: '$o.order', with: { reason: 'DEFECTIVE', lines } }, 'r2');
      await t.step({ as: SUP, do: 'returnFlow.approve', on: '$r2.returnRequestId' });
      await t.step({ as: FUL, do: 'returnFlow.receive', on: '$r2.returnRequestId', with: { restock: false } });
      await t.step({ as: SUP, do: 'returnFlow.refund', on: '$r2.returnRequestId' });
      t.eq(await stock(t, it.variantId), 9, 'damaged unit not restocked');
      t.eq(await state(t, 'orders', o.order.id), 'RETURNED', 'order after a full return');
      p = await t.get(`payments/${o.payment.id}`);
      t.assert(p.refundedCents <= p.amountCents, `refunds ${p.refundedCents} never exceed ${p.amountCents}`);
      t.eq(r2.ok, true, 'procedure result');
    },
  },
  {
    id: 'T17',
    name: 'return window and completion: open returns hold completion; the window closes',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      const a = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'a');
      await pay(t, email, 'a');
      await fulfil(t, 'a');
      const b = await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'b');
      await pay(t, email, 'b');
      await fulfil(t, 'b');
      await t.step({ as: email, do: 'requestReturn', on: '$b.order', with: { reason: 'NO_LONGER_NEEDED', lines: [{ sku: it.sku, quantity: 1 }] } });
      await t.clock('+31d');
      await t.step({ as: email, do: 'requestReturn', on: '$a.order', with: { reason: 'NO_LONGER_NEEDED', lines: [{ sku: it.sku, quantity: 1 }] }, expect: 409 });
      await t.timers();
      t.eq(await state(t, 'orders', a.order.id), 'COMPLETED', 'no open return → completed');
      t.eq(await state(t, 'orders', b.order.id), 'DELIVERED', 'open return → still delivered');
    },
  },
  {
    id: 'T18',
    name: 'reviews: verified buyers only, one each, hidden until published, rating recomputed',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const stranger = await shopper(t);
      const review = { rating: 4, title: 'Solid product', body: 'Works exactly as described.' };
      await t.step({ as: stranger, do: 'submitReview', on: `Product:slug=${it.slug}`, with: review, expect: 409 });
      const email = await shopper(t);
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
      await pay(t, email, 'o');
      await fulfil(t, 'o');
      const r = await t.step({ as: email, do: 'submitReview', on: `Product:slug=${it.slug}`, with: review }, 'r');
      await t.step({ as: email, do: 'submitReview', on: `Product:slug=${it.slug}`, with: review, expect: 409 });
      const visible = async () => (await t.get(`shop/product-reviews?productId=${it.productId}&limit=50`, 'anonymous')).data.length;
      t.eq(await visible(), 0, 'pending review hidden');
      await t.step({ as: SUP, do: 'reviewModeration.publish', on: '$r.reviewId' });
      t.eq(await visible(), 1, 'published review visible');
      let p = await t.get(`products/${it.productId}`);
      t.eq([p.ratingAvg, p.ratingCount], [40, 1], 'rating ×10 and count');
      await t.step({ as: SUP, do: 'reviewModeration.unpublish', on: '$r.reviewId', with: { note: 'Checking a claim' } });
      p = await t.get(`products/${it.productId}`);
      t.eq([p.ratingAvg, p.ratingCount], [0, 0], 'rating after unpublish');
      t.assert(r.reviewId, 'procedure returns the review id');
    },
  },
  {
    id: 'T19',
    name: 'a suspended customer cannot check out; reinstated, they can',
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const email = await shopper(t);
      await t.step({ as: SUP, do: 'customerAccount.suspend', on: `Customer:email=${email}`, with: { note: 'Fraud check' } });
      await t.step({ as: email, do: 'checkout', with: { items: [{ sku: it.sku, quantity: 1 }], shipping: 'STANDARD', payment: 'CARD' }, expect: 409 });
      await t.step({ as: SUP, do: 'customerAccount.reinstate', on: `Customer:email=${email}` });
      await checkout(t, email, [{ sku: it.sku, quantity: 1 }], 'o');
    },
  },
  {
    id: 'T20',
    name: "security: other customers' rows are 404, roles are enforced, owners can't be moved",
    run: async (t) => {
      const it = await product(t, { stock: 5 });
      const [a, b] = [await shopper(t), await shopper(t)];
      const o = await checkout(t, a, [{ sku: it.sku, quantity: 1 }], 'o');
      await t.status(404, 'GET', `orders/${o.order.id}`, undefined, b);
      await t.status(404, 'GET', `payments/${o.payment.id}`, undefined, b);
      await t.step({ as: b, do: 'orderFulfillment.cancel', on: '$o.order', with: { note: 'not mine' }, expect: 404 });
      await t.status(404, 'POST', 'orders', { customerNote: 'x' }, a); // no create route: orders come from checkout only
      await t.status(403, 'PATCH', `orders/${o.order.id}`, { customerNote: 'x' }, a);
      await t.status(403, 'POST', `products/${it.productId}/transition/archive`, {}, FUL);
      await t.status(403, 'POST', `orders/${o.order.id}/transition/startProcessing`, {}, a);
      // an address can't be re-homed to another customer
      const bCustomer = await t.get('me/customer', b);
      const addr = (await t.get('addresses?limit=1', a)).data[0];
      await t.call('PATCH', `addresses/${addr.id}`, { customerId: bCustomer.id, city: 'Moved' }, a);
      const after = await t.get(`addresses/${addr.id}`, a);
      t.assert(after.customerId !== bCustomer.id, 'owner FK is immutable');
      // system fields are ignored on writes
      await t.call('PATCH', `orders/${o.order.id}`, { totalCents: 1, state: 'DELIVERED', customerNote: 'Ring twice' }, SUP);
      const order = await t.get(`orders/${o.order.id}`);
      t.eq([order.totalCents === 1, order.state], [false, 'PENDING_PAYMENT'], 'system fields untouched');
    },
  },
  {
    id: 'T21',
    name: 'inventory: ledger rows, no negative stock, one low-stock alert per crossing',
    run: async (t) => {
      const it = await product(t, { stock: 6, reorderPoint: 5 });
      const lowAlerts = async () => (await t.get('/notifications?limit=100', CAT)).data.filter((n: any) => String(n.title).includes(it.sku)).length;
      const before = await lowAlerts();
      await t.post(`product-variants/${it.variantId}/actions/adjust-stock`, { delta: -2, reason: 'Damaged in the warehouse' }, CAT);
      await t.post(`product-variants/${it.variantId}/actions/adjust-stock`, { delta: -1, reason: 'Count correction' }, CAT);
      t.eq((await lowAlerts()) - before, 1, 'low-stock notifications');
      await t.status(409, 'POST', `product-variants/${it.variantId}/actions/adjust-stock`, { delta: -10, reason: 'Too much' }, CAT);
      await t.status(400, 'POST', `product-variants/${it.variantId}/actions/adjust-stock`, { delta: 0, reason: 'Nothing' }, CAT);
      const ledger = (await t.get(`stock-movements?variantId=${it.variantId}&limit=50`)).data;
      t.eq(ledger.reduce((s: number, m: any) => s + m.quantity, 0), 3, 'ledger sum');
      t.eq(await stock(t, it.variantId), 3, 'stock');
    },
  },
  {
    id: 'T22',
    name: 'invariants, unique keys and lifecycle rules reject bad data with 4xx, never 500',
    run: async (t) => {
      const it = await product(t, { stock: 1, publish: false });
      // the spec declares status 400 for these invariants
      await t.status(400, 'POST', 'product-variants', { productId: it.productId, sku: t.uid('Z').toUpperCase(), name: 'Free', priceCents: 0 }, CAT);
      await t.status(400, 'POST', 'coupons', { code: t.uid('Q').replace(/-/g, ''), kind: 'PERCENT', percentOff: 95 }, CAT);
      await t.status(409, 'POST', 'product-variants', { productId: it.productId, sku: it.sku, name: 'Duplicate sku', priceCents: 100 }, CAT);
      // a product without an active variant can't be published
      const slug = t.uid('bare');
      const cat = (await t.get('categories?limit=1')).data[0];
      const brand = (await t.get('brands?limit=1')).data[0];
      const bare = await t.post('products', { name: 'Bare', slug, description: 'No variants yet', categoryId: cat.id, brandId: brand.id }, CAT);
      await t.status(409, 'POST', `products/${bare.id}/transition/publish`, {}, CAT);
    },
  },
  {
    id: 'T23',
    name: 'global invariants: stock = Σ ledger, coupon uses = live orders, refunds ≤ payments',
    run: async (t) => {
      const variants = (await t.get('product-variants?limit=500')).data;
      for (const v of variants) {
        const moves = (await t.get(`stock-movements?variantId=${v.id}&limit=500`)).data;
        const sum = moves.reduce((s: number, m: any) => s + m.quantity, 0);
        t.assert(v.stockOnHand >= 0, `${v.sku} has negative stock`);
        t.eq(sum, v.stockOnHand, `${v.sku}: ledger sum vs stock on hand`);
      }
      const coupons = (await t.get('coupons?limit=500', CAT)).data;
      for (const c of coupons) {
        let live = 0;
        for (const s of ['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'RETURNED'])
          live += (await t.get(`orders?couponId=${c.id}&state=${s}&limit=1`)).total;
        t.eq(c.usedCount, live, `${c.code}: usedCount vs live orders`);
      }
      const payments = (await t.get('payments?limit=500')).data;
      for (const p of payments) t.assert(p.refundedCents <= p.amountCents, `${p.paymentNumber} refunded more than paid`);
    },
  },
  {
    id: 'T24',
    name: 'the product gallery is public with its product: public fields only, and only while the product is live',
    run: async (t) => {
      const it = await product(t, { stock: 1, publish: false });
      await t.post('product-images', { productId: it.productId, url: 'https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb', alt: 'Side', sortOrder: 1 }, CAT);
      await t.post('product-images', { productId: it.productId, url: '/img/front.jpg', alt: 'Front', sortOrder: 0 }, CAT);
      const photos = async () => (await t.get(`shop/product-images?productId=${it.productId}&limit=10`, 'anonymous')).data.length;
      t.eq(await photos(), 0, 'a draft product shows no photos');
      await t.post(`products/${it.productId}/transition/publish`, {}, CAT);
      t.eq(await photos(), 2, 'a live product lists its photos publicly');
      const pub = await t.get(`shop/products/${it.slug}`, 'anonymous');
      t.eq(pub.images?.length, 2, 'gallery rows on the public product detail');
      for (const img of pub.images) t.eq(Object.keys(img).sort().join(','), 'alt,id,sortOrder,url', 'gallery rows carry only public fields');
    },
  },
  {
    id: 'T25',
    name: 'summary ?compare=1 adds the previous period (the KPI change pill), and only for a bounded period',
    run: async (t) => {
      const plain = await t.get('orders/summary?period=30d');
      t.assert(plain.previous === undefined, 'no previous without compare');
      const cmp = await t.get('orders/summary?period=30d&compare=1');
      t.eq(cmp.total, plain.total, 'compare leaves the current figures alone');
      t.assert(typeof cmp.previous?.total === 'number' && typeof cmp.previous?.sum?.totalCents === 'number', `previous: ${JSON.stringify(cmp.previous)}`);
      t.assert((await t.get('orders/summary?period=all&compare=1')).previous === undefined, 'no previous for all time');
    },
  },
];
