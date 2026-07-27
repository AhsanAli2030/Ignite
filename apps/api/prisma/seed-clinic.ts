import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "clinic" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedClinic(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.invoice.deleteMany();
  await prisma.prescription.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.patient.deleteMany();

  const [almeida, kaur, novak, oduya] = await Promise.all([
    prisma.doctor.create({
      data: {
        firstName: 'Sofia',
        lastName: 'Almeida',
        email: 'sofia.almeida@clinic.dev',
        phone: '+1-555-0701',
        specialty: 'General Practice',
        licenseNumber: 'MD-114203',
        department: 'Primary Care',
        roomNumber: 'C-104',
        hireDate: new Date('2015-09-07'),
        status: 'ACTIVE',
        consultationFeeCents: 12000,
        bio: 'Family medicine. Carries the largest continuing-care list in the practice.',
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Ravi',
        lastName: 'Kaur',
        email: 'ravi.kaur@clinic.dev',
        phone: '+1-555-0702',
        specialty: 'Cardiology',
        licenseNumber: 'MD-228741',
        department: 'Specialist Clinics',
        roomNumber: 'B-212',
        hireDate: new Date('2018-03-19'),
        status: 'ACTIVE',
        consultationFeeCents: 24500,
        bio: 'Interventional cardiology. Runs the Tuesday and Thursday specialist lists.',
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Marta',
        lastName: 'Novak',
        email: 'marta.novak@clinic.dev',
        phone: '+1-555-0703',
        specialty: 'Dermatology',
        licenseNumber: 'MD-337112',
        department: 'Specialist Clinics',
        roomNumber: 'B-108',
        hireDate: new Date('2021-11-02'),
        status: 'ACTIVE',
        consultationFeeCents: 18000,
        bio: 'Skin cancer screening and minor surgical excision under local anaesthetic.',
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Tunde',
        lastName: 'Oduya',
        email: 'tunde.oduya@clinic.dev',
        phone: '+1-555-0704',
        specialty: 'Paediatrics',
        licenseNumber: 'MD-441908',
        department: 'Primary Care',
        roomNumber: 'C-201',
        hireDate: new Date('2019-06-24'),
        status: 'ON_LEAVE',
        consultationFeeCents: 15000,
        bio: 'Paediatric care from birth to sixteen. On secondment to the regional hospital.',
      },
    }),
  ]);

  const [harper, ibrahim, castellanos, wong, fitzgerald, park] = await Promise.all([
    prisma.patient.create({
      data: {
        firstName: 'Eleanor',
        lastName: 'Harper',
        email: 'eleanor.harper@example.com',
        phone: '+1-555-0801',
        dateOfBirth: new Date('1958-03-22'),
        gender: 'FEMALE',
        bloodType: 'A_POS',
        allergies: 'Penicillin — documented anaphylaxis in 2011. Avoid all beta-lactams.',
        insuranceProvider: 'Meridian Health',
        insuranceNumber: 'MH-4471029',
        emergencyContact: 'Graham Harper (husband)',
        emergencyPhone: '+1-555-1801',
        registeredOn: new Date('2009-02-11'),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Yusuf',
        lastName: 'Ibrahim',
        email: 'yusuf.ibrahim@example.com',
        phone: '+1-555-0802',
        dateOfBirth: new Date('1991-11-08'),
        gender: 'MALE',
        bloodType: 'O_NEG',
        insuranceProvider: 'Northgate Mutual',
        insuranceNumber: 'NM-8823104',
        emergencyContact: 'Amina Ibrahim (sister)',
        emergencyPhone: '+1-555-1802',
        registeredOn: new Date('2020-07-30'),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Lucia',
        lastName: 'Castellanos',
        email: 'lucia.castellanos@example.com',
        phone: '+1-555-0803',
        dateOfBirth: new Date('2016-06-14'),
        gender: 'FEMALE',
        bloodType: 'B_POS',
        allergies: 'Peanut — carries an adrenaline auto-injector.',
        insuranceProvider: 'Meridian Health',
        insuranceNumber: 'MH-9910523',
        emergencyContact: 'Rosa Castellanos (mother)',
        emergencyPhone: '+1-555-1803',
        registeredOn: new Date('2016-08-02'),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Daniel',
        lastName: 'Wong',
        email: 'daniel.wong@example.com',
        phone: '+1-555-0804',
        dateOfBirth: new Date('1974-01-30'),
        gender: 'MALE',
        bloodType: 'AB_POS',
        insuranceProvider: 'Northgate Mutual',
        insuranceNumber: 'NM-2274618',
        emergencyContact: 'Mei Wong (wife)',
        emergencyPhone: '+1-555-1804',
        registeredOn: new Date('2013-04-17'),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Bridget',
        lastName: 'Fitzgerald',
        email: 'bridget.fitzgerald@example.com',
        phone: '+1-555-0805',
        dateOfBirth: new Date('1946-09-03'),
        gender: 'FEMALE',
        bloodType: 'O_POS',
        allergies: 'Sulfa drugs — rash.',
        insuranceProvider: 'Statewide Senior Plan',
        insuranceNumber: 'SS-1102847',
        emergencyContact: 'Colm Fitzgerald (son)',
        emergencyPhone: '+1-555-1805',
        registeredOn: new Date('2004-10-25'),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Ji-woo',
        lastName: 'Park',
        email: 'jiwoo.park@example.com',
        phone: '+1-555-0806',
        dateOfBirth: new Date('1999-12-19'),
        gender: 'UNDISCLOSED',
        bloodType: 'UNKNOWN',
        registeredOn: new Date('2024-01-09'),
        status: 'TRANSFERRED',
      },
    }),
  ]);

  await Promise.all([
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-27T09:00:00Z'),
        durationMinutes: 20,
        appointmentType: 'FOLLOW_UP',
        status: 'COMPLETED',
        reason: 'Blood pressure review, six weeks after starting ramipril',
        notes: 'BP 138/84, down from 156/94. Continue current dose; recheck in three months.',
        patientId: harper.id,
        doctorId: almeida.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-27T11:30:00Z'),
        durationMinutes: 40,
        appointmentType: 'CONSULTATION',
        status: 'IN_PROGRESS',
        reason: 'Exertional chest tightness on the stairs, three-week history',
        patientId: wong.id,
        doctorId: kaur.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-27T14:00:00Z'),
        durationMinutes: 30,
        appointmentType: 'SCREENING',
        status: 'CHECKED_IN',
        reason: 'Annual mole mapping — family history of melanoma',
        patientId: fitzgerald.id,
        doctorId: novak.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-28T10:15:00Z'),
        durationMinutes: 20,
        appointmentType: 'CONSULTATION',
        status: 'SCHEDULED',
        reason: 'Persistent dry cough, four weeks',
        patientId: ibrahim.id,
        doctorId: almeida.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-29T16:45:00Z'),
        durationMinutes: 30,
        appointmentType: 'PROCEDURE',
        status: 'SCHEDULED',
        reason: 'Excision of benign lesion, left forearm, under local',
        patientId: fitzgerald.id,
        doctorId: novak.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-24T08:30:00Z'),
        durationMinutes: 20,
        appointmentType: 'EMERGENCY',
        status: 'COMPLETED',
        reason: 'Allergic reaction after accidental peanut exposure at school',
        notes: 'Auto-injector given by school staff before arrival. Observed 4h, discharged well.',
        patientId: castellanos.id,
        doctorId: almeida.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-23T13:00:00Z'),
        durationMinutes: 20,
        appointmentType: 'FOLLOW_UP',
        status: 'NO_SHOW',
        reason: 'Post-discharge review',
        patientId: park.id,
        doctorId: almeida.id,
      },
    }),
    prisma.appointment.create({
      data: {
        scheduledAt: new Date('2026-07-22T15:20:00Z'),
        durationMinutes: 30,
        appointmentType: 'CONSULTATION',
        status: 'CANCELLED',
        reason: 'Routine review — cancelled, clinician on leave',
        patientId: castellanos.id,
        doctorId: oduya.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.prescription.create({
      data: {
        medication: 'Ramipril',
        dosage: '5 mg',
        frequency: 'Once daily, morning',
        durationDays: 90,
        instructions: 'Take with or without food. Report a persistent dry cough.',
        issuedOn: new Date('2026-07-27'),
        refillsRemaining: 2,
        status: 'ACTIVE',
        patientId: harper.id,
        doctorId: almeida.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Atorvastatin',
        dosage: '20 mg',
        frequency: 'Once daily, evening',
        durationDays: 90,
        instructions: 'Avoid grapefruit juice. Report unexplained muscle pain.',
        issuedOn: new Date('2026-07-27'),
        refillsRemaining: 2,
        status: 'ACTIVE',
        patientId: harper.id,
        doctorId: almeida.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Adrenaline auto-injector',
        dosage: '150 mcg',
        frequency: 'As required for anaphylaxis',
        durationDays: 365,
        instructions: 'Two devices — one held at school. Call emergency services after any use.',
        issuedOn: new Date('2026-07-24'),
        refillsRemaining: 1,
        status: 'ACTIVE',
        patientId: castellanos.id,
        doctorId: almeida.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Bisoprolol',
        dosage: '2.5 mg',
        frequency: 'Once daily',
        durationDays: 28,
        instructions: 'Starting dose pending exercise tolerance test.',
        issuedOn: new Date('2026-07-27'),
        refillsRemaining: 0,
        status: 'ACTIVE',
        patientId: wong.id,
        doctorId: kaur.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Amoxicillin',
        dosage: '500 mg',
        frequency: 'Three times daily',
        durationDays: 7,
        instructions: 'Complete the full course.',
        issuedOn: new Date('2026-05-12'),
        refillsRemaining: 0,
        status: 'COMPLETED',
        patientId: ibrahim.id,
        doctorId: almeida.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Codeine phosphate',
        dosage: '30 mg',
        frequency: 'Up to four times daily',
        durationDays: 5,
        instructions: 'Cancelled before dispensing — interaction with existing medication.',
        issuedOn: new Date('2026-06-30'),
        refillsRemaining: 0,
        status: 'CANCELLED',
        patientId: fitzgerald.id,
        doctorId: novak.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0431',
        amountCents: 12000,
        issuedOn: new Date('2026-07-27'),
        dueOn: new Date('2026-08-26'),
        status: 'PAID',
        paymentMethod: 'INSURANCE',
        notes: 'Settled directly by Meridian Health.',
        patientId: harper.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0432',
        amountCents: 24500,
        issuedOn: new Date('2026-07-27'),
        dueOn: new Date('2026-08-26'),
        status: 'SENT',
        paymentMethod: 'UNPAID',
        notes: 'Cardiology consultation. Awaiting insurer pre-authorisation.',
        patientId: wong.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0388',
        amountCents: 18000,
        issuedOn: new Date('2026-06-14'),
        dueOn: new Date('2026-07-14'),
        status: 'OVERDUE',
        paymentMethod: 'UNPAID',
        notes: 'Second reminder sent 21 July.',
        patientId: fitzgerald.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0402',
        amountCents: 15000,
        issuedOn: new Date('2026-07-24'),
        dueOn: new Date('2026-08-23'),
        status: 'PAID',
        paymentMethod: 'CARD',
        patientId: castellanos.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0440',
        amountCents: 12000,
        issuedOn: new Date('2026-07-28'),
        dueOn: new Date('2026-08-27'),
        status: 'DRAFT',
        paymentMethod: 'UNPAID',
        patientId: ibrahim.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0369',
        amountCents: 12000,
        issuedOn: new Date('2026-05-30'),
        dueOn: new Date('2026-06-29'),
        status: 'VOID',
        paymentMethod: 'UNPAID',
        notes: 'Raised in error against a cancelled appointment.',
        patientId: park.id,
      },
    }),
  ]);

  console.log('Seeded clinic: 4 doctors, 6 patients, 8 appointments, 6 prescriptions, 6 invoices');
}
