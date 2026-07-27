import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "school" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedSchool(prisma: PrismaClient) {
  // Idempotent: these fixtures use create() (not upsert) because the rows are
  // linked by generated ids, so clear the module's own tables first — child
  // tables before the parents they reference.
  await prisma.grade.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.student.deleteMany();
  await prisma.teacher.deleteMany();

  // Create Teachers
  const [t1, t2, t3, t4] = await Promise.all([
    prisma.teacher.create({
      data: {
        firstName: 'Sarah',
        lastName: 'Johnson',
        email: 'sarah.johnson@school.edu',
        phone: '+1-555-0101',
        subject: 'Mathematics',
        qualification: 'BSc Mathematics, MEd',
        hireDate: new Date('2018-08-15'),
        status: 'ACTIVE',
        experience: 6,
        office: 'Building A, Room 201',
      },
    }),
    prisma.teacher.create({
      data: {
        firstName: 'Michael',
        lastName: 'Chen',
        email: 'michael.chen@school.edu',
        phone: '+1-555-0102',
        subject: 'English Literature',
        qualification: 'BA English, MEd',
        hireDate: new Date('2019-09-01'),
        status: 'ACTIVE',
        experience: 5,
        office: 'Building B, Room 102',
      },
    }),
    prisma.teacher.create({
      data: {
        firstName: 'Emma',
        lastName: 'Rodriguez',
        email: 'emma.rodriguez@school.edu',
        phone: '+1-555-0103',
        subject: 'Science',
        qualification: 'BSc Chemistry, MEd',
        hireDate: new Date('2020-08-20'),
        status: 'ACTIVE',
        experience: 4,
        office: 'Science Wing, Lab 301',
      },
    }),
    prisma.teacher.create({
      data: {
        firstName: 'James',
        lastName: 'Williams',
        email: 'james.williams@school.edu',
        phone: '+1-555-0104',
        subject: 'History',
        qualification: 'BA History, MEd',
        hireDate: new Date('2017-07-10'),
        status: 'ACTIVE',
        experience: 7,
        office: 'Building C, Room 305',
      },
    }),
  ]);

  // Create Classes
  const [c1, c2, c3, c4] = await Promise.all([
    prisma.class.create({
      data: {
        name: 'Algebra I',
        code: 'MATH-101',
        subject: 'Mathematics',
        gradeLevel: 9,
        capacity: 30,
        room: 'A-201',
        schedule: 'Mon/Wed/Fri 9:00-9:50 AM',
        status: 'ACTIVE',
        teacherId: t1.id,
      },
    }),
    prisma.class.create({
      data: {
        name: 'American Literature',
        code: 'ENG-201',
        subject: 'English Literature',
        gradeLevel: 10,
        capacity: 25,
        room: 'B-102',
        schedule: 'Tue/Thu 10:00-11:30 AM',
        status: 'ACTIVE',
        teacherId: t2.id,
      },
    }),
    prisma.class.create({
      data: {
        name: 'Biology 101',
        code: 'SCI-301',
        subject: 'Science',
        gradeLevel: 9,
        capacity: 28,
        room: 'Science Lab 301',
        schedule: 'Mon/Wed/Fri 10:00-11:30 AM',
        status: 'ACTIVE',
        teacherId: t3.id,
      },
    }),
    prisma.class.create({
      data: {
        name: 'World History',
        code: 'HIST-101',
        subject: 'History',
        gradeLevel: 10,
        capacity: 32,
        room: 'C-305',
        schedule: 'Tue/Thu/Sat 1:00-2:00 PM',
        status: 'ACTIVE',
        teacherId: t4.id,
      },
    }),
  ]);

  // Create Students
  const [s1, s2, s3, s4, s5, s6, s7, s8] = await Promise.all([
    prisma.student.create({
      data: {
        firstName: 'Alex',
        lastName: 'Thompson',
        email: 'alex.thompson@student.edu',
        phone: '+1-555-0201',
        gradeLevel: 9,
        enrollmentDate: new Date('2024-08-15'),
        status: 'ACTIVE',
        gpa: 88,
        parentName: 'David Thompson',
        parentEmail: 'david.thompson@email.com',
        parentPhone: '+1-555-1001',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Jordan',
        lastName: 'Martinez',
        email: 'jordan.martinez@student.edu',
        phone: '+1-555-0202',
        gradeLevel: 10,
        enrollmentDate: new Date('2023-08-15'),
        status: 'ACTIVE',
        gpa: 92,
        parentName: 'Maria Martinez',
        parentEmail: 'maria.martinez@email.com',
        parentPhone: '+1-555-1002',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Casey',
        lastName: 'Lee',
        email: 'casey.lee@student.edu',
        phone: '+1-555-0203',
        gradeLevel: 9,
        enrollmentDate: new Date('2024-08-15'),
        status: 'ACTIVE',
        gpa: 85,
        parentName: 'Robert Lee',
        parentEmail: 'robert.lee@email.com',
        parentPhone: '+1-555-1003',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Taylor',
        lastName: 'Patel',
        email: 'taylor.patel@student.edu',
        phone: '+1-555-0204',
        gradeLevel: 10,
        enrollmentDate: new Date('2023-08-15'),
        status: 'ACTIVE',
        gpa: 90,
        parentName: 'Priya Patel',
        parentEmail: 'priya.patel@email.com',
        parentPhone: '+1-555-1004',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Morgan',
        lastName: 'Kim',
        email: 'morgan.kim@student.edu',
        phone: '+1-555-0205',
        gradeLevel: 9,
        enrollmentDate: new Date('2024-08-15'),
        status: 'ACTIVE',
        gpa: 87,
        parentName: 'James Kim',
        parentEmail: 'james.kim@email.com',
        parentPhone: '+1-555-1005',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Riley',
        lastName: 'Anderson',
        email: 'riley.anderson@student.edu',
        phone: '+1-555-0206',
        gradeLevel: 10,
        enrollmentDate: new Date('2023-08-15'),
        status: 'ACTIVE',
        gpa: 94,
        parentName: 'Susan Anderson',
        parentEmail: 'susan.anderson@email.com',
        parentPhone: '+1-555-1006',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Blake',
        lastName: 'Garcia',
        email: 'blake.garcia@student.edu',
        phone: '+1-555-0207',
        gradeLevel: 9,
        enrollmentDate: new Date('2024-08-15'),
        status: 'ACTIVE',
        gpa: 81,
        parentName: 'Carlos Garcia',
        parentEmail: 'carlos.garcia@email.com',
        parentPhone: '+1-555-1007',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Avery',
        lastName: 'Brown',
        email: 'avery.brown@student.edu',
        phone: '+1-555-0208',
        gradeLevel: 10,
        enrollmentDate: new Date('2023-08-15'),
        status: 'ACTIVE',
        gpa: 89,
        parentName: 'Patricia Brown',
        parentEmail: 'patricia.brown@email.com',
        parentPhone: '+1-555-1008',
      },
    }),
  ]);

  // Create Enrollments
  await Promise.all([
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2024-08-20'),
        grade: 'A',
        status: 'ENROLLED',
        studentId: s1.id,
        classId: c1.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2024-08-20'),
        grade: 'A',
        status: 'ENROLLED',
        studentId: s3.id,
        classId: c1.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2023-08-20'),
        grade: 'A+',
        status: 'ENROLLED',
        studentId: s2.id,
        classId: c2.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2023-08-20'),
        grade: 'A',
        status: 'ENROLLED',
        studentId: s4.id,
        classId: c2.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2024-08-20'),
        grade: 'B+',
        status: 'ENROLLED',
        studentId: s3.id,
        classId: c3.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2024-08-20'),
        grade: 'A',
        status: 'ENROLLED',
        studentId: s5.id,
        classId: c3.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2023-08-20'),
        grade: 'A+',
        status: 'ENROLLED',
        studentId: s4.id,
        classId: c4.id,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: new Date('2023-08-20'),
        grade: 'A',
        status: 'ENROLLED',
        studentId: s6.id,
        classId: c4.id,
      },
    }),
  ]);

  // Create Grades
  await Promise.all([
    prisma.grade.create({
      data: {
        assessmentName: 'Midterm Exam',
        score: 88,
        totalScore: 100,
        percentage: 88,
        assessmentDate: new Date('2024-10-15'),
        feedback: 'Good work on the algebra problems. Work on showing more steps.',
        studentId: s1.id,
        classId: c1.id,
      },
    }),
    prisma.grade.create({
      data: {
        assessmentName: 'Quiz 1',
        score: 42,
        totalScore: 50,
        percentage: 84,
        assessmentDate: new Date('2024-09-10'),
        feedback: 'Solid understanding of basic concepts.',
        studentId: s1.id,
        classId: c1.id,
      },
    }),
    prisma.grade.create({
      data: {
        assessmentName: 'Essay Assignment',
        score: 92,
        totalScore: 100,
        percentage: 92,
        assessmentDate: new Date('2024-10-01'),
        feedback: 'Excellent analysis and writing. Strong thesis.',
        studentId: s2.id,
        classId: c2.id,
      },
    }),
    prisma.grade.create({
      data: {
        assessmentName: 'Lab Report',
        score: 85,
        totalScore: 100,
        percentage: 85,
        assessmentDate: new Date('2024-09-25'),
        feedback: 'Good experimental design. Double-check calculations next time.',
        studentId: s3.id,
        classId: c3.id,
      },
    }),
    prisma.grade.create({
      data: {
        assessmentName: 'Midterm Exam',
        score: 94,
        totalScore: 100,
        percentage: 94,
        assessmentDate: new Date('2024-10-20'),
        feedback: 'Exceptional performance. Outstanding grasp of material.',
        studentId: s6.id,
        classId: c4.id,
      },
    }),
  ]);

  console.log('Seeded school: 4 teachers, 4 classes, 8 students, 8 enrollments, 5 grades');
}
