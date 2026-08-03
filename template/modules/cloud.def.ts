import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Cloud platform — the **control plane** for an AWS-style provider: the
 * resource model and admin console for tenancy, compute, storage and billing.
 *
 * This is the management layer, not the infrastructure. Every row here is a
 * record *about* a resource — creating an Instance row does not start a VM.
 * Making these records real means a provisioning backend behind each entity
 * (hypervisor scheduler, object store, NFS fleet); the seams are the place
 * those calls would hang off.
 *
 * Entity → AWS analogue:
 *   Account     → an AWS account / tenant
 *   Instance    → EC2
 *   Volume      → EBS (block, attaches to one Instance)
 *   Bucket      → S3 (object)
 *   FileSystem  → EFS (shared NFS, many mount targets)
 *   AccessKey   → IAM programmatic credentials
 *   Invoice     → Billing, split by usage category
 *
 * Field naming note: lifecycle/type enums are named `state`/`type` rather than
 * `instanceState`/`instanceType` so the generated Prisma enums read
 * `InstanceState`/`InstanceType` instead of stuttering.
 */

const REGIONS = ['US_EAST_1', 'US_WEST_2', 'EU_WEST_1', 'EU_CENTRAL_1', 'AP_SOUTH_1', 'AP_SOUTHEAST_2'];

