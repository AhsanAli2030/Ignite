import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "cloud" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedCloud(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.invoice.deleteMany();
  await prisma.accessKey.deleteMany();
  await prisma.fileSystem.deleteMany();
  await prisma.bucket.deleteMany();
  await prisma.volume.deleteMany();
  await prisma.instance.deleteMany();
  await prisma.account.deleteMany();

  const [northwind, lumen, tidal, sparrow] = await Promise.all([
    prisma.account.create({
      data: {
        name: 'Northwind Analytics',
        accountNumber: '481920175503',
        email: 'cloud-ops@northwind-analytics.example',
        tier: 'ENTERPRISE',
        status: 'ACTIVE',
        creditLimitCents: 25000000,
        openedOn: new Date('2022-03-14'),
        notes: 'Reserved-instance commitment renews in November. Dedicated TAM assigned.',
      },
    }),
    prisma.account.create({
      data: {
        name: 'Lumen Health',
        accountNumber: '733018824416',
        email: 'platform@lumenhealth.example',
        tier: 'BUSINESS',
        status: 'ACTIVE',
        creditLimitCents: 8000000,
        openedOn: new Date('2024-01-09'),
        notes: 'Regulated workload — all storage must stay encrypted and in EU regions.',
      },
    }),
    prisma.account.create({
      data: {
        name: 'Tidal Games',
        accountNumber: '905517203388',
        email: 'infra@tidalgames.example',
        tier: 'DEVELOPER',
        status: 'ACTIVE',
        creditLimitCents: 1500000,
        openedOn: new Date('2025-08-22'),
        notes: 'Spiky GPU usage around launch windows.',
      },
    }),
    prisma.account.create({
      data: {
        name: 'Sparrow Labs',
        accountNumber: '117740028851',
        email: 'admin@sparrowlabs.example',
        tier: 'FREE',
        status: 'SUSPENDED',
        creditLimitCents: 0,
        openedOn: new Date('2026-05-30'),
        notes: 'Suspended for non-payment on INV-2026-0031. Resources stopped, not deleted.',
      },
    }),
  ]);

  const [api1, api2, worker, warehouse, gpu, stale] = await Promise.all([
    prisma.instance.create({
      data: {
        name: 'nw-api-01',
        instanceId: 'i-0a3f81c92de44b7e1',
        type: 'M5_LARGE',
        state: 'RUNNING',
        region: 'US_EAST_1',
        availabilityZone: 'us-east-1a',
        vcpus: 2,
        memoryMib: 8192,
        privateIp: '10.0.12.41',
        publicIp: '54.221.18.7',
        monthlyRateCents: 7008,
        launchedAt: new Date('2026-02-11T09:14:00Z'),
        accountId: northwind.id,
      },
    }),
    prisma.instance.create({
      data: {
        name: 'nw-api-02',
        instanceId: 'i-0b7c25ea1f9d3c882',
        type: 'M5_LARGE',
        state: 'RUNNING',
        region: 'US_EAST_1',
        availabilityZone: 'us-east-1b',
        vcpus: 2,
        memoryMib: 8192,
        privateIp: '10.0.13.62',
        publicIp: '54.221.44.19',
        monthlyRateCents: 7008,
        launchedAt: new Date('2026-02-11T09:14:00Z'),
        accountId: northwind.id,
      },
    }),
    prisma.instance.create({
      data: {
        name: 'nw-etl-worker',
        instanceId: 'i-0c91d4f7b2a86e330',
        type: 'C5_2XLARGE',
        state: 'STOPPED',
        region: 'US_EAST_1',
        availabilityZone: 'us-east-1a',
        vcpus: 8,
        memoryMib: 16384,
        privateIp: '10.0.12.88',
        monthlyRateCents: 24820,
        launchedAt: new Date('2026-06-01T02:00:00Z'),
        accountId: northwind.id,
      },
    }),
    prisma.instance.create({
      data: {
        name: 'lh-warehouse',
        instanceId: 'i-0d42a8be36f157cc4',
        type: 'R5_LARGE',
        state: 'RUNNING',
        region: 'EU_CENTRAL_1',
        availabilityZone: 'eu-central-1c',
        vcpus: 2,
        memoryMib: 16384,
        privateIp: '10.4.2.15',
        monthlyRateCents: 9198,
        launchedAt: new Date('2025-11-19T13:40:00Z'),
        accountId: lumen.id,
      },
    }),
    prisma.instance.create({
      data: {
        name: 'tg-render-gpu',
        instanceId: 'i-0e58c3a9147bd2f76',
        type: 'G4DN_XLARGE',
        state: 'PENDING',
        region: 'US_WEST_2',
        availabilityZone: 'us-west-2b',
        vcpus: 4,
        memoryMib: 16384,
        privateIp: '10.9.1.203',
        publicIp: '35.87.204.66',
        monthlyRateCents: 38398,
        launchedAt: new Date('2026-07-27T08:55:00Z'),
        accountId: tidal.id,
      },
    }),
    prisma.instance.create({
      data: {
        name: 'sl-sandbox',
        instanceId: 'i-0f6b17d84c2e95a01',
        type: 'T3_MICRO',
        state: 'STOPPED',
        region: 'AP_SOUTH_1',
        availabilityZone: 'ap-south-1a',
        vcpus: 2,
        memoryMib: 1024,
        privateIp: '10.20.0.9',
        monthlyRateCents: 759,
        launchedAt: new Date('2026-06-02T17:22:00Z'),
        accountId: sparrow.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.volume.create({
      data: {
        name: 'nw-api-01-root',
        volumeId: 'vol-04a17c93be25df810',
        type: 'GP3',
        sizeGib: 100,
        iops: 3000,
        encrypted: true,
        state: 'IN_USE',
        createdOn: new Date('2026-02-11'),
        instanceId: api1.id,
        accountId: northwind.id,
      },
    }),
    prisma.volume.create({
      data: {
        name: 'nw-api-02-root',
        volumeId: 'vol-05b28d04cf36ea921',
        type: 'GP3',
        sizeGib: 100,
        iops: 3000,
        encrypted: true,
        state: 'IN_USE',
        createdOn: new Date('2026-02-11'),
        instanceId: api2.id,
        accountId: northwind.id,
      },
    }),
    prisma.volume.create({
      data: {
        name: 'nw-etl-scratch',
        volumeId: 'vol-06c39e15da47fb032',
        type: 'IO2',
        sizeGib: 500,
        iops: 16000,
        encrypted: true,
        state: 'IN_USE',
        createdOn: new Date('2026-06-01'),
        instanceId: worker.id,
        accountId: northwind.id,
      },
    }),
    // Detached — the instance it served was terminated. Still billing.
    prisma.volume.create({
      data: {
        name: 'nw-legacy-archive',
        volumeId: 'vol-07d40f26eb58ac143',
        type: 'SC1',
        sizeGib: 2000,
        iops: 250,
        encrypted: false,
        state: 'AVAILABLE',
        createdOn: new Date('2024-09-30'),
        accountId: northwind.id,
      },
    }),
    prisma.volume.create({
      data: {
        name: 'lh-warehouse-data',
        volumeId: 'vol-08e51a37fc69bd254',
        type: 'GP3',
        sizeGib: 1000,
        iops: 6000,
        encrypted: true,
        state: 'IN_USE',
        createdOn: new Date('2025-11-19'),
        instanceId: warehouse.id,
        accountId: lumen.id,
      },
    }),
    prisma.volume.create({
      data: {
        name: 'tg-render-scratch',
        volumeId: 'vol-09f62b48ad7ace365',
        type: 'GP2',
        sizeGib: 250,
        iops: 750,
        encrypted: true,
        state: 'CREATING',
        createdOn: new Date('2026-07-27'),
        instanceId: gpu.id,
        accountId: tidal.id,
      },
    }),
    prisma.volume.create({
      data: {
        name: 'sl-sandbox-root',
        volumeId: 'vol-10a73c59be8bdf476',
        type: 'GP2',
        sizeGib: 20,
        iops: 100,
        encrypted: false,
        state: 'AVAILABLE',
        createdOn: new Date('2026-06-02'),
        instanceId: stale.id,
        accountId: sparrow.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.bucket.create({
      data: {
        name: 'northwind-events-raw',
        region: 'US_EAST_1',
        storageClass: 'STANDARD',
        versioning: true,
        publicAccess: false,
        encrypted: true,
        objectCount: 48211903,
        sizeGib: 74210,
        createdOn: new Date('2022-04-02'),
        accountId: northwind.id,
      },
    }),
    prisma.bucket.create({
      data: {
        name: 'northwind-events-archive',
        region: 'US_EAST_1',
        storageClass: 'GLACIER_DEEP_ARCHIVE',
        versioning: false,
        publicAccess: false,
        encrypted: true,
        objectCount: 210884417,
        sizeGib: 512900,
        createdOn: new Date('2022-04-02'),
        accountId: northwind.id,
      },
    }),
    // Public + unencrypted: the case the exposureRisk seam exists to surface.
    prisma.bucket.create({
      data: {
        name: 'northwind-public-assets',
        region: 'US_EAST_1',
        storageClass: 'STANDARD',
        versioning: false,
        publicAccess: true,
        encrypted: false,
        objectCount: 14022,
        sizeGib: 96,
        createdOn: new Date('2023-01-17'),
        accountId: northwind.id,
      },
    }),
    prisma.bucket.create({
      data: {
        name: 'lumen-patient-exports',
        region: 'EU_CENTRAL_1',
        storageClass: 'STANDARD_IA',
        versioning: true,
        publicAccess: false,
        encrypted: true,
        objectCount: 903114,
        sizeGib: 4180,
        createdOn: new Date('2024-01-22'),
        accountId: lumen.id,
      },
    }),
    prisma.bucket.create({
      data: {
        name: 'tidal-build-artifacts',
        region: 'US_WEST_2',
        storageClass: 'INTELLIGENT_TIERING',
        versioning: true,
        publicAccess: false,
        encrypted: true,
        objectCount: 62740,
        sizeGib: 8830,
        createdOn: new Date('2025-09-04'),
        accountId: tidal.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.fileSystem.create({
      data: {
        name: 'nw-shared-models',
        fileSystemId: 'fs-0a91b3cd7e2f4a850',
        region: 'US_EAST_1',
        performanceMode: 'GENERAL_PURPOSE',
        throughputMode: 'ELASTIC',
        sizeGib: 3240,
        mountTargets: 3,
        encrypted: true,
        state: 'AVAILABLE',
        createdOn: new Date('2023-06-11'),
        accountId: northwind.id,
      },
    }),
    prisma.fileSystem.create({
      data: {
        name: 'nw-etl-staging',
        fileSystemId: 'fs-0b82c4de8f3a5b961',
        region: 'US_EAST_1',
        performanceMode: 'MAX_IO',
        throughputMode: 'PROVISIONED',
        sizeGib: 18700,
        mountTargets: 2,
        encrypted: true,
        state: 'UPDATING',
        createdOn: new Date('2026-06-01'),
        accountId: northwind.id,
      },
    }),
    prisma.fileSystem.create({
      data: {
        name: 'lh-imaging-share',
        fileSystemId: 'fs-0c73d5ef9a4b6c072',
        region: 'EU_CENTRAL_1',
        performanceMode: 'MAX_IO',
        throughputMode: 'PROVISIONED',
        sizeGib: 42100,
        mountTargets: 4,
        encrypted: true,
        state: 'AVAILABLE',
        createdOn: new Date('2024-02-08'),
        accountId: lumen.id,
      },
    }),
    prisma.fileSystem.create({
      data: {
        name: 'tg-asset-pipeline',
        fileSystemId: 'fs-0d64e6fa0b5c7d183',
        region: 'US_WEST_2',
        performanceMode: 'GENERAL_PURPOSE',
        throughputMode: 'BURSTING',
        sizeGib: 1560,
        mountTargets: 1,
        encrypted: true,
        state: 'CREATING',
        createdOn: new Date('2026-07-26'),
        accountId: tidal.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.accessKey.create({
      data: {
        name: 'nw-terraform-ci',
        accessKeyId: 'AKIA4NWTF9QX2LDP3RZC',
        principal: 'svc-terraform',
        status: 'ACTIVE',
        lastUsedAt: new Date('2026-07-27T06:12:00Z'),
        createdOn: new Date('2025-04-18'),
        accountId: northwind.id,
      },
    }),
    prisma.accessKey.create({
      data: {
        name: 'nw-analytics-readonly',
        accessKeyId: 'AKIA4NWRD7BK1MEV8YHA',
        principal: 'svc-analytics',
        status: 'ROTATING',
        lastUsedAt: new Date('2026-07-26T22:41:00Z'),
        createdOn: new Date('2024-10-02'),
        accountId: northwind.id,
      },
    }),
    prisma.accessKey.create({
      data: {
        name: 'nw-legacy-deploy',
        accessKeyId: 'AKIA4NWLG2CJ6PTS0XQF',
        principal: 'svc-deploy-legacy',
        status: 'COMPROMISED',
        lastUsedAt: new Date('2026-07-19T03:07:00Z'),
        createdOn: new Date('2022-08-30'),
        accountId: northwind.id,
      },
    }),
    prisma.accessKey.create({
      data: {
        name: 'lh-etl-writer',
        accessKeyId: 'AKIA7LHET4WZ9RNM5UDB',
        principal: 'svc-etl',
        status: 'ACTIVE',
        lastUsedAt: new Date('2026-07-27T04:30:00Z'),
        createdOn: new Date('2024-02-14'),
        accountId: lumen.id,
      },
    }),
    prisma.accessKey.create({
      data: {
        name: 'tg-build-agent',
        accessKeyId: 'AKIA9TGBD6XK3VQW7JEP',
        principal: 'svc-buildkite',
        status: 'ACTIVE',
        lastUsedAt: new Date('2026-07-27T07:58:00Z'),
        createdOn: new Date('2025-09-04'),
        accountId: tidal.id,
      },
    }),
    prisma.accessKey.create({
      data: {
        name: 'sl-personal',
        accessKeyId: 'AKIA1SLPR5MC8HTD2NBV',
        principal: 'dev-sparrow',
        status: 'INACTIVE',
        createdOn: new Date('2026-05-30'),
        accountId: sparrow.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0118',
        periodStart: new Date('2026-06-01'),
        periodEnd: new Date('2026-06-30'),
        computeCents: 1842300,
        storageCents: 2260400,
        transferCents: 318700,
        totalCents: 4421400,
        status: 'PAID',
        accountId: northwind.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0142',
        periodStart: new Date('2026-07-01'),
        periodEnd: new Date('2026-07-31'),
        computeCents: 1907800,
        storageCents: 2311900,
        transferCents: 402150,
        totalCents: 4621850,
        status: 'ISSUED',
        accountId: northwind.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0119',
        periodStart: new Date('2026-06-01'),
        periodEnd: new Date('2026-06-30'),
        computeCents: 91980,
        storageCents: 486300,
        transferCents: 42100,
        totalCents: 620380,
        status: 'PAID',
        accountId: lumen.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0143',
        periodStart: new Date('2026-07-01'),
        periodEnd: new Date('2026-07-31'),
        computeCents: 91980,
        storageCents: 501220,
        transferCents: 38940,
        totalCents: 632140,
        status: 'ISSUED',
        accountId: lumen.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0144',
        periodStart: new Date('2026-07-01'),
        periodEnd: new Date('2026-07-31'),
        computeCents: 12799,
        storageCents: 88300,
        transferCents: 9410,
        totalCents: 110509,
        status: 'DRAFT',
        accountId: tidal.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0031',
        periodStart: new Date('2026-06-01'),
        periodEnd: new Date('2026-06-30'),
        computeCents: 759,
        storageCents: 210,
        transferCents: 0,
        totalCents: 969,
        status: 'OVERDUE',
        accountId: sparrow.id,
      },
    }),
  ]);

  console.log('Seeded cloud: 4 accounts, 6 instances, 7 volumes, 5 buckets, 4 file systems, 6 access keys, 6 invoices');
}
