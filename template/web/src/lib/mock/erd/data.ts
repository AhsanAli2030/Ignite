/**
 * Fixture schema document — a small multi-module clinical platform. Stands in
 * for the ingestion job's output so the ERD viewer has something to render.
 */

import type { SchemaDoc } from './schema';

const col = (
  name: string,
  type: string,
  opts: { pk?: boolean; fk?: boolean; unique?: boolean; nullable?: boolean } = {}
) => ({
  name,
  type,
  nullable: opts.nullable ?? false,
  isPrimaryKey: opts.pk,
  isForeignKey: opts.fk,
  isUnique: opts.unique,
});

const id = () => col('id', 'BIGINT', { pk: true });

export const erdSchema: SchemaDoc = {
  schemaVersion: '1.0',
  generatedAt: '2026-07-24T09:00:00Z',
  schemaHash: 'sha256:demo-clinical-atlas-v1',
  modules: [
    { id: 'orgs', name: 'Orgs', color: '#6366F1', description: 'Organizations & facilities' },
    { id: 'patients', name: 'Patients', color: '#2DD4BF', description: 'Patient master & encounters' },
    { id: 'devices', name: 'Devices', color: '#38BDF8', description: 'Monitoring devices' },
    { id: 'vitals', name: 'Vitals', color: '#F59E0B', description: 'Readings & alerts' },
    { id: 'billing', name: 'Billing', color: '#F472B6', description: 'Invoices & payments' },
    { id: 'docs', name: 'Docs', color: '#A78BFA', description: 'Clinical documents' },
  ],
  tables: [
    // ── orgs ──
    { id: 'orgs.organization', name: 'organization', moduleId: 'orgs', comment: 'Top-level tenant', rowCountEstimate: 128, columns: [id(), col('name', 'VARCHAR(160)'), col('code', 'VARCHAR(24)', { unique: true })], indexes: [{ name: 'ux_org_code', columns: ['code'], unique: true }] },
    { id: 'orgs.facility', name: 'facility', moduleId: 'orgs', rowCountEstimate: 512, columns: [id(), col('org_id', 'BIGINT', { fk: true }), col('name', 'VARCHAR(160)'), col('timezone', 'VARCHAR(48)')] },

    // ── patients ──
    { id: 'patients.patient', name: 'patient', moduleId: 'patients', comment: 'Master patient record', rowCountEstimate: 184320, columns: [id(), col('mrn', 'VARCHAR(64)', { unique: true }), col('org_id', 'BIGINT', { fk: true }), col('merged_into_id', 'BIGINT', { fk: true, nullable: true }), col('given_name', 'VARCHAR(120)'), col('family_name', 'VARCHAR(120)'), col('dob', 'DATE'), col('created_at', 'DATETIME')], indexes: [{ name: 'ux_patient_mrn', columns: ['mrn'], unique: true }] },
    { id: 'patients.encounter', name: 'encounter', moduleId: 'patients', rowCountEstimate: 902144, columns: [id(), col('patient_id', 'BIGINT', { fk: true }), col('facility_id', 'BIGINT', { fk: true }), col('admitted_at', 'DATETIME'), col('discharged_at', 'DATETIME', { nullable: true }), col('status', 'VARCHAR(24)')] },
    { id: 'patients.allergy', name: 'allergy', moduleId: 'patients', rowCountEstimate: 61200, columns: [id(), col('patient_id', 'BIGINT', { fk: true }), col('substance', 'VARCHAR(120)'), col('severity', 'VARCHAR(16)')] },

    // ── devices ──
    { id: 'devices.device', name: 'device', moduleId: 'devices', rowCountEstimate: 4096, columns: [id(), col('serial', 'VARCHAR(64)', { unique: true }), col('org_id', 'BIGINT', { fk: true }), col('model', 'VARCHAR(80)'), col('firmware', 'VARCHAR(32)')] },
    { id: 'devices.device_assignment', name: 'device_assignment', moduleId: 'devices', rowCountEstimate: 20480, columns: [id(), col('device_id', 'BIGINT', { fk: true }), col('patient_id', 'BIGINT', { fk: true }), col('assigned_at', 'DATETIME'), col('released_at', 'DATETIME', { nullable: true })] },

    // ── vitals ──
    { id: 'vitals.vital_reading', name: 'vital_reading', moduleId: 'vitals', comment: 'High-volume time series', rowCountEstimate: 48219904, columns: [id(), col('encounter_id', 'BIGINT', { fk: true }), col('device_id', 'BIGINT', { fk: true }), col('kind', 'VARCHAR(24)'), col('value', 'DECIMAL(8,2)'), col('unit', 'VARCHAR(12)'), col('taken_at', 'DATETIME')] },
    { id: 'vitals.alert', name: 'alert', moduleId: 'vitals', rowCountEstimate: 128400, columns: [id(), col('reading_id', 'BIGINT', { fk: true }), col('level', 'VARCHAR(16)'), col('acknowledged_at', 'DATETIME', { nullable: true })] },
    { id: 'vitals.reference_range', name: 'reference_range', moduleId: 'vitals', comment: 'Lookup — no FKs', rowCountEstimate: 42, columns: [id(), col('kind', 'VARCHAR(24)'), col('low', 'DECIMAL(8,2)'), col('high', 'DECIMAL(8,2)')] },

    // ── billing ──
    { id: 'billing.invoice', name: 'invoice', moduleId: 'billing', rowCountEstimate: 240128, columns: [id(), col('patient_id', 'BIGINT', { fk: true }), col('org_id', 'BIGINT', { fk: true }), col('status', 'VARCHAR(16)'), col('total_cents', 'BIGINT'), col('issued_at', 'DATETIME')] },
    { id: 'billing.invoice_line', name: 'invoice_line', moduleId: 'billing', rowCountEstimate: 1204992, columns: [id(), col('invoice_id', 'BIGINT', { fk: true }), col('description', 'VARCHAR(240)'), col('amount_cents', 'BIGINT')] },
    { id: 'billing.payment', name: 'payment', moduleId: 'billing', rowCountEstimate: 198004, columns: [id(), col('invoice_id', 'BIGINT', { fk: true }), col('method', 'VARCHAR(24)'), col('amount_cents', 'BIGINT'), col('paid_at', 'DATETIME')] },

    // ── docs ──
    { id: 'docs.document', name: 'document', moduleId: 'docs', rowCountEstimate: 512000, columns: [id(), col('patient_id', 'BIGINT', { fk: true }), col('encounter_id', 'BIGINT', { fk: true, nullable: true }), col('kind', 'VARCHAR(32)'), col('uri', 'VARCHAR(512)'), col('created_at', 'DATETIME')] },
    { id: 'docs.document_tag', name: 'document_tag', moduleId: 'docs', rowCountEstimate: 1500000, columns: [id(), col('document_id', 'BIGINT', { fk: true }), col('label', 'VARCHAR(48)')] },
  ],
  relationships: [
    { id: 'fk_facility_org', fromTable: 'orgs.facility', fromColumns: ['org_id'], toTable: 'orgs.organization', toColumns: ['id'], onDelete: 'RESTRICT' },
    { id: 'fk_patient_org', fromTable: 'patients.patient', fromColumns: ['org_id'], toTable: 'orgs.organization', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_patient_merged', fromTable: 'patients.patient', fromColumns: ['merged_into_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'SET NULL' },
    { id: 'fk_encounter_patient', fromTable: 'patients.encounter', fromColumns: ['patient_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_encounter_facility', fromTable: 'patients.encounter', fromColumns: ['facility_id'], toTable: 'orgs.facility', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_allergy_patient', fromTable: 'patients.allergy', fromColumns: ['patient_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_device_org', fromTable: 'devices.device', fromColumns: ['org_id'], toTable: 'orgs.organization', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_assignment_device', fromTable: 'devices.device_assignment', fromColumns: ['device_id'], toTable: 'devices.device', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_assignment_patient', fromTable: 'devices.device_assignment', fromColumns: ['patient_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'CASCADE', crossModule: true },
    { id: 'fk_reading_encounter', fromTable: 'vitals.vital_reading', fromColumns: ['encounter_id'], toTable: 'patients.encounter', toColumns: ['id'], onDelete: 'CASCADE', crossModule: true },
    { id: 'fk_reading_device', fromTable: 'vitals.vital_reading', fromColumns: ['device_id'], toTable: 'devices.device', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_alert_reading', fromTable: 'vitals.alert', fromColumns: ['reading_id'], toTable: 'vitals.vital_reading', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_invoice_patient', fromTable: 'billing.invoice', fromColumns: ['patient_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_invoice_org', fromTable: 'billing.invoice', fromColumns: ['org_id'], toTable: 'orgs.organization', toColumns: ['id'], onDelete: 'RESTRICT', crossModule: true },
    { id: 'fk_line_invoice', fromTable: 'billing.invoice_line', fromColumns: ['invoice_id'], toTable: 'billing.invoice', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_payment_invoice', fromTable: 'billing.payment', fromColumns: ['invoice_id'], toTable: 'billing.invoice', toColumns: ['id'], onDelete: 'CASCADE' },
    { id: 'fk_document_patient', fromTable: 'docs.document', fromColumns: ['patient_id'], toTable: 'patients.patient', toColumns: ['id'], onDelete: 'CASCADE', crossModule: true },
    { id: 'fk_document_encounter', fromTable: 'docs.document', fromColumns: ['encounter_id'], toTable: 'patients.encounter', toColumns: ['id'], onDelete: 'SET NULL', crossModule: true },
    { id: 'fk_tag_document', fromTable: 'docs.document_tag', fromColumns: ['document_id'], toTable: 'docs.document', toColumns: ['id'], onDelete: 'CASCADE' },
  ],
};
