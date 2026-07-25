/**
 * eCommerce demo data — catalog, customers, and orders (with items + payments).
 * Idempotent: categories upsert by slug, products by sku, customers by email,
 * orders by number (items/payment are rebuilt each run). Two customers are
 * linked to the seeded auth Users to exercise the Customer↔User relation.
 */
import { PrismaClient, OrderStatus, PaymentStatus, Role } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

const categories = [
  { name: "Footwear", slug: "footwear" },
  { name: "Bags", slug: "bags" },
  { name: "Apparel", slug: "apparel" },
  { name: "Audio", slug: "audio" },
  { name: "Accessories", slug: "accessories" },
];

// priceCents drives the storefront; stock drives the "In stock / Low / Out" badge.
const products = [
  { sku: "SHOE-AERO", name: "Aero Running Shoe", category: "footwear", priceCents: 12900, stock: 42 },
  { sku: "SHOE-VEGA", name: "Vega Sneaker", category: "footwear", priceCents: 11200, stock: 18 },
  { sku: "BAG-TERRA", name: "Terra Backpack", category: "bags", priceCents: 8900, stock: 27 },
  { sku: "BAG-CARGO", name: "Cargo Duffel", category: "bags", priceCents: 10900, stock: 4 },
  { sku: "APP-NIMBUS", name: "Nimbus Hoodie", category: "apparel", priceCents: 6400, stock: 5 },
  { sku: "APP-SUMMIT", name: "Summit Jacket", category: "apparel", priceCents: 19800, stock: 3 },
  { sku: "APP-MERID", name: "Meridian Tee", category: "apparel", priceCents: 3200, stock: 64 },
  { sku: "AUD-PULSE", name: "Pulse Earbuds", category: "audio", priceCents: 14900, stock: 31 },
  { sku: "AUD-ECHO", name: "Echo Headphones", category: "audio", priceCents: 21900, stock: 12 },
  { sku: "ACC-DRIFT", name: "Drift Water Bottle", category: "accessories", priceCents: 2400, stock: 0 },
  { sku: "ACC-TRAIL", name: "Trail Cap", category: "accessories", priceCents: 2900, stock: 48 },
  { sku: "ACC-FLUX", name: "Flux Sunglasses", category: "accessories", priceCents: 7900, stock: 0 },
];

// Each customer is backed by an auth User (identity lives there); phone is the
// only storefront-specific field. admin/sam already exist from the main seed.
const customers = [
  { email: "admin@codecraft.dev", firstName: "Alex", lastName: "Morgan", phone: "+1 415 555 0110" },
  { email: "sam@codecraft.dev", firstName: "Sam", lastName: "Rivera", phone: "+1 415 555 0111" },
  { email: "sophia.reyes@example.com", firstName: "Sophia", lastName: "Reyes", phone: "+1 212 555 0134" },
  { email: "marcus.lee@example.com", firstName: "Marcus", lastName: "Lee", phone: "+1 312 555 0175" },
  { email: "priya.nair@example.com", firstName: "Priya", lastName: "Nair", phone: "+1 646 555 0192" },
  { email: "diego.alvarez@example.com", firstName: "Diego", lastName: "Alvarez", phone: "+1 305 555 0148" },
  { email: "hannah.kim@example.com", firstName: "Hannah", lastName: "Kim", phone: "+1 206 555 0163" },
  { email: "owen.wright@example.com", firstName: "Owen", lastName: "Wright", phone: "+1 503 555 0129" },
  { email: "isla.fernandez@example.com", firstName: "Isla", lastName: "Fernandez", phone: "+1 617 555 0157" },
  { email: "ethan.brooks@example.com", firstName: "Ethan", lastName: "Brooks", phone: "+1 720 555 0184" },
  { email: "chloe.watson@example.com", firstName: "Chloe", lastName: "Watson", phone: null },
  { email: "nathan.price@example.com", firstName: "Nathan", lastName: "Price", phone: "+1 404 555 0198" },
];

