import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Library — books, the members who borrow them, and the loans between them.
 *
 * Two roles beyond ADMIN (declared in library.workflow.json): LIBRARIAN runs
 * the circulation desk and sees every loan; MEMBER browses the catalogue,
 * requests loans and sees only their own (per-role row ownership — the link
 * from a signed-in account to its member record is `LibraryMember.user`, an
 * external relation to the chassis `User`).
 *
 * `LibraryMember`, not `Member`: model names share one Prisma namespace across
 * every installed module, and gym already owns `Member`. The author is a plain
 * string on `Book` for the same reason — journal owns `Author`.
 *
 * A loan's lifecycle is a WORKFLOW (library.workflow.json's loanFlow), so its
 * `state` column, `issuedAt`/`returnedAt` stamping and the copy counting on
 * issue/return all live there, not here.
 */
export const library: ModuleDef = {
  name: 'library',
  entities: [
    {
      model: 'Book',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        author: 'string',
        isbn: 'string!unique',
        genre: { values: ['FICTION', 'NON_FICTION', 'SCIENCE', 'HISTORY', 'CHILDREN', 'REFERENCE'] },
        publishedYear: 'int?',
        shelf: 'string?',
        totalCopies: 'int=1',
        // Kept in step by loanFlow's issue/return effects; editable so the
        // desk can correct a count after a stock-take.
        availableCopies: 'int=1',
        description: 'text?',
      },
      api: {
        list: 'ADMIN|LIBRARIAN|MEMBER',
        detail: 'ADMIN|LIBRARIAN|MEMBER',
        create: 'ADMIN|LIBRARIAN',
        update: 'ADMIN|LIBRARIAN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['title', 'author', 'genre', 'availableCopies', 'totalCopies', 'shelf'],
        form: ['title', 'author', 'isbn', 'genre', 'publishedYear', 'shelf', 'totalCopies', 'availableCopies', 'description'],
      },
    },
    {
      model: 'LibraryMember',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        membershipNumber: 'string!unique',
        joinedOn: 'date',
        isActive: 'boolean=true',
        // The identity link: which login (if any) this member signs in with.
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Cascade',
        },
      },
      api: {
        list: 'ADMIN|LIBRARIAN',
        detail: 'ADMIN|LIBRARIAN',
        create: 'ADMIN|LIBRARIAN',
        update: 'ADMIN|LIBRARIAN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'membershipNumber', 'email', 'joinedOn', 'isActive'],
        form: ['firstName', 'lastName', 'email', 'phone', 'membershipNumber', 'joinedOn', 'isActive', 'user'],
      },
    },
    {
      model: 'Loan',
      expose: 'crud',
      audit: true,
      fields: {
        book: { relation: 'Book', onDelete: 'Restrict' },
        member: { relation: 'LibraryMember', onDelete: 'Cascade' },
        dueDate: 'date?',
        issuedAt: 'datetime?',
        returnedAt: 'datetime?',
        fineCents: 'money=0',
        notes: 'text?',
      },
      api: {
        list: 'ADMIN|LIBRARIAN|MEMBER',
        detail: 'ADMIN|LIBRARIAN|MEMBER',
        create: 'ADMIN|LIBRARIAN|MEMBER',
        update: 'ADMIN|LIBRARIAN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['book', 'member', 'dueDate', 'issuedAt', 'returnedAt', 'fineCents'],
        form: ['book', 'member', 'notes'],
        dateField: 'dueDate',
      },
    },
  ],
  nav: {
    section: 'Library',
    items: [
      { label: 'Books', to: 'book', roles: ['ADMIN', 'LIBRARIAN', 'MEMBER'] },
      { label: 'Members', to: 'library-member', roles: ['ADMIN', 'LIBRARIAN'] },
      { label: 'Loans', to: 'loan', roles: ['ADMIN', 'LIBRARIAN', 'MEMBER'] },
    ],
  },
  seed: true,
};
