import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "purchasing" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * A small warehouse that is mid-week rather than freshly opened:
 *  - four suppliers, one ON_HOLD (so the relatedState rule has something to
 *    refuse — the cancelled order below was raised against it);
 *  - ten stock items across every stock status: four LOW, one OUT, the rest OK;
 *  - one purchase order in each workflow state, with matching history rows, so
 *    the dashboard queues, the stats tiles and every row action are live:
 *      DRAFT (Sam's) · SUBMITTED (Sam's, waits for ADMIN to approve) ·
 *      APPROVED (waits for a USER to book it in — doing so lifts the LOW
 *      "Industrial wipes" back to OK) · RECEIVED (already counted in stock) ·
 *      CANCELLED.
 *
 * Inserts run one at a time, never through Promise.all — parallel seeds have
 * deadlocked on MySQL. Idempotent: it clears its own tables first.
 */

type StockStatus = 'OK' | 'LOW' | 'OUT';

/** Same rule as the API's `deriveStockStatus` (seams/purchasing.seams.ts). Kept
 *  local so the seed does not import application code. */
function stockStatus(quantityOnHand: number, reorderLevel: number): StockStatus {
  if (quantityOnHand <= 0) return 'OUT';
  if (quantityOnHand <= reorderLevel) return 'LOW';
  return 'OK';
}

