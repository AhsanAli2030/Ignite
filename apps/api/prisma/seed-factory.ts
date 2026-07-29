import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "factory" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
/**
 * A consistent factory floor. The numbers reconcile on purpose:
 *   - a work order's `completedQty` equals the `qtyOut` of its **last** step
 *     (units are finished when they leave packing — summing every step would
 *     count the same garment four times)
 *   - its `rejectedQty` is the **sum** of every step's `qtyRejected`
 *     (a unit can only be rejected once)
 *   - each step's `qtyIn` equals the previous step's `qtyOut`
 * The report endpoint in `api/src/factory-ops/` enforces the same arithmetic.
 */
export async function seedFactory(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.qualityCheck.deleteMany();
  await prisma.productionStep.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.operator.deleteMany();
  await prisma.productionLine.deleteMany();
  await prisma.style.deleteMany();

  const [tee, polo, chino, parka] = await Promise.all([
    prisma.style.create({
      data: {
        styleCode: 'SS26-TSH-014',
        name: 'Heavyweight Crew Tee',
        category: 'TOP',
        season: 'SS26',
        description: '240gsm combed cotton, twin-needle hems, ribbed collar.',
        standardMinutes: 9,
        targetCostCents: 420,
        sampleApprovedOn: new Date('2026-01-22'),
        status: 'IN_PRODUCTION',
      },
    }),
    prisma.style.create({
      data: {
        styleCode: 'SS26-POL-003',
        name: 'Piqué Polo',
        category: 'TOP',
        season: 'SS26',
        description: 'Three-button placket, side vents, tipped collar.',
        standardMinutes: 17,
        targetCostCents: 780,
        sampleApprovedOn: new Date('2026-02-05'),
        status: 'IN_PRODUCTION',
      },
    }),
    prisma.style.create({
      data: {
        styleCode: 'AW26-CHN-021',
        name: 'Slim Stretch Chino',
        category: 'BOTTOM',
        season: 'AW26',
        description: 'Cotton-elastane twill, YKK hardware, curved waistband.',
        standardMinutes: 34,
        targetCostCents: 1450,
        sampleApprovedOn: new Date('2026-06-18'),
        status: 'APPROVED',
      },
    }),
    prisma.style.create({
      data: {
        styleCode: 'AW26-OUT-009',
        name: 'Quilted Field Parka',
        category: 'OUTERWEAR',
        season: 'AW26',
        description: 'Recycled wadding, storm flap, four patch pockets. Sample in review.',
        standardMinutes: 78,
        targetCostCents: 4900,
        status: 'DEVELOPMENT',
      },
    }),
  ]);

  const [cutting, sewA, sewB, finishing, packing] = await Promise.all([
    prisma.productionLine.create({
      data: {
        lineCode: 'CUT-01',
        name: 'Cutting Room',
        section: 'CUTTING',
        capacityPerDay: 3000,
        operatorCount: 6,
        supervisor: 'Farida Haque',
        status: 'ACTIVE',
      },
    }),
    prisma.productionLine.create({
      data: {
        lineCode: 'SEW-A',
        name: 'Sewing Line A',
        section: 'SEWING',
        capacityPerDay: 900,
        operatorCount: 24,
        supervisor: 'Rina Das',
        status: 'ACTIVE',
      },
    }),
    prisma.productionLine.create({
      data: {
        lineCode: 'SEW-B',
        name: 'Sewing Line B',
        section: 'SEWING',
        capacityPerDay: 650,
        operatorCount: 18,
        supervisor: 'Mohammed Alam',
        status: 'MAINTENANCE',
      },
    }),
    prisma.productionLine.create({
      data: {
        lineCode: 'FIN-01',
        name: 'Finishing & Pressing',
        section: 'FINISHING',
        capacityPerDay: 1400,
        operatorCount: 9,
        supervisor: 'Grace Otieno',
        status: 'ACTIVE',
      },
    }),
    prisma.productionLine.create({
      data: {
        lineCode: 'PAK-01',
        name: 'Packing Bay',
        section: 'PACKING',
        capacityPerDay: 2000,
        operatorCount: 7,
        supervisor: 'Tomas Vidal',
        status: 'ACTIVE',
      },
    }),
  ]);

  await Promise.all([
    prisma.operator.create({
      data: {
        firstName: 'Rina',
        lastName: 'Das',
        employeeCode: 'EMP-1042',
        lineId: sewA.id,
        skill: 'SUPERVISOR',
        operation: 'Line supervision',
        hourlyRateCents: 640,
        joinedOn: new Date('2019-04-02'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Anwar',
        lastName: 'Hossain',
        employeeCode: 'EMP-1188',
        lineId: sewA.id,
        skill: 'SENIOR',
        operation: 'Overlock — shoulder join',
        hourlyRateCents: 410,
        joinedOn: new Date('2021-08-16'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Shanti',
        lastName: 'Roy',
        employeeCode: 'EMP-1203',
        lineId: sewA.id,
        skill: 'SENIOR',
        operation: 'Flatlock — hem',
        hourlyRateCents: 400,
        joinedOn: new Date('2021-11-30'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Jyoti',
        lastName: 'Barua',
        employeeCode: 'EMP-1355',
        lineId: sewA.id,
        skill: 'JUNIOR',
        operation: 'Collar attach',
        hourlyRateCents: 330,
        joinedOn: new Date('2024-02-19'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Mohammed',
        lastName: 'Alam',
        employeeCode: 'EMP-0977',
        lineId: sewB.id,
        skill: 'SUPERVISOR',
        operation: 'Line supervision',
        hourlyRateCents: 640,
        joinedOn: new Date('2018-01-09'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Priya',
        lastName: 'Nandi',
        employeeCode: 'EMP-1421',
        lineId: sewB.id,
        skill: 'TRAINEE',
        operation: 'Buttonhole',
        hourlyRateCents: 260,
        joinedOn: new Date('2026-05-11'),
        status: 'ON_LEAVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Farida',
        lastName: 'Haque',
        employeeCode: 'EMP-0812',
        lineId: cutting.id,
        skill: 'SUPERVISOR',
        operation: 'Marker & spreading',
        hourlyRateCents: 610,
        joinedOn: new Date('2017-06-23'),
        status: 'ACTIVE',
      },
    }),
    prisma.operator.create({
      data: {
        firstName: 'Grace',
        lastName: 'Otieno',
        employeeCode: 'EMP-1109',
        lineId: finishing.id,
        skill: 'SENIOR',
        operation: 'Pressing & inspection',
        hourlyRateCents: 430,
        joinedOn: new Date('2020-10-05'),
        status: 'ACTIVE',
      },
    }),
  ]);

  // WO-4101 — finished and shipped clean.
  const wo4101 = await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4101',
      styleId: tee.id,
      quantity: 1200,
      completedQty: 1188,
      rejectedQty: 12,
      priority: 'NORMAL',
      status: 'COMPLETED',
      buyerName: 'Northwind Apparel',
      plannedStart: new Date('2026-05-04'),
      dueDate: new Date('2026-06-12'),
    },
  });

  // WO-4118 — mid-flight, sewing in progress.
  const wo4118 = await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4118',
      styleId: polo.id,
      quantity: 800,
      completedQty: 0,
      rejectedQty: 9,
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      buyerName: 'Marlow & Finch',
      plannedStart: new Date('2026-07-13'),
      dueDate: new Date('2026-08-21'),
    },
  });

  // WO-4126 — overdue with units outstanding: the alarm case for the
  // completedQtyLabel seam (destructive tone).
  const wo4126 = await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4126',
      styleId: tee.id,
      quantity: 2000,
      completedQty: 640,
      rejectedQty: 31,
      priority: 'URGENT',
      status: 'IN_PROGRESS',
      buyerName: 'Northwind Apparel',
      plannedStart: new Date('2026-06-08'),
      dueDate: new Date('2026-07-20'),
      notes: 'Behind schedule — fabric arrived 11 days late. Buyer notified.',
    },
  });

  // WO-4131 — blocked on a trim shortage.
  const wo4131 = await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4131',
      styleId: chino.id,
      quantity: 600,
      completedQty: 0,
      rejectedQty: 0,
      priority: 'NORMAL',
      status: 'ON_HOLD',
      buyerName: 'Cedar & Co',
      plannedStart: new Date('2026-07-27'),
      dueDate: new Date('2026-09-15'),
      notes: 'On hold — YKK hardware short-shipped. Chasing supplier.',
    },
  });

  // WO-4140 — planned, not yet released to the floor (no steps).
  await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4140',
      styleId: polo.id,
      quantity: 1500,
      completedQty: 0,
      rejectedQty: 0,
      priority: 'LOW',
      status: 'PLANNED',
      buyerName: 'Marlow & Finch',
      plannedStart: new Date('2026-08-10'),
      dueDate: new Date('2026-09-30'),
    },
  });

  // WO-4088 — cancelled after cutting; fabric written off.
  const wo4088 = await prisma.workOrder.create({
    data: {
      orderNumber: 'WO-4088',
      styleId: parka.id,
      quantity: 300,
      completedQty: 0,
      rejectedQty: 0,
      priority: 'LOW',
      status: 'CANCELLED',
      buyerName: 'Cedar & Co',
      plannedStart: new Date('2026-04-01'),
      dueDate: new Date('2026-05-20'),
      notes: 'Cancelled by buyer after sample review. Cut panels written off.',
    },
  });

  const step = (
    stepRef: string,
    workOrderId: string,
    lineId: string | null,
    section: 'CUTTING' | 'SEWING' | 'FINISHING' | 'PACKING',
    sequence: number,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED',
    qtyIn: number,
    qtyOut: number,
    qtyRejected: number,
    startedAt?: Date,
    completedAt?: Date,
    notes?: string,
  ) => ({
    stepRef,
    workOrderId,
    lineId,
    section,
    sequence,
    status,
    qtyIn,
    qtyOut,
    qtyRejected,
    startedAt,
    completedAt,
    notes,
  });

  const steps = [
    // WO-4101 — complete. 1200 in, 1188 out, 12 rejected across the route.
    step('WO-4101-10-CUT', wo4101.id, cutting.id, 'CUTTING', 10, 'COMPLETED', 1200, 1198, 2,
      new Date('2026-05-04T06:00:00Z'), new Date('2026-05-05T14:30:00Z')),
    step('WO-4101-20-SEW', wo4101.id, sewA.id, 'SEWING', 20, 'COMPLETED', 1198, 1191, 7,
      new Date('2026-05-06T06:00:00Z'), new Date('2026-05-19T16:00:00Z')),
    step('WO-4101-30-FIN', wo4101.id, finishing.id, 'FINISHING', 30, 'COMPLETED', 1191, 1188, 3,
      new Date('2026-05-20T06:00:00Z'), new Date('2026-05-26T12:00:00Z')),
    step('WO-4101-40-PAK', wo4101.id, packing.id, 'PACKING', 40, 'COMPLETED', 1188, 1188, 0,
      new Date('2026-05-27T06:00:00Z'), new Date('2026-05-29T10:00:00Z')),

    // WO-4118 — cut done, sewing running, finishing/packing not started.
    step('WO-4118-10-CUT', wo4118.id, cutting.id, 'CUTTING', 10, 'COMPLETED', 800, 797, 3,
      new Date('2026-07-13T06:00:00Z'), new Date('2026-07-14T15:00:00Z')),
    step('WO-4118-20-SEW', wo4118.id, sewA.id, 'SEWING', 20, 'IN_PROGRESS', 797, 512, 6,
      new Date('2026-07-15T06:00:00Z'), undefined, 'Running at 82% efficiency against SAM.'),
    step('WO-4118-30-FIN', wo4118.id, finishing.id, 'FINISHING', 30, 'PENDING', 0, 0, 0),
    step('WO-4118-40-PAK', wo4118.id, packing.id, 'PACKING', 40, 'PENDING', 0, 0, 0),

    // WO-4126 — overdue. Packing has released 640, matching completedQty.
    step('WO-4126-10-CUT', wo4126.id, cutting.id, 'CUTTING', 10, 'COMPLETED', 2000, 1988, 12,
      new Date('2026-06-19T06:00:00Z'), new Date('2026-06-22T13:00:00Z')),
    step('WO-4126-20-SEW', wo4126.id, sewA.id, 'SEWING', 20, 'IN_PROGRESS', 1988, 1102, 14,
      new Date('2026-06-23T06:00:00Z'), undefined, 'Split across A and B; B down for maintenance.'),
    step('WO-4126-30-FIN', wo4126.id, finishing.id, 'FINISHING', 30, 'IN_PROGRESS', 1102, 693, 5,
      new Date('2026-07-06T06:00:00Z')),
    step('WO-4126-40-PAK', wo4126.id, packing.id, 'PACKING', 40, 'IN_PROGRESS', 693, 640, 0,
      new Date('2026-07-10T06:00:00Z')),

    // WO-4131 — cut complete, sewing blocked on trims.
    step('WO-4131-10-CUT', wo4131.id, cutting.id, 'CUTTING', 10, 'COMPLETED', 600, 600, 0,
      new Date('2026-07-27T06:00:00Z'), new Date('2026-07-28T11:00:00Z')),
    step('WO-4131-20-SEW', wo4131.id, sewB.id, 'SEWING', 20, 'BLOCKED', 600, 0, 0,
      undefined, undefined, 'Blocked — no hardware. Panels bundled and stored.'),

    // WO-4088 — cancelled mid-route; the line was later reassigned, so the
    // step keeps its history with a null line (the SetNull case).
    step('WO-4088-10-CUT', wo4088.id, null, 'CUTTING', 10, 'COMPLETED', 300, 300, 0,
      new Date('2026-04-01T06:00:00Z'), new Date('2026-04-02T12:00:00Z'),
      'Cut before cancellation. Panels written off.'),
  ];

  await Promise.all(steps.map((data) => prisma.productionStep.create({ data })));

  const byRef = Object.fromEntries(
    (await prisma.productionStep.findMany({ select: { id: true, stepRef: true } })).map((s) => [s.stepRef, s.id]),
  );

  await Promise.all([
    prisma.qualityCheck.create({
      data: {
        inspector: 'Grace Otieno',
        productionStepId: byRef['WO-4101-20-SEW'],
        defectType: 'STITCHING',
        severity: 'MAJOR',
        quantity: 5,
        disposition: 'REWORK',
        checkedAt: new Date('2026-05-14T11:20:00Z'),
        notes: 'Skipped stitches on shoulder join — returned to Anwar for repair.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Grace Otieno',
        productionStepId: byRef['WO-4101-20-SEW'],
        defectType: 'MEASUREMENT',
        severity: 'MINOR',
        quantity: 2,
        disposition: 'ACCEPT_AS_IS',
        checkedAt: new Date('2026-05-16T09:05:00Z'),
        notes: 'Body length 1cm over spec, within tolerance.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Grace Otieno',
        productionStepId: byRef['WO-4101-30-FIN'],
        defectType: 'STAIN',
        severity: 'CRITICAL',
        quantity: 3,
        disposition: 'REJECT',
        checkedAt: new Date('2026-05-22T15:40:00Z'),
        notes: 'Machine oil on front panel. Not recoverable.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Rina Das',
        productionStepId: byRef['WO-4118-20-SEW'],
        defectType: 'TRIM',
        severity: 'MAJOR',
        quantity: 6,
        disposition: 'REWORK',
        checkedAt: new Date('2026-07-21T13:15:00Z'),
        notes: 'Placket buttons misaligned — trainee operator, retrained.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Farida Haque',
        productionStepId: byRef['WO-4126-10-CUT'],
        defectType: 'FABRIC',
        severity: 'MAJOR',
        quantity: 12,
        disposition: 'REJECT',
        checkedAt: new Date('2026-06-21T10:00:00Z'),
        notes: 'Weaving faults in two rolls from the late delivery.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Rina Das',
        productionStepId: byRef['WO-4126-20-SEW'],
        defectType: 'STITCHING',
        severity: 'MAJOR',
        quantity: 14,
        disposition: 'REWORK',
        checkedAt: new Date('2026-07-08T14:30:00Z'),
        notes: 'Hem puckering after line split. Settings corrected.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Grace Otieno',
        productionStepId: byRef['WO-4126-30-FIN'],
        defectType: 'PRINT',
        severity: 'CRITICAL',
        quantity: 5,
        disposition: 'REJECT',
        checkedAt: new Date('2026-07-12T09:45:00Z'),
        notes: 'Chest print cracked after pressing at the wrong temperature.',
      },
    }),
    prisma.qualityCheck.create({
      data: {
        inspector: 'Tomas Vidal',
        productionStepId: byRef['WO-4126-40-PAK'],
        defectType: 'OTHER',
        severity: 'MINOR',
        quantity: 4,
        disposition: 'PENDING',
        checkedAt: new Date('2026-07-26T16:00:00Z'),
        notes: 'Care labels the wrong language variant. Awaiting buyer decision.',
      },
    }),
  ]);

  console.log(
    'Seeded factory: 4 styles, 5 lines, 8 operators, 6 work orders, 14 production steps, 8 quality checks',
  );
}