export const cloud: ModuleDef = {
  name: 'cloud',
  entities: [
    {
      model: 'Account',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        accountNumber: 'string!unique',
        email: 'string!unique',
        tier: { values: ['FREE', 'DEVELOPER', 'BUSINESS', 'ENTERPRISE'] },
        status: { values: ['ACTIVE', 'SUSPENDED', 'CLOSED'] },
        creditLimitCents: 'money',
        openedOn: 'date',
        notes: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'accountNumber', 'email', 'tier', 'creditLimitCents', 'status'],
        form: ['name', 'accountNumber', 'email', 'tier', 'status', 'creditLimitCents', 'openedOn', 'notes'],
      },
    },
    {
      model: 'Instance',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        instanceId: 'string!unique',
        type: {
          values: ['T3_MICRO', 'T3_SMALL', 'T3_MEDIUM', 'M5_LARGE', 'M5_XLARGE', 'C5_2XLARGE', 'R5_LARGE', 'G4DN_XLARGE'],
        },
        // The instance lifecycle is a WORKFLOW (cloud.workflow.json's
        // instanceLifecycle) — the generated `state` column replaces the
        // identically-shaped authored enum, and terminating now detaches the
        // instance's volumes instead of orphaning them IN_USE.
        region: { values: REGIONS },
        availabilityZone: 'string',
        vcpus: 'int',
        memoryMib: 'int',
        privateIp: 'string',
        publicIp: 'string?',
        monthlyRateCents: 'money',
        launchedAt: 'datetime',
        account: { relation: 'Account', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'instanceId', 'type', 'region', 'account', 'monthlyRateCents'],
        form: [
          'name',
          'instanceId',
          'type',
          'region',
          'availabilityZone',
          'vcpus',
          'memoryMib',
          'privateIp',
          'publicIp',
          'monthlyRateCents',
          'launchedAt',
          'account',
        ],
      },
      // Was `instanceHealth`, which named no field and so scaffolded a stub
      // with no generated call site — `<field>Label` is the only wired shape.
      // Live health would need a metrics source the module does not have; the
      // instance TYPE is the field an operator actually scans a fleet by.
      seams: ['typeLabel'],
    },
    {
      model: 'Volume',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        volumeId: 'string!unique',
        type: { values: ['GP3', 'GP2', 'IO2', 'ST1', 'SC1'] },
        sizeGib: 'int',
        iops: 'int',
        encrypted: 'boolean=true',
        state: { values: ['CREATING', 'AVAILABLE', 'IN_USE', 'DELETING', 'ERROR'] },
        createdOn: 'date',
        // SetNull: a detached volume outlives the instance it was attached to.
        instance: { relation: 'Instance', onDelete: 'SetNull' },
        account: { relation: 'Account', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'volumeId', 'type', 'sizeGib', 'instance', 'account', 'state'],
        form: ['name', 'volumeId', 'type', 'sizeGib', 'iops', 'encrypted', 'state', 'createdOn', 'instance', 'account'],
      },
    },
    {
      model: 'Bucket',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        region: { values: REGIONS },
        storageClass: {
          values: ['STANDARD', 'INTELLIGENT_TIERING', 'STANDARD_IA', 'GLACIER_IR', 'GLACIER_DEEP_ARCHIVE'],
        },
        versioning: 'boolean=false',
        publicAccess: 'boolean=false',
        encrypted: 'boolean=true',
        objectCount: 'int=0',
        sizeGib: 'int=0',
        createdOn: 'date',
        account: { relation: 'Account', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'region', 'storageClass', 'sizeGib', 'objectCount', 'publicAccess', 'account'],
        form: [
          'name',
          'region',
          'storageClass',
          'versioning',
          'publicAccess',
          'encrypted',
          'objectCount',
          'sizeGib',
          'createdOn',
          'account',
        ],
      },
      // Was `exposureRisk`, which named no field. The risk it was reaching for
      // IS a field — `publicAccess` — so naming the seam after it both wires it
      // up and puts the warning on the column an auditor already looks at.
      seams: ['publicAccessLabel'],
    },
    {
      model: 'FileSystem',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        fileSystemId: 'string!unique',
        region: { values: REGIONS },
        performanceMode: { values: ['GENERAL_PURPOSE', 'MAX_IO'] },
        throughputMode: { values: ['BURSTING', 'PROVISIONED', 'ELASTIC'] },
        sizeGib: 'int=0',
        mountTargets: 'int=0',
        encrypted: 'boolean=true',
        state: { values: ['CREATING', 'AVAILABLE', 'UPDATING', 'DELETING'] },
        createdOn: 'date',
        account: { relation: 'Account', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'fileSystemId', 'region', 'throughputMode', 'sizeGib', 'mountTargets', 'account', 'state'],
        form: [
          'name',
          'fileSystemId',
          'region',
          'performanceMode',
          'throughputMode',
          'sizeGib',
          'mountTargets',
          'encrypted',
          'state',
          'createdOn',
          'account',
        ],
      },
    },
    {
      model: 'AccessKey',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        accessKeyId: 'string!unique',
        principal: 'string',
        status: { values: ['ACTIVE', 'INACTIVE', 'ROTATING', 'COMPROMISED'] },
        lastUsedAt: 'datetime?',
        createdOn: 'date',
        account: { relation: 'Account', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'accessKeyId', 'principal', 'account', 'lastUsedAt', 'status'],
        form: ['name', 'accessKeyId', 'principal', 'status', 'lastUsedAt', 'createdOn', 'account'],
      },
    },
    {
      model: 'Invoice',
      expose: 'crud',
      audit: true,
      fields: {
        invoiceNumber: 'string!unique',
        periodStart: 'date',
        periodEnd: 'date',
        computeCents: 'money',
        storageCents: 'money',
        transferCents: 'money',
        totalCents: 'money',
        status: { values: ['DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'VOID'] },
        account: { relation: 'Account', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['invoiceNumber', 'account', 'periodStart', 'periodEnd', 'totalCents', 'status'],
        form: [
          'invoiceNumber',
          'account',
          'periodStart',
          'periodEnd',
          'computeCents',
          'storageCents',
          'transferCents',
          'totalCents',
          'status',
        ],
      },
    },
  ],
  nav: {
    section: 'Cloud',
    items: [
      { label: 'Accounts', to: 'account', roles: ['ADMIN'] },
      { label: 'Instances', to: 'instance', roles: ['ADMIN'] },
      { label: 'Volumes', to: 'volume', roles: ['ADMIN'] },
      { label: 'Buckets', to: 'bucket', roles: ['ADMIN'] },
      { label: 'File Systems', to: 'file-system', roles: ['ADMIN'] },
      { label: 'Access Keys', to: 'access-key', roles: ['ADMIN'] },
      { label: 'Invoices', to: 'invoice', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