// Each order: which customer, its lines (sku + qty), status, and how many days ago.
const orders = [
  { number: "10428", customer: "sophia.reyes@example.com", status: OrderStatus.DELIVERED, placedDaysAgo: 2, lines: [{ sku: "SHOE-AERO", qty: 1 }, { sku: "ACC-TRAIL", qty: 1 }] },
  { number: "10427", customer: "marcus.lee@example.com", status: OrderStatus.SHIPPED, placedDaysAgo: 2, lines: [{ sku: "APP-MERID", qty: 1 }] },
  { number: "10426", customer: "priya.nair@example.com", status: OrderStatus.PENDING, placedDaysAgo: 3, lines: [{ sku: "AUD-PULSE", qty: 1 }, { sku: "ACC-DRIFT", qty: 2 }, { sku: "APP-MERID", qty: 2 }] },
  { number: "10425", customer: "diego.alvarez@example.com", status: OrderStatus.CANCELLED, placedDaysAgo: 3, lines: [{ sku: "ACC-FLUX", qty: 1 }] },
  { number: "10424", customer: "hannah.kim@example.com", status: OrderStatus.DELIVERED, placedDaysAgo: 4, lines: [{ sku: "BAG-TERRA", qty: 1 }, { sku: "APP-NIMBUS", qty: 1 }] },
  { number: "10423", customer: "owen.wright@example.com", status: OrderStatus.SHIPPED, placedDaysAgo: 4, lines: [{ sku: "AUD-ECHO", qty: 1 }] },
  { number: "10422", customer: "isla.fernandez@example.com", status: OrderStatus.PAID, placedDaysAgo: 5, lines: [{ sku: "ACC-TRAIL", qty: 1 }] },
  { number: "10421", customer: "ethan.brooks@example.com", status: OrderStatus.DELIVERED, placedDaysAgo: 5, lines: [{ sku: "APP-SUMMIT", qty: 1 }, { sku: "SHOE-VEGA", qty: 1 }] },
  { number: "10420", customer: "chloe.watson@example.com", status: OrderStatus.CANCELLED, placedDaysAgo: 6, lines: [{ sku: "BAG-CARGO", qty: 1 }] },
  { number: "10419", customer: "nathan.price@example.com", status: OrderStatus.SHIPPED, placedDaysAgo: 6, lines: [{ sku: "AUD-PULSE", qty: 1 }, { sku: "ACC-DRIFT", qty: 1 }] },
  { number: "10418", customer: "sam@codecraft.dev", status: OrderStatus.PAID, placedDaysAgo: 7, lines: [{ sku: "SHOE-AERO", qty: 1 }, { sku: "AUD-ECHO", qty: 1 }] },
  { number: "10417", customer: "sophia.reyes@example.com", status: OrderStatus.DELIVERED, placedDaysAgo: 9, lines: [{ sku: "ACC-TRAIL", qty: 2 }, { sku: "APP-MERID", qty: 1 }] },
];

export async function seedEcommerce(prisma: PrismaClient) {
  // Categories → slug → id
  const categoryId = new Map<string, string>();
  for (const c of categories) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name },
      create: c,
    });
    categoryId.set(c.slug, row.id);
  }

  // Products → sku → { id, name, priceCents }
  const productBySku = new Map<string, { id: string; name: string; priceCents: number }>();
  for (const p of products) {
    const row = await prisma.product.upsert({
      where: { sku: p.sku },
      update: { name: p.name, priceCents: p.priceCents, stock: p.stock, categoryId: categoryId.get(p.category) },
      create: {
        sku: p.sku,
        name: p.name,
        priceCents: p.priceCents,
        stock: p.stock,
        categoryId: categoryId.get(p.category),
      },
    });
    productBySku.set(p.sku, { id: row.id, name: row.name, priceCents: row.priceCents });
  }

  // Every customer is the storefront profile of an auth User. Upsert the User
  // (identity) then the Customer (userId + phone). Storefront accounts share a
  // default password; admin/sam already exist from the main seed and keep theirs.
  const STOREFRONT_PW = bcrypt.hashSync("shop1234", 10);
  const customerByEmail = new Map<string, string>();
  for (const c of customers) {
    const user = await prisma.user.upsert({
      where: { email: c.email },
      update: { firstName: c.firstName, lastName: c.lastName },
      create: { email: c.email, passwordHash: STOREFRONT_PW, firstName: c.firstName, lastName: c.lastName, role: Role.USER },
    });
    const customer = await prisma.customer.upsert({
      where: { userId: user.id },
      update: { phone: c.phone ?? null },
      create: { userId: user.id, phone: c.phone ?? null },
    });
    customerByEmail.set(c.email, customer.id);
  }

  // Orders (+ items + payment). Rebuild items each run so totals stay correct.
  for (const o of orders) {
    const custId = customerByEmail.get(o.customer)!;
    const items = o.lines.map((l) => {
      const prod = productBySku.get(l.sku)!;
      return { productId: prod.id, productName: prod.name, sku: l.sku, quantity: l.qty, unitPriceCents: prod.priceCents };
    });
    const totalCents = items.reduce((sum, i) => sum + i.unitPriceCents * i.quantity, 0);
    const placedAt = daysAgo(o.placedDaysAgo);

    const order = await prisma.order.upsert({
      where: { number: o.number },
      update: { customerId: custId, status: o.status, totalCents, placedAt },
      create: { number: o.number, customerId: custId, status: o.status, totalCents, placedAt },
    });

    await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
    await prisma.orderItem.createMany({ data: items.map((i) => ({ ...i, orderId: order.id })) });

    // A payment exists once the order is paid or further along (not pending/cancelled).
    const paidStatuses: OrderStatus[] = [OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED];
    const paid = paidStatuses.includes(o.status);
    if (paid) {
      await prisma.payment.upsert({
        where: { orderId: order.id },
        update: { amountCents: totalCents, status: PaymentStatus.SUCCEEDED, method: "card", paidAt: placedAt },
        create: { orderId: order.id, amountCents: totalCents, status: PaymentStatus.SUCCEEDED, method: "card", paidAt: placedAt },
      });
    } else {
      await prisma.payment.deleteMany({ where: { orderId: order.id } });
    }
  }

  console.log(
    `Seeded eCommerce: ${categories.length} categories, ${products.length} products, ${customers.length} customers, ${orders.length} orders`,
  );
}
