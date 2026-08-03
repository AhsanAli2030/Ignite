import type { ModuleDef } from '../../tools/modctl/src/gen/def';

export const school: ModuleDef = {
  name: 'school',
  entities: [
    {
      model: 'Student',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        gradeLevel: 'int',
        enrollmentDate: 'date',
        status: { values: ['ACTIVE', 'INACTIVE', 'GRADUATED', 'SUSPENDED'] },
        gpa: 'int?',
        parentName: 'string?',
        parentEmail: 'string?',
        parentPhone: 'string?',
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'email', 'gradeLevel', 'status', 'enrollmentDate', 'gpa'],
        form: ['firstName', 'lastName', 'email', 'phone', 'gradeLevel', 'enrollmentDate', 'status', 'parentName', 'parentEmail', 'parentPhone'],
      },
    },
    {
      model: 'Teacher',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        subject: 'string',
        qualification: 'string?',
        hireDate: 'date',
        status: { values: ['ACTIVE', 'INACTIVE', 'LEAVE', 'RETIRED'] },
        experience: 'int=0',
        office: 'string?',
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'email', 'subject', 'status', 'hireDate', 'experience'],
        form: ['firstName', 'lastName', 'email', 'phone', 'subject', 'qualification', 'hireDate', 'status', 'experience', 'office'],
      },
    },
    {
      model: 'Class',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        code: 'string!unique',
        subject: 'string',
        gradeLevel: 'int',
        capacity: 'int',
        room: 'string?',
        schedule: 'string?',
        status: { values: ['ACTIVE', 'INACTIVE', 'CANCELLED'] },
        teacher: { relation: 'Teacher', onDelete: 'Restrict' },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'code', 'subject', 'gradeLevel', 'capacity', 'teacher', 'status'],
        form: ['name', 'code', 'subject', 'gradeLevel', 'capacity', 'room', 'schedule', 'status', 'teacher'],
      },
      // Was `enrollmentCount`, which matched no field and so scaffolded a stub
      // with no generated call site — `<field>Label` is the only wired seam
      // shape. A live enrollment count needs an aggregate on the list DTO,
      // which the generator does not emit; the capacity check that count was
      // reaching for now lives server-side in enrollmentFlow's guardAccept.
      seams: ['gradeLevelLabel'],
    },
    {
      model: 'Enrollment',
      expose: 'crud',
      audit: false,
      fields: {
        enrollmentDate: 'date',
        grade: 'string?',
        // Enrollment lifecycle is a WORKFLOW (school.workflow.json's
        // enrollmentFlow) — the generated `state` column replaces the old
        // authored status enum and adds the APPLIED step the enum never had.
        student: { relation: 'Student', onDelete: 'Cascade' },
        class: { relation: 'Class', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['enrollmentDate', 'student', 'class', 'grade'],
        form: ['enrollmentDate', 'student', 'class', 'grade'],
      },
    },
    {
      model: 'Grade',
      expose: 'crud',
      audit: false,
      fields: {
        assessmentName: 'string',
        score: 'int',
        totalScore: 'int=100',
        percentage: 'int?',
        assessmentDate: 'date',
        feedback: 'text?',
        student: { relation: 'Student', onDelete: 'Cascade' },
        class: { relation: 'Class', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['assessmentName', 'student', 'class', 'score', 'assessmentDate', 'percentage'],
        form: ['assessmentName', 'student', 'class', 'score', 'totalScore', 'assessmentDate', 'percentage', 'feedback'],
      },
    },
  ],
  nav: {
    section: 'School',
    items: [
      { label: 'Students', to: 'student', roles: ['ADMIN'] },
      { label: 'Teachers', to: 'teacher', roles: ['ADMIN'] },
      { label: 'Classes', to: 'class', roles: ['ADMIN'] },
      { label: 'Enrollments', to: 'enrollment', roles: ['ADMIN'] },
      { label: 'Grades', to: 'grade', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
