import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Clinic management — patients, clinicians, the appointments between them, and
 * the prescriptions and invoices that come out of a visit.
 *
 * Single-word module name on purpose: it is projected straight into
 * identifiers (`clinicNav`, `ClinicModule`, `seedClinic`), and a hyphenated
 * name would emit an invalid one.
 */
export const clinic: ModuleDef = {
  name: 'clinic',
  entities: [
    {
      model: 'Patient',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        dateOfBirth: 'date',
        gender: { values: ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'] },
        bloodType: { values: ['UNKNOWN', 'A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'] },
        allergies: 'text?',
        insuranceProvider: 'string?',
        insuranceNumber: 'string?',
        emergencyContact: 'string?',
        emergencyPhone: 'string?',
        registeredOn: 'date',
        status: { values: ['ACTIVE', 'INACTIVE', 'TRANSFERRED'] },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'dateOfBirth', 'gender', 'bloodType', 'status'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'dateOfBirth',
          'gender',
          'bloodType',
          'allergies',
          'insuranceProvider',
          'insuranceNumber',
          'emergencyContact',
          'emergencyPhone',
          'registeredOn',
          'status',
        ],
      },
    },
    {
      model: 'Doctor',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        specialty: 'string',
        licenseNumber: 'string!unique',
        department: 'string',
        roomNumber: 'string?',
        hireDate: 'date',
        status: { values: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'] },
        consultationFeeCents: 'money',
        bio: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'specialty', 'department', 'consultationFeeCents', 'status'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'specialty',
          'licenseNumber',
          'department',
          'roomNumber',
          'hireDate',
          'status',
          'consultationFeeCents',
          'bio',
        ],
      },
    },
    {
      model: 'Appointment',
      expose: 'crud',
      audit: true,
      fields: {
        scheduledAt: 'datetime',
        durationMinutes: 'int=30',
        appointmentType: { values: ['CONSULTATION', 'FOLLOW_UP', 'PROCEDURE', 'SCREENING', 'EMERGENCY'] },
        // Appointment lifecycle is a WORKFLOW (clinic.workflow.json's
        // appointmentFlow) — the generated `state` column replaces the old
        // authored status enum.
        reason: 'string',
        notes: 'text?',
        patient: { relation: 'Patient', onDelete: 'Cascade' },
        doctor: { relation: 'Doctor', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['scheduledAt', 'patient', 'doctor', 'appointmentType', 'reason'],
        form: [
          'scheduledAt',
          'durationMinutes',
          'patient',
          'doctor',
          'appointmentType',
          'reason',
          'notes',
        ],
      },
      // `<field>Label` is the only seam name with a generated call site
      // (emit/web.ts's labelSeamsByField) — `appointmentSlot` matched no
      // field, so it scaffolded an unwired stub.
      seams: ['appointmentTypeLabel'],
    },
    {
      model: 'Prescription',
      expose: 'crud',
      audit: true,
      fields: {
        medication: 'string',
        dosage: 'string',
        frequency: 'string',
        durationDays: 'int',
        instructions: 'text?',
        issuedOn: 'date',
        refillsRemaining: 'int=0',
        status: { values: ['ACTIVE', 'COMPLETED', 'CANCELLED'] },
        patient: { relation: 'Patient', onDelete: 'Cascade' },
        doctor: { relation: 'Doctor', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['medication', 'dosage', 'patient', 'doctor', 'issuedOn', 'refillsRemaining', 'status'],
        form: [
          'patient',
          'doctor',
          'medication',
          'dosage',
          'frequency',
          'durationDays',
          'refillsRemaining',
          'issuedOn',
          'status',
          'instructions',
        ],
      },
    },
    {
      model: 'Invoice',
      expose: 'crud',
      audit: true,
      fields: {
        invoiceNumber: 'string!unique',
        amountCents: 'money',
        issuedOn: 'date',
        dueOn: 'date',
        status: { values: ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'VOID'] },
        paymentMethod: { values: ['UNPAID', 'CASH', 'CARD', 'INSURANCE', 'TRANSFER'] },
        notes: 'text?',
        patient: { relation: 'Patient', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['invoiceNumber', 'patient', 'amountCents', 'issuedOn', 'dueOn', 'paymentMethod', 'status'],
        form: [
          'invoiceNumber',
          'patient',
          'amountCents',
          'issuedOn',
          'dueOn',
          'status',
          'paymentMethod',
          'notes',
        ],
      },
    },
  ],
  nav: {
    section: 'Clinic',
    items: [
      { label: 'Patients', to: 'patient', roles: ['ADMIN'] },
      { label: 'Doctors', to: 'doctor', roles: ['ADMIN'] },
      { label: 'Appointments', to: 'appointment', roles: ['ADMIN'] },
      { label: 'Prescriptions', to: 'prescription', roles: ['ADMIN'] },
      { label: 'Invoices', to: 'invoice', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
