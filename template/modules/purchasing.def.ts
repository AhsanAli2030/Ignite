import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Purchasing — buying stock for a small warehouse.
 *
 *   Supplier ─┬─< StockItem            (each item's usual supplier)
 *             └─< PurchaseOrder ─< PurchaseOrderLine >─ StockItem
 *
 * A purchase order moves DRAFT → SUBMITTED → APPROVED → RECEIVED (plus a
 * send-back and a cancel) — that machine lives in purchasing.workflow.json's
 * `purchaseOrderFlow`. Receiving is the one transition with a side effect on
 * another table: `effectReceive` adds every line's quantity to its stock item.
 *
 * Roles are the chassis pair. USER is warehouse staff (raises drafts, submits
 * them, books deliveries in); ADMIN is the manager (approves, sends back,
 * cancels, and owns the supplier and item master data).
 *
 * Design notes — what the def format pushed us into:
 *  - `StockItem.preferredSupplier` is REQUIRED (Restrict), although "no usual
 *    supplier yet" is a real case: an optional (SetNull) link left empty in the
 *    generated form posts `''` and the save 500s (edge-case report F-06).
 *  - `PurchaseOrder.expectedDate` is optional but deliberately NOT in
 *    `ui.form`, for the same reason (an empty optional date also 500s). It is
 *    collected by the `approve` transition's dialog instead (`requireFields`).
 *  - "Low on stock" compares two columns (quantityOnHand vs reorderLevel),
 *    which no rule key or label band can express. It is therefore a server-
 *    computed enum (`stockStatus`), so the dashboard can COUNT low items
 *    (kpi/chart blocks only tally enums), plus an English label seam on
 *    `quantityOnHand` for the in-row highlight. The label needs BOTH the
 *    English `labels` entry (for `modctl fill`) and the `seams` entry below —
 *    only the latter gives the column a call site.
 *  - "Only a DRAFT order can be edited" has no declarative home (rules gate
 *    transitions, not updates); `computePurchaseOrderTotalCents` enforces it,
 *    since a compute seam is the one hook that runs on every update.
 *  - PO numbers are allocated by a compute seam (PO-1001, PO-1002, …).
 */
export const purchasing: ModuleDef = {
  name: 'purchasing',
  entities: [
    {
      model: 'Supplier',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        contactName: 'string?',
        email: 'string?',
        phone: 'string?',
        address: 'text?',
        // Typical days from order to delivery — shown next to the supplier so
        // whoever approves an order can sanity-check its expected date.
        leadTimeDays: 'int=7',
        // ON_HOLD blocks new orders (see the workflow's relatedState rules).
        status: { values: ['ACTIVE', 'ON_HOLD', 'INACTIVE'], default: 'ACTIVE' },
        notes: 'text?',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'contactName', 'email', 'phone', 'leadTimeDays', 'status'],
        form: ['name', 'contactName', 'email', 'phone', 'address', 'leadTimeDays', 'status', 'notes'],
      },
    },
    {
      model: 'StockItem',
      expose: 'crud',
      audit: true,
      fields: {
        sku: 'string!unique',
        name: 'string',
        unit: { values: ['EACH', 'BOX', 'CASE', 'PALLET', 'KG', 'LITRE'], default: 'EACH' },
        location: 'string?',
        quantityOnHand: 'int=0',
        // At or below this, the item is LOW and should be reordered.
        reorderLevel: 'int=0',
        // How many to buy when it is — the default quantity for a new line.
        reorderQuantity: 'int=0',
        preferredSupplier: { relation: 'Supplier', onDelete: 'Restrict' },
        // Server-filled from quantityOnHand vs reorderLevel on every write, and
        // re-derived by effectReceive when a delivery is booked in.
        stockStatus: { values: ['OK', 'LOW', 'OUT'], default: 'OK' },
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['sku', 'name', 'quantityOnHand', 'reorderLevel', 'stockStatus', 'unit', 'location', 'preferredSupplier'],
        form: [
          'sku',
          'name',
          'unit',
          'location',
          'quantityOnHand',
          'reorderLevel',
          'reorderQuantity',
          'preferredSupplier',
        ],
      },
      computed: ['stockStatus'],
      // `<field>Label` is the seam shape the columns emitter wires — the
      // English rule in purchasing.workflow.json's `labels` says what it does.
      seams: ['quantityOnHandLabel'],
    },
    {
      model: 'PurchaseOrder',
      expose: 'crud',
      audit: true,
      fields: {
        poNumber: 'string!unique',
        supplier: { relation: 'Supplier', onDelete: 'Restrict' },
        orderDate: 'date',
        expectedDate: 'date?',
        notes: 'text?',
        totalCents: 'money',
        // Stamped by the workflow (submit / approve / receive).
        submittedAt: 'datetime?',
        approvedAt: 'datetime?',
        receivedAt: 'datetime?',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN|USER',
        update: 'ADMIN|USER',
        delete: 'ADMIN',
      },
      ui: {
        list: ['poNumber', 'supplier', 'orderDate', 'expectedDate', 'totalCents'],
        form: ['supplier', 'orderDate', 'notes'],
      },
      // Written WITH its lines in one transaction; `rowTotal` is display-only.
      children: [{ entity: 'PurchaseOrderLine', as: 'lines', rowTotal: ['quantity', 'unitCostCents'] }],
      // Never trusted from the client: the PO number is allocated on create
      // (PO-1001, PO-1002, …) and kept on update; the total is summed from the
      // resolved lines.
      computed: ['poNumber', 'totalCents'],
    },
    {
      model: 'PurchaseOrderLine',
      expose: 'crud',
      fields: {
        purchaseOrder: { relation: 'PurchaseOrder', onDelete: 'Cascade' },
        stockItem: { relation: 'StockItem', onDelete: 'Restrict' },
        quantity: 'int=1',
        // The price agreed with the supplier for this order — typed by the
        // buyer, unlike a shop's price which is read from the catalog.
        unitCostCents: 'money',
        lineTotalCents: 'money',
      },
      // Reads only: lines are written through their PurchaseOrder.
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER' },
      ui: {
        list: ['purchaseOrder', 'stockItem', 'quantity', 'unitCostCents', 'lineTotalCents'],
        form: ['purchaseOrder', 'stockItem', 'quantity', 'unitCostCents'],
      },
      computed: ['lineTotalCents'],
    },
  ],
  nav: {
    section: 'Purchasing',
    items: [
      { label: 'Purchase Orders', to: 'purchase-order', roles: ['ADMIN', 'USER'] },
      { label: 'Stock Items', to: 'stock-item', roles: ['ADMIN', 'USER'] },
      { label: 'Suppliers', to: 'supplier', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
