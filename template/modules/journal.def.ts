import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Journal — the Web Publishing System from the Regional Historical Society SRS
 * (`SRSExample-webapp.doc`, v1.0, 2004): an editor manages a pool of reviewers
 * and authors, shepherding submitted articles through review to publication on
 * a public journal.
 *
 * Built as a deliberate stress test of the module generator: every entity,
 * relation, role, workflow and public surface comes from the SRS rather than
 * from what the generator finds convenient. Where the SRS asks for something
 * the generator can't express, the def says so in a comment rather than
 * quietly reshaping the requirement.
 *
 * Deliberately out of scope for this pass: the SRS's e-mail communication layer
 * (§3.2.2, §3.2.7, §3.2.10). The generator has no notification concept, so that
 * is `custom/` work.
 */
export const journal: ModuleDef = {
  name: 'journal',
  entities: [
    {
      // SRS §3.3.1 "Author Data Entity" — name, email, and a pointer to the
      // articles they wrote (the back-relation is generated).
      //
      // The SRS's Email attribute is NOT a column here: it is the linked
      // account's, reached through `user`. Carrying an `email!unique` beside a
      // `User.email!unique` meant one person's address stored twice, typed
      // twice, and free to disagree — and the form asked for it right before
      // offering the account dropdown that already knows it.
      model: 'Author',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        affiliation: 'string?',
        bio: 'text?',
        // Links a submitting author's account to their author record, so the
        // AUTHOR scope can resolve "my articles" from the signed-in user, and
        // so the author's email has exactly one home.
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'SetNull',
        },
      },
      api: { list: 'ADMIN|EDITOR', detail: 'ADMIN|EDITOR', create: 'ADMIN|EDITOR', update: 'ADMIN|EDITOR', delete: 'ADMIN|EDITOR' },
      ui: {
        list: ['name', 'user', 'affiliation'],
        // Account first: it is what identifies the person, and everything after
        // it describes them. Asking for the details and only then offering the
        // account link is the order that read as duplicate data entry.
        form: ['user', 'name', 'affiliation', 'bio'],
      },
    },
    {
      // SRS §3.3.1 "Reviewer Data Entity". `memberId` is the Historical Society
      // membership number — the SRS's §3.1 external-system check verifies it
      // against the HS database. There is no generator vocabulary for a foreign
      // SYSTEM (only for a foreign Prisma model), so that verification is an
      // English guard on the workflow, not a field-level constraint.
      model: 'Reviewer',
      expose: 'crud',
      audit: true,
      // Email, as on Author, lives on the linked account rather than being
      // retyped here — see that entity's note.
      fields: {
        name: 'string',
        memberId: 'int!unique',
        // SRS says Specialty "may be several". The generator has no
        // multi-valued enum or array scalar, so this holds the PRIMARY
        // specialty; a second one would need its own join entity.
        specialty: {
          values: ['LOCAL_HISTORY', 'GENEALOGY', 'ARCHAEOLOGY', 'ARCHITECTURE', 'ORAL_HISTORY', 'GENERAL'],
        },
        // SRS "Num Review — number of not returned reviews". Maintained by the
        // reviewFlow workflow rather than typed in by hand.
        openReviews: 'int=0',
        history: 'text?',
        isActive: 'boolean=true',
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'SetNull',
        },
      },
      api: { list: 'ADMIN|EDITOR', detail: 'ADMIN|EDITOR', create: 'ADMIN|EDITOR', update: 'ADMIN|EDITOR', delete: 'ADMIN|EDITOR' },
      ui: {
        list: ['name', 'user', 'memberId', 'specialty', 'openReviews', 'isActive'],
        form: ['user', 'name', 'memberId', 'specialty', 'history', 'isActive'],
      },
    },
    {
      // SRS §3.3.1 "Article Data Entity" + the whole editor lifecycle. The
      // status column is NOT authored — articleLifecycle owns it.
      model: 'Article',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        slug: 'string!unique',
        abstract: 'text?',
        // SRS "Contents — the article itself". A storage KEY, never the bytes.
        manuscript: 'file?',
        // SRS "Other Authors — text, explicitly NOT a pointer to an Author".
        otherAuthors: 'text?',
        category: {
          values: ['LOCAL_HISTORY', 'GENEALOGY', 'ARCHAEOLOGY', 'ARCHITECTURE', 'ORAL_HISTORY', 'GENERAL'],
        },
        submittedOn: 'date',
        copyrightReceivedOn: 'date?',
        publishedOn: 'datetime?',
        author: { relation: 'Author', onDelete: 'Restrict' },
      },
      api: {
        // NOT `list: 'public'`. The Reader's anonymous search (§2.2.1) is served
        // by the separate narrowed public controller that `ui.public` below
        // generates. Making the MAIN list public would disable owner scoping
        // (`?own=1` is only offered on audited, non-public lists), and an author
        // must not see another author's unpublished submission.
        list: 'ADMIN|EDITOR|AUTHOR',
        detail: 'ADMIN|EDITOR|AUTHOR',
        create: 'ADMIN|EDITOR|AUTHOR',
        update: 'ADMIN|EDITOR',
        delete: 'ADMIN|EDITOR',
      },
      ui: {
        list: ['title', 'author', 'category', 'submittedOn'],
        form: ['title', 'slug', 'author', 'abstract', 'manuscript', 'otherAuthors', 'category', 'submittedOn'],
        // Whitelist for the public journal — a Reader sees the published
        // article, never the editorial apparatus.
        public: ['title', 'slug', 'abstract', 'category', 'publishedOn'],
        dateField: 'submittedOn',
        search: ['title', 'abstract', 'otherAuthors'],
      },
    },
    {
      // SRS §3.3.1 "Review Data Entity". Also the join that makes Article and
      // Reviewer many-to-many — the generator allows one relation per model
      // pair, so routing the N:M through Review is both required and correct.
      model: 'Review',
      expose: 'crud',
      audit: true,
      fields: {
        article: { relation: 'Article', onDelete: 'Cascade' },
        reviewer: { relation: 'Reviewer', onDelete: 'Restrict' },
        sentOn: 'date',
        dueOn: 'date',
        returnedOn: 'datetime?',
        contents: 'text?',
        recommendation: {
          values: ['PENDING', 'ACCEPT', 'ACCEPT_WITH_REVISIONS', 'REJECT'],
        },
      },
      api: { list: 'ADMIN|EDITOR|REVIEWER', detail: 'ADMIN|EDITOR|REVIEWER', create: 'ADMIN|EDITOR', update: 'ADMIN|EDITOR|REVIEWER', delete: 'ADMIN|EDITOR' },
      ui: {
        list: ['article', 'reviewer', 'sentOn', 'dueOn', 'returnedOn', 'recommendation'],
        form: ['article', 'reviewer', 'sentOn', 'dueOn', 'contents', 'recommendation'],
        dateField: 'sentOn',
      },
    },
  ],
  nav: {
    section: 'Journal',
    items: [
      { label: 'Articles', to: 'article', roles: ['ADMIN', 'EDITOR'] },
      { label: 'Reviews', to: 'review', roles: ['ADMIN', 'EDITOR', 'REVIEWER'] },
      { label: 'Authors', to: 'author', roles: ['ADMIN', 'EDITOR'] },
      { label: 'Reviewers', to: 'reviewer', roles: ['ADMIN', 'EDITOR'] },
    ],
  },
  seed: true,
};
