import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "cloud" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Data intent (every guard reachable from the seeded console):
 *  - a PENDING instance on an ACTIVE account   → start succeeds
 *  - a STOPPED instance on a SUSPENDED account → guardStart rejects
 *  - a STOPPED instance with two volumes still IN_USE → terminate succeeds and
 *    effectTerminate has real storage to detach
 *  - RUNNING / STOPPING instances so stop and confirmStopped are both live
 *  - a public bucket, so `publicAccessLabel` has its destructive case on screen
 */
export async function seedCloud(prisma: PrismaClient) {
  // Idempotent: history → leaf resources → instances → accounts.
  await prisma.instanceLifecycleTransition.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.accessKey.deleteMany();
  await prisma.fileSystem.deleteMany();
  await prisma.bucket.deleteMany();
  await prisma.volume.deleteMany();
  await prisma.instance.deleteMany();
  await prisma.account.deleteMany();

  const MINUTE = 60_000;
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE);
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [northwind, halcyon] = await Promise.all([
    prisma.account.create({
      data: {
        name: 'Northwind Analytics',
        accountNumber: 'ACC-4471-0092',
        email: 'ops@northwind.example',
        tier: 'BUSINESS',
        status: 'ACTIVE',
        creditLimitCents: 2_500_00,
        openedOn: day(-820),
        notes: null,
      },
    }),
    prisma.account.create({
      data: {
        name: 'Halcyon Media',
        accountNumber: 'ACC-4471-0155',
        email: 'billing@halcyon.example',
        tier: 'DEVELOPER',
        // Suspended → guardStart refuses to bring its compute back up.
        status: 'SUSPENDED',
        creditLimitCents: 500_00,
        openedOn: day(-240),
        notes: 'Suspended for non-payment on invoice INV-C-0231.',
      },
    }),
  ]);

  const pending = await prisma.instance.create({
    data: {
      name: 'etl-worker-03',
      instanceId: 'i-0af31c9e77b2',
      type: 'M5_LARGE',
      region: 'EU_WEST_1',
      availabilityZone: 'eu-west-1b',
      vcpus: 2,
      memoryMib: 8192,
      privateIp: '10.0.4.31',
      publicIp: null,
      monthlyRateCents: 7_800,
      launchedAt: at(-15),
      accountId: northwind.id,
      state: 'PENDING' as const,
    },
  });
  const running = await prisma.instance.create({
    data: {
      name: 'api-green-01',
      instanceId: 'i-0b7742de01aa',
      type: 'C5_2XLARGE',
      region: 'EU_WEST_1',
      availabilityZone: 'eu-west-1a',
      vcpus: 8,
      memoryMib: 16384,
      privateIp: '10.0.1.12',
      publicIp: '52.16.44.201',
      monthlyRateCents: 31_200,
      launchedAt: at(-40 * 24 * 60),
      accountId: northwind.id,
      state: 'RUNNING' as const,
    },
  });
  const stopping = await prisma.instance.create({
    data: {
      name: 'batch-render-07',
      instanceId: 'i-0c1190fa3312',
      type: 'G4DN_XLARGE',
      region: 'US_EAST_1',
      availabilityZone: 'us-east-1c',
      vcpus: 4,
      memoryMib: 16384,
      privateIp: '10.2.9.7',
      publicIp: null,
      monthlyRateCents: 42_900,
      launchedAt: at(-6 * 24 * 60),
      accountId: northwind.id,
      state: 'STOPPING' as const,
    },
  });
  // Two volumes still attached below → effectTerminate has real work.
  const retired = await prisma.instance.create({
    data: {
      name: 'legacy-reports-01',
      instanceId: 'i-0d5518ab7740',
      type: 'T3_MEDIUM',
      region: 'US_WEST_2',
      availabilityZone: 'us-west-2a',
      vcpus: 2,
      memoryMib: 4096,
      privateIp: '10.3.0.44',
      publicIp: null,
      monthlyRateCents: 4_200,
      launchedAt: at(-400 * 24 * 60),
      accountId: northwind.id,
      state: 'STOPPED' as const,
    },
  });
  // On the suspended account → start is refused.
  const frozen = await prisma.instance.create({
    data: {
      name: 'halcyon-web-01',
      instanceId: 'i-0e9931cc2201',
      type: 'T3_SMALL',
      region: 'EU_CENTRAL_1',
      availabilityZone: 'eu-central-1a',
      vcpus: 2,
      memoryMib: 2048,
      privateIp: '10.9.2.5',
      publicIp: null,
      monthlyRateCents: 2_100,
      launchedAt: at(-90 * 24 * 60),
      accountId: halcyon.id,
      state: 'STOPPED' as const,
    },
  });

  await prisma.volume.createMany({
    data: [
      { name: 'legacy-reports-root', volumeId: 'vol-0aa1', type: 'GP3', sizeGib: 64, iops: 3000, encrypted: true, state: 'IN_USE', createdOn: day(-400), instanceId: retired.id, accountId: northwind.id },
      { name: 'legacy-reports-data', volumeId: 'vol-0aa2', type: 'ST1', sizeGib: 500, iops: 500, encrypted: true, state: 'IN_USE', createdOn: day(-400), instanceId: retired.id, accountId: northwind.id },
      { name: 'api-green-root', volumeId: 'vol-0bb1', type: 'GP3', sizeGib: 100, iops: 3000, encrypted: true, state: 'IN_USE', createdOn: day(-40), instanceId: running.id, accountId: northwind.id },
      { name: 'spare-gp3', volumeId: 'vol-0cc1', type: 'GP3', sizeGib: 32, iops: 3000, encrypted: true, state: 'AVAILABLE', createdOn: day(-12), instanceId: null, accountId: northwind.id },
    ],
  });

  await prisma.bucket.createMany({
    data: [
      { name: 'northwind-datalake', region: 'EU_WEST_1', storageClass: 'INTELLIGENT_TIERING', versioning: true, publicAccess: false, encrypted: true, objectCount: 1_284_004, sizeGib: 8420, createdOn: day(-700), accountId: northwind.id },
      // The destructive case for publicAccessLabel.
      { name: 'northwind-public-assets', region: 'EU_WEST_1', storageClass: 'STANDARD', versioning: false, publicAccess: true, encrypted: true, objectCount: 9124, sizeGib: 42, createdOn: day(-300), accountId: northwind.id },
      { name: 'halcyon-archive', region: 'EU_CENTRAL_1', storageClass: 'GLACIER_DEEP_ARCHIVE', versioning: true, publicAccess: false, encrypted: true, objectCount: 220_119, sizeGib: 15_600, createdOn: day(-180), accountId: halcyon.id },
    ],
  });

  await prisma.fileSystem.createMany({
    data: [
      { name: 'shared-build-cache', fileSystemId: 'fs-0a12', region: 'EU_WEST_1', performanceMode: 'GENERAL_PURPOSE', throughputMode: 'ELASTIC', sizeGib: 240, mountTargets: 3, encrypted: true, state: 'AVAILABLE', createdOn: day(-150), accountId: northwind.id },
      { name: 'render-scratch', fileSystemId: 'fs-0b44', region: 'US_EAST_1', performanceMode: 'MAX_IO', throughputMode: 'PROVISIONED', sizeGib: 1800, mountTargets: 1, encrypted: true, state: 'UPDATING', createdOn: day(-20), accountId: northwind.id },
    ],
  });

  await prisma.accessKey.createMany({
    data: [
      { name: 'ci-deploy', accessKeyId: 'AKIA0NORTHWIND01', principal: 'svc-ci', status: 'ACTIVE', lastUsedAt: at(-90), createdOn: day(-210), accountId: northwind.id },
      { name: 'analyst-readonly', accessKeyId: 'AKIA0NORTHWIND02', principal: 'analytics@northwind.example', status: 'ROTATING', lastUsedAt: at(-3 * 24 * 60), createdOn: day(-95), accountId: northwind.id },
      { name: 'legacy-integration', accessKeyId: 'AKIA0HALCYON01', principal: 'svc-legacy', status: 'COMPROMISED', lastUsedAt: at(-40 * 24 * 60), createdOn: day(-500), accountId: halcyon.id },
    ],
  });

  await prisma.invoice.createMany({
    data: [
      { invoiceNumber: 'INV-C-0402', periodStart: day(-60), periodEnd: day(-31), computeCents: 84_200, storageCents: 21_400, transferCents: 6_150, totalCents: 111_750, status: 'PAID', accountId: northwind.id },
      { invoiceNumber: 'INV-C-0431', periodStart: day(-30), periodEnd: day(-1), computeCents: 91_800, storageCents: 22_050, transferCents: 7_300, totalCents: 121_150, status: 'ISSUED', accountId: northwind.id },
      { invoiceNumber: 'INV-C-0231', periodStart: day(-120), periodEnd: day(-91), computeCents: 12_400, storageCents: 3_100, transferCents: 900, totalCents: 16_400, status: 'OVERDUE', accountId: halcyon.id },
    ],
  });

  await prisma.instanceLifecycleTransition.createMany({
    data: [
      { instanceId: running.id, from: 'PENDING', to: 'RUNNING', action: 'start', actorId: 'seed' },
      { instanceId: stopping.id, from: 'PENDING', to: 'RUNNING', action: 'start', actorId: 'seed' },
      { instanceId: stopping.id, from: 'RUNNING', to: 'STOPPING', action: 'stop', actorId: 'seed' },
      { instanceId: retired.id, from: 'RUNNING', to: 'STOPPING', action: 'stop', actorId: 'seed' },
      { instanceId: retired.id, from: 'STOPPING', to: 'STOPPED', action: 'confirmStopped', actorId: 'seed' },
      { instanceId: frozen.id, from: 'RUNNING', to: 'STOPPING', action: 'stop', actorId: 'seed' },
      { instanceId: frozen.id, from: 'STOPPING', to: 'STOPPED', action: 'confirmStopped', actorId: 'seed' },
    ],
  });

  console.log(
    `Seeded cloud: 2 accounts, 5 instances (${pending.name} pending), 4 volumes, 3 buckets, 2 file systems, 3 access keys, 3 invoices, 7 transition history rows`,
  );
}
