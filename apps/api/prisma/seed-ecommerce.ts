import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "ecommerce" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Idempotent: categories
 * upsert by slug, products by sku. Stock values deliberately span the
 * out (<=0) / low (<=5) / in stock buckets so the `stockLabel` seam badge
 * shows all three states in the list.
 */
const categories = [
  { name: 'Footwear', slug: 'footwear', isActive: true },
  { name: 'Audio', slug: 'audio', isActive: true },
];

// priceCents is integer cents; stock spans the badge buckets.
const products = [
  { sku: 'SHOE-AERO', name: 'Aero Running Shoe', priceCents: 12900, stock: 42, categorySlug: 'footwear' },
  { sku: 'SHOE-VEGA', name: 'Vega Sneaker', priceCents: 11200, stock: 4, categorySlug: 'footwear' }, // low
  { sku: 'AUD-PULSE', name: 'Pulse Earbuds', priceCents: 14900, stock: 0, categorySlug: 'audio' }, // out
  { sku: 'AUD-ECHO', name: 'Echo Headphones', priceCents: 21900, stock: 12, categorySlug: 'audio' },
  { sku: 'ACC-DRIFT', name: 'Drift Water Bottle', priceCents: 2400, stock: 5, categorySlug: 'audio' }, // low (boundary)
  { sku: 'ACC-TRAIL', name: 'Trail Cap', priceCents: 2900, stock: 0, categorySlug: 'footwear' }, // out
];

export async function seedEcommerce(prisma: PrismaClient) {
  const categoryId = new Map<string, string>();
  for (const c of categories) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, isActive: c.isActive },
      create: c,
    });
    categoryId.set(c.slug, row.id);
  }

  for (const p of products) {
    const { categorySlug, ...data } = p;
    const categoryFk = categoryId.get(categorySlug) ?? null;
    await prisma.product.upsert({
      where: { sku: p.sku },
      update: { ...data, categoryId: categoryFk },
      create: { ...data, categoryId: categoryFk },
    });
  }

  console.log(`Seeded eCommerce: ${categories.length} categories, ${products.length} products`);
}