export async function seedPurchasing(prisma: PrismaClient) {
  // Children first: history -> lines -> orders -> items -> suppliers.
  await prisma.purchaseOrderFlowTransition.deleteMany();
  await prisma.purchaseOrderLine.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.stockItem.deleteMany();
  await prisma.supplier.deleteMany();

  // Created by the chassis seed, which runs first. Optional-chained: a project
  // may have replaced the demo accounts, and unowned rows beat a failed seed.
  const admin = await prisma.user.findUnique({ where: { email: 'admin@codecraft.dev' }, select: { id: true } });
  const sam = await prisma.user.findUnique({ where: { email: 'sam@codecraft.dev' }, select: { id: true } });
  const adminId = admin?.id ?? null;
  const samId = sam?.id ?? null;

  const DAY = 24 * 60 * 60_000;
  const at = (daysFromNow: number) => new Date(Date.now() + daysFromNow * DAY);
  /** UTC midnight N days out — `orderDate` / `expectedDate` are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  // ── Suppliers ─────────────────────────────────────────────────────────────
  const supplierRows = [
    { key: 'northwind', name: 'Northwind Packaging', contactName: 'Dana Whitfield', email: 'orders@northwind-packaging.test', phone: '+44 20 7946 0101', leadTimeDays: 5, status: 'ACTIVE' as const, notes: null },
    { key: 'atlas', name: 'Atlas Industrial Supply', contactName: 'Marco Bellini', email: 'sales@atlas-industrial.test', phone: '+44 161 496 0202', leadTimeDays: 10, status: 'ACTIVE' as const, notes: 'Free delivery over £250.' },
    { key: 'bright', name: 'BrightClean Distributors', contactName: 'Aisha Rahman', email: 'trade@brightclean.test', phone: '+44 113 496 0303', leadTimeDays: 3, status: 'ACTIVE' as const, notes: null },
    { key: 'harbor', name: 'Harbor Pallet Co.', contactName: 'Tom Okafor', email: 'yard@harborpallet.test', phone: '+44 117 496 0404', leadTimeDays: 14, status: 'ON_HOLD' as const, notes: 'On hold — invoice dispute over the March delivery.' },
  ];
  const supplier: Record<string, string> = {};
  for (const { key, ...data } of supplierRows) {
    const row = await prisma.supplier.create({
      data: { ...data, address: null, createdById: adminId, updatedById: adminId },
      select: { id: true },
    });
    supplier[key] = row.id;
  }

  // ── Stock items ───────────────────────────────────────────────────────────
  // quantityOnHand already includes the RECEIVED order below.
  const itemRows = [
    { sku: 'PK-BOX-S', name: 'Shipping box, small', unit: 'BOX' as const, location: 'A1-01', quantityOnHand: 840, reorderLevel: 150, reorderQuantity: 500, supplier: 'northwind' },
    { sku: 'PK-BOX-L', name: 'Shipping box, large', unit: 'BOX' as const, location: 'A1-02', quantityOnHand: 60, reorderLevel: 100, reorderQuantity: 300, supplier: 'northwind' },
    { sku: 'PK-TAPE', name: 'Packing tape 48mm', unit: 'EACH' as const, location: 'A2-04', quantityOnHand: 24, reorderLevel: 40, reorderQuantity: 120, supplier: 'northwind' },
    { sku: 'PK-WRAP', name: 'Stretch wrap roll', unit: 'EACH' as const, location: 'A2-05', quantityOnHand: 0, reorderLevel: 10, reorderQuantity: 30, supplier: 'northwind' },
    { sku: 'PK-LABEL', name: 'Thermal labels 4x6 (roll)', unit: 'EACH' as const, location: 'A3-01', quantityOnHand: 85, reorderLevel: 25, reorderQuantity: 60, supplier: 'northwind' },
    { sku: 'SF-GLOVE', name: 'Work gloves (pair)', unit: 'EACH' as const, location: 'B1-01', quantityOnHand: 48, reorderLevel: 20, reorderQuantity: 50, supplier: 'atlas' },
    { sku: 'SF-VEST', name: 'Hi-vis vest', unit: 'EACH' as const, location: 'B1-02', quantityOnHand: 6, reorderLevel: 10, reorderQuantity: 20, supplier: 'atlas' },
    { sku: 'MH-PALLET', name: 'Wooden pallet 1200×800', unit: 'PALLET' as const, location: 'Yard', quantityOnHand: 35, reorderLevel: 20, reorderQuantity: 40, supplier: 'harbor' },
    { sku: 'CL-DEGR', name: 'Floor degreaser 5L', unit: 'CASE' as const, location: 'C1-03', quantityOnHand: 12, reorderLevel: 8, reorderQuantity: 10, supplier: 'bright' },
    { sku: 'CL-WIPE', name: 'Industrial wipes', unit: 'BOX' as const, location: 'C1-04', quantityOnHand: 3, reorderLevel: 6, reorderQuantity: 12, supplier: 'bright' },
  ];
  const item: Record<string, string> = {};
  for (const { supplier: supplierKey, ...data } of itemRows) {
    const row = await prisma.stockItem.create({
      data: {
        ...data,
        preferredSupplierId: supplier[supplierKey]!,
        stockStatus: stockStatus(data.quantityOnHand, data.reorderLevel),
        createdById: adminId,
        updatedById: adminId,
      },
      select: { id: true },
    });
    item[data.sku] = row.id;
  }

  // ── Purchase orders ───────────────────────────────────────────────────────
  type Line = { sku: string; quantity: number; unitCostCents: number };
  type State = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'RECEIVED' | 'CANCELLED';
  type Step = { action: string; from: State; to: State; daysAgo: number; by: string | null; note?: string };

  const orders: {
    poNumber: string;
    supplier: string;
    state: State;
    orderDaysAgo: number;
    expectedInDays: number | null;
    notes: string | null;
    owner: string | null;
    lines: Line[];
    history: Step[];
  }[] = [
    {
      poNumber: 'PO-1001',
      supplier: 'northwind',
      state: 'DRAFT',
      orderDaysAgo: 0,
      expectedInDays: null,
      notes: 'Top-up for the large boxes and tape — both under their reorder level.',
      owner: samId,
      lines: [
        { sku: 'PK-BOX-L', quantity: 300, unitCostCents: 85 },
        { sku: 'PK-TAPE', quantity: 120, unitCostCents: 210 },
      ],
      history: [],
    },
    {
      poNumber: 'PO-1002',
      supplier: 'atlas',
      state: 'SUBMITTED',
      orderDaysAgo: 1,
      expectedInDays: null,
      notes: null,
      owner: samId,
      lines: [
        { sku: 'SF-VEST', quantity: 20, unitCostCents: 650 },
        { sku: 'SF-GLOVE', quantity: 50, unitCostCents: 320 },
      ],
      history: [{ action: 'submit', from: 'DRAFT', to: 'SUBMITTED', daysAgo: 1, by: samId }],
    },
    {
      poNumber: 'PO-1003',
      supplier: 'bright',
      state: 'APPROVED',
      orderDaysAgo: 3,
      expectedInDays: 1,
      notes: 'Deliver to the side door, not the loading bay.',
      owner: adminId,
      lines: [{ sku: 'CL-WIPE', quantity: 12, unitCostCents: 1450 }],
      history: [
        { action: 'submit', from: 'DRAFT', to: 'SUBMITTED', daysAgo: 3, by: adminId },
        { action: 'approve', from: 'SUBMITTED', to: 'APPROVED', daysAgo: 2, by: adminId },
      ],
    },
    {
      poNumber: 'PO-1004',
      supplier: 'northwind',
      state: 'RECEIVED',
      orderDaysAgo: 14,
      expectedInDays: -9,
      notes: null,
      owner: samId,
      lines: [
        { sku: 'PK-BOX-S', quantity: 500, unitCostCents: 60 },
        { sku: 'PK-LABEL', quantity: 60, unitCostCents: 1800 },
      ],
      history: [
        { action: 'submit', from: 'DRAFT', to: 'SUBMITTED', daysAgo: 14, by: samId },
        { action: 'approve', from: 'SUBMITTED', to: 'APPROVED', daysAgo: 13, by: adminId },
        { action: 'receive', from: 'APPROVED', to: 'RECEIVED', daysAgo: 9, by: samId },
      ],
    },
    {
      poNumber: 'PO-1005',
      supplier: 'harbor',
      state: 'CANCELLED',
      orderDaysAgo: 6,
      expectedInDays: null,
      notes: null,
      owner: adminId,
      lines: [{ sku: 'MH-PALLET', quantity: 40, unitCostCents: 1200 }],
      history: [
        { action: 'submit', from: 'DRAFT', to: 'SUBMITTED', daysAgo: 6, by: adminId },
        {
          action: 'cancel',
          from: 'SUBMITTED',
          to: 'CANCELLED',
          daysAgo: 5,
          by: adminId,
          note: 'Supplier put on hold — re-raise once the invoice dispute is settled.',
        },
      ],
    },
  ];

  let historyRows = 0;
  for (const order of orders) {
    const lines = order.lines.map((l) => ({
      stockItemId: item[l.sku]!,
      quantity: l.quantity,
      unitCostCents: l.unitCostCents,
      lineTotalCents: l.quantity * l.unitCostCents,
    }));
    // The workflow's stamps, as the transitions would have left them.
    const stampOf = (action: string) => {
      const step = order.history.find((h) => h.action === action);
      return step ? at(-step.daysAgo) : null;
    };

    const created = await prisma.purchaseOrder.create({
      data: {
        poNumber: order.poNumber,
        supplierId: supplier[order.supplier]!,
        orderDate: day(-order.orderDaysAgo),
        expectedDate: order.expectedInDays === null ? null : day(order.expectedInDays),
        notes: order.notes,
        totalCents: lines.reduce((sum, l) => sum + l.lineTotalCents, 0),
        submittedAt: stampOf('submit'),
        approvedAt: stampOf('approve'),
        receivedAt: stampOf('receive'),
        state: order.state,
        createdById: order.owner,
        updatedById: order.owner,
        lines: { create: lines },
      },
      select: { id: true },
    });

    for (const step of order.history) {
      await prisma.purchaseOrderFlowTransition.create({
        data: {
          purchaseOrderId: created.id,
          from: step.from,
          to: step.to,
          action: step.action,
          // A plain string column (no FK), so the seed marker is legitimate.
          actorId: step.by ?? 'seed',
          note: step.note ?? null,
          createdAt: at(-step.daysAgo),
        },
      });
      historyRows++;
    }
  }

  console.log(
    `Seeded purchasing: ${supplierRows.length} suppliers, ${itemRows.length} stock items, ` +
      `${orders.length} purchase orders, ${historyRows} transition history rows`,
  );
}
