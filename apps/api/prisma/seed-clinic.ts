import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "clinic" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 *
 * Idempotent: patients/doctors key off `email`, invoices off `invoiceNumber`;
 * appointments and prescriptions have no natural key, so they are identified
 * by the patient + an identifying column. All dates are fixed literals — never
 * `Date.now()` — so re-seeding is deterministic.
 *
 * Every enum value appears at least once (all 9 blood types, all 6 appointment
 * statuses, all 5 invoice statuses, …) so the generated pages exercise every
 * rendering path rather than just the happy one.
 */
export async function seedClinic(prisma: PrismaClient) {
  // ── Patients ─────────────────────────────────────────────────────────────
  const patientData = [
    { firstName: 'Elena', lastName: 'Fischer', email: 'elena.fischer@example.com', phone: '+1 415 555 0201', dateOfBirth: new Date('1984-03-12'), gender: 'FEMALE', bloodType: 'O_POS', allergies: 'Penicillin — rash.', insuranceProvider: 'Blue Shield', insuranceNumber: 'BS-4471902', emergencyContact: 'Tomas Fischer', emergencyPhone: '+1 415 555 0202', registeredOn: new Date('2021-06-14'), status: 'ACTIVE' },
    { firstName: 'Rahul', lastName: 'Mehta', email: 'rahul.mehta@example.com', phone: '+1 415 555 0233', dateOfBirth: new Date('1977-11-30'), gender: 'MALE', bloodType: 'A_POS', insuranceProvider: 'Aetna', insuranceNumber: 'AE-8830155', emergencyContact: 'Priya Mehta', emergencyPhone: '+1 415 555 0234', registeredOn: new Date('2020-02-03'), status: 'ACTIVE' },
    { firstName: 'Sofia', lastName: 'Marchetti', email: 'sofia.marchetti@example.com', dateOfBirth: new Date('1995-07-22'), gender: 'FEMALE', bloodType: 'B_NEG', allergies: 'Latex.', insuranceProvider: 'Kaiser', insuranceNumber: 'KP-2298471', registeredOn: new Date('2023-09-08'), status: 'ACTIVE' },
    { firstName: 'Ben', lastName: 'Adeyemi', email: 'ben.adeyemi@example.com', phone: '+1 415 555 0255', dateOfBirth: new Date('1962-01-09'), gender: 'MALE', bloodType: 'AB_POS', allergies: 'Sulfa drugs; shellfish.', insuranceProvider: 'Medicare', insuranceNumber: 'MC-7712004', emergencyContact: 'Ade Adeyemi', emergencyPhone: '+1 415 555 0256', registeredOn: new Date('2018-04-27'), status: 'ACTIVE' },
    { firstName: 'Claire', lastName: 'Dubois', email: 'claire.dubois@example.com', phone: '+1 415 555 0277', dateOfBirth: new Date('2001-05-18'), gender: 'FEMALE', bloodType: 'A_NEG', registeredOn: new Date('2024-11-02'), status: 'ACTIVE' },
    { firstName: 'Jonas', lastName: 'Berg', email: 'jonas.berg@example.com', dateOfBirth: new Date('1989-08-04'), gender: 'MALE', bloodType: 'O_NEG', insuranceProvider: 'United', insuranceNumber: 'UN-5540982', registeredOn: new Date('2022-03-19'), status: 'TRANSFERRED' },
    { firstName: 'Amara', lastName: 'Okonkwo', email: 'amara.okonkwo@example.com', phone: '+1 415 555 0299', dateOfBirth: new Date('1993-12-27'), gender: 'FEMALE', bloodType: 'B_POS', allergies: 'Ibuprofen.', insuranceProvider: 'Cigna', insuranceNumber: 'CG-6613870', emergencyContact: 'Chidi Okonkwo', emergencyPhone: '+1 415 555 0300', registeredOn: new Date('2023-01-11'), status: 'ACTIVE' },
    { firstName: 'Peter', lastName: 'Lindqvist', email: 'peter.lindqvist@example.com', dateOfBirth: new Date('1955-09-15'), gender: 'MALE', bloodType: 'AB_NEG', insuranceProvider: 'Medicare', insuranceNumber: 'MC-1180773', registeredOn: new Date('2016-10-05'), status: 'INACTIVE' },
    { firstName: 'Riley', lastName: 'Nakamura', email: 'riley.nakamura@example.com', phone: '+1 415 555 0311', dateOfBirth: new Date('1998-02-14'), gender: 'OTHER', bloodType: 'UNKNOWN', registeredOn: new Date('2025-05-30'), status: 'ACTIVE' },
    { firstName: 'Sam', lastName: 'Ortiz', email: 'sam.ortiz@example.com', dateOfBirth: new Date('1971-06-08'), gender: 'UNDISCLOSED', bloodType: 'O_POS', emergencyContact: 'Lupe Ortiz', emergencyPhone: '+1 415 555 0322', registeredOn: new Date('2019-07-21'), status: 'ACTIVE' },
  ] as const;

  const patients: Record<string, string> = {};
  for (const p of patientData) {
    const row = await prisma.patient.upsert({ where: { email: p.email }, update: p as never, create: p as never });
    patients[p.email] = row.id;
  }

  // ── Doctors ──────────────────────────────────────────────────────────────
  const doctorData = [
    { firstName: 'Nadia', lastName: 'Okafor', email: 'n.okafor@clinic.dev', phone: '+1 415 555 0140', specialty: 'Cardiology', licenseNumber: 'CA-MD-114872', department: 'Cardiology', roomNumber: '3A-12', hireDate: new Date('2015-08-17'), status: 'ACTIVE', consultationFeeCents: 32500, bio: 'Interventional cardiologist; 18 years in practice.' },
    { firstName: 'Marco', lastName: 'Bellini', email: 'm.bellini@clinic.dev', phone: '+1 415 555 0141', specialty: 'Family Medicine', licenseNumber: 'CA-MD-229013', department: 'Primary Care', roomNumber: '1B-04', hireDate: new Date('2018-01-22'), status: 'ACTIVE', consultationFeeCents: 18000 },
    { firstName: 'Priya', lastName: 'Raghavan', email: 'p.raghavan@clinic.dev', specialty: 'Dermatology', licenseNumber: 'CA-MD-337541', department: 'Dermatology', roomNumber: '2C-09', hireDate: new Date('2020-05-04'), status: 'ACTIVE', consultationFeeCents: 24000, bio: 'Focus on paediatric dermatology.' },
    { firstName: 'Tom', lastName: 'Whitaker', email: 't.whitaker@clinic.dev', phone: '+1 415 555 0143', specialty: 'Orthopaedics', licenseNumber: 'CA-MD-441226', department: 'Surgery', roomNumber: '4A-01', hireDate: new Date('2012-11-09'), status: 'ON_LEAVE', consultationFeeCents: 41000, bio: 'Sabbatical until March.' },
    { firstName: 'Hannah', lastName: 'Lund', email: 'h.lund@clinic.dev', specialty: 'Paediatrics', licenseNumber: 'CA-MD-556390', department: 'Paediatrics', roomNumber: '1A-07', hireDate: new Date('2021-09-13'), status: 'ACTIVE', consultationFeeCents: 19500 },
    { firstName: 'Ken', lastName: 'Mori', email: 'k.mori@clinic.dev', specialty: 'Radiology', licenseNumber: 'CA-MD-660118', department: 'Imaging', hireDate: new Date('2009-03-02'), status: 'INACTIVE', consultationFeeCents: 28000, bio: 'Retired 2025.' },
  ] as const;

  const doctors: Record<string, string> = {};
  for (const d of doctorData) {
    const row = await prisma.doctor.upsert({ where: { email: d.email }, update: d as never, create: d as never });
    doctors[d.email] = row.id;
  }

  // ── Appointments ─────────────────────────────────────────────────────────
  const appointmentData = [
    { email: 'elena.fischer@example.com', doc: 'n.okafor@clinic.dev', scheduledAt: new Date('2026-07-28T16:00:00Z'), durationMinutes: 30, appointmentType: 'FOLLOW_UP', status: 'SCHEDULED', reason: 'Post-stent review', notes: null },
    { email: 'rahul.mehta@example.com', doc: 'm.bellini@clinic.dev', scheduledAt: new Date('2026-07-27T15:30:00Z'), durationMinutes: 20, appointmentType: 'CONSULTATION', status: 'CHECKED_IN', reason: 'Persistent cough', notes: 'Three weeks, no fever.' },
    { email: 'sofia.marchetti@example.com', doc: 'p.raghavan@clinic.dev', scheduledAt: new Date('2026-07-27T14:00:00Z'), durationMinutes: 30, appointmentType: 'SCREENING', status: 'IN_PROGRESS', reason: 'Annual mole check', notes: null },
    { email: 'ben.adeyemi@example.com', doc: 'n.okafor@clinic.dev', scheduledAt: new Date('2026-07-24T17:15:00Z'), durationMinutes: 45, appointmentType: 'PROCEDURE', status: 'COMPLETED', reason: 'Echocardiogram', notes: 'Mild valve regurgitation; recheck in 6 months.' },
    { email: 'claire.dubois@example.com', doc: 'h.lund@clinic.dev', scheduledAt: new Date('2026-07-23T13:00:00Z'), durationMinutes: 20, appointmentType: 'CONSULTATION', status: 'CANCELLED', reason: 'Travel vaccinations', notes: 'Cancelled by patient.' },
    { email: 'amara.okonkwo@example.com', doc: 'm.bellini@clinic.dev', scheduledAt: new Date('2026-07-22T18:30:00Z'), durationMinutes: 20, appointmentType: 'FOLLOW_UP', status: 'NO_SHOW', reason: 'Blood pressure review', notes: null },
    { email: 'sam.ortiz@example.com', doc: 'n.okafor@clinic.dev', scheduledAt: new Date('2026-07-26T09:45:00Z'), durationMinutes: 60, appointmentType: 'EMERGENCY', status: 'COMPLETED', reason: 'Chest pain — walk-in', notes: 'Ruled out MI; discharged with GP follow-up.' },
    { email: 'riley.nakamura@example.com', doc: 'p.raghavan@clinic.dev', scheduledAt: new Date('2026-07-29T11:00:00Z'), durationMinutes: 30, appointmentType: 'CONSULTATION', status: 'SCHEDULED', reason: 'Eczema flare', notes: null },
    { email: 'elena.fischer@example.com', doc: 'm.bellini@clinic.dev', scheduledAt: new Date('2026-07-30T15:00:00Z'), durationMinutes: 20, appointmentType: 'FOLLOW_UP', status: 'SCHEDULED', reason: 'Medication review', notes: null },
    { email: 'peter.lindqvist@example.com', doc: 'h.lund@clinic.dev', scheduledAt: new Date('2026-07-20T10:30:00Z'), durationMinutes: 30, appointmentType: 'SCREENING', status: 'COMPLETED', reason: 'Routine bloods', notes: null },
  ] as const;

  for (const a of appointmentData) {
    const { email, doc, ...rest } = a;
    const patientId = patients[email];
    const data = { ...rest, patientId, doctorId: doctors[doc] };
    const existing = await prisma.appointment.findFirst({ where: { patientId, scheduledAt: a.scheduledAt } });
    if (existing) await prisma.appointment.update({ where: { id: existing.id }, data: data as never });
    else await prisma.appointment.create({ data: data as never });
  }

  // ── Prescriptions ────────────────────────────────────────────────────────
  const prescriptionData = [
    { email: 'elena.fischer@example.com', doc: 'n.okafor@clinic.dev', medication: 'Atorvastatin', dosage: '20 mg', frequency: 'Once daily, evening', durationDays: 90, instructions: 'Take with or without food. Report muscle pain.', issuedOn: new Date('2026-07-01'), refillsRemaining: 2, status: 'ACTIVE' },
    { email: 'elena.fischer@example.com', doc: 'n.okafor@clinic.dev', medication: 'Clopidogrel', dosage: '75 mg', frequency: 'Once daily', durationDays: 180, instructions: null, issuedOn: new Date('2026-06-14'), refillsRemaining: 3, status: 'ACTIVE' },
    { email: 'rahul.mehta@example.com', doc: 'm.bellini@clinic.dev', medication: 'Amoxicillin', dosage: '500 mg', frequency: 'Three times daily', durationDays: 7, instructions: 'Complete the full course.', issuedOn: new Date('2026-07-27'), refillsRemaining: 0, status: 'ACTIVE' },
    { email: 'ben.adeyemi@example.com', doc: 'n.okafor@clinic.dev', medication: 'Lisinopril', dosage: '10 mg', frequency: 'Once daily, morning', durationDays: 90, instructions: null, issuedOn: new Date('2026-05-02'), refillsRemaining: 1, status: 'ACTIVE' },
    { email: 'ben.adeyemi@example.com', doc: 'n.okafor@clinic.dev', medication: 'Furosemide', dosage: '40 mg', frequency: 'Once daily', durationDays: 30, instructions: 'Discontinued — switched to Lisinopril.', issuedOn: new Date('2026-03-11'), refillsRemaining: 0, status: 'CANCELLED' },
    { email: 'sofia.marchetti@example.com', doc: 'p.raghavan@clinic.dev', medication: 'Hydrocortisone cream', dosage: '1%', frequency: 'Twice daily to affected area', durationDays: 14, instructions: 'Avoid the face.', issuedOn: new Date('2026-07-10'), refillsRemaining: 1, status: 'ACTIVE' },
    { email: 'amara.okonkwo@example.com', doc: 'm.bellini@clinic.dev', medication: 'Paracetamol', dosage: '500 mg', frequency: 'Up to four times daily', durationDays: 10, instructions: 'Patient allergic to ibuprofen — do not substitute NSAIDs.', issuedOn: new Date('2026-06-28'), refillsRemaining: 0, status: 'COMPLETED' },
    { email: 'peter.lindqvist@example.com', doc: 'h.lund@clinic.dev', medication: 'Metformin', dosage: '850 mg', frequency: 'Twice daily with meals', durationDays: 90, instructions: null, issuedOn: new Date('2026-01-15'), refillsRemaining: 0, status: 'COMPLETED' },
  ] as const;

  for (const r of prescriptionData) {
    const { email, doc, ...rest } = r;
    const patientId = patients[email];
    const data = { ...rest, patientId, doctorId: doctors[doc] };
    const existing = await prisma.prescription.findFirst({
      where: { patientId, medication: r.medication, issuedOn: r.issuedOn },
    });
    if (existing) await prisma.prescription.update({ where: { id: existing.id }, data: data as never });
    else await prisma.prescription.create({ data: data as never });
  }

  // ── Invoices ─────────────────────────────────────────────────────────────
  const invoiceData = [
    { invoiceNumber: 'CL-2026-0412', email: 'ben.adeyemi@example.com', amountCents: 41000, issuedOn: new Date('2026-07-24'), dueOn: new Date('2026-08-23'), status: 'PAID', paymentMethod: 'INSURANCE', notes: 'Echocardiogram + consultation.' },
    { invoiceNumber: 'CL-2026-0413', email: 'sam.ortiz@example.com', amountCents: 68000, issuedOn: new Date('2026-07-26'), dueOn: new Date('2026-08-25'), status: 'SENT', paymentMethod: 'UNPAID', notes: 'Emergency attendance, 60 min.' },
    { invoiceNumber: 'CL-2026-0414', email: 'elena.fischer@example.com', amountCents: 32500, issuedOn: new Date('2026-07-01'), dueOn: new Date('2026-07-31'), status: 'PAID', paymentMethod: 'CARD', notes: null },
    { invoiceNumber: 'CL-2026-0388', email: 'amara.okonkwo@example.com', amountCents: 18000, issuedOn: new Date('2026-05-30'), dueOn: new Date('2026-06-29'), status: 'OVERDUE', paymentMethod: 'UNPAID', notes: 'Second reminder sent.' },
    { invoiceNumber: 'CL-2026-0415', email: 'sofia.marchetti@example.com', amountCents: 24000, issuedOn: new Date('2026-07-27'), dueOn: new Date('2026-08-26'), status: 'DRAFT', paymentMethod: 'UNPAID', notes: null },
    { invoiceNumber: 'CL-2026-0301', email: 'jonas.berg@example.com', amountCents: 19500, issuedOn: new Date('2026-02-14'), dueOn: new Date('2026-03-16'), status: 'VOID', paymentMethod: 'UNPAID', notes: 'Raised in error — patient transferred.' },
    { invoiceNumber: 'CL-2026-0402', email: 'rahul.mehta@example.com', amountCents: 18000, issuedOn: new Date('2026-07-27'), dueOn: new Date('2026-08-26'), status: 'SENT', paymentMethod: 'UNPAID', notes: null },
    { invoiceNumber: 'CL-2026-0350', email: 'peter.lindqvist@example.com', amountCents: 19500, issuedOn: new Date('2026-01-15'), dueOn: new Date('2026-02-14'), status: 'PAID', paymentMethod: 'CASH', notes: null },
  ] as const;

  for (const i of invoiceData) {
    const { email, ...rest } = i;
    const data = { ...rest, patientId: patients[email] };
    await prisma.invoice.upsert({
      where: { invoiceNumber: i.invoiceNumber },
      update: data as never,
      create: data as never,
    });
  }

  console.log(
    `Seeded clinic: ${patientData.length} patients, ${doctorData.length} doctors, ` +
      `${appointmentData.length} appointments, ${prescriptionData.length} prescriptions, ` +
      `${invoiceData.length} invoices`,
  );
}
