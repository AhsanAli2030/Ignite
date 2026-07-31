import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Clothing factory — the production floor.
 *
 * Spec: docs/superpowers/specs/2026-07-29-clothing-factory-design.md
 *
 * Three things in here are load-bearing and look arbitrary without the spec:
 *
 *  - `WorkOrder.completedQty` / `rejectedQty` are **denormalised**. The
 *    generator cannot aggregate over child rows, so progress can't be summed
 *    from ProductionStep at read time. Keeping both numbers on the order lets
 *    the `completedQtyLabel` seam render "312 / 500 · 62%" from the row it is
 *    handed. The hand-written report endpoint (api/src/factory-ops/) is what
 *    keeps these columns true.
 *  - `ProductionStep.stepRef` is declared **first** so the relation-label
 *    resolver picks it. Without it the resolver falls through to `notes` and
 *    QualityCheck's step column renders a paragraph of free text.
 *  - Reads are `'ADMIN|USER'`, not `'USER'`. Roles are a flat set, so
 *    `@Roles('USER')` alone would lock admins out.
 */

const SECTIONS = ['CUTTING', 'SEWING', 'FINISHING', 'PACKING'];

export const factory: ModuleDef = {
  name: 'factory',
  entities: [
    {
      model: 'Style',
      expose: 'crud',
      audit: true,
      fields: {
        styleCode: 'string!unique',
        name: 'string',
        category: { values: ['TOP', 'BOTTOM', 'DRESS', 'OUTERWEAR', 'KNITWEAR', 'ACCESSORY'] },
        season: 'string',
        description: 'text?',
        // SAM — standard allowed minutes to make one unit; the basic unit of
        // garment costing and line planning.
        standardMinutes: 'int',
        targetCostCents: 'money',
        sampleApprovedOn: 'date?',
        status: { values: ['DEVELOPMENT', 'APPROVED', 'IN_PRODUCTION', 'DISCONTINUED'] },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['styleCode', 'name', 'category', 'season', 'standardMinutes', 'targetCostCents', 'status'],
        form: [
          'styleCode',
          'name',
          'category',
          'season',
          'description',
          'standardMinutes',
          'targetCostCents',
          'sampleApprovedOn',
          'status',
        ],
      },
    },
    {
      model: 'ProductionLine',
      expose: 'crud',
      audit: true,
      fields: {
        lineCode: 'string!unique',
        name: 'string',
        section: { values: SECTIONS },
        capacityPerDay: 'int',
        operatorCount: 'int=0',
        supervisor: 'string',
        status: { values: ['ACTIVE', 'IDLE', 'MAINTENANCE', 'CLOSED'] },
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['lineCode', 'name', 'section', 'capacityPerDay', 'operatorCount', 'supervisor', 'status'],
        form: ['lineCode', 'name', 'section', 'capacityPerDay', 'operatorCount', 'supervisor', 'status'],
      },
    },
    {
      model: 'WorkOrder',
      expose: 'crud',
      audit: true,
      fields: {
        orderNumber: 'string!unique',
        style: { relation: 'Style', onDelete: 'Restrict' },
        quantity: 'int',
        completedQty: 'int=0',
        rejectedQty: 'int=0',
        priority: { values: ['LOW', 'NORMAL', 'HIGH', 'URGENT'] },
        // WorkOrder lifecycle is a WORKFLOW (factory.workflow.json's
        // workOrderFlow) — the generated `state` column replaces the old
        // authored status enum (incl. the ON_HOLD ⇄ IN_PROGRESS loop).
        // Plain string on purpose: buyers and purchase orders are a separate
        // module, and modelling them here drags commercial scope in.
        buyerName: 'string',
        plannedStart: 'date',
        dueDate: 'date',
        notes: 'text?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['orderNumber', 'style', 'quantity', 'completedQty', 'priority', 'dueDate'],
        form: [
          'orderNumber',
          'style',
          'quantity',
          'buyerName',
          'priority',
          'plannedStart',
          'dueDate',
          'notes',
        ],
      },
      seams: ['completedQtyLabel'],
    },
    {
      model: 'ProductionStep',
      expose: 'crud',
      audit: true,
      fields: {
        // Declared first so the relation-label resolver picks it — see header.
        stepRef: 'string!unique',
        workOrder: { relation: 'WorkOrder', onDelete: 'Cascade' },
        // SetNull: a line can be decommissioned while its history remains.
        line: { relation: 'ProductionLine', onDelete: 'SetNull' },
        section: { values: SECTIONS },
        sequence: 'int',
        status: { values: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED'] },
        qtyIn: 'int=0',
        qtyOut: 'int=0',
        qtyRejected: 'int=0',
        startedAt: 'datetime?',
        completedAt: 'datetime?',
        notes: 'text?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['stepRef', 'workOrder', 'section', 'sequence', 'line', 'qtyOut', 'status'],
        form: [
          'stepRef',
          'workOrder',
          'line',
          'section',
          'sequence',
          'status',
          'qtyIn',
          'qtyOut',
          'qtyRejected',
          'startedAt',
          'completedAt',
          'notes',
        ],
      },
      seams: ['statusLabel'],
    },
    {
      model: 'Operator',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        employeeCode: 'string!unique',
        line: { relation: 'ProductionLine', onDelete: 'SetNull' },
        skill: { values: ['TRAINEE', 'JUNIOR', 'SENIOR', 'SUPERVISOR'] },
        operation: 'string',
        hourlyRateCents: 'money',
        joinedOn: 'date',
        status: { values: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'] },
      },
      // ADMIN on both sides: this entity carries wage data.
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'employeeCode', 'line', 'skill', 'operation', 'status'],
        form: [
          'firstName',
          'lastName',
          'employeeCode',
          'line',
          'skill',
          'operation',
          'hourlyRateCents',
          'joinedOn',
          'status',
        ],
      },
    },
    {
      model: 'QualityCheck',
      expose: 'crud',
      audit: true,
      fields: {
        inspector: 'string',
        productionStep: { relation: 'ProductionStep', onDelete: 'Cascade' },
        defectType: { values: ['STITCHING', 'FABRIC', 'MEASUREMENT', 'STAIN', 'TRIM', 'PRINT', 'OTHER'] },
        // AQL terms — what a garment QC department already speaks.
        severity: { values: ['MINOR', 'MAJOR', 'CRITICAL'] },
        quantity: 'int',
        disposition: { values: ['PENDING', 'REWORK', 'REJECT', 'ACCEPT_AS_IS'] },
        checkedAt: 'datetime',
        notes: 'text?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['productionStep', 'defectType', 'severity', 'quantity', 'disposition', 'inspector', 'checkedAt'],
        form: [
          'productionStep',
          'defectType',
          'severity',
          'quantity',
          'disposition',
          'inspector',
          'checkedAt',
          'notes',
        ],
      },
      seams: ['severityLabel'],
    },
  ],
  nav: {
    section: 'Factory',
    items: [
      { label: 'Work Orders', to: 'work-order', roles: ['ADMIN', 'USER'] },
      { label: 'Production Steps', to: 'production-step', roles: ['ADMIN', 'USER'] },
      { label: 'Quality Checks', to: 'quality-check', roles: ['ADMIN', 'USER'] },
      { label: 'Styles', to: 'style', roles: ['ADMIN', 'USER'] },
      { label: 'Lines', to: 'production-line', roles: ['ADMIN', 'USER'] },
      { label: 'Operators', to: 'operator', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
